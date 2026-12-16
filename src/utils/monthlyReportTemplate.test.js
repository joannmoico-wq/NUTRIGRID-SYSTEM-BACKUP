import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_MONTHLY_REPORT_LINES,
  mergeMonthlyReportLines,
} from './monthlyReportTemplate.js';

test('shows Vitamin A indicators with dose labels and retains saved postpartum counts', () => {
  const lines = mergeMonthlyReportLines([
    {
      slug: 'vit-a-postpartum',
      indicator: 'Post-partum Women (200,000 IU)',
      reportQuarter: 1,
      m1F: 2,
    },
    { indicator: 'Post-partum Women (200,000 IU)', reportQuarter: 1 },
  ]);

  assert.equal(DEFAULT_MONTHLY_REPORT_LINES.find((row) => row.slug === 'vit-a-6-11').indicator,
    '6–11 months old (given 1 dose - 100,000 IU)');
  assert.equal(DEFAULT_MONTHLY_REPORT_LINES.find((row) => row.slug === 'vit-a-12-59').indicator,
    '12–59 months old (given 2 dose - 200,000 IU)');
  assert.equal(DEFAULT_MONTHLY_REPORT_LINES.find((row) => row.slug === 'vit-a-postpartum').indicator,
    'Post-Partum Woman (given 1 dose - 200,000 IU)');
  const postpartum = lines.find((row) => row.slug === 'vit-a-postpartum');
  assert.equal(postpartum.indicator, 'Post-Partum Woman (given 1 dose - 200,000 IU)');
  assert.equal(postpartum.m1F, 2);
  assert.equal(lines.some((row) => row.indicator === 'Post-partum Women (200,000 IU)'), false);
  assert.equal(new Set(lines.map((row) => row.id)).size, lines.length);
});
