import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasVerifiedPasswordRecoveryLink,
  isPasswordRecoveryUrl,
  isValidPasswordRecoveryCode,
} from './passwordRecovery.js';

test('recognizes the non-consuming password recovery app link', () => {
  const href = 'https://nutrigrid.example/?password_recovery=1';
  assert.equal(isPasswordRecoveryUrl(href), true);
  assert.equal(hasVerifiedPasswordRecoveryLink(href), false);
});

test('recognizes verified Supabase recovery links', () => {
  assert.equal(
    hasVerifiedPasswordRecoveryLink('https://nutrigrid.example/#access_token=secret&type=recovery'),
    true
  );
  assert.equal(
    hasVerifiedPasswordRecoveryLink('https://nutrigrid.example/?password_recovery=1&code=abc'),
    true
  );
});

test('does not classify ordinary URLs as password recovery', () => {
  const href = 'https://nutrigrid.example/sign-in';
  assert.equal(isPasswordRecoveryUrl(href), false);
  assert.equal(hasVerifiedPasswordRecoveryLink(href), false);
});

test('accepts configured six-to-ten-digit recovery codes without truncating them', () => {
  assert.equal(isValidPasswordRecoveryCode('123456'), true);
  assert.equal(isValidPasswordRecoveryCode('12345678'), true);
  assert.equal(isValidPasswordRecoveryCode('1234567890'), true);
  assert.equal(isValidPasswordRecoveryCode('12345'), false);
  assert.equal(isValidPasswordRecoveryCode('12345678901'), false);
  assert.equal(isValidPasswordRecoveryCode('1234a678'), false);
});
