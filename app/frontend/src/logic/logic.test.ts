// npm test. The golden file is written by scripts/registration_golden.py from the notebook logic: every scenario
// must give the same payload, the same problems (same order, same words), the same record text and the same statuses.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  bulkSet, buildPayload, buildState, entityKey, entitiesToRegister, exportTables, fingerprint, joinColumns, newEntity, splitColumn,
  tableKey, tableStatus,
} from './state.ts';
import type { DiscoveredBySource, Entity, Mode, Rule, State } from './types.ts';
import { validateRule, validateState } from './validate.ts';

type Op =
  | { op: 'set'; key: string[]; field: string; value: string | number }
  | { op: 'select'; key: string[] }
  | { op: 'source'; alias: string; field: string; value: string | number }
  | { op: 'new'; alias: string; schema: string; name: string }
  | { op: 'mode'; key: string[]; layer: 'Bronze' | 'Silver'; mode: Mode; rules: Rule[] };

const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));

const discovered: DiscoveredBySource = {};
for (const d of golden.discovered) {
  (discovered[d.alias] ??= {})[tableKey(d.schema, d.name)] = { ObjectType: d.ObjectType, Columns: d.Columns, PrimaryKeys: d.PrimaryKeys, DiscoveredAt: null };
}

function load(): { state: State; original: State } {
  const state = buildState('INTEGRATION', 'D', golden.data, golden.connections);
  return { state, original: structuredClone(state) };
}

const find = (state: State, [a, s, n]: string[]): Entity => state.entities.find((e) => entityKey(e) === entityKey({ Source: a, SourceSchema: s, SourceName: n }))!;

function apply(state: State, ops: Op[]): void {
  for (const o of ops) {
    if (o.op === 'set') (find(state, o.key) as Record<string, unknown>)[o.field] = o.value;
    else if (o.op === 'select') find(state, o.key).Selected = true;
    else if (o.op === 'source') (state.sources.find((s) => s.Source === o.alias) as Record<string, unknown>)[o.field] = o.value;
    else if (o.op === 'new') {
      const source = state.sources.find((s) => s.Source === o.alias)!;
      state.entities.push(newEntity(source, o.schema, o.name, discovered[o.alias]?.[tableKey(o.schema, o.name)]));
    } else {
      const e = find(state, o.key);
      e[`${o.layer}Mode`] = o.mode;
      e[`${o.layer}Rules`] = o.rules;
    }
  }
}

for (const scenario of golden.scenarios) {
  test(`same as the notebook: ${scenario.name}`, () => {
    const { state, original } = load();
    apply(state, scenario.ops);
    const [sources, entities] = buildPayload(state, original);
    assert.deepStrictEqual({ sources, entities }, scenario.payload);
    assert.deepStrictEqual(validateState(state, original, discovered), scenario.problems);
    assert.equal(exportTables(sources, entities), scenario.exported);
    const statuses = Object.fromEntries(state.entities.map((e) => [entityKey(e).replaceAll('\u0000', '|'), tableStatus(e, original)]));
    assert.deepStrictEqual(statuses, scenario.statuses);
  });
}

test('the loaded state registers nothing', () => {
  const { state, original } = load();
  assert.equal(entitiesToRegister(state, original).length, 0);
});

test('the fingerprint follows exactly what would be sent', () => {
  const { state, original } = load();
  const before = fingerprint(state, original);
  find(state, ['AW', 'SalesLT', 'Product']).LoadGroup = 'snel';
  const edited = fingerprint(state, original);
  assert.notEqual(edited, before);
  find(state, ['AW', 'SalesLT', 'Product']).LoadGroup = ''; // back to the loaded value
  assert.equal(fingerprint(state, original), before);
  find(state, ['AW', 'SalesLT', 'Product']).LoadGroup = 'snel';
  state.environment = 'T'; // another environment is another registration
  assert.notEqual(fingerprint(state, original), edited);
});

test('a bulk change previews without writing and applies on request', () => {
  const { state } = load();
  const keys = state.entities.map(entityKey);
  assert.equal(bulkSet(state, keys, 'IsActive', 0).length, state.entities.length);
  assert.ok(state.entities.every((e) => e.IsActive === 1), 'preview wrote something');
  bulkSet(state, keys, 'IsActive', 0, true);
  assert.ok(state.entities.every((e) => e.IsActive === 0));
  assert.equal(bulkSet(state, keys, 'IsActive', 0, true).length, 0, 'second apply has nothing left to change');
  assert.throws(() => bulkSet(state, keys, 'PrimaryKeys' as never, 'x'));
});

test('a picked-column list keeps the casts that were there', () => {
  assert.deepEqual(splitColumn('TIJD::VARCHAR'), ['TIJD', 'VARCHAR']);
  assert.deepEqual(splitColumn(' A '), ['A', null]);
  assert.equal(joinColumns(['A', 'TIJD'], 'TIJD::VARCHAR,B'), 'A,TIJD::VARCHAR');
});

test('rule checks', () => {
  assert.deepEqual(validateRule({ function: '', columns: 'a' }), [['error', 'function is missing']]);
  assert.deepEqual(validateRule({ function: 'normalize_text', columns: 'a', parameters: { case: 'lower' } }), []);
  assert.deepEqual(validateRule({ function: 'exclude_rows', columns: 'a', parameters: { values: [] } }), [['error', 'exclude_rows.values must be a non-empty list of text']]);
});
