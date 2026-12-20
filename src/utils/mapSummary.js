function count(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export function getPreviousMonthKey(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey || '');
  if (!match) return '';

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return '';
  return month === 1
    ? `${year - 1}-12`
    : `${year}-${String(month - 1).padStart(2, '0')}`;
}

export function getSummaryMonthKeys(primaryMonth, comparisonMonth = '') {
  return Array.from(new Set([primaryMonth, comparisonMonth].filter(
    (month) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')
  ))).sort();
}

export function formatMonthComparisonLabel(previousMonth, selectedMonth) {
  const previousMatch = /^(\d{4})-(\d{2})$/.exec(previousMonth || '');
  const selectedMatch = /^(\d{4})-(\d{2})$/.exec(selectedMonth || '');
  if (!previousMatch || !selectedMatch) return '';

  const previousYear = Number(previousMatch[1]);
  const previousMonthNumber = Number(previousMatch[2]);
  const selectedYear = Number(selectedMatch[1]);
  const selectedMonthNumber = Number(selectedMatch[2]);
  if (
    previousMonthNumber < 1 ||
    previousMonthNumber > 12 ||
    selectedMonthNumber < 1 ||
    selectedMonthNumber > 12
  ) return '';

  const previousName = new Date(previousYear, previousMonthNumber - 1, 1)
    .toLocaleDateString('en-US', { month: 'long' })
    .toUpperCase();
  const selectedName = new Date(selectedYear, selectedMonthNumber - 1, 1)
    .toLocaleDateString('en-US', { month: 'long' })
    .toUpperCase();
  return previousYear === selectedYear
    ? `${previousName} VS. ${selectedName}`
    : `${previousName} ${previousYear} VS. ${selectedName} ${selectedYear}`;
}

export function getSummaryPdfPageBreaks(contentHeight, pageHeight, preferredBreaks = [], rowBreaks = []) {
  const totalHeight = Math.ceil(Number(contentHeight));
  const maxPageHeight = Math.floor(Number(pageHeight));
  if (!Number.isFinite(totalHeight) || totalHeight <= 0) return [];
  if (!Number.isFinite(maxPageHeight) || maxPageHeight <= 0) return [totalHeight];

  const breaks = [];
  let pageStart = 0;
  while (totalHeight - pageStart > maxPageHeight) {
    const pageLimit = pageStart + maxPageHeight;
    const safePreferredBreaks = preferredBreaks
      .map(Number)
      .filter((offset) => Number.isFinite(offset) && offset > pageStart && offset <= pageLimit);
    const safeRowBreaks = rowBreaks
      .map(Number)
      .filter((offset) => Number.isFinite(offset) && offset > pageStart && offset <= pageLimit);
    const nextBreak = safePreferredBreaks.length
      ? Math.max(...safePreferredBreaks)
      : safeRowBreaks.length
        ? Math.max(...safeRowBreaks)
        : pageLimit;
    breaks.push(nextBreak);
    pageStart = nextBreak;
  }

  breaks.push(totalHeight);
  return breaks;
}

function joinSummaryCounts(items) {
  if (items.length <= 1) return items[0] || 'no recorded child nutrition or maternal monitoring cases';
  if (items.length === 2) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function nutritionCaseCounts(row) {
  const fields = [
    ['severe', 'severely underweight/stunted/wasted child', 'severely underweight/stunted/wasted children'],
    ['underweight', 'underweight/stunted/wasted child', 'underweight/stunted/wasted children'],
    ['overweight', 'overweight/obese child', 'overweight/obese children'],
    ['pregnant', 'pregnant woman', 'pregnant women'],
    ['lactating', 'lactating woman', 'lactating women'],
  ];
  return joinSummaryCounts(
    fields
      .map(([key, singular, plural]) => {
        const value = count(row[key]);
        return value ? `${value} ${value === 1 ? singular : plural}` : '';
      })
      .filter(Boolean)
  );
}

export function buildNutritionComparisonSummary(periodLabel, rankedRows) {
  const topRows = rankedRows.slice(0, 3);
  const [first, second, third] = topRows;
  if (!first) return ['No Purok records are available for this comparison.'];

  const periodPrefix = periodLabel.includes(' to ') ? `From ${periodLabel}` : `For ${periodLabel}`;
  const rankingFollowup = topRows.slice(1)
    .map((row) => `${row.purok} with a score of ${count(row.priorityScore)}`)
    .join(', and ');
  const firstParagraph = `${periodPrefix}, ${first.purok} ranked #1 in nutrition priority with a Priority Score of ${count(first.priorityScore)}, recording ${nutritionCaseCounts(first)}.${
    rankingFollowup ? ` It was followed by ${rankingFollowup}.` : ''
  }`;
  const secondParagraph = second && third
    ? `${second.purok} recorded ${nutritionCaseCounts(second)}, while ${third.purok} recorded ${nutritionCaseCounts(third)}.`
    : second
      ? `${second.purok} recorded ${nutritionCaseCounts(second)}.`
      : '';
  const maternalLeader = rankedRows.reduce((leader, row) =>
    count(row.pregnant) + count(row.lactating) > count(leader.pregnant) + count(leader.lactating)
      ? row
      : leader
  , first);
  const maternalLoad = count(maternalLeader.pregnant) + count(maternalLeader.lactating);
  const recommendation = maternalLoad > 0
    ? `Aside from child nutrition cases, ${maternalLeader.purok} also had the highest maternal monitoring load. Prioritizing interventions and monitoring in ${maternalLeader.purok} is therefore recommended.`
    : `Prioritizing interventions and monitoring in ${first.purok} is therefore recommended.`;

  return [firstParagraph, secondParagraph, recommendation].filter(Boolean);
}

export function buildWashComparisonSummary(periodLabel, rankedRows) {
  const first = rankedRows[0];
  if (!first) return ['No Purok records are available for this comparison.'];

  const waterGaps = count(first.noPotableWater);
  const toiletGaps = count(first.noSanitaryToilets);
  const householdLabel = (value) => `household${value === 1 ? '' : 's'}`;
  const periodPrefix = periodLabel.includes(' to ') ? `From ${periodLabel}` : `For ${periodLabel}`;
  const firstParagraph = `${periodPrefix}, ${first.purok} ranked #1 in WASH priority with a Priority Score of ${count(first.priorityScore)}, recording ${waterGaps} ${householdLabel(waterGaps)} without potable water and ${toiletGaps} ${householdLabel(toiletGaps)} without a sanitary toilet.`;
  const recommendation = count(first.priorityScore) === 0 && (waterGaps > 0 || toiletGaps > 0)
    ? `Even with a Priority Score of 0, these recorded sanitation and water-access gaps should still be addressed. Follow-up verification and intervention in ${first.purok} are therefore recommended.`
    : `Prioritizing follow-up verification, water-access support, and sanitation interventions in ${first.purok} is recommended.`;

  return [firstParagraph, recommendation];
}

export function rankMapSummary(purokRows, view) {
  const isWash = view === 'wash';
  return purokRows
    .map(({ name, stats }) => {
      const row = {
        purok: name,
        severe: isWash ? 0 : count(stats.criticallyMalnourished),
        underweight: isWash ? 0 : count(stats.underweightStuntedWasted),
        overweight: isWash ? 0 : count(stats.overweightObese),
        pregnant: isWash ? 0 : count(stats.pregnant),
        lactating: isWash ? 0 : count(stats.lactating),
        exclusiveBreastfeeding: isWash ? 0 : count(stats.exclusiveBreastfeeding),
        complementaryFeeding: isWash ? 0 : count(stats.complementaryFeeding),
        infants: isWash ? 0 : count(stats.infants),
        largeFamilies: count(stats.largeFamilies),
        noPotableWater: isWash ? count(stats.noPotableWater) : 0,
        noSanitaryToilets: isWash ? count(stats.noSanitaryToilets) : 0,
      };
      row.priorityScore = (row.severe * 3)
        + (row.underweight * 2)
        + row.overweight
        + (row.noPotableWater * 2)
        + (row.noSanitaryToilets * 2);
      row.status = row.severe > 0 || row.noPotableWater > 0 || row.noSanitaryToilets > 0
        ? 'URGENT'
        : row.underweight > 0 || row.overweight > 0
          ? 'WATCH'
          : 'LOW';
      return row;
    })
    .sort((left, right) =>
      right.priorityScore - left.priorityScore ||
      right.severe - left.severe ||
      left.purok.localeCompare(right.purok, undefined, { numeric: true })
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));
}
