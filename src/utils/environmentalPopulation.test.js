import test from 'node:test';
import assert from 'node:assert/strict';
import { getEnvironmentalTotalPopulation } from './environmentalPopulation.js';

test('calculates total population from male and female counts', () => {
  assert.equal(getEnvironmentalTotalPopulation('12', '15'), 27);
  assert.equal(getEnvironmentalTotalPopulation('12', ''), 12);
});

test('leaves total population blank until a count is entered', () => {
  assert.equal(getEnvironmentalTotalPopulation('', ''), '');
});
