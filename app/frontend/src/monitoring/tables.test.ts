import assert from 'node:assert/strict';
import { test } from 'node:test';
import { statusRow as row } from './fixtures.ts';
import { filterTables, layerStates } from './tables.ts';

const YESTERDAY = (h: number) => `2026-11-23T0${h}:00:00.000Z`;
const TODAY = (h: number) => `2026-11-24T0${h}:00:00.000Z`;

test('layerStates: error after a successful landing marks bronze', () => {
  assert.deepEqual(
    layerStates(row({ Status: 'Fout', LandingzoneLastEnd: TODAY(6), BronzeLastEnd: YESTERDAY(6), LastErrorAt: '2026-11-24T06:08:00.000Z' })),
    { L: 'ok', B: 'fout', S: 'leeg' },
  );
});

test('layerStates: landing and bronze done this round, silver behind: silver failed', () => {
  assert.deepEqual(
    layerStates(row({ Status: 'Fout', LandingzoneLastEnd: TODAY(5), BronzeLastEnd: TODAY(6), SilverLastEnd: YESTERDAY(7), LastErrorAt: TODAY(7) })),
    { L: 'ok', B: 'ok', S: 'fout' },
  );
});

test('layerStates: nothing done this round: landing failed', () => {
  assert.deepEqual(
    layerStates(row({ Status: 'Fout', LandingzoneLastEnd: YESTERDAY(5), BronzeLastEnd: YESTERDAY(6), SilverLastEnd: YESTERDAY(7), LastErrorAt: TODAY(5) })),
    { L: 'fout', B: 'ok', S: 'ok' },
  );
});

test('layerStates: never loaded', () => {
  assert.deepEqual(layerStates(row({ Status: 'Nooit geladen' })), { L: 'leeg', B: 'leeg', S: 'leeg' });
});

test('layerStates: all fine', () => {
  assert.deepEqual(
    layerStates(row({ Status: 'OK', LandingzoneLastEnd: TODAY(5), BronzeLastEnd: TODAY(6), SilverLastEnd: TODAY(7) })),
    { L: 'ok', B: 'ok', S: 'ok' },
  );
});

const rows = [
  row({ DataSourceName: 'ERP', SourceSchema: 'dbo', SourceName: 'Orderregel', Status: 'Fout' }),
  row({ DataSourceName: 'AFAS', SourceSchema: null, SourceName: 'Medewerkers', Status: 'Fout' }),
  row({ DataSourceName: 'ERP', SourceSchema: 'dbo', SourceName: 'Klant' }),
  row({ DataSourceName: 'DWH', SourceSchema: 'SALES', SourceName: 'FACTUUR', Status: 'Wachtrij' }),
];

test('filterTables: search ignores case and matches the source', () => {
  assert.deepEqual(filterTables(rows, { search: 'erp', source: null, status: null }).map((r) => r.SourceName), ['Klant', 'Orderregel']);
});

test('filterTables: search matches schema.name, and source and status filter', () => {
  assert.deepEqual(filterTables(rows, { search: 'sales.fac', source: null, status: null }).map((r) => r.SourceName), ['FACTUUR']);
  assert.deepEqual(filterTables(rows, { search: '', source: null, status: 'Fout' }).map((r) => r.SourceName), ['Medewerkers', 'Orderregel']);
  assert.deepEqual(filterTables(rows, { search: '', source: 'ERP', status: 'Fout' }).map((r) => r.SourceName), ['Orderregel']);
});
