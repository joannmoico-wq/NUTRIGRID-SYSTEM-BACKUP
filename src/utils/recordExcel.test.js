import assert from 'node:assert/strict';
import test from 'node:test';
import { detectImportedRecordCategory, normalizeImportedRecordHeaders } from './recordExcel.js';

test('normalizes resident Excel identity headers to duplicate-check fields', () => {
  assert.deepEqual(normalizeImportedRecordHeaders([{
    'HOUSEHOLD HEAD': 'Maria Santos',
    LastVisit: '12/11/2026',
    PUROK: '5',
  }], 'residents'), [{
    household_head: 'Maria Santos',
    visit_date: '12/11/2026',
    purok: 'Purok 5',
  }]);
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
