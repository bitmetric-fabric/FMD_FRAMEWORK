// Runs the fixed queries of the Functions against a local copy of the configdb (test/localdb.ts, test/seed.sql).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import sql from 'mssql';
import { CHANGES, DATA_WORKSPACES, ENTITY_HISTORY, LOAD_STATUS, RUN_ENTITIES, RUNS_FOR_WORKSPACE, TABLE_RUN_BARS } from '../src/queries.ts';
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
  const byGuid = (prefix: string) => runs.find((r) => String(r.RunGuid).toUpperCase().startsWith(prefix));
  assert.deepEqual(runs.map((r) => String(r.RunGuid).slice(0, 8).toUpperCase()), ['CCCCCCCC', '99999999', 'BBBBBBBB', 'FFFFFFFF', 'AAAAAAAA', '88888888']);
  assert.equal(byGuid('CCCCCCCC').Status, 'Running');
  assert.equal(byGuid('CCCCCCCC').EndTime, null);
  assert.equal(byGuid('CCCCCCCC').DurationSeconds, null);
  assert.equal(byGuid('BBBBBBBB').Status, 'Failed');
  assert.equal(byGuid('BBBBBBBB').Entities, 2);
  assert.equal(byGuid('BBBBBBBB').FailedEntities, 1);
  assert.equal(Number(byGuid('AAAAAAAA').DurationSeconds), 1800);
});

test('runs: a run that logged its failure early and ended later is failed, with the full duration', async () => {
  const runs = await q(RUNS_FOR_WORKSPACE, { code: CODE_D, days: 30 });
  const f = runs.find((r) => String(r.RunGuid).toUpperCase().startsWith('FFFFFFFF'));
  assert.equal(f.Status, 'Failed');
  assert.equal(Number(f.DurationSeconds), 3900);
});

test('runs: a run without an end for more than a day is not shown as running', async () => {
  const runs = await q(RUNS_FOR_WORKSPACE, { code: CODE_D, days: 30 });
  const stale = runs.find((r) => String(r.RunGuid).toUpperCase().startsWith('88888888'));
  assert.equal(stale.Status, 'Unknown');
  assert.equal(stale.DurationSeconds, null);
});

test('run entities: a copy failure shows the message of the activity error, not the JSON', async () => {
  const rows = await q(RUN_ENTITIES, { run: 'FFFFFFFF-0000-0000-0000-000000000000' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ErrorText, 'Login failed for user');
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
  // Run F (2 days ago, failed copy) is newer than run A (3 days ago, landing zone then Bronze).
  assert.deepEqual(all.map((r) => r.EntityLayer), ['Landingzone', 'Bronze', 'Landingzone']);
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

test('data workspaces: only those with an active landing zone', async () => {
  const names = (await q(DATA_WORKSPACES, {})).map((r) => r.Name).sort();
  assert.deepEqual(names, ['DEV_MITCHELL_FMD_INTEGRATION_DATA', 'FMD INTEGRATION DATA (D)', 'FMD INTEGRATION DATA (T)']);
});

test('table run bars: at most n per table, newest first, only this workspace', async () => {
  const bars = await q(TABLE_RUN_BARS, { ws: 'FMD INTEGRATION DATA (D)', n: 2 });
  const one = bars.filter((b) => Number(b.LandingzoneEntityId) === 1);
  assert.equal(one.length, 2);
  assert.ok(one[0].StartTime > one[1].StartTime);
  assert.ok(bars.every((b) => Number(b.LandingzoneEntityId) !== 4));
  assert.ok(bars.every((b) => 'Status' in b && 'DurationSeconds' in b));
});

test('table run bars: a step without an end older than a day is Unknown, a recent one Running', async () => {
  const bars = (await q(TABLE_RUN_BARS, { ws: 'FMD INTEGRATION DATA (D)', n: 10 })).filter((b) => Number(b.LandingzoneEntityId) === 3);
  assert.deepEqual(bars.map((b) => b.Status), ['Running', 'Unknown']);
});
