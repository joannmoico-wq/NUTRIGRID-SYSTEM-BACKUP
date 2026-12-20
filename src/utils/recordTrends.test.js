import assert from 'node:assert/strict';
import test from 'node:test';
import { countUniqueRecordsByMonth } from './recordTrends.js';

test('monthly trend counts records only in their event months', () => {
  const counts = countUniqueRecordsByMonth([
    { id: 'october', date: '2026-10-12' },
    { id: 'november', date: '2026-11-08' },
    { id: 'december', date: '2026-12-03' },
  ], 2026, (record) => record.date, (record) => record.id);

  assert.deepEqual(counts, [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1]);
});

test('monthly trend deduplicates identities and ignores records outside the selected year', () => {
  const counts = countUniqueRecordsByMonth([
    { id: 'same-person', date: '12/03/2026' },
    { id: 'same-person', date: '2026-12-20' },
    { id: 'previous-year', date: '2025-12-20' },
  ], 2026, (record) => record.date, (record) => record.id);

  assert.deepEqual(counts, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
});
