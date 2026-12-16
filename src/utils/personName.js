const DISALLOWED_NAME_CHARACTERS = /[^\p{L}\s'’-]/gu;
const NAME_WORD_INITIALS = /(^|[\s'’-])(\p{L})/gu;

export function sanitizePersonName(value) {
  return String(value ?? '').replace(DISALLOWED_NAME_CHARACTERS, '');
}

export function capitalizePersonNameInitials(value) {
  return String(value ?? '').replace(
    NAME_WORD_INITIALS,
    (_match, separator, initial) => `${separator}${initial.toLocaleUpperCase()}`
  );
}
