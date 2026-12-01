const DISALLOWED_NAME_CHARACTERS = /[^\p{L}\s'’-]/gu;

export function sanitizePersonName(value) {
  return String(value ?? '').replace(DISALLOWED_NAME_CHARACTERS, '');
}
