import test from 'node:test';
import assert from 'node:assert/strict';
import {
  capitalizePersonNameInitials,
  sanitizePersonName,
} from './personName.js';

test('person names exclude numbers and unsupported characters while preserving name punctuation', () => {
  assert.equal(sanitizePersonName("Joann2 O’Neil-Santos!"), "Joann O’Neil-Santos");
  assert.equal(sanitizePersonName('Élodie 3'), 'Élodie ');
});

test('allows periods when sanitizing a household head name', () => {
  assert.equal(sanitizePersonName('P.Era', { allowPeriod: true }), 'P.Era');
  assert.equal(sanitizePersonName('P.Era'), 'PEra');
});

test('capitalizes the first letter of each person-name word', () => {
  assert.equal(
    capitalizePersonNameInitials("maria o’neil-santos"),
    "Maria O’Neil-Santos"
  );
  assert.equal(capitalizePersonNameInitials('éLODIE van den Berg'), 'ÉLODIE Van Den Berg');
});
