import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getComplementaryFeedingCountsByQuarter,
  getDeliveryCountsByQuarter,
  getIycfBreastfeedingCountsByQuarter,
} from './monthlyReportCalculations.js';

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

test('counts 6–8 month mixed and non-breastfeeding infants by visit date', () => {
  const counts = getComplementaryFeedingCountsByQuarter([
    {
      child_name: 'Ana Baby',
      purok: 'Purok 1',
      visit_date: '2026-01-15',
      feeding_6_month: 'M',
      feeding_7_month: 'N',
    },
    {
      _raw: {
        child_name: 'Ben Baby',
        purok: 'Purok 2',
        visit_date: '2026-03-20',
        feeding_8_month: 'N',
      },
    },
    { child_name: 'Unknown', visit_date: '2026-04-04', feeding_6_month: 'M' },
    { child_name: 'Old Baby', visit_date: '2025-12-31', feeding_8_month: 'M' },
  ], 2026, [
    { child_name: 'ana baby', purok: 'Purok 1', sex: 'girls' },
    { _raw: { child_name: 'Ben Baby', purok: 'Purok 2', sex: 'boys' } },
    { child_name: 'Old Baby', purok: 'Purok 3', sex: 'boys' },
  ]);

  assert.deepEqual(counts.get(1), {
    continued: { m1M: 0, m1F: 0, m2M: 0, m2F: 0, m3M: 0, m3F: 0 },
    notBreastfeeding: { m1M: 0, m1F: 1, m2M: 0, m2F: 0, m3M: 1, m3F: 0 },
  });
  assert.equal(counts.has(2), false);
});

test('uses the latest recorded 6–8 month feeding method and ignores invalid visit dates', () => {
  const counts = getComplementaryFeedingCountsByQuarter([
    {
      child_name: 'Baby A',
      purok: 'Purok 1',
      visit_date: '2026-02-01',
      feeding_6_month: 'M',
      feeding_8_month: 'E',
    },
    {
      child_name: 'Baby B',
      purok: 'Purok 2',
      visit_date: '2026-02-02',
      feeding_6_month: 'N',
      feeding_8_month: 'M',
    },
    { child_name: 'Baby C', visit_date: '2026-13-01', feeding_8_month: 'N' },
    { child_name: 'Baby D', visit_date: '', created_at: '2026-02-03', feeding_8_month: 'N' },
  ], 2026, [
    { child_name: 'Baby A', purok: 'Purok 1', sex: 'boys' },
    { child_name: 'Baby B', purok: 'Purok 2', sex: 'girls' },
    { child_name: 'Baby C', sex: 'boys' },
    { child_name: 'Baby D', sex: 'girls' },
  ]);

  assert.deepEqual(counts.get(1), {
    continued: { m1M: 0, m1F: 0, m2M: 0, m2F: 1, m3M: 0, m3F: 0 },
    notBreastfeeding: { m1M: 0, m1F: 0, m2M: 0, m2F: 0, m3M: 0, m3F: 0 },
  });
});

test('uses Purok to disambiguate baby names and omits unresolved sexes', () => {
  const counts = getComplementaryFeedingCountsByQuarter([
    { child_name: 'Alex', purok: 'Purok 2', visit_date: '2026-01-01', feeding_6_month: 'M' },
    { child_name: 'Taylor', purok: 'Purok 3', visit_date: '2026-01-02', feeding_6_month: 'M' },
    { child_name: 'No Match', purok: 'Purok 1', visit_date: '2026-01-03', feeding_6_month: 'M' },
  ], 2026, [
    { child_name: 'Alex', purok: 'Purok 1', sex: 'boys' },
    { child_name: ' alex ', purok: 'Purok 2', sex: 'girls' },
    { child_name: 'Taylor', purok: 'Purok 3', sex: 'boys' },
    { child_name: 'Taylor', purok: 'Purok 3', sex: 'girls' },
  ]);

  assert.deepEqual(counts.get(1).continued, {
    m1M: 0,
    m1F: 1,
    m2M: 0,
    m2F: 0,
    m3M: 0,
    m3F: 0,
  });
});

test('splits the Breast Feeding IYCF report by sex matched from baby names', () => {
  const counts = getIycfBreastfeedingCountsByQuarter([
    {
      child_name: 'Ana Baby',
      purok: 'Purok 1',
      visit_date: '2026-01-15',
      feeding_3_month: 'E',
    },
    {
      child_name: 'Ben Baby',
      purok: 'Purok 2',
      visit_date: '2026-02-20',
      feeding_3_month: 'M',
    },
    {
      child_name: 'Chris Baby',
      purok: 'Purok 3',
      created_at: '2026-03-20',
      feeding_3_month: 'E',
    },
    {
      child_name: 'Unknown Baby',
      visit_date: '2026-03-20',
      feeding_3_month: 'E',
    },
  ], 2026, [
    { child_name: 'Ana Baby', purok: 'Purok 1', sex: 'girls' },
    { child_name: 'Ben Baby', purok: 'Purok 2', sex: 'boys' },
    { child_name: 'Chris Baby', purok: 'Purok 3', sex: 'boys' },
  ]);

  assert.deepEqual(counts.get(1), {
    m1M: 0,
    m1F: 1,
    m2M: 1,
    m2F: 0,
    m3M: 1,
    m3F: 0,
  });
});
