import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectImportedRecordCategory,
  getMissingRequiredImportDates,
  normalizeImportedRecordHeaders,
} from './recordExcel.js';
import { findRecordDuplicate } from './recordDuplicates.js';

test('normalizes resident Excel identity headers to duplicate-check fields', () => {
  assert.deepEqual(normalizeImportedRecordHeaders([{
    'HOUSEHOLD HEAD': 'Maria Santos',
    LastVisit: '12/11/2026',
    PUROK: '5',
  }], 'residents'), [{
    household_head: 'Maria Santos',
    visit_date: '2026-12-11',
    purok: 'Purok 5',
  }]);
});

test('normalizes exported dates and flags missing required dates', () => {
  const rows = normalizeImportedRecordHeaders([{
    'Date of Visit': '—',
    Purok: 'Purok 2',
  }, {
    'Date of Visit': '12/20/2026',
    Purok: 'Purok 2',
  }], 'infantfeeding');

  assert.deepEqual(rows.map((row) => row.visit_date), ['', '2026-12-20']);
  assert.deepEqual(getMissingRequiredImportDates(rows, 'infantfeeding'), [
    { rowNumber: 2, label: 'Date of Visit' },
  ]);
});

test('requires dates for every imported record category', () => {
  const cases = [
    { category: 'residents', row: { 'Last Visit': '—' }, label: 'Last Visit' },
    { category: 'environmental', row: { 'Date of Visit': '—' }, label: 'Date of Visit' },
    { category: 'infantfeeding', row: { 'Date of Visit': '—' }, label: 'Date of Visit' },
    {
      category: 'pregnantwoman',
      row: { 'Date Reg': '2026-12-01', Birthday: '1998-05-04', LMP: '—', EDD: '2027-08-01' },
      label: 'LMP',
    },
    {
      category: 'lactatingwoman',
      row: { 'Date Reg': '2026-12-01', Birthday: '1998-05-04', 'Date Delivered': '—' },
      label: 'Date Delivered',
    },
    {
      category: 'monthlynatal',
      row: { 'Mother Birthday': '1988-03-02', DOB: '—', DOW: '2026-12-01' },
      label: 'DOB',
    },
  ];

  cases.forEach(({ category, row, label }) => {
    const [normalizedRow] = normalizeImportedRecordHeaders([row], category);
    assert.ok(
      getMissingRequiredImportDates([normalizedRow], category).some((missing) =>
        missing.label === label
      ),
      `${category} should report a missing ${label}`
    );
  });
});

test('identifies a Residents workbook by its exported category headers', () => {
  assert.equal(detectImportedRecordCategory([{
    'Household Head': 'Maria Santos',
    'Total Members': 4,
    'Last Visit': '12/11/2026',
  }]), 'residents');
});

test('does not classify a lactating-woman workbook as Residents', () => {
  assert.equal(detectImportedRecordCategory([{
    'Date Delivered': '12/11/2026',
    'Postpartum Vitamin A Status': 'Given',
    'Family Serial Number': '123',
  }]), 'lactatingwoman');
});

test('normalizes BHW environmental export columns and identifies the category', () => {
  const rows = [{
    Purok: 'Purok 2',
    'Date of Visit': '2026-12-01',
    'Total HH': 12,
    'Total Families': 15,
    Male: 20,
    Female: 22,
    'Total Population': 42,
    Occupation: 8,
    WS: '✓',
    OP: '',
    Communal: '',
    'NO SANITARY TOILET': '',
    I: '✓',
    II: '',
    III: '',
    'Without potable water': '',
    Owned: '',
    Connect: '✓',
    'Veg. garden': '✓',
    'HH w/ smoker': '',
    Collected: '✓',
    'Compost Pit': '',
    Burned: '',
    'Sari-sari salt': '',
    'Grocery salt': '✓',
    Bakery: '',
  }];

  assert.equal(detectImportedRecordCategory(rows), 'environmental');
  assert.deepEqual(normalizeImportedRecordHeaders(rows, 'environmental'), [{
    purok: 'Purok 2',
    visit_date: '2026-12-01',
    total_hh: 12,
    total_families: 15,
    male_count: 20,
    female_count: 22,
    total_population: 42,
    hh_with_occupation: 8,
    toilet_sanitary: true,
    toilet_not_sanitary: false,
    toilet_communal: false,
    toilet_none: false,
    water_level_i: true,
    water_level_ii: false,
    water_level_iii: false,
    without_potable_water: false,
    electricity_owned: false,
    electricity_connected: true,
    has_veg_garden: true,
    household_smoker: false,
    garbage_collect: true,
    compost_pit: false,
    garbage_others: false,
    selling_iodized_sari: false,
    selling_iodized_grocery: true,
    establishments_bakery: false,
    water_source: 'Level I',
  }]);
});

test('recognizes an environmental BHW export as an existing record despite unexported fields', () => {
  const row = normalizeImportedRecordHeaders([{
    Purok: 'Purok 2',
    'Date of Visit': '2026-12-01',
    'Total HH': 12,
    'Total Families': 15,
    Male: 20,
    Female: 22,
    'Total Population': 42,
    Occupation: 8,
    WS: '✓',
    OP: '',
    Communal: '',
    'NO SANITARY TOILET': '',
    I: '✓',
    II: '',
    III: '',
    'Without potable water': '',
    Owned: '',
    Connect: '✓',
    'Veg. garden': '✓',
    'HH w/ smoker': '',
    Collected: '✓',
    'Compost Pit': '',
    Burned: '',
    'Sari-sari salt': '',
    'Grocery salt': '✓',
    Bakery: '',
  }], 'environmental')[0];
  const existing = {
    ...row,
    id: 'existing',
    category: 'environmental',
    toilet_type: 'Water-sealed',
    child_re: true,
    visit_date: '2026-12-01',
  };

  assert.deepEqual(
    findRecordDuplicate('environmental', row, [existing], { includeEnvironmental: true }),
    { type: 'same-purok', record: existing }
  );
});

test('does not classify incomplete environmental imports as duplicates', () => {
  const existing = {
    id: 'existing',
    purok: 'Purok 2',
    total_hh: 12,
    total_families: 15,
    male_count: 20,
    female_count: 22,
  };

  assert.equal(findRecordDuplicate('environmental', {
    purok: 'Purok 2',
    total_hh: 12,
  }, [existing], { includeEnvironmental: true }), null);
});

test('matches infant-feeding exports using the Date of Visit column', () => {
  const [row] = normalizeImportedRecordHeaders([{
    Purok: 'Purok 2',
    'Date of Visit': '2026-12-01',
    Nanay: 'Maria Santos',
    Bata: 'Juan Santos',
    '1 Linggo': 'Exclusive breastfeeding',
  }], 'infantfeeding');
  const existing = {
    ...row,
    id: 'existing',
    created_at: '2026-12-01T10:00:00Z',
  };

  assert.deepEqual(findRecordDuplicate('infantfeeding', row, [existing]), {
    type: 'same-purok',
    record: existing,
  });
});
