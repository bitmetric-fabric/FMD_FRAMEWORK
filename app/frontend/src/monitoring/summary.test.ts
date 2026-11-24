import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run, statusRow } from './fixtures.ts';
import { formatDuration, formatRows, loadRuns, recentErrors, runDuration, summarize, tableName } from './summary.ts';

test('summarize on an empty installation', () => {
  assert.deepEqual(summarize([], []), { active: 0, failed: 0, queued: 0, neverLoaded: 0, lastRun: null });
});

test('summarize counts active tables and statuses, and takes the newest run', () => {
  const rows = [
    statusRow({ Status: 'OK' }),
    statusRow({ Status: 'Fout' }),
    statusRow({ Status: 'Wachtrij' }),
    statusRow({ Status: 'Nooit geladen' }),
    statusRow({ Status: 'Uitgeschakeld', IsActive: false }),
  ];
  const newest = run({ RunGuid: 'new', StartTime: '2026-11-24T06:00:00.000Z' });
  const result = summarize(rows, [run({ RunGuid: 'old', StartTime: '2026-11-23T06:00:00.000Z' }), newest]);
  assert.deepEqual(result, { active: 4, failed: 1, queued: 1, neverLoaded: 1, lastRun: newest });
});

test('formatDuration', () => {
  assert.equal(formatDuration(null), 'loopt');
  assert.equal(formatDuration(45), '45 s');
  assert.equal(formatDuration(720), '12 min');
  assert.equal(formatDuration(3900), '1 u 05 min');
});

test('formatRows and tableName', () => {
  assert.equal(formatRows(null), '—');
  assert.equal(formatRows(54343), '54.343');
  assert.equal(tableName(null, 'LOAN'), 'LOAN');
  assert.equal(tableName('dbo', 'Klant'), 'dbo.Klant');
});

test('recentErrors sorts on LastErrorAt, newest first, and limits', () => {
  const rows = [
    statusRow({ SourceName: 'a', Status: 'Fout', LastErrorAt: '2026-11-22T06:00:00.000Z' }),
    statusRow({ SourceName: 'b', Status: 'Fout', LastErrorAt: '2026-11-24T06:00:00.000Z' }),
    statusRow({ SourceName: 'c', Status: 'OK' }),
    statusRow({ SourceName: 'd', Status: 'Fout', LastErrorAt: '2026-11-23T06:00:00.000Z' }),
  ];
  assert.deepEqual(recentErrors(rows, 2).map((r) => r.SourceName), ['b', 'd']);
});

test('runDuration: running shows loopt, a run without an end that is not running shows a dash', () => {
  assert.equal(runDuration(run({ Status: 'Running', DurationSeconds: null })), 'loopt');
  assert.equal(runDuration(run({ Status: 'Unknown', DurationSeconds: null })), '—');
  assert.equal(runDuration(run({ Status: 'Succeeded', DurationSeconds: 720 })), '12 min');
});

test('loadRuns leaves out discovery and maintenance runs', () => {
  const runs = [
    run({ RunGuid: 'load', PipelineName: 'PL_FMD_LOAD_ALL' }),
    run({ RunGuid: 'disc', PipelineName: 'PL_FMD_DISCOVER_SOURCE' }),
    run({ RunGuid: 'maint', PipelineName: 'PL_FMD_MAINTENANCE' }),
    run({ RunGuid: 'bronze', PipelineName: 'PL_FMD_LOAD_BRONZE' }),
  ];
  assert.deepEqual(loadRuns(runs).map((r) => r.RunGuid), ['load', 'bronze']);
});
