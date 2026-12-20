const NUTRITION_INTERVENTIONS = [
  {
    key: 'red',
    priority: 4,
    message: 'TARGETED FEEDING INTERVENTION REQUIRED',
  },
  {
    key: 'yellow',
    priority: 3,
    message: 'UNDERWEIGHT / STUNTED / WASTED — PARENTING GUIDANCE REQUIRED',
  },
  {
    key: 'orange',
    priority: 2,
    message: 'TARGETED NUTRITION GUIDANCE REQUIRED',
  },
  {
    key: 'green',
    priority: 1,
    message: 'NORMAL GROWTH — MAINTAIN CARE',
  },
];

export function getDominantNutritionIntervention(stats) {
  if (!stats) return null;
  const counts = {
    green: stats.normal,
    yellow: stats.categoryCounts?.yellow,
    red: stats.categoryCounts?.red,
    orange: stats.categoryCounts?.orange,
  };
  const dominant = NUTRITION_INTERVENTIONS.reduce((current, intervention) => {
    const count = Math.max(0, Number(counts[intervention.key]) || 0);
    if (
      !current ||
      count > current.count ||
      (count === current.count && intervention.priority > current.priority)
    ) {
      return { ...intervention, count };
    }
    return current;
  }, null);

  return dominant?.count > 0
    ? { key: dominant.key, message: dominant.message }
    : null;
}
