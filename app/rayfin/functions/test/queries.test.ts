// Runs the fixed queries of the Functions against a local copy of the configdb (test/localdb.ts, test/seed.sql).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import sql from 'mssql';
import { CHANGES, ENTITY_HISTORY, LOAD_STATUS, RUN_ENTITIES, RUNS_FOR_WORKSPACE } from '../src/queries.ts';
import { codeWorkspaceOf, resolveDataWorkspace } from '../src/workspaces.ts';
import { freshDb } from './localdb.ts';

const CODE_D = '11111111-0000-0000-0000-000000000002';
const FAILED_RUN = 'BBBBBBBB-0000-0000-0000-000000000000';

let pool: sql.ConnectionPool;
before(async () => {
  pool = await freshDb();
});
after(async () => {
  await pool?.close();
});

type Params = Record<string, string | number>;
async function q(query: string, params: Params): Promise<any[]> {
  const request = pool.request();
  for (const [name, value] of Object.entries(params)) {
    if (typeof value === 'number') request.input(name, sql.Int, value);
    else if (/^[0-9a-f-]{36}$/i.test(value)) request.input(name, sql.UniqueIdentifier, value);
    else request.input(name, sql.NVarChar(200), value);
  }
  return (await request.query(query)).recordset;
}

test('runs: the top-level runs of the last 30 days in this workspace, newest first, with status', async () => {
  const runs = await q(RUNS_FOR_WORKSPACE, { code: CODE_D, days: 30 });
  assert.deepEqual(runs.map((r) => r.Status), ['Running', 'Failed', 'Succeeded']);
  assert.ok(runs.every((r) => r.PipelineName === 'PL_FMD_LOAD_ALL'));
  assert.equal(runs[0].EndTime, null);
  assert.equal(runs[0].DurationSeconds, null);
  assert.equal(runs[1].Entities, 2);
  assert.equal(runs[1].FailedEntities, 1);
  assert.equal(Number(runs[2].DurationSeconds), 1800);
});

test('run entities: child runs are included and the error text comes along', async () => {
  const rows = await q(RUN_ENTITIES, { run: FAILED_RUN });
  assert.deepEqual(rows.map((r) => r.EntityLayer), ['Landingzone', 'Bronze']);
  const bronze = rows.find((r) => r.EntityLayer === 'Bronze');
  assert.equal(bronze.Status, 'Failed');
  assert.equal(bronze.ErrorText, 'boom');
  assert.equal(rows[0].ErrorText, null);
  assert.equal(Number(rows[0].RowsWritten), 5);
});

test('load status: only the DATA workspace asked for', async () => {
  const rows = await q(LOAD_STATUS, { ws: 'FMD INTEGRATION DATA (D)' });
  assert.equal(rows.length, 3);
  assert.ok(rows.some((r) => r.SourceSchema === null && r.SourceName === 'LOAN'));
  assert.equal(rows.find((r) => r.SourceName === 'Orderregel').Status, 'Fout');
});

test('entity history: all layers of one landing zone entity, newest first, limited', async () => {
  const all = await q(ENTITY_HISTORY, { lz: 1, limit: 10 });
  assert.deepEqual(all.map((r) => r.EntityLayer), ['Bronze', 'Landingzone']);
  const one = await q(ENTITY_HISTORY, { lz: 2, limit: 1 });
  assert.equal(one.length, 1);
  assert.equal(one[0].ErrorText, 'boom');
});

test('workspaces: D resolves to its DATA and CODE workspace', async () => {
  const data = await resolveDataWorkspace(pool, 'INTEGRATION', 'D');
  assert.equal(data.name, 'FMD INTEGRATION DATA (D)');
  const code = await codeWorkspaceOf(pool, data.name);
  assert.deepEqual(code, { name: 'FMD INTEGRATION CODE (D)', guid: CODE_D });
});

test('workspaces: an environment without a DATA workspace gives a readable error', async () => {
  await assert.rejects(resolveDataWorkspace(pool, 'INTEGRATION', 'A'), /Geen DATA-workspace gevonden voor omgeving A/);
});

test('changes: newest first, limited', async () => {
  const rows = await q(CHANGES, { limit: 1 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ChangedBy, 'b@example.com');
});
