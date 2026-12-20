const DISALLOWED_NAME_CHARACTERS = /[^\p{L}\s'’-]/gu;
const DISALLOWED_NAME_CHARACTERS_WITH_PERIOD = /[^\p{L}\s.'’-]/gu;
const NAME_WORD_INITIALS = /(^|[\s'’-])(\p{L})/gu;

export function sanitizePersonName(value, { allowPeriod = false } = {}) {
  const disallowedCharacters = allowPeriod
    ? DISALLOWED_NAME_CHARACTERS_WITH_PERIOD
    : DISALLOWED_NAME_CHARACTERS;
  return String(value ?? '').replace(disallowedCharacters, '');
}

export function capitalizePersonNameInitials(value) {
  return String(value ?? '').replace(
    NAME_WORD_INITIALS,
    (_match, separator, initial) => `${separator}${initial.toLocaleUpperCase()}`
  );
}
