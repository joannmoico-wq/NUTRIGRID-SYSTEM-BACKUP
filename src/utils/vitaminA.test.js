import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatVitaminADose,
  getVitaminAForAge,
  getVitaminADisplay,
  getVitaminADose,
  isVitaminADoseValid,
  isPostpartumVitaminAEligible,
} from './vitaminA.js';

test('selects Vitamin A dosage from completed age in months', () => {
  assert.equal(getVitaminAForAge('2025-01-15', '2025-07-14'), '');
  assert.equal(getVitaminAForAge('2025-01-15', '2025-07-15'), '6–11 months old (100,000 IU)');
  assert.equal(getVitaminAForAge('2025-01-15', '2025-12-14'), '6–11 months old (100,000 IU)');
  assert.equal(getVitaminAForAge('2025-01-15', '2025-12-15'), '6–11 months old (100,000 IU)');
  assert.equal(getVitaminAForAge('2025-01-15', '2026-01-15'), '12–59 months old (200,000 IU)');
  assert.equal(getVitaminAForAge('2025-01-15', '2030-01-14'), '12–59 months old (200,000 IU)');
  assert.equal(getVitaminAForAge('2025-01-15', '2030-01-15'), '');
});

test('returns no dosage for invalid or reversed dates', () => {
  assert.equal(getVitaminAForAge('', '2025-01-15'), '');
  assert.equal(getVitaminAForAge('2025-01-15', '2025-01-14'), '');
});

test('displays age-appropriate Vitamin A eligibility and dose', () => {
  assert.equal(getVitaminADisplay('2025-01-15', '2025-07-14'), 'Not eligible (under 6 months)');
  assert.equal(getVitaminADisplay('2025-01-15', '2025-07-15'), '6–11 months old — 100,000 IU');
  assert.equal(getVitaminADisplay('2025-01-15', '2025-12-15'), '6–11 months old — 100,000 IU');
  assert.equal(getVitaminADisplay('2025-01-15', '2026-01-15'), '12–59 months old — 200,000 IU');
  assert.equal(getVitaminADisplay('2025-01-15', '2030-01-14'), '12–59 months old — 200,000 IU');
  assert.equal(getVitaminADisplay('2025-01-15', '2030-01-15'), 'Not eligible (over 59 months)');
  assert.equal(getVitaminADisplay('', '2025-01-15'), '');
});

test('maps selected Vitamin A groups to their dose in IU', () => {
  assert.equal(getVitaminADose('6–11 months old (100,000 IU)'), '100000');
  assert.equal(getVitaminADose('12–59 months old (200,000 IU)'), '200000');
  assert.equal(getVitaminADose(''), '');
});

test('formats doses with fixed IU and rejects values above 200,000', () => {
  assert.equal(formatVitaminADose('100000'), '100,000 IU');
  assert.equal(formatVitaminADose('200000'), '200,000 IU');
  assert.equal(formatVitaminADose('2000000'), '—');
  assert.equal(formatVitaminADose('199999'), '—');
  assert.equal(isVitaminADoseValid('200000'), true);
  assert.equal(isVitaminADoseValid('2000000'), false);
  assert.equal(isVitaminADoseValid('20000'), true);
  assert.equal(isVitaminADoseValid('199999'), false);
});

test('allows postpartum Vitamin A only during the first 30 days after delivery', () => {
  assert.equal(isPostpartumVitaminAEligible('2025-01-01', '2025-01-01'), true);
  assert.equal(isPostpartumVitaminAEligible('2025-01-01', '2025-01-31'), true);
  assert.equal(isPostpartumVitaminAEligible('2025-01-01', '2025-02-01'), false);
  assert.equal(isPostpartumVitaminAEligible('2025-01-02', '2025-01-01'), false);
});
