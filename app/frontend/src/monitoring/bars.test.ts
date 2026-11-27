import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RunBar } from '../../../rayfin/functions/src/api-types.ts';
import { barHeights, barsByTable } from './bars.ts';

test('barHeights: a table without runs gives empty slots, never NaN', () => {
  assert.deepEqual(barHeights([], 3), [{ height: 0, kind: 'none' }, { height: 0, kind: 'none' }, { height: 0, kind: 'none' }]);
});

test('barHeights: oldest left, height against the longest, failed and running marked', () => {
  const runs: Pick<RunBar, 'Status' | 'DurationSeconds'>[] = [
    { Status: 'Running', DurationSeconds: null },
    { Status: 'Failed', DurationSeconds: 30 },
    { Status: 'Succeeded', DurationSeconds: 60 },
  ];
  assert.deepEqual(barHeights(runs, 4), [
    { height: 0, kind: 'none' },
    { height: 100, kind: 'ok' },
    { height: 50, kind: 'fail' },
    { height: 100, kind: 'run' },
  ]);
});

test('barHeights: a short run stays visible, an old run without an end is low', () => {
  const runs: Pick<RunBar, 'Status' | 'DurationSeconds'>[] = [
    { Status: 'Unknown', DurationSeconds: null },
    { Status: 'Succeeded', DurationSeconds: 1 },
    { Status: 'Succeeded', DurationSeconds: 100 },
  ];
  assert.deepEqual(barHeights(runs, 3).map((b) => b.height), [100, 15, 15]);
});

test('barsByTable groups on LandingzoneEntityId and keeps the order', () => {
  const bar = (id: number, at: string): RunBar => ({ LandingzoneEntityId: id, StartTime: at, Status: 'Succeeded', DurationSeconds: 10 });
  const grouped = barsByTable([bar(1, 'b'), bar(1, 'a'), bar(2, 'c')]);
  assert.equal(grouped.size, 2);
  assert.deepEqual(grouped.get(1)!.map((b) => b.StartTime), ['b', 'a']);
  assert.equal(grouped.get(2)!.length, 1);
});

test('barHeights: a run without a logged end is grey, not green', () => {
  assert.deepEqual(barHeights([{ Status: 'Unknown', DurationSeconds: null }], 1), [{ height: 15, kind: 'unknown' }]);
});
