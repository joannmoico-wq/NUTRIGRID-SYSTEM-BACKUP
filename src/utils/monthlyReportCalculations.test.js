import test from 'node:test';
import assert from 'node:assert/strict';
import { getDeliveryCountsByQuarter } from './monthlyReportCalculations.js';

test('counts Lactating Woman deliveries by date_delivered month and report quarter', () => {
  const counts = getDeliveryCountsByQuarter([
    { date_delivered: '2026-01-15', date_of_registration: '2025-12-01' },
    { _raw: { date_delivered: '2026-03-20T08:00:00Z' } },
    { dateDelivered: '2026-04-04' },
    { date_delivered: '2026-12-31' },
  ], 2026);

  assert.deepEqual(counts.get(1), {
    m1M: 1,
    m1F: 0,
    m2M: 0,
    m2F: 0,
    m3M: 1,
    m3F: 0,
  });
  assert.deepEqual(counts.get(2), {
    m1M: 1,
    m1F: 0,
    m2M: 0,
    m2F: 0,
    m3M: 0,
    m3F: 0,
  });
  assert.equal(counts.get(4).m3M, 1);
});

test('ignores deliveries without a valid date in the selected report year', () => {
  const counts = getDeliveryCountsByQuarter([
    { date_delivered: '2025-11-01' },
    { date_delivered: '2026-13-01' },
    { date_delivered: '' , date_of_registration: '2026-03-01' },
  ], 2026);

  assert.equal(counts.size, 0);
});
