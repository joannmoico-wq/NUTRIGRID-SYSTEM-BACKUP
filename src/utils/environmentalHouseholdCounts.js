export function isTotalHouseholdCountInputAllowed(value) {
  const input = String(value ?? '');
  return input === '' || /^[1-5]$/.test(input);
}

export function getEnvironmentalHouseholdCountErrors({
  total_hh,
  total_families,
  hh_with_occupation,
}) {
  const households = Number(total_hh);
  const families = Number(total_families);
  const occupiedHouseholds = Number(hh_with_occupation);
  const errors = {};
  const minimumFamilies = Math.max(1, households || 1);

  if (
    total_hh !== '' &&
    (!Number.isInteger(households) || households < 1 || households > 5)
  ) {
    errors.total_hh = 'Total HH must be a whole number from 1 to 5.';
  }
  if (
    total_hh !== '' &&
    total_families !== '' &&
    (!Number.isInteger(families) || families < minimumFamilies || families > 10)
  ) {
    errors.total_families = 'Total Families must be a whole number from Total HH to 10.';
  }
  if (
    total_hh !== '' &&
    hh_with_occupation !== '' &&
    (!Number.isInteger(occupiedHouseholds) || occupiedHouseholds < 0 || occupiedHouseholds > households)
  ) {
    errors.hh_with_occupation = 'HH with Occupation must be a whole number between 0 and Total HH.';
  }

  return errors;
}
