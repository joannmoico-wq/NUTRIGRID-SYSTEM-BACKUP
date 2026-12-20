import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNutritionComparisonSummary,
  buildWashComparisonSummary,
  formatMonthComparisonLabel,
  getSummaryMonthKeys,
  getSummaryPdfPageBreaks,
  getPreviousMonthKey,
  rankMapSummary,
} from './mapSummary.js';

test('gets previous month across the year boundary', () => {
  assert.equal(getPreviousMonthKey('2027-01'), '2026-12');
  assert.equal(getPreviousMonthKey('2027-06'), '2027-05');
  assert.equal(getPreviousMonthKey('invalid'), '');
});

test('formats month comparisons without years unless they differ', () => {
  assert.equal(formatMonthComparisonLabel('2026-10', '2026-11'), 'OCTOBER VS. NOVEMBER');
  assert.equal(formatMonthComparisonLabel('2026-12', '2027-01'), 'DECEMBER 2026 VS. JANUARY 2027');
  assert.equal(formatMonthComparisonLabel('invalid', '2026-11'), '');
});

test('uses one or two distinct months in chronological order for the summary', () => {
  assert.deepEqual(getSummaryMonthKeys('2026-11'), ['2026-11']);
  assert.deepEqual(getSummaryMonthKeys('2026-11', '2026-10'), ['2026-10', '2026-11']);
  assert.deepEqual(getSummaryMonthKeys('2026-11', '2026-11'), ['2026-11']);
});

test('keeps PDF page breaks at preferred section boundaries or table row boundaries', () => {
  assert.deepEqual(getSummaryPdfPageBreaks(100, 50, [45], [20, 40, 60, 80]), [45, 80, 100]);
  assert.deepEqual(getSummaryPdfPageBreaks(100, 50, [], [20, 40, 60, 80]), [40, 80, 100]);
  assert.deepEqual(getSummaryPdfPageBreaks(100, 50), [50, 100]);
});

test('builds the requested nutrition comparison narrative from ranked month data', () => {
  assert.deepEqual(buildNutritionComparisonSummary('September to October 2026', [
    { purok: 'Purok 5', priorityScore: 5, severe: 1, underweight: 1, pregnant: 7, lactating: 5 },
    { purok: 'Purok 2', priorityScore: 3, severe: 1, underweight: 0, pregnant: 1, lactating: 4 },
    { purok: 'Purok 8', priorityScore: 2, severe: 0, underweight: 1, pregnant: 2, lactating: 2 },
  ]), [
    'From September to October 2026, Purok 5 ranked #1 in nutrition priority with a Priority Score of 5, recording 1 severely underweight/stunted/wasted child, 1 underweight/stunted/wasted child, 7 pregnant women, and 5 lactating women. It was followed by Purok 2 with a score of 3, and Purok 8 with a score of 2.',
    'Purok 2 recorded 1 severely underweight/stunted/wasted child, 1 pregnant woman, and 4 lactating women, while Purok 8 recorded 1 underweight/stunted/wasted child, 2 pregnant women, and 2 lactating women.',
    'Aside from child nutrition cases, Purok 5 also had the highest maternal monitoring load. Prioritizing interventions and monitoring in Purok 5 is therefore recommended.',
  ]);
});

test('builds a monthly nutrition summary without comparison wording', () => {
  const [firstParagraph] = buildNutritionComparisonSummary('November 2026', [
    { purok: 'Purok 5', priorityScore: 5, severe: 1, underweight: 1, pregnant: 7, lactating: 5 },
  ]);
  assert.match(firstParagraph, /^For November 2026, Purok 5 ranked #1/);
});

test('builds a WASH comparison summary from the selected month ranking and counts', () => {
  assert.deepEqual(buildWashComparisonSummary('September to October 2026', [
    { purok: 'Purok 3', priorityScore: 2, noPotableWater: 1, noSanitaryToilets: 0 },
  ]), [
    'From September to October 2026, Purok 3 ranked #1 in WASH priority with a Priority Score of 2, recording 1 household without potable water and 0 households without a sanitary toilet.',
    'Prioritizing follow-up verification, water-access support, and sanitation interventions in Purok 3 is recommended.',
  ]);
});

test('builds a monthly WASH summary without comparison wording', () => {
  const [firstParagraph] = buildWashComparisonSummary('November 2026', [
    { purok: 'Purok 3', priorityScore: 2, noPotableWater: 1, noSanitaryToilets: 0 },
  ]);
  assert.match(firstParagraph, /^For November 2026, Purok 3 ranked #1/);
});

test('recommends follow-up when WASH gaps are recorded despite a zero score', () => {
  assert.deepEqual(buildWashComparisonSummary('November to December 2026', [
    { purok: 'Purok 1', priorityScore: 0, noPotableWater: 1, noSanitaryToilets: 1 },
  ]), [
    'From November to December 2026, Purok 1 ranked #1 in WASH priority with a Priority Score of 0, recording 1 household without potable water and 1 household without a sanitary toilet.',
    'Even with a Priority Score of 0, these recorded sanitation and water-access gaps should still be addressed. Follow-up verification and intervention in Purok 1 are therefore recommended.',
  ]);
});

test('ranks nutrition by score, severe count, then Purok name', () => {
  const ranked = rankMapSummary([
    { name: 'Purok 3', stats: { criticallyMalnourished: 1 } },
    { name: 'Purok 2', stats: { underweightStuntedWasted: 2 } },
    { name: 'Purok 1', stats: { criticallyMalnourished: 1, pregnant: 4 } },
  ], 'nutrition');

  assert.deepEqual(ranked.map(({ purok, rank, priorityScore }) => [purok, rank, priorityScore]), [
    ['Purok 2', 1, 4],
    ['Purok 1', 2, 3],
    ['Purok 3', 3, 3],
  ]);
  assert.equal(ranked[1].status, 'URGENT');
  assert.equal(ranked[0].status, 'WATCH');
  assert.equal(ranked[1].noPotableWater, 0);
});

test('scores WASH risks and excludes nutrition-only fields', () => {
  const [ranked] = rankMapSummary([
    {
      name: 'Purok 10',
      stats: {
        criticallyMalnourished: 9,
        pregnant: 12,
        largeFamilies: 3,
        noPotableWater: 2,
        noSanitaryToilets: 1,
      },
    },
  ], 'wash');

  assert.equal(ranked.priorityScore, 6);
  assert.equal(ranked.status, 'URGENT');
  assert.equal(ranked.severe, 0);
  assert.equal(ranked.pregnant, 0);
  assert.equal(ranked.largeFamilies, 3);
});

test('monitoring counts do not affect priority or risk status', () => {
  const [ranked] = rankMapSummary([
    {
      name: 'Purok 4',
      stats: {
        pregnant: 12,
        lactating: 8,
        exclusiveBreastfeeding: 6,
        complementaryFeeding: 5,
        infants: 15,
        largeFamilies: 20,
      },
    },
  ], 'nutrition');

  assert.equal(ranked.priorityScore, 0);
  assert.equal(ranked.status, 'LOW');
  assert.equal(ranked.pregnant, 12);
  assert.equal(ranked.largeFamilies, 20);
});
