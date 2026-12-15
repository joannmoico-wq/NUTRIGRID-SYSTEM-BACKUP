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

function emptyComplementaryFeedingCounts() {
  return {
    continued: emptyCounts(),
    notBreastfeeding: emptyCounts(),
  };
}

function normalizeInfantFeedingMethod(value) {
  const method = String(value ?? '').trim().toLowerCase();
  if (method === 'm' || method.startsWith('mixed')) return 'M';
  if (method === 'n' || method.startsWith('not breastfeeding')) return 'N';
  if (method === 'e' || method.startsWith('exclusive')) return 'E';
  return '';
}

function normalizeName(value) {
  return String(value ?? '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function normalizeSex(value) {
  const sex = String(value ?? '').trim().toLocaleLowerCase();
  if (['m', 'male', 'boy', 'boys'].includes(sex)) return 'M';
  if (['f', 'female', 'girl', 'girls'].includes(sex)) return 'F';
  return '';
}

function buildNatalitySexLookup(records) {
  const lookup = new Map();
  (Array.isArray(records) ? records : []).forEach((record) => {
    const raw = record?._raw || record || {};
    const name = normalizeName(raw.child_name || raw.childName || record?.childName);
    const sex = normalizeSex(raw.sex) || normalizeSex(record?.sex);
    if (!name || !sex) return;

    const purok = normalizeName(raw.purok || record?.purok);
    const sexByPurok = lookup.get(name) || new Map();
    const sexes = sexByPurok.get(purok) || new Set();
    sexes.add(sex);
    sexByPurok.set(purok, sexes);
    lookup.set(name, sexByPurok);
  });
  return lookup;
}

function resolveInfantSex(record, lookup) {
  const raw = record?._raw || record || {};
  const directSex = normalizeSex(raw.sex) || normalizeSex(record?.sex);
  if (directSex) return directSex;

  const name = normalizeName(raw.child_name || raw.childName || record?.childName);
  const sexByPurok = lookup.get(name);
  if (!sexByPurok) return '';

  const purok = normalizeName(raw.purok || record?.purok);
  const matchingPurokSexes = purok ? sexByPurok.get(purok) : null;
  const candidateSexes = matchingPurokSexes || new Set(
    [...sexByPurok.values()].flatMap((sexes) => [...sexes])
  );
  return candidateSexes.size === 1 ? [...candidateSexes][0] : '';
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

export function getComplementaryFeedingCountsByQuarter(records = [], reportYear, natalityRecords = []) {
  const countsByQuarter = new Map();
  const natalitySexLookup = buildNatalitySexLookup(natalityRecords);

  (Array.isArray(records) ? records : []).forEach((record) => {
    const raw = record?._raw || record || {};
    const visitDate = raw.visit_date || raw.visitDate || record?.visitDate;
    const match = String(visitDate || '').trim().match(/^(\d{4})[-/](\d{1,2})/);
    if (!match || Number(match[1]) !== Number(reportYear)) return;

    const month = Number(match[2]);
    if (month < 1 || month > 12) return;

    const latestMethod = [8, 7, 6]
      .map((age) => normalizeInfantFeedingMethod(raw[`feeding_${age}_month`]))
      .find(Boolean);
    const indicator = latestMethod === 'M'
      ? 'continued'
      : latestMethod === 'N'
        ? 'notBreastfeeding'
        : '';
    if (!indicator) return;

    const sex = resolveInfantSex(record, natalitySexLookup);
    if (!sex) return;

    const quarter = Math.ceil(month / 3);
    const monthKey = `m${((month - 1) % 3) + 1}${sex}`;
    const quarterCounts = countsByQuarter.get(quarter) || emptyComplementaryFeedingCounts();
    quarterCounts[indicator][monthKey] += 1;
    countsByQuarter.set(quarter, quarterCounts);
  });

  return countsByQuarter;
}

export function getIycfBreastfeedingCountsByQuarter(records = [], reportYear, natalityRecords = []) {
  const countsByQuarter = new Map();
  const natalitySexLookup = buildNatalitySexLookup(natalityRecords);

  (Array.isArray(records) ? records : []).forEach((record) => {
    const raw = record?._raw || record || {};
    if (!String(raw.feeding_3_month ?? '').trim()) return;

    const visitDate = raw.visit_date || raw.visitDate || record?.visitDate ||
      raw.updated_at || raw.created_at || record?.updated_at || record?.created_at;
    const match = String(visitDate || '').trim().match(/^(\d{4})[-/](\d{1,2})/);
    if (!match || Number(match[1]) !== Number(reportYear)) return;

    const month = Number(match[2]);
    if (month < 1 || month > 12) return;

    const sex = resolveInfantSex(record, natalitySexLookup);
    if (!sex) return;

    const quarter = Math.ceil(month / 3);
    const monthKey = `m${((month - 1) % 3) + 1}${sex}`;
    const quarterCounts = countsByQuarter.get(quarter) || emptyCounts();
    quarterCounts[monthKey] += 1;
    countsByQuarter.set(quarter, quarterCounts);
  });

  return countsByQuarter;
}
