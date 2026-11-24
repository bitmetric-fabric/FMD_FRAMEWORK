import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { describeSourceChanges, describeTableChanges, revertSource, revertTable } from './changes.ts';
import { buildState, entitiesToRegister, entityKey, newEntity } from './state.ts';

const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
const load = () => {
  const state = buildState('INTEGRATION', 'D', golden.data, golden.connections);
  return { state, original: structuredClone(state) };
};

test('the review lists each change as old -> new, and undo brings back the loaded state', () => {
  const { state, original } = load();
  const product = state.entities.find((e) => e.SourceName === 'Product')!;
  product.LoadGroup = 'snel';
  product.IsActive = 0;
  product.SilverMode = 'clear';
  const address = newEntity(state.sources[0], 'SalesLT', 'Address');
  address.Selected = true;
  state.entities.push(address);
  state.sources[1].LoadGroup = 'nachtelijk';

  const changes = describeTableChanges(state, original);
  const p = changes.find((c) => c.entity.SourceName === 'Product')!;
  assert.equal(p.kind, 'changed');
  assert.deepEqual(p.fields.map((f) => [f.label, f.before, f.after]), [
    ['Actief', 'aan', 'uit'], ['Laadgroep', '—', 'snel'], ['Silver-regels', 'deduplicate_keys', 'geen'],
  ]);
  const customer = state.entities.find((e) => e.SourceName === 'Customer')!;
  customer.BronzeMode = 'replace';
  customer.BronzeRules = [{ ...customer.BronzeRules[0], parameters: { case: 'lower' } }];
  const c = describeTableChanges(state, original).find((x) => x.entity.SourceName === 'Customer')!;
  assert.deepEqual(c.fields.map((f) => [f.before, f.after]), [['normalize_text', 'normalize_text (kolommen of instellingen gewijzigd)']]);
  revertTable(state, original, entityKey(customer));
  assert.equal(changes.find((c) => c.entity.SourceName === 'Address')!.kind, 'new');
  assert.equal(changes.find((c) => c.entity.SourceName === 'ORDERS')!.kind, 'source', 'a table of a changed source goes along');
  assert.deepEqual(describeSourceChanges(state, original), [{ alias: 'SF', kind: 'changed', fields: [{ field: 'LoadGroup', label: 'Laadgroep', before: 'dagelijks', after: 'nachtelijk' }] }]);

  revertTable(state, original, entityKey(product));
  revertTable(state, original, entityKey(address));
  revertSource(state, original, 'SF');
  assert.equal(entitiesToRegister(state, original).length, 0);
});

test('undoing a new source removes it with its tables', () => {
  const { state, original } = load();
  state.sources.push({ Source: 'NEW', ConnectionName: 'CON_AW_SQL', DataSourceName: 'X', Namespace: 'new', DataSourceType: 'ASQL_01', LoadGroup: '', HistoryDays: null });
  state.entities.push(newEntity(state.sources.at(-1)!, 'dbo', 'T'));
  assert.deepEqual(describeSourceChanges(state, original).map((c) => c.kind), ['new']);
  revertSource(state, original, 'NEW');
  assert.equal(state.sources.length, original.sources.length);
  assert.ok(!state.entities.some((e) => e.Source === 'NEW'));
});
