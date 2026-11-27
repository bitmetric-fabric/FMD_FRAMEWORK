// Functions of the FMD registration app. They run as the owner of the app item (functions.auth.type: application),
// so the owner needs access to the configdb and to the CODE workspace; who may call them is decided by who the
// app is shared with. All SQL is fixed here: the frontend never sends SQL, only values for the procedures.
import { UserDataFunctions, AudienceType, type RayfinContext } from '@microsoft/fabric-user-data-functions';
import sql from 'mssql';
import type {
  ConnectionRow,
  DiscoveredTable,
  DiscoveryStart,
  DiscoveryStatus,
  EntityRow,
  OrphanRow,
  PreviewRow,
  RegisteredRow,
  RegisterResult,
  RegistrationData,
  RequeuedRow,
  SourceRow,
  WhoAmI,
  LoadStatusRow,
  RunRow,
  RunEntityRow,
  ChangeRow,
  Environments,
  RunBar,
} from './api-types.js';
import { CHANGES, DATA_WORKSPACES, ENTITY_HISTORY, LOAD_STATUS, RUN_ENTITIES, RUNS_FOR_WORKSPACE, TABLE_RUN_BARS } from './queries.js';
import { environmentsFromWorkspaces, plain, requireInt } from './rows.js';
import { codeWorkspaceOf, registerCall, resolveDataWorkspace } from './workspaces.js';

const udf = new UserDataFunctions();

type AppSchema = Record<string, never>;
type Ctx = RayfinContext<AppSchema, AudienceType.Sql | AudienceType.Fabric>;

const FABRIC = 'https://api.fabric.microsoft.com/v1';
const DISCOVERY_PIPELINE = 'PL_FMD_DISCOVER_SOURCE';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The beheer app manages the integration domain; business domains are out of scope (design 2026-11-24).
const DOMAIN = 'INTEGRATION';
// D, T, A, P or DEV_<NAME>; sp_RegisterEntities checks it again, this only stops rubbish early.
const ENVIRONMENT = /^(?:[DTAP]|DEV_[A-Za-z0-9_-]+)$/;

type Row = Record<string, any>;

// The Rayfin token is not the user's Entra token: the caller's e-mail sits in the claim xms_attr
// as {"<id>": {"rfn_email": "..."}}. Only used for the log; the platform validates the token.
function callerOf(ctx: Ctx): string | null {
  try {
    const payload = JSON.parse(Buffer.from(String(ctx.accessToken).split('.')[1] ?? '', 'base64url').toString('utf8') || '{}');
    for (const attr of Object.values(payload.xms_attr ?? {})) {
      const email = (attr as { rfn_email?: unknown })?.rfn_email;
      if (typeof email === 'string' && email.includes('@')) return email;
    }
    return null;
  } catch {
    return null;
  }
}

function requireDomain(domain: string): string {
  const d = (domain ?? '').trim();
  if (!d || d.length > 100) throw new Error('Domein is verplicht (maximaal 100 tekens).');
  return d;
}

function requireEnvironment(environment: string): string {
  const e = (environment ?? '').trim();
  if (!ENVIRONMENT.test(e)) throw new Error('Omgeving moet D, T, A, P of DEV_<NAAM> zijn.');
  return e;
}

// ---- Fabric REST (token of the app identity) -------------------------------------------------------

async function fabric(ctx: Ctx, url: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${ctx.Tokens.Fabric}` } });
  if (!response.ok && response.status !== 202) {
    const text = (await response.text()).slice(0, 300);
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Geen recht (HTTP ${response.status}) op ${url.replace(FABRIC, '')}. De eigenaar van de app heeft hier minimaal de rol Contributor nodig. ${text}`);
    }
    throw new Error(`Fabric REST ${response.status} op ${url.replace(FABRIC, '')}: ${text}`);
  }
  return response;
}

// ponytail: one SQLDatabase per CONFIG workspace is an installation rule (as in the notebook); resolved once per instance.
const dbCache = new Map<string, Promise<{ server: string; database: string }>>();

function configDb(ctx: Ctx): Promise<{ server: string; database: string }> {
  const workspaceId = String(ctx.Secrets.CONFIG_WORKSPACE_ID ?? '').trim();
  if (!GUID.test(workspaceId)) {
    return Promise.reject(new Error('Secret CONFIG_WORKSPACE_ID ontbreekt of is geen GUID: zie app/README.md (npx rayfin secret set CONFIG_WORKSPACE_ID).'));
  }
  let found = dbCache.get(workspaceId);
  if (!found) {
    found = (async () => {
      const items = await (await fabric(ctx, `${FABRIC}/workspaces/${workspaceId}/items?type=SQLDatabase`)).json() as { value?: { id: string }[] };
      const databases = items.value ?? [];
      if (databases.length !== 1) throw new Error(`Verwacht één SQLDatabase in de CONFIG-workspace, gevonden: ${databases.length}.`);
      const detail = await (await fabric(ctx, `${FABRIC}/workspaces/${workspaceId}/sqldatabases/${databases[0].id}`)).json() as {
        properties: { serverFqdn: string; databaseName: string };
      };
      return { server: detail.properties.serverFqdn, database: detail.properties.databaseName };
    })();
    dbCache.set(workspaceId, found);
    found.catch(() => dbCache.delete(workspaceId));
  }
  return found;
}

// ---- configdb ---------------------------------------------------------------------------------------

async function withDb<T>(ctx: Ctx, work: (pool: sql.ConnectionPool) => Promise<T>): Promise<T> {
  const { server, database } = await configDb(ctx);
  const pool = await new sql.ConnectionPool({
    server,
    database,
    requestTimeout: 200_000, // the host aborts an invocation at 250 s
    options: { encrypt: true, trustServerCertificate: false },
    authentication: { type: 'azure-active-directory-access-token', options: { token: ctx.Tokens.Sql } },
  }).connect();
  try {
    return await work(pool);
  } finally {
    await pool.close();
  }
}

const SQL_SOURCES = `
SELECT DISTINCT c.[Name] AS ConnectionName, ds.[Name] AS DataSourceName, ds.[Namespace], ds.[Type] AS DataSourceType, ds.[LoadGroup]
FROM [integration].[LandingzoneEntity] le
JOIN [integration].[Lakehouse] lh ON lh.[LakehouseId] = le.[LakehouseId]
JOIN [integration].[DataSource] ds ON ds.[DataSourceId] = le.[DataSourceId]
JOIN [integration].[Connection] c ON c.[ConnectionId] = ds.[ConnectionId]
WHERE lh.[WorkspaceGuid] = @ws
ORDER BY ds.[Namespace], ds.[Name]`;

const SQL_ENTITIES = `
SELECT ds.[Namespace], ds.[Name] AS DataSourceName, ds.[Type] AS DataSourceType, c.[Name] AS ConnectionName,
       le.[SourceSchema], le.[SourceName], le.[FileName], le.[FileType], le.[IsIncremental], le.[IsIncrementalColumn],
       le.[IsActive], le.[CustomNotebookName], ble.[Schema] AS TargetSchema, ble.[Name] AS TargetName, ble.[PrimaryKeys],
       ble.[CleansingRules] AS BronzeRules, sle.[CleansingRules] AS SilverRules, ISNULL(sle.[IsHistorized], 0) AS IsHistorized,
       le.[LoadGroup] AS EntityLoadGroup, le.[SourceColumns], le.[SourceFilter], lv.[LoadValue] AS Watermark
FROM [integration].[LandingzoneEntity] le
JOIN [integration].[Lakehouse] lh ON lh.[LakehouseId] = le.[LakehouseId]
JOIN [integration].[DataSource] ds ON ds.[DataSourceId] = le.[DataSourceId]
JOIN [integration].[Connection] c ON c.[ConnectionId] = ds.[ConnectionId]
LEFT JOIN [integration].[BronzeLayerEntity] ble ON ble.[LandingzoneEntityId] = le.[LandingzoneEntityId]
LEFT JOIN [integration].[SilverLayerEntity] sle ON sle.[BronzeLayerEntityId] = ble.[BronzeLayerEntityId]
LEFT JOIN [execution].[LandingzoneEntityLastLoadValue] lv ON lv.[LandingzoneEntityId] = le.[LandingzoneEntityId]
WHERE lh.[WorkspaceGuid] = @ws
ORDER BY ds.[Namespace], le.[SourceSchema], le.[SourceName]`;

const SQL_DISCOVERED = `
SELECT de.[SourceSchema], de.[SourceName], de.[ObjectType], de.[Columns], de.[PrimaryKeys], de.[DiscoveredAt]
FROM [integration].[DiscoveredEntity] de
JOIN [integration].[Connection] c ON c.[ConnectionId] = de.[ConnectionId]
WHERE c.[Name] = @conn AND de.[DataSourceName] = @ds
ORDER BY de.[SourceSchema], de.[SourceName]`;

// ---- functions --------------------------------------------------------------------------------------

udf.func(
  'whoAmI',
  async (ctx: Ctx): Promise<WhoAmI> => {
    const { database } = await configDb(ctx);
    const [me] = await withDb(ctx, async (pool) => (await pool.request().query('SELECT SUSER_SNAME() AS dbUser')).recordset as Row[]);
    return { caller: callerOf(ctx), dbUser: String(me?.dbUser ?? ''), database };
  },
  [],
);

udf.func(
  'listConnections',
  async (ctx: Ctx): Promise<ConnectionRow[]> =>
    withDb(ctx, async (pool) =>
      (await pool.request().query('SELECT [Name], [Type] FROM [integration].[Connection] WHERE [IsActive] = 1 ORDER BY [Name]')).recordset as ConnectionRow[],
    ),
  [],
);

udf.func(
  'loadRegistration',
  async (domain: string, environment: string, ctx: Ctx): Promise<RegistrationData> => {
    const d = requireDomain(domain);
    const e = requireEnvironment(environment);
    return withDb(ctx, async (pool) => {
      const ws = await resolveDataWorkspace(pool, d, e);
      const read = async (query: string) => (await pool.request().input('ws', sql.UniqueIdentifier, ws.guid).query(query)).recordset;
      return {
        workspaceName: ws.name,
        workspaceGuid: ws.guid,
        sources: (await read(SQL_SOURCES)) as unknown as SourceRow[],
        entities: (await read(SQL_ENTITIES)) as unknown as EntityRow[],
      };
    });
  },
  [],
);

udf.func(
  'loadDiscovered',
  async (connectionName: string, dataSourceName: string, ctx: Ctx): Promise<DiscoveredTable[]> =>
    withDb(ctx, async (pool) => {
      const rows = (
        await pool
          .request()
          .input('conn', sql.NVarChar(200), connectionName)
          .input('ds', sql.NVarChar(200), dataSourceName)
          .query(SQL_DISCOVERED)
      ).recordset as Row[];
      return rows.map((r) => ({
        SourceSchema: String(r.SourceSchema ?? ''),
        SourceName: String(r.SourceName),
        ObjectType: r.ObjectType ?? null,
        Columns: JSON.parse(r.Columns || '[]'),
        PrimaryKeys: r.PrimaryKeys ?? '',
        DiscoveredAt: r.DiscoveredAt ? new Date(r.DiscoveredAt).toISOString() : null,
      }));
    }),
  [],
);

// Starts PL_FMD_DISCOVER_SOURCE in the CODE workspace and returns at once: the frontend polls getDiscoveryStatus
// (an invocation may not run longer than 250 s, and a discovery can take up to 20 minutes).
udf.func(
  'startDiscovery',
  async (connectionName: string, dataSourceName: string, schemaFilter: string, domain: string, environment: string, ctx: Ctx): Promise<DiscoveryStart> => {
    const d = requireDomain(domain);
    const e = requireEnvironment(environment);
    // A DEV_<NAME> workspace shares its source binding with D and has no discovery pipeline (FMD_TRIAL, 2026-10-16).
    const { name: codeName, guid: codeGuid } = await withDb(ctx, async (pool) => {
      const dataWorkspace = await resolveDataWorkspace(pool, d, e.startsWith('DEV_') ? 'D' : e);
      try {
        return await codeWorkspaceOf(pool, dataWorkspace.name);
      } catch (err) {
        throw new Error(`${err instanceof Error ? err.message : String(err)} Start ${DISCOVERY_PIPELINE} handmatig in de CODE-workspace.`);
      }
    });
    if (!GUID.test(codeGuid)) throw new Error('Ongeldige WorkspaceGuid in integration.Workspace.');
    const base = `${FABRIC}/workspaces/${codeGuid}`;

    const pipelines: { id: string; displayName: string }[] = [];
    let url: string | undefined = `${base}/items?type=DataPipeline`;
    while (url) {
      const page = (await (await fabric(ctx, url)).json()) as { value?: typeof pipelines; continuationUri?: string };
      pipelines.push(...(page.value ?? []));
      url = page.continuationUri;
    }
    const matches = pipelines.filter((p) => p.displayName === DISCOVERY_PIPELINE);
    if (matches.length !== 1) throw new Error(`Verwacht één pipeline ${DISCOVERY_PIPELINE} in ${codeName}, gevonden: ${matches.length}.`);

    const run = await fabric(ctx, `${base}/items/${matches[0].id}/jobs/instances?jobType=Pipeline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ executionData: { parameters: { ConnectionName: connectionName, DataSourceName: dataSourceName, SchemaFilter: schemaFilter || '' } } }),
    });
    const jobUrl = run.headers.get('Location');
    if (!jobUrl) throw new Error('Fabric gaf geen Location terug voor de gestarte pipeline.');
    console.log(`startDiscovery by ${callerOf(ctx) ?? 'unknown'}: ${connectionName} / ${dataSourceName} in ${codeName}`);
    return { jobUrl, codeWorkspace: codeName };
  },
  [],
);

const JOB_URL = /^https:\/\/api\.fabric\.microsoft\.com\/v1\/workspaces\/[0-9a-f-]{36}\/items\/[0-9a-f-]{36}\/jobs\/instances\/[0-9a-f-]{36}$/i;

udf.func(
  'getDiscoveryStatus',
  async (jobUrl: string, ctx: Ctx): Promise<DiscoveryStatus> => {
    // The app token goes along with this request, so only a Fabric job URL is accepted.
    if (!JOB_URL.test(jobUrl)) throw new Error('Ongeldige job-URL.');
    const job = (await (await fabric(ctx, jobUrl)).json()) as { status?: string; failureReason?: unknown };
    const reason = job.failureReason;
    return { status: String(job.status ?? 'Unknown'), failureReason: reason == null ? null : typeof reason === 'string' ? reason : JSON.stringify(reason) };
  },
  [],
);

function parseArray(json: string, what: string): unknown[] {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error(`${what} is geen geldige JSON.`);
  }
  if (!Array.isArray(value)) throw new Error(`${what} moet een lijst zijn.`);
  return value;
}

const silverChangedOf = (preview: Row[]): string[] =>
  preview.filter((r) => String(r.Changes ?? '').includes('SilverCleansingRules changed')).map((r) => `${r.SourceSchema}.${r.SourceName}`);

// ponytail: the requeue filter is a comma separated Schema.Name list, so a table name with a comma cannot be requeued this way.
udf.func(
  'register',
  async (domain: string, environment: string, sourcesJson: string, entitiesJson: string, dryRun: boolean, requeueSilver: boolean, ctx: Ctx): Promise<RegisterResult> => {
    const d = requireDomain(domain);
    const e = requireEnvironment(environment);
    const sources = JSON.stringify(parseArray(sourcesJson, 'Sources'));
    const entities = JSON.stringify(parseArray(entitiesJson, 'Entities'));
    console.log(`register by ${callerOf(ctx) ?? 'unknown'}: ${d}/${e} dryRun=${dryRun} requeueSilver=${requeueSilver}`);
    return withDb(ctx, async (pool): Promise<RegisterResult> => {
      // The old Silver rule is gone after the real run, so a dry run first finds the entities whose rule changes.
      const toRequeue = requeueSilver && !dryRun ? silverChangedOf((await registerCall(pool, d, e, sources, entities, true)).at(-2) ?? []) : [];
      // First set: the resolved workspace. The procedure's own result is always at the end (dry run: preview, then
      // orphans); the nested upsert procedures add sets in between.
      const sets = await registerCall(pool, d, e, sources, entities, dryRun);
      const first = sets[0]?.[0];
      if (!first) throw new Error('sp_RegisterEntities gaf geen werkruimte terug.');
      const result: RegisterResult = {
        resolvedWorkspace: String(first.ResolvedWorkspace),
        dryRun,
        preview: dryRun ? ((sets.at(-2) ?? []) as unknown as PreviewRow[]) : [],
        orphans: dryRun ? ((sets.at(-1) ?? []) as unknown as OrphanRow[]) : [],
        registered: dryRun ? [] : ((sets.at(-1) ?? []) as unknown as RegisteredRow[]),
        requeued: [],
        silverChanged: dryRun ? silverChangedOf(sets.at(-2) ?? []) : toRequeue,
      };
      if (!dryRun && toRequeue.length > 0) {
        const queued = await pool
          .request()
          .input('WorkspaceId', sql.UniqueIdentifier, String(first.WorkspaceGuid))
          .input('Entities', sql.NVarChar(sql.MAX), toRequeue.join(','))
          .input('DryRun', sql.Bit, false)
          .execute('execution.sp_RequeueSilverLayerEntities');
        result.requeued = ((queued.recordsets as unknown as Row[][]).at(-1) ?? []) as unknown as RequeuedRow[];
      }
      return result;
    });
  },
  [],
);

// ---- monitoring (read only) -------------------------------------------------------------------------

udf.func(
  'loadStatus',
  async (environment: string, ctx: Ctx): Promise<LoadStatusRow[]> => {
    const e = requireEnvironment(environment);
    return withDb(ctx, async (pool) => {
      const ws = await resolveDataWorkspace(pool, DOMAIN, e);
      return plain<LoadStatusRow>((await pool.request().input('ws', sql.NVarChar(100), ws.name).query(LOAD_STATUS)).recordset);
    });
  },
  [],
);

udf.func(
  'listRuns',
  async (environment: string, days: number, ctx: Ctx): Promise<RunRow[]> => {
    const e = requireEnvironment(environment);
    const n = requireInt(days, 1, 90, 'Aantal dagen');
    return withDb(ctx, async (pool) => {
      const code = await codeWorkspaceOf(pool, (await resolveDataWorkspace(pool, DOMAIN, e)).name);
      const result = await pool.request().input('code', sql.UniqueIdentifier, code.guid).input('days', sql.Int, n).query(RUNS_FOR_WORKSPACE);
      return plain<RunRow>(result.recordset);
    });
  },
  [],
);

udf.func(
  'runEntities',
  async (environment: string, runGuid: string, ctx: Ctx): Promise<RunEntityRow[]> => {
    requireEnvironment(environment);
    if (!GUID.test(runGuid)) throw new Error('Ongeldige run-GUID.');
    return withDb(ctx, async (pool) => plain<RunEntityRow>((await pool.request().input('run', sql.UniqueIdentifier, runGuid).query(RUN_ENTITIES)).recordset));
  },
  [],
);

udf.func(
  'entityHistory',
  async (environment: string, landingzoneEntityId: number, limit: number, ctx: Ctx): Promise<RunEntityRow[]> => {
    requireEnvironment(environment);
    const id = requireInt(landingzoneEntityId, 1, 2147483647, 'Tabel-id');
    const n = requireInt(limit, 1, 500, 'Aantal regels');
    return withDb(ctx, async (pool) =>
      plain<RunEntityRow>((await pool.request().input('lz', sql.Int, id).input('limit', sql.Int, n).query(ENTITY_HISTORY)).recordset),
    );
  },
  [],
);

udf.func(
  'listChanges',
  async (limit: number, ctx: Ctx): Promise<ChangeRow[]> => {
    const n = requireInt(limit, 1, 500, 'Aantal regels');
    return withDb(ctx, async (pool) => plain<ChangeRow>((await pool.request().input('limit', sql.Int, n).query(CHANGES)).recordset));
  },
  [],
);

udf.func(
  'listEnvironments',
  async (ctx: Ctx): Promise<Environments> =>
    withDb(ctx, async (pool) => environmentsFromWorkspaces(((await pool.request().query(DATA_WORKSPACES)).recordset as Row[]).map((r) => String(r.Name)))),
  [],
);

// Ten bars per table: the run history shown in every row of the Tabellen screen, in one call for all tables.
udf.func(
  'listTableRunBars',
  async (environment: string, ctx: Ctx): Promise<RunBar[]> => {
    const e = requireEnvironment(environment);
    return withDb(ctx, async (pool) => {
      const ws = await resolveDataWorkspace(pool, DOMAIN, e);
      return plain<RunBar>((await pool.request().input('ws', sql.NVarChar(100), ws.name).input('n', sql.Int, 10).query(TABLE_RUN_BARS)).recordset);
    });
  },
  [],
);
