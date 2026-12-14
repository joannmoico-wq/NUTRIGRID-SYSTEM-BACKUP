function emptyCounts() {
  return {
    m1M: 0,
    m1F: 0,
    m2M: 0,
    m2F: 0,
    m3M: 0,
    m3F: 0,
  };
}

export function getDeliveryCountsByQuarter(records = [], reportYear) {
  const countsByQuarter = new Map();

  (Array.isArray(records) ? records : []).forEach((record) => {
    const raw = record?._raw || record || {};
    const dateDelivered = raw.date_delivered || raw.dateDelivered || record?.dateDelivered;
    const match = String(dateDelivered || '').trim().match(/^(\d{4})[-/](\d{1,2})/);
    if (!match || Number(match[1]) !== Number(reportYear)) return;

    const month = Number(match[2]);
    if (month < 1 || month > 12) return;

    const quarter = Math.ceil(month / 3);
    const monthKey = `m${((month - 1) % 3) + 1}M`;
    const quarterCounts = countsByQuarter.get(quarter) || emptyCounts();
    quarterCounts[monthKey] += 1;
    countsByQuarter.set(quarter, quarterCounts);
  });

  return countsByQuarter;
}
