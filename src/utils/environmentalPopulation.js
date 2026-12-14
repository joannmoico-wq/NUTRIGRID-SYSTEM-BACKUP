export function getEnvironmentalTotalPopulation(maleCount, femaleCount) {
  const counts = [maleCount, femaleCount];
  if (counts.every((count) => String(count ?? '').trim() === '')) return '';

  return counts.reduce((total, count) => {
    const parsedCount = Number(String(count ?? '').trim());
    return total + (Number.isFinite(parsedCount) ? parsedCount : 0);
  }, 0);
}
