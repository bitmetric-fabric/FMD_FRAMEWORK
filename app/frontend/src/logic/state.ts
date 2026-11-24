// Port of the state logic in NB_FMD_REGISTRATION_FUNCTIONS (build_state ... export_tables). Pure functions, no I/O.
// Keep in step with the notebook as long as both exist; register() / sp_RegisterEntities stays the authority.
import type { EntityRow, RegistrationData } from '../../../rayfin/functions/src/api-types.ts';
import type { Connection, Discovered, Entity, EntityKey, EntityPayload, Rule, Source, SourcePayload, State } from './types.ts';

export const ENTITY_FIELDS = [
  'TargetSchema', 'TargetName', 'FileName', 'FileType', 'IsIncremental', 'IsIncrementalColumn',
  'CustomNotebookName', 'PrimaryKeys', 'IsActive', 'IsHistorized', 'LoadGroup', 'SourceColumns', 'SourceFilter',
] as const;

// The data source types that fit a connection type: the list sp_RegisterEntities checks.
export const SOURCE_TYPES_BY_CONNECTION: Record<string, string[]> = {
  SQL: ['ASQL_01', 'ASQL_02'], AZURESQLMI: ['SQLMI_01'], ORACLE: ['ORACLE_01'], ADLS: ['ADLS_01'],
  ONELAKE: ['ONELAKE_TABLES_01', 'ONELAKE_FILES_01'], SFTP: ['SFTP_01'], FTP: ['FTP_01'], ADF: ['ADF'],
  NOTEBOOK: ['NOTEBOOK'], SNOWFLAKE: ['SNOWFLAKE_01'], ODATA: ['ODATA_01'], MYSQL: ['MYSQL_01', 'AZUREMYSQL_01'],
};

// The types whose copy query takes SourceColumns and SourceFilter. Keep in step with sp_RegisterEntities.
export const SOURCE_FILTER_TYPES = ['ASQL_01', 'ASQL_02', 'SNOWFLAKE_01', 'ODATA_01', 'MYSQL_01', 'AZUREMYSQL_01'];

export const BULK_FIELDS = ['IsActive', 'IsHistorized', 'LoadGroup'] as const;
export type BulkField = (typeof BULK_FIELDS)[number];

/** JSON with sorted keys: equal values give equal text, whatever the insertion order. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const entityKey = (e: Pick<Entity, 'Source' | 'SourceSchema' | 'SourceName'>): EntityKey =>
  `${e.Source}\u0000${e.SourceSchema}\u0000${e.SourceName}`;

/** The key of a discovered table inside one source. */
export const tableKey = (schema: string, name: string): string => `${schema}\u0000${name}`;

const rules = (text: string | null): Rule[] => (text ? (JSON.parse(text) as Rule[]) : []);
const bit = (v: unknown): number => (v ? 1 : 0);

/** One SourceColumns item: 'TIJD::VARCHAR' -> ['TIJD', 'VARCHAR'], a plain name -> [name, null]. */
export function splitColumn(item: string): [string, string | null] {
  const i = item.indexOf('::');
  return i < 0 ? [item.trim(), null] : [item.slice(0, i).trim(), item.slice(i + 2).trim()];
}

/** The SourceColumns text for the picked names. The picker knows names only: a name that had a cast keeps it. */
export function joinColumns(names: string[], previous: string): string {
  const casts = new Map<string, string>();
  for (const part of previous.split(',')) {
    const [n, t] = splitColumn(part);
    if (t !== null) casts.set(n, t);
  }
  return names.map((n) => (casts.has(n) ? `${n}::${casts.get(n)}` : n)).join(',');
}

export function buildState(domain: string, environment: string, data: RegistrationData, connections: Connection[]): State {
  const sources: Source[] = [];
  const aliasOf = new Map<string, string>();
  const ident = (c: string, d: string, t: string) => `${c}\u0000${d}\u0000${t}`;
  for (const row of data.sources) {
    let alias = String(row.Namespace).toUpperCase();
    while (sources.some((s) => s.Source === alias)) alias += '_2';
    aliasOf.set(ident(row.ConnectionName, row.DataSourceName, row.DataSourceType), alias);
    sources.push({
      Source: alias, ConnectionName: row.ConnectionName, DataSourceName: row.DataSourceName, Namespace: row.Namespace,
      DataSourceType: row.DataSourceType, LoadGroup: row.LoadGroup || '', HistoryDays: null,
    });
  }
  const entities = data.entities.map((row: EntityRow): Entity => {
    const alias = aliasOf.get(ident(row.ConnectionName, row.DataSourceName, row.DataSourceType));
    if (alias === undefined) throw new Error(`Bron van tabel ${row.SourceSchema}.${row.SourceName} niet gevonden bij de bronnen.`);
    return {
      Source: alias, SourceSchema: row.SourceSchema || '', SourceName: row.SourceName,
      TargetSchema: row.TargetSchema || '', TargetName: row.TargetName || '',
      FileName: row.FileName, FileType: row.FileType,
      IsIncremental: bit(row.IsIncremental), IsIncrementalColumn: row.IsIncrementalColumn || '',
      CustomNotebookName: row.CustomNotebookName || '', PrimaryKeys: row.PrimaryKeys || '',
      IsActive: bit(row.IsActive), IsHistorized: bit(row.IsHistorized),
      LoadGroup: row.EntityLoadGroup || '', SourceColumns: row.SourceColumns || '', SourceFilter: row.SourceFilter || '',
      Watermark: row.Watermark ?? null,
      BronzeRules: rules(row.BronzeRules), SilverRules: rules(row.SilverRules),
      BronzeMode: 'keep', SilverMode: 'keep', Registered: true, Selected: false,
    };
  });
  return { domain, environment, workspace: data.workspaceName, sources, entities, connections };
}

/** A table that is not registered yet, with the defaults sp_RegisterEntities would apply. */
export function newEntity(source: Source, schema: string, name: string, discovered?: Discovered): Entity {
  const fileType = source.DataSourceType === 'SNOWFLAKE_01' ? 'delta' : 'parquet'; // ADR-014
  return {
    Source: source.Source, SourceSchema: schema, SourceName: name, TargetSchema: schema, TargetName: name,
    FileName: `${schema}_${name}`, FileType: fileType, IsIncremental: 0, IsIncrementalColumn: '', CustomNotebookName: '',
    PrimaryKeys: (discovered?.PrimaryKeys || '').replace(/ /g, ''),
    IsActive: 1, IsHistorized: 0, LoadGroup: '', SourceColumns: '', SourceFilter: '', Watermark: null,
    BronzeRules: [], SilverRules: [], BronzeMode: 'keep', SilverMode: 'keep', Registered: false, Selected: false,
  };
}

const originalsOf = (original: State): Map<EntityKey, Entity> => new Map(original.entities.map((e) => [entityKey(e), e]));

/** What differs from the loaded state: a list of field names (empty when untouched or not registered). */
export function changedFields(entity: Entity, original?: Entity): string[] {
  if (!original) return [];
  const changed: string[] = ENTITY_FIELDS.filter((f) => entity[f] !== original[f]);
  for (const layer of ['Bronze', 'Silver'] as const) {
    const mode = entity[`${layer}Mode`];
    const now = entity[`${layer}Rules`];
    const before = original[`${layer}Rules`];
    if ((mode === 'clear' && before.length > 0) || (mode === 'replace' && stable(now) !== stable(before))) changed.push(`${layer}CleansingRules`);
  }
  return changed;
}

function modifiedSourceAliases(state: State, original: State): Set<string> {
  const before = new Map(original.sources.map((s) => [s.Source, stable(s)]));
  return new Set(state.sources.filter((s) => before.get(s.Source) !== stable(s)).map((s) => s.Source));
}

/** The entities register() gets: tables selected as new, registered ones that changed, and the registered
 * tables of a source that changed (the data source row is written with each of its entities). */
export function entitiesToRegister(state: State, original: State): Entity[] {
  const originals = originalsOf(original);
  const touched = modifiedSourceAliases(state, original);
  return state.entities.filter((e) =>
    e.Registered ? changedFields(e, originals.get(entityKey(e))).length > 0 || touched.has(e.Source) : e.Selected);
}

/** [sources, entities] in the form register() takes. A rule field is only present for 'replace' and 'clear'. */
export function buildPayload(state: State, original: State): [SourcePayload[], EntityPayload[]] {
  const chosen = entitiesToRegister(state, original);
  const used = new Set(chosen.map((e) => e.Source));
  const sources: SourcePayload[] = state.sources.filter((s) => used.has(s.Source)).map((s) => {
    const item: SourcePayload = {
      Environment: '*', Source: s.Source, ConnectionName: s.ConnectionName, DataSourceName: s.DataSourceName,
      Namespace: s.Namespace, DataSourceType: s.DataSourceType, LoadGroup: s.LoadGroup,
    };
    if (s.HistoryDays) item.HistoryDays = Math.trunc(s.HistoryDays);
    return item;
  });
  const entities = chosen.map((e) => {
    const item: EntityPayload = { Source: e.Source, SourceSchema: e.SourceSchema, SourceName: e.SourceName };
    for (const f of ENTITY_FIELDS) item[f] = e[f];
    for (const f of ['IsIncrementalColumn', 'CustomNotebookName', 'LoadGroup', 'SourceColumns', 'SourceFilter'] as const) {
      if (!item[f]) delete item[f];
    }
    for (const layer of ['Bronze', 'Silver'] as const) {
      const mode = e[`${layer}Mode`];
      if (mode === 'replace') item[`${layer}CleansingRules`] = e[`${layer}Rules`];
      else if (mode === 'clear') item[`${layer}CleansingRules`] = [];
    }
    return item;
  });
  return [sources, entities];
}

/** Registreren is only allowed for exactly what was dry-run: the canonical text of what would be sent. */
export function fingerprint(state: State, original: State): string {
  const [sources, entities] = buildPayload(state, original);
  return stable([state.environment, sources, entities]);
}

export type TableStatus = 'new' | 'selected' | 'changed' | 'registered';

export function tableStatus(entity: Entity, original: State): TableStatus {
  if (!entity.Registered) return entity.Selected ? 'selected' : 'new';
  return changedFields(entity, originalsOf(original).get(entityKey(entity))).length > 0 ? 'changed' : 'registered';
}

export const STATUS_NL: Record<TableStatus, string> = { new: 'nieuw', selected: 'geselecteerd', changed: 'gewijzigd', registered: 'geregistreerd' };

/** The keys a bulk change touches, and the ones whose value actually changes. Nothing is written unless apply. */
export function bulkSet(state: State, keys: EntityKey[], field: BulkField, value: string | number, apply = false): Entity[] {
  if (!BULK_FIELDS.includes(field)) throw new Error(`Bulk change is only offered for ${BULK_FIELDS.join(', ')}.`);
  const wanted = new Set(keys);
  const next = field === 'LoadGroup' ? String(value).trim() : Number(value); // LoadGroup is text, the others 0 or 1
  const affected = state.entities.filter((e) => wanted.has(entityKey(e)) && e[field] !== next);
  if (apply) for (const e of affected) (e[field] as string | number) = next;
  return affected;
}

// Python's json.dumps spacing, so the record can be pasted where the notebook's table() text went.
function pyJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(pyJson).join(', ')}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pyJson(x)}`).join(', ')}}`;
  return JSON.stringify(v);
}

/** The payload as table("""...""") text, as a record of what was registered. Rules as JSON. */
export function exportTables(sources: SourcePayload[], entities: EntityPayload[]): string {
  const block = (name: string, rows: Record<string, unknown>[], order: string[]) => {
    const columns = order.filter((c) => rows.some((r) => c in r));
    const cell = (x: unknown) => (x && typeof x === 'object' ? pyJson(x) : x == null ? '' : String(x));
    const lines = [columns.join(' | '), ...rows.map((r) => columns.map((c) => cell(r[c])).join(' | '))];
    return `${name} = table("""\n${lines.join('\n')}\n""")`;
  };
  const srcOrder = ['Environment', 'Source', 'ConnectionName', 'DataSourceName', 'Namespace', 'DataSourceType', 'LoadGroup', 'HistoryDays'];
  const entOrder = ['Source', 'SourceSchema', 'SourceName', 'TargetSchema', 'TargetName', 'FileName', 'FileType', 'PrimaryKeys',
    'IsIncremental', 'IsIncrementalColumn', 'CustomNotebookName', 'IsActive', 'IsHistorized',
    'LoadGroup', 'SourceColumns', 'SourceFilter', 'BronzeCleansingRules', 'SilverCleansingRules'];
  return `${block('sources', sources, srcOrder)}\n\n${block('entities', entities, entOrder)}`;
}
