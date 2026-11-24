// Finding the DATA and CODE workspace of an environment. No relative imports: test/queries.test.ts loads this file
// directly with Node's type stripping.
import sql from 'mssql';

type Row = Record<string, any>;

export async function registerCall(pool: sql.ConnectionPool, domain: string, environment: string, sources: string, entities: string, dry: boolean): Promise<Row[][]> {
  const result = await pool
    .request()
    .input('Domain', sql.NVarChar(100), domain)
    .input('Environment', sql.VarChar(100), environment)
    .input('Sources', sql.NVarChar(sql.MAX), sources)
    .input('Entities', sql.NVarChar(sql.MAX), entities)
    .input('DryRun', sql.Bit, dry)
    .execute('integration.sp_RegisterEntities');
  return result.recordsets as unknown as Row[][];
}

// The supported way to find the DATA workspace: the procedure's own dry run with nothing to register.
export async function resolveDataWorkspace(pool: sql.ConnectionPool, domain: string, environment: string): Promise<{ name: string; guid: string }> {
  let sets: Row[][];
  try {
    sets = await registerCall(pool, domain, environment, '[]', '[]', true);
  } catch (e) {
    if (e instanceof Error && e.message.includes('no DATA workspace found')) {
      throw new Error(`Geen DATA-workspace gevonden voor omgeving ${environment}. Bestaat die omgeving in deze installatie?`);
    }
    throw e;
  }
  const row = sets[0]?.[0];
  if (!row) throw new Error('sp_RegisterEntities gaf geen werkruimte terug.');
  return { name: String(row.ResolvedWorkspace), guid: String(row.WorkspaceGuid) };
}

// The CODE workspace has the name of the DATA workspace with the last "DATA" replaced by "CODE".
export async function codeWorkspaceOf(pool: sql.ConnectionPool, dataWorkspaceName: string): Promise<{ name: string; guid: string }> {
  const name = dataWorkspaceName.replace(/DATA(?!.*DATA)/, 'CODE');
  const rows = name === dataWorkspaceName
    ? []
    : ((await pool.request().input('name', sql.NVarChar(200), name).query('SELECT [WorkspaceGuid] FROM [integration].[Workspace] WHERE [Name] = @name')).recordset as Row[]);
  if (rows.length !== 1) {
    throw new Error(`Geen CODE-workspace gevonden bij '${dataWorkspaceName}' (gezocht: '${name}' in integration.Workspace).`);
  }
  return { name, guid: String(rows[0].WorkspaceGuid).toLowerCase() };
}
