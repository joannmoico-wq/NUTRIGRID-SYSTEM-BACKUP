import test from 'node:test';
import assert from 'node:assert/strict';
import { filterRecordsByMonth, getMonthKey } from './monthFilter.js';

test('gets month keys from ISO dates and month-only values', () => {
  assert.equal(getMonthKey('2026-03-14T09:30:00Z'), '2026-03');
  assert.equal(getMonthKey('2026/11'), '2026-11');
});

test('gets month keys from display dates and rejects invalid values', () => {
  assert.equal(getMonthKey('December 2026'), '2026-12');
  assert.equal(getMonthKey('not a date'), '');
  assert.equal(getMonthKey('2026-13'), '');
});

test('filters records by the selected month and leaves all records when cleared', () => {
  const records = [
    { visit_date: '2026-11-30' },
    { visit_date: '2026-12-01' },
    { visit_date: '' },
  ];

  assert.deepEqual(
    filterRecordsByMonth(records, '2026-12', (record) => record.visit_date),
    [records[1]]
  );
  assert.equal(filterRecordsByMonth(records, '', (record) => record.visit_date), records);
});
