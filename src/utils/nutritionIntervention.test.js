import assert from 'node:assert/strict';
import test from 'node:test';
import { getDominantNutritionIntervention } from './nutritionIntervention.js';

const makeStats = ({ normal = 0, yellow = 0, red = 0, orange = 0 } = {}) => ({
  normal,
  categoryCounts: { yellow, red, orange },
});

test('selects only the most common nutrition status, including when normal is the largest group', () => {
  assert.deepEqual(
    getDominantNutritionIntervention(makeStats({ normal: 5, yellow: 2, red: 1 })),
    { key: 'green', message: 'NORMAL GROWTH — MAINTAIN CARE' }
  );
  assert.equal(
    getDominantNutritionIntervention(makeStats({ normal: 1, yellow: 3, red: 2 })).key,
    'yellow'
  );
  assert.equal(
    getDominantNutritionIntervention(makeStats({ normal: 1, yellow: 2, red: 3 })).key,
    'red'
  );
  assert.deepEqual(
    getDominantNutritionIntervention(makeStats({ red: 3 })),
    { key: 'red', message: 'TARGETED FEEDING INTERVENTION REQUIRED' }
  );
  assert.deepEqual(
    getDominantNutritionIntervention(makeStats({ orange: 3 })),
    { key: 'orange', message: 'TARGETED NUTRITION GUIDANCE REQUIRED' }
  );
});

test('prioritizes intervention when categories are tied and returns null without classified records', () => {
  assert.equal(
    getDominantNutritionIntervention(makeStats({ normal: 2, yellow: 2 })).key,
    'yellow'
  );
  assert.equal(getDominantNutritionIntervention(makeStats()), null);
});
