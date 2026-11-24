import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isProduction, parseEnvironment } from './environment.ts';

test('parseEnvironment accepts D, T, A, P and DEV_<NAME>, trimmed', () => {
  assert.equal(parseEnvironment(' P '), 'P');
  assert.equal(parseEnvironment('DEV_MITCHELL'), 'DEV_MITCHELL');
  assert.equal(parseEnvironment('dev_x'), null);
  assert.equal(parseEnvironment('PROD'), null);
  assert.equal(parseEnvironment("DEV_a'b"), null);
  assert.equal(parseEnvironment(''), null);
});

test('isProduction is only P', () => {
  assert.equal(isProduction('P'), true);
  assert.equal(isProduction('A'), false);
  assert.equal(isProduction('DEV_P'), false);
});
