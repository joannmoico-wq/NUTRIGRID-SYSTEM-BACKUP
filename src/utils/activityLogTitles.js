export function getResidentPurokTransferTitle(log) {
  if (log?.action !== 'created' || log?.category !== 'residents') return null;

  const changes = Array.isArray(log.field_changes) ? log.field_changes : [];
  const name = changes.find((change) =>
    ['household_head', 'head'].includes(String(change.field || '').toLowerCase())
  )?.new_value;
  const purokChange = changes.find((change) =>
    String(change.field || '').toLowerCase() === 'purok' &&
    change.old_value &&
    change.new_value &&
    change.old_value !== change.new_value
  );
  if (!name || !purokChange) return null;

  const newPurokNumber = String(purokChange.new_value).replace(/^Purok\s*/i, '');
  return `Resident ${name} Transfer ${purokChange.old_value} to ${newPurokNumber}`;
}
