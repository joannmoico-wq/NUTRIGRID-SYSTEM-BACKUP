export function digitsOnly(value) {
  return String(value ?? '').replace(/\D/g, '');
}

export function isDigitsOnlyContactNumber(value) {
  return /^\d*$/.test(String(value ?? ''));
}

export function toPhilippineMobileInput(value) {
  let digits = digitsOnly(value);
  if (digits.startsWith('63')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

export function toPhilippineMobileStorageValue(value) {
  const digits = toPhilippineMobileInput(value);
  return digits ? `0${digits}` : '';
}

export function isValidContactNumber(value) {
  return /^09\d{9}$/.test(String(value ?? ''));
}
