import { calculateAgeInDays, calculateAgeInMonths } from './childGrowth.js';

export function getVitaminAForAge(birthday, referenceDate) {
  const ageInMonths = Number(calculateAgeInMonths(birthday, referenceDate));
  if (!Number.isFinite(ageInMonths)) return '';
  if (ageInMonths >= 6 && ageInMonths <= 11) return '6–11 months old (100,000 IU)';
  if (ageInMonths >= 12 && ageInMonths <= 59) return '12–59 months old (200,000 IU)';
  return '';
}

export function getVitaminADisplay(birthday, referenceDate) {
  const ageInMonths = calculateAgeInMonths(birthday, referenceDate);
  if (ageInMonths === '') return '';

  const age = Number(ageInMonths);
  if (age < 6) return 'Not eligible (under 6 months)';
  if (age <= 11) return '6–11 months old — 100,000 IU';
  if (age <= 59) return '12–59 months old — 200,000 IU';
  return 'Not eligible (over 59 months)';
}

export function getVitaminADose(vitaminA) {
  if (vitaminA === '6–11 months old (100,000 IU)') return '100000';
  if (
    vitaminA === '12–59 months old (200,000 IU)' ||
    vitaminA === 'Post-partum Women (200,000 IU)'
  ) return '200000';
  return '';
}

export function formatVitaminADose(value) {
  const dose = String(value ?? '').replace(/\D/g, '');
  if (!['100000', '200000'].includes(dose)) return '—';
  return `${Number(dose).toLocaleString('en-US')} IU`;
}

export function isVitaminADoseValid(value) {
  const dose = String(value ?? '');
  return dose === '' || ['100000', '200000'].some((validDose) => validDose.startsWith(dose));
}

export function isPostpartumVitaminAEligible(dateDelivered, referenceDate) {
  const ageInDays = calculateAgeInDays(dateDelivered, referenceDate);
  return ageInDays !== '' && Number(ageInDays) >= 0 && Number(ageInDays) <= 30;
}
