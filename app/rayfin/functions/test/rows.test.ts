import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plain, requireInt } from '../src/rows.ts';

test('plain: BIGINT and DECIMAL text become numbers, dates ISO text, GUIDs lower case, NULL stays NULL', () => {
  const [row] = plain<Record<string, unknown>>([
    { LandingzoneEntityId: '12', DurationSeconds: '1800.000', RowsRead: null, StartTime: new Date('2026-11-24T06:00:00Z'), RunGuid: 'BBBBBBBB-0000-0000-0000-000000000000', SourceName: '42' },
  ]);
  assert.deepEqual(row, {
    LandingzoneEntityId: 12,
    DurationSeconds: 1800,
    RowsRead: null,
    StartTime: '2026-11-24T06:00:00.000Z',
    RunGuid: 'bbbbbbbb-0000-0000-0000-000000000000',
    SourceName: '42',
  });
});

test('requireInt: rejects fractions and out-of-range values', () => {
  assert.equal(requireInt(7, 1, 90, 'Aantal dagen'), 7);
  assert.throws(() => requireInt(0, 1, 90, 'Aantal dagen'), /tussen 1 en 90/);
  assert.throws(() => requireInt(1.5, 1, 90, 'Aantal dagen'), /geheel getal/);
});
