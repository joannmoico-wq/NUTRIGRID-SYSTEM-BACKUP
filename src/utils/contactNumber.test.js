import test from 'node:test';
import assert from 'node:assert/strict';
import {
  digitsOnly,
  isDigitsOnlyContactNumber,
  isValidContactNumber,
} from './contactNumber.js';

test('normalizes contact numbers to digits only', () => {
  assert.equal(digitsOnly('+63 (917) 123-4567'), '639171234567');
  assert.equal(digitsOnly('09!17abc123'), '0917123');
});

test('validates contact numbers without accepting symbols or letters', () => {
  assert.equal(isDigitsOnlyContactNumber('09171234567'), true);
  assert.equal(isDigitsOnlyContactNumber('0917-123-4567'), false);
  assert.equal(isDigitsOnlyContactNumber('-09171234567'), false);
  assert.equal(isDigitsOnlyContactNumber('0917!1234567'), false);
  assert.equal(isValidContactNumber('0917123'), true);
  assert.equal(isValidContactNumber('0917123456789012'), false);
});
