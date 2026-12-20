import assert from 'node:assert/strict';
import test from 'node:test';
import { hasUserEnteredFormData } from './formDataPresence.js';

test('treats empty form defaults as no entered data', () => {
  assert.equal(hasUserEnteredFormData({
    visit_date: '2026-12-20',
    visited_by: 'BHW User',
    notes: '',
    selected: false,
  }, {
    ignoredFields: ['visited_by'],
    defaultValues: { visit_date: '2026-12-20' },
  }), false);
});

test('detects changed defaults, entered values, and selected checkboxes', () => {
  assert.equal(hasUserEnteredFormData({
    visit_date: '2026-12-19',
    notes: '',
  }, {
    defaultValues: { visit_date: '2026-12-20' },
  }), true);
  assert.equal(hasUserEnteredFormData({ notes: 'Follow up' }), true);
  assert.equal(hasUserEnteredFormData({ has_garden: true }), true);
});

test('treats existing records as data even before editing', () => {
  assert.equal(hasUserEnteredFormData({}, { existingRecord: true }), true);
});
