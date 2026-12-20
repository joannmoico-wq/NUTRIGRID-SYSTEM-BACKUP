export function hasUserEnteredFormData(formData, {
  existingRecord = false,
  ignoredFields = [],
  defaultValues = {},
} = {}) {
  if (existingRecord) return true;

  const ignored = new Set(ignoredFields);
  return Object.entries(formData || {}).some(([field, value]) => {
    if (ignored.has(field)) return false;
    if (
      Object.prototype.hasOwnProperty.call(defaultValues, field) &&
      value === defaultValues[field]
    ) return false;
    if (value === null || value === undefined || value === false) return false;
    return typeof value === 'string' ? value.trim() !== '' : true;
  });
}
