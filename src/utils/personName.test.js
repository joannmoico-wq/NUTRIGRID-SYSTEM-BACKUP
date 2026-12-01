import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePersonName } from './personName.js';

test('person names exclude numbers and unsupported characters while preserving name punctuation', () => {
  assert.equal(sanitizePersonName("Joann2 O’Neil-Santos!"), "Joann O’Neil-Santos");
  assert.equal(sanitizePersonName('Élodie 3'), 'Élodie ');
});
