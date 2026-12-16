import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getEnvironmentalHouseholdCountErrors,
  isTotalHouseholdCountInputAllowed,
} from './environmentalHouseholdCounts.js';

test('allows only blank or one-digit household counts from one to five while typing', () => {
  assert.equal(isTotalHouseholdCountInputAllowed(''), true);
  for (const value of ['1', '2', '3', '4', '5']) {
    assert.equal(isTotalHouseholdCountInputAllowed(value), true);
  }
  for (const value of ['0', '6', '100', '-1', '1.5', '5 ']) {
    assert.equal(isTotalHouseholdCountInputAllowed(value), false);
  }
});

test('validates household, family, and household-indicator count ranges', () => {
  assert.deepEqual(getEnvironmentalHouseholdCountErrors({
    total_hh: '5',
    total_families: '10',
    hh_with_occupation: '5',
  }), {});
  assert.deepEqual(getEnvironmentalHouseholdCountErrors({
    total_hh: '50',
    total_families: '1',
    hh_with_occupation: '51',
  }), {
    total_hh: 'Total HH must be a whole number from 1 to 5.',
    total_families: 'Total Families must be a whole number from Total HH to 10.',
    hh_with_occupation: 'HH with Occupation must be a whole number between 0 and Total HH.',
  });
  assert.deepEqual(getEnvironmentalHouseholdCountErrors({
    total_hh: '',
    total_families: '',
    hh_with_occupation: '',
  }), {});
});

test('requires integer family counts between Total HH and ten', () => {
  assert.deepEqual(getEnvironmentalHouseholdCountErrors({
    total_hh: '0',
    total_families: '0',
    hh_with_occupation: '0',
  }), {
    total_hh: 'Total HH must be a whole number from 1 to 5.',
    total_families: 'Total Families must be a whole number from Total HH to 10.',
  });
  assert.deepEqual(getEnvironmentalHouseholdCountErrors({
    total_hh: '3',
    total_families: '2',
    hh_with_occupation: '0',
  }), {
    total_families: 'Total Families must be a whole number from Total HH to 10.',
  });
  assert.deepEqual(getEnvironmentalHouseholdCountErrors({
    total_hh: '3',
    total_families: '11',
    hh_with_occupation: '4',
  }), {
    total_families: 'Total Families must be a whole number from Total HH to 10.',
    hh_with_occupation: 'HH with Occupation must be a whole number between 0 and Total HH.',
  });
});
