import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settled } from './load.ts';

test('settled: a failing call gives the fallback and the error text, a good call its value', async () => {
  assert.deepEqual(await settled(Promise.reject(new Error('Geen CODE-workspace gevonden')), []), { value: [], error: 'Geen CODE-workspace gevonden' });
  assert.deepEqual(await settled(Promise.resolve([1, 2]), []), { value: [1, 2], error: null });
});
