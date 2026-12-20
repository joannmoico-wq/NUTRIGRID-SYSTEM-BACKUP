import assert from 'node:assert/strict';
import test from 'node:test';
import { filterRowsByReportFilters } from './adminReportFilters.js';

test('filters report rows by one or more normalized field values', () => {
  const rows = [
    { civilStatus: 'Married', philhealth: 'Y', fourPs: 'N' },
    { civilStatus: 'Single', philhealth: 'N', fourPs: 'Y' },
    { civilStatus: 'married', philhealth: 'Yes', fourPs: 'Yes' },
  ];
  const filters = [
    { key: 'civilStatus' },
    { key: 'philhealth' },
    { key: 'fourPs' },
  ];

  assert.deepEqual(
    filterRowsByReportFilters(rows, filters, { civilStatus: 'MARRIED', philhealth: 'yes' }),
    [rows[0], rows[2]]
  );
  assert.deepEqual(
    filterRowsByReportFilters(rows, filters, { fourPs: 'no' }),
    [rows[0]]
  );
});
