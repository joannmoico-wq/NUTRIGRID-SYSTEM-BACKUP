function recordDate(record) {
  const value = record.created_at
    || record.visit_date
    || record.date_of_registration
    || record.dow
    || record.updated_at
    || record.month;
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseCalendarDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value ?? '').trim();
  const isoDate = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoDate) {
    return new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]));
  }
  const usDate = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (usDate) {
    return new Date(Number(usDate[3]), Number(usDate[1]) - 1, Number(usDate[2]));
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function countUniqueRecordsByMonth(records, year, getDate, getIdentity) {
  const monthSets = Array.from({ length: 12 }, () => new Set());
  records.forEach((record, index) => {
    const date = parseCalendarDate(getDate(record));
    if (!date || date.getFullYear() !== Number(year)) return;
    const identity = getIdentity(record, index);
    monthSets[date.getMonth()].add(String(identity ?? index));
  });
  return monthSets.map((monthRecords) => monthRecords.size);
}

export function calculateMonthlyTrend(records, now = new Date()) {
  const currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const currentEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const previousEnd = new Date(previousStart);
  previousEnd.setDate(Math.min(now.getDate(), previousLastDay) + 1);
  let currentCount = 0;
  let previousCount = 0;

  records.forEach((record) => {
    const date = recordDate(record);
    if (!date) return;
    if (date >= currentStart && date < currentEnd) currentCount += 1;
    else if (date >= previousStart && date < previousEnd) previousCount += 1;
  });

  const percent = previousCount
    ? Math.round(((currentCount - previousCount) / previousCount) * 100)
    : currentCount > 0 ? 100 : 0;

  return {
    percent,
    isPositive: percent >= 0,
    label: `${percent > 0 ? '+' : ''}${percent}%`,
    currentCount,
    previousCount,
    description: `Compared with the same period last month: ${currentCount} record${currentCount === 1 ? '' : 's'} this month versus ${previousCount} last month.`,
  };
}
