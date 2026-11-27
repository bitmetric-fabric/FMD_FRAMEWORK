import assert from 'node:assert/strict';
import { test } from 'node:test';
import { statusRow } from '../monitoring/fixtures.ts';
import { environmentFromHash, pickEnvironment, routeAfterEnvironmentChange, sourceTree } from './route.ts';

test('environmentFromHash', () => {
  assert.equal(environmentFromHash('#env=P'), 'P');
  assert.equal(environmentFromHash('#env=PROD'), null);
  assert.equal(environmentFromHash(''), null);
});

test('pickEnvironment falls back to the first existing environment', () => {
  const available = { environments: ['D', 'T', 'P'], developer: ['DEV_MITCHELL'] };
  assert.equal(pickEnvironment('P', available), 'P');
  assert.equal(pickEnvironment('DEV_MITCHELL', available), 'DEV_MITCHELL');
  assert.equal(pickEnvironment('A', available), 'D');
  assert.equal(pickEnvironment(null, { environments: [], developer: [] }), 'D');
});

test('routeAfterEnvironmentChange drops the open table or run', () => {
  assert.deepEqual(routeAfterEnvironmentChange({ screen: 'tables', table: 4 }), { screen: 'tables' });
  assert.deepEqual(routeAfterEnvironmentChange({ screen: 'runs', run: 'x' }), { screen: 'runs' });
});

test('sourceTree counts all tables per source, filters on search, drops sources without a match', () => {
  const rows = [
    statusRow({ DataSourceName: 'ERP', SourceName: 'Klant' }),
    statusRow({ DataSourceName: 'ERP', SourceName: 'Order', Status: 'Fout' }),
    statusRow({ DataSourceName: 'AFAS', SourceSchema: null, SourceName: 'Medewerkers' }),
  ];
  assert.deepEqual(sourceTree(rows, '').map((n) => [n.source, n.total, n.errors]), [['AFAS', 1, 0], ['ERP', 2, 1]]);
  const hit = sourceTree(rows, 'klant');
  assert.deepEqual(hit.map((n) => [n.source, n.total, n.tables.map((t) => t.SourceName)]), [['ERP', 2, ['Klant']]]);
});
