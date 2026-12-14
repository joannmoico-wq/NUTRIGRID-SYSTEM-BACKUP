export function getMonthKey(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';

  const yearMonth = text.match(/^(\d{4})[-/](\d{1,2})(?:$|[-/T\s])/);
  if (yearMonth) {
    const month = Number(yearMonth[2]);
    return month >= 1 && month <= 12
      ? `${yearMonth[1]}-${String(month).padStart(2, '0')}`
      : '';
  }

  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function filterRecordsByMonth(records, month, getDate) {
  if (!month || typeof getDate !== 'function') return records;
  return records.filter((record) => getMonthKey(getDate(record)) === month);
}
