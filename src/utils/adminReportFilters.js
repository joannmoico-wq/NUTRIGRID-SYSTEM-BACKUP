function normalizeFilterValue(value) {
  const normalized = String(value ?? '').trim().toLocaleLowerCase();
  if (['y', 'yes', 'true', '1', 'member'].includes(normalized)) return 'yes';
  if (['n', 'no', 'false', '0', 'non-member', 'non member', 'not a member'].includes(normalized)) {
    return 'no';
  }
  return normalized;
}

export function filterRowsByReportFilters(rows, filters, selectedValues) {
  if (!filters.length) return rows;
  return rows.filter((row) => filters.every((filter) => {
    const selectedValue = selectedValues[filter.key];
    if (!selectedValue) return true;
    const rowValue = filter.getValue ? filter.getValue(row) : row[filter.key];
    return normalizeFilterValue(rowValue) === normalizeFilterValue(selectedValue);
  }));
}
