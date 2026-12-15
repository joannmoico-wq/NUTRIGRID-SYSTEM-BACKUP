export function digitsOnly(value) {
  return String(value ?? '').replace(/\D/g, '');
}

export function isDigitsOnlyContactNumber(value) {
  return /^\d*$/.test(String(value ?? ''));
}

export function isValidContactNumber(value) {
  return /^\d{7,15}$/.test(String(value ?? ''));
}
