import { supabase, supabaseAnonKey, supabaseUrl } from './supabaseClient';
import {
  getPendingRecordDeletions,
  getRecords,
  notifyBackgroundRecordSyncComplete,
  queueBackgroundRecordSync,
  removeBackgroundRecordSync,
  removePendingRecordDeletion,
  setRecords,
  updateRecordSyncStatus,
  upsertRecord,
  storageKeyForCategory,
} from './bnsStorage';
import { getSupabaseAuthStorageKey } from './authSessionStorage';
import { normalizePurokName } from './purok';

const TABLE_BY_CATEGORY = {
  residents: 'residents',
  environmental: 'environmental_sanitation',
  infantfeeding: 'infant_feeding',
  lactatingwoman: 'lactating_women',
  pregnantwoman: 'pregnant_women',
  monthlynatal: 'monthly_natality',
};

const RECORD_TABLES = {
  residents: {
    table: 'residents',
    idColumn: 'resident_id',
    fields: { residents_photo: 'photo_url', notes: 'notes' },
  },
  environmental: {
    table: 'environmental_sanitation',
    idColumn: 'env_san_id',
    fields: {
      male_count: 'male_count',
      female_count: 'female_count',
      total_population: 'total_population',
      hh_with_occupation: 'hh_with_occupation',
      environmental_sanitation_photo: 'photo_url',
      notes: 'notes',
    },
  },
  infantfeeding: { table: 'infant_feeding', idColumn: 'infant_id', fields: { notes: 'notes' } },
  lactatingwoman: {
    table: 'lactating_women',
    idColumn: 'lactating_id',
    fields: {
      wt: 'weight',
      ht: 'height',
      notes: 'notes',
      iron_folic_acid: 'iron_folic_acid',
      vitamin_a: 'vitamin_a',
      vitamin_a_count: 'vitamin_a_count',
    },
  },
  pregnantwoman: {
    table: 'pregnant_women',
    idColumn: 'pregnant_id',
    fields: { wt: 'weight', ht: 'height', notes: 'notes' },
  },
  monthlynatal: {
    table: 'monthly_natality',
    idColumn: 'natality_id',
    fields: {
      name_of_mother: 'mother_name',
      name_of_child: 'child_name',
      wt_kg: 'weight_kg',
      ht_cm: 'height_cm',
      remarks: 'remarks',
    },
  },
};

const REMOTE_PAGE_SIZE = 1000;
const RECORD_SYNC_LOCK_NAME = 'nutrigrid-record-sync';

function localIdForRecord(category, record) {
  return String(record.id);
}

function withRecordSyncLock(sync) {
  if (!navigator.locks?.request) return sync();
  return navigator.locks.request(RECORD_SYNC_LOCK_NAME, sync);
}

const FIELD_MAPPING_VERSION_KEY = 'bns_supabase_field_mapping_version';
const FIELD_MAPPING_VERSION = '5';
const PENDING_SYNC_LOGS_KEY = 'nutrigrid_pending_sync_logs';

// Older versions of the app saved records under these keys
const LEGACY_SOURCES = [
  { key: 'pendingVisits', category: 'residents' },
  { key: 'records_pregnant_woman', category: 'pregnantwoman' },
  { key: 'records_lactating_woman', category: 'lactatingwoman' },
  { key: 'records_infant_feeding', category: 'infantfeeding' },
];

const isUnsynced = (r) => !r.synced && String(r.status || '').toLowerCase() !== 'synced';

function isMissingOwnerColumnError(error) {
  const message = String(error?.message || '').toLowerCase();
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    (
      message.includes('created_by_user_id') &&
      (message.includes('column') || message.includes('schema cache'))
    )
  );
}

async function readUserRows(table, idColumn, ownerColumn, userId) {
  const rows = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq(ownerColumn, userId)
      .order(idColumn, { ascending: true })
      .range(offset, offset + REMOTE_PAGE_SIZE - 1);

    if (error) return { rows: null, error };
    rows.push(...(data || []));
    if (!data || data.length < REMOTE_PAGE_SIZE) break;
    offset += REMOTE_PAGE_SIZE;
  }

  return { rows, error: null };
}

function normalizeRemoteRecord(category, row, userId) {
  const { idColumn, fields } = RECORD_TABLES[category];
  const payload = row.data && typeof row.data === 'object' && !Array.isArray(row.data)
    ? row.data
    : {};
  const record = { ...payload };

  Object.entries(fields).forEach(([column, field]) => {
    if (row[column] === null || row[column] === undefined) return;
    const isLegacyDefaultCount =
      category === 'environmental' &&
      ['male_count', 'female_count', 'total_population', 'hh_with_occupation'].includes(column) &&
      Number(row[column]) === 0 &&
      Number(payload[column]) > 0;
    const isLegacyDefaultBoolean =
      category === 'environmental' &&
      row[column] === false &&
      (payload[column] === true || String(payload[column]).toLowerCase() === 'true');
    if (isLegacyDefaultCount || isLegacyDefaultBoolean) return;
    record[field] = row[column];
  });
  record.photo_url = record.photo_url ||
    row.residents_photo ||
    row.environmental_sanitation_photo ||
    record.residents_photo ||
    record.environmental_sanitation_photo ||
    null;

  record.id = payload.id ?? row.local_id ?? row[idColumn];
  record.category = payload.category || category;
  record.purok = row.purok ?? record.purok ?? '';
  record.created_at = payload.created_at || row.created_at;
  const updatedAtCandidates = [row.updated_at, payload.updated_at]
    .filter((value) => value && !Number.isNaN(Date.parse(value)));
  record.updated_at = updatedAtCandidates.sort(
    (left, right) => Date.parse(right) - Date.parse(left)
  )[0] || '';
  record.created_by_user_id = row.created_by_user_id || payload.created_by_user_id || userId;
  record.status = 'Synced';
  record.synced = true;
  record.sync_status = 'synced';
  record.sync_error = null;
  return record;
}

export function applyRealtimeRecordChange(category, eventType, row, userId) {
  const config = RECORD_TABLES[category];
  if (!config || !row || !userId) return false;

  const owners = [
    row.created_by_user_id,
    row.user_id,
    row.data?.created_by_user_id,
    row.data?.user_id,
  ]
    .filter(Boolean)
    .map(String);
  const storageKey = storageKeyForCategory(category);
  const localRecords = getRecords(storageKey);
  const recordIds = [
    row.local_id,
    row.data?.id,
    row[config.idColumn],
  ]
    .filter((recordId) => recordId !== null && recordId !== undefined)
    .map(String);
  if (!recordIds.length) return false;

  if (eventType === 'DELETE') {
    if (owners.some((ownerId) => ownerId !== String(userId))) return false;
    const hasOwnedLocalMatch = localRecords.some((record) =>
      recordIds.includes(String(record.id)) &&
      String(record.created_by_user_id || '') === String(userId)
    );
    if (!owners.length && !hasOwnedLocalMatch) return false;

    const matchesDeletedRecord = (record) => {
      if (!recordIds.includes(String(record.id))) return false;
      const localOwnerId = String(record.created_by_user_id || '');
      return localOwnerId === String(userId) ||
        (!localOwnerId && owners.length > 0);
    };
    const deletedRecord = localRecords.find(matchesDeletedRecord);
    const remaining = localRecords.filter((record) => !matchesDeletedRecord(record));
    if (remaining.length === localRecords.length) return true;
    setRecords(storageKey, remaining, {
      operation: 'delete',
      recordId: deletedRecord?.id ?? recordIds[0],
    });
    return true;
  }

  if (!owners.length || owners.some((ownerId) => ownerId !== String(userId))) return false;

  const remoteRecord = normalizeRemoteRecord(category, row, userId);
  const existingIndex = localRecords.findIndex(
    (record) => String(record.id) === String(remoteRecord.id)
  );
  if (existingIndex >= 0 && isUnsynced(localRecords[existingIndex])) return false;

  const nextRecords = [...localRecords];
  if (existingIndex < 0) {
    nextRecords.push(remoteRecord);
  } else {
    const merged = { ...localRecords[existingIndex], ...remoteRecord };
    if (Object.entries(merged).every(([field, value]) =>
      JSON.stringify(localRecords[existingIndex][field]) === JSON.stringify(value)
    )) return false;
    nextRecords[existingIndex] = merged;
  }

  setRecords(storageKey, nextRecords, { operation: 'upsert', record: remoteRecord });
  return true;
}

async function pullCategoryRecords(category, userId) {
  const { table, idColumn } = RECORD_TABLES[category];
  const storageKey = storageKeyForCategory(category);
  const localRecords = getRecords(storageKey);
  const primaryOwnerColumns = [
    'created_by_user_id',
    'data->>created_by_user_id',
  ];
  const rowsById = new Map();
  let successfulOwnerColumns = 0;
  const readOwnerColumns = async (ownerColumns) => {
    for (const ownerColumn of ownerColumns) {
      const result = await readUserRows(table, idColumn, ownerColumn, userId);
      if (result.error) {
        if (isMissingOwnerColumnError(result.error)) continue;
        throw new Error(`${table}: ${result.error.message}`);
      }
      successfulOwnerColumns += 1;
      result.rows.forEach((row) => {
        const key = String(row.local_id ?? row[idColumn] ?? row.data?.id ?? '');
        rowsById.set(key, row);
      });
    }
  };
  await readOwnerColumns(primaryOwnerColumns);
  const hasUnmatchedOwnedRecords = localRecords.some((record) =>
    String(record.created_by_user_id || '') === String(userId) &&
    !rowsById.has(String(record.id))
  );
  if (!rowsById.size || hasUnmatchedOwnedRecords) {
    await readOwnerColumns(['user_id', 'data->>user_id']);
  }
  if (!successfulOwnerColumns) {
    throw new Error(`${table}: no supported record owner field was found.`);
  }
  const rows = [...rowsById.values()].filter((row) => {
    const owners = [
      row.created_by_user_id,
      row.user_id,
      row.data?.created_by_user_id,
      row.data?.user_id,
    ]
      .filter(Boolean)
      .map(String);
    return owners.length > 0 && owners.every((ownerId) => ownerId === String(userId));
  });

  const deletedIds = new Set(
    getPendingRecordDeletions()
      .filter((deletion) =>
        deletion.category === category &&
        String(deletion.created_by_user_id || '') === String(userId)
      )
      .map((deletion) => String(deletion.recordId))
  );
  const remoteRecords = rows
    .map((row) => normalizeRemoteRecord(category, row, userId))
    .filter((record) => record.id !== null && record.id !== undefined);
  const remoteById = new Map(
    remoteRecords
      .filter((record) => !deletedIds.has(String(record.id)))
      .map((record) => [String(record.id), record])
  );
  let changed = false;
  const mergedRecords = [];
  localRecords.forEach((record) => {
    const remoteRecordById = remoteById.get(String(record.id));
    if (
      remoteRecordById &&
      String(record.created_by_user_id || '') !== String(userId)
    ) {
      remoteById.delete(String(record.id));
      mergedRecords.push({
        ...record,
        ...remoteRecordById,
        created_by_user_id: userId,
        synced: true,
        status: 'Synced',
        sync_status: 'synced',
        sync_error: null,
      });
      changed = true;
      return;
    }
    if (String(record.created_by_user_id || '') !== String(userId)) {
      mergedRecords.push(record);
      return;
    }
    if (deletedIds.has(String(record.id))) {
      changed = true;
      return;
    }
    const remoteRecord = remoteById.get(String(record.id));
    if (!remoteRecord) {
      if (isUnsynced(record)) mergedRecords.push(record);
      else changed = true;
      return;
    }
    remoteById.delete(String(record.id));
    if (isUnsynced(record)) {
      mergedRecords.push({
        ...record,
        ...remoteRecord,
        synced: true,
        status: 'Synced',
        sync_status: 'synced',
        sync_error: null,
      });
      changed = true;
      return;
    }
    if (Object.entries(remoteRecord).some(([field, value]) =>
      JSON.stringify(record[field]) !== JSON.stringify(value)
    )) {
      changed = true;
    }
    mergedRecords.push({ ...record, ...remoteRecord });
  });

  if (remoteById.size) {
    mergedRecords.push(...remoteById.values());
    changed = true;
  }
  if (changed) setRecords(storageKey, mergedRecords);
  return remoteRecords.length;
}

export async function pullUserRecordsFromSupabase(userId) {
  if (!navigator.onLine) return { records: 0, skipped: 'offline', errors: [] };
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { records: 0, skipped: 'not-signed-in', errors: [] };

  const activeUserId = userId || session.user.id;
  if (String(activeUserId) !== String(session.user.id)) {
    return { records: 0, errors: ['Refusing to fetch records for a different signed-in user.'] };
  }

  const results = await Promise.allSettled(
    Object.keys(RECORD_TABLES).map((category) => pullCategoryRecords(category, activeUserId))
  );
  const summary = { records: 0, errors: [] };
  results.forEach((result, index) => {
    const category = Object.keys(RECORD_TABLES)[index];
    if (result.status === 'fulfilled') {
      summary.records += result.value;
    } else {
      summary.errors.push(`${category}: ${result.reason.message}`);
    }
  });
  return summary;
}

function removeLegacyRecord(category, recordId) {
  for (const source of LEGACY_SOURCES.filter((item) => item.category === category)) {
    const records = readLegacy(source.key);
    const remaining = records.filter((record) => String(record.id) !== String(recordId));
    if (remaining.length !== records.length) {
      localStorage.setItem(source.key, JSON.stringify(remaining));
    }
  }
}

function getDeviceId() {
  let id = localStorage.getItem('bns_device_id');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('bns_device_id', id);
  }
  return id;
}

function readLegacy(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]');
  } catch {
    return [];
  }
}

const asNumberOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

function buildTableRecord(category, record, deviceId, localId, userId) {
  const recordOwnerId = record.created_by_user_id || userId;
  const shared = {
    created_by_user_id: recordOwnerId,
    device_id: deviceId,
    local_id: localId,
    purok: record.purok || null,
    status: 'Synced',
    data: record,
  };

  const fieldsByCategory = {
    residents: {
      household_head: record.household_head || null,
      total_members: asNumberOrNull(record.total_members),
      visit_date: record.visit_date || null,
      notes: record.notes || null,
      residents_photo: record.residents_photo || record.photo_url || null,
    },
    environmental: {
      total_hh: asNumberOrNull(record.total_hh),
      total_families: asNumberOrNull(record.total_families),
      male_count: asNumberOrNull(record.male_count),
      female_count: asNumberOrNull(record.female_count),
      total_population: asNumberOrNull(record.total_population),
      hh_with_occupation: asNumberOrNull(record.hh_with_occupation),
      compost_pit: record.compost_pit ?? false,
      garbage_collect: record.garbage_collect ?? false,
      garbage_others: record.garbage_others ?? false,
      water_level_i: record.water_level_i ?? false,
      water_level_ii: record.water_level_ii ?? false,
      water_level_iii: record.water_level_iii ?? false,
      without_potable_water: record.without_potable_water ?? false,
      toilet_sanitary: record.toilet_sanitary ?? false,
      toilet_not_sanitary: record.toilet_not_sanitary ?? false,
      household_smoker: record.household_smoker ?? false,
      selling_iodized_sari: record.selling_iodized_sari ?? false,
      selling_iodized_grocery: record.selling_iodized_grocery ?? false,
      selling_iodized_bakery: record.selling_iodized_bakery ?? false,
      selling_iodized_carenderia: record.selling_iodized_carenderia ?? false,
      selling_iodized_restaurant: record.selling_iodized_restaurant ?? false,
      selling_iodized_hotel: record.selling_iodized_hotel ?? false,
      selling_fortified_grocery: record.selling_fortified_grocery ?? false,
      selling_fortified_bakery: record.selling_fortified_bakery ?? false,
      selling_fortified_restaurant: record.selling_fortified_restaurant ?? false,
      selling_fortified_sari: record.selling_fortified_sari ?? false,
      selling_fortified_carenderia: record.selling_fortified_carenderia ?? false,
      selling_fortified_hotel: record.selling_fortified_hotel ?? false,
      establishments_hospital: record.establishments_hospital ?? false,
      establishments_hotel: record.establishments_hotel ?? false,
      establishments_restaurant: record.establishments_restaurant ?? false,
      establishments_carenderia: record.establishments_carenderia ?? false,
      establishments_bakery: record.establishments_bakery ?? false,
      establishments_grocery: record.establishments_grocery ?? false,
      establishments_sari: record.establishments_sari ?? false,
      visit_date: record.visit_date || null,
      notes: record.notes || null,
      environmental_sanitation_photo: record.environmental_sanitation_photo || record.photo_url || null,
    },
    infantfeeding: {
      mother_name: record.mother_name || null,
      child_name: record.child_name || null,
      feeding_1_week: record.feeding_1_week || null,
      feeding_1_month: record.feeding_1_month || null,
      feeding_2_month: record.feeding_2_month || null,
      feeding_3_month: record.feeding_3_month || null,
      feeding_4_month: record.feeding_4_month || null,
      feeding_5_month: record.feeding_5_month || null,
      feeding_6_month: record.feeding_6_month || null,
      feeding_7_month: record.feeding_7_month || null,
      feeding_8_month: record.feeding_8_month || null,
      notes: record.notes || null,
    },
    lactatingwoman: {
      date_of_registration: record.date_of_registration || null,
      family_serial_number: record.family_serial_number || null,
      last_name: record.last_name || null,
      first_name: record.first_name || null,
      middle_name: record.middle_name || null,
      spouse_name: record.spouse_name || null,
      contact_number: record.contact_number || null,
      birthday: record.birthday || null,
      age: asNumberOrNull(record.age),
      civil_status: record.civil_status || null,
      philhealth_member: record.philhealth_member || null,
      four_ps_beneficiary: record.four_ps_beneficiary || null,
      wt: asNumberOrNull(record.wt ?? record.weight),
      ht: asNumberOrNull(record.ht ?? record.height),
      bmi: asNumberOrNull(record.bmi),
      muac: asNumberOrNull(record.muac),
      iron_folic_acid: record.iron_folic_acid || null,
      vitamin_a: record.vitamin_a || null,
      vitamin_a_count: record.vitamin_a_count || null,
      date_delivered: record.date_delivered || null,
      notes: record.notes || null,
    },
    pregnantwoman: {
      date_of_registration: record.date_of_registration || null,
      family_serial_number: record.family_serial_number || null,
      last_name: record.last_name || null,
      first_name: record.first_name || null,
      middle_name: record.middle_name || null,
      spouse_name: record.spouse_name || null,
      contact_number: record.contact_number || null,
      birthday: record.birthday || null,
      age: asNumberOrNull(record.age),
      civil_status: record.civil_status || null,
      lmp: record.lmp || null,
      expected_date_of_delivery: record.expected_date_of_delivery || null,
      philhealth_member: record.philhealth_member || null,
      four_ps_beneficiary: record.four_ps_beneficiary || null,
      wt: asNumberOrNull(record.wt ?? record.weight),
      ht: asNumberOrNull(record.ht ?? record.height),
      bmi: asNumberOrNull(record.bmi),
      muac: asNumberOrNull(record.muac),
      iron_folic_acid: record.iron_folic_acid || null,
      iron_folic_acid_type: record.iron_folic_acid_type || null,
      notes: record.notes || null,
    },
    monthlynatal: {
      month: record.month || null,
      name_of_mother: record.name_of_mother || record.mother_name || null,
      mother_birthday: record.mother_birthday || null,
      mother_age: asNumberOrNull(record.mother_age),
      name_of_child: record.name_of_child || record.child_name || null,
      sex: record.sex || null,
      dob: record.dob || null,
      birth_weight: asNumberOrNull(record.birth_weight ?? record.birth_weight_kg),
      dow: record.dow || null,
      wt_kg: asNumberOrNull(record.wt_kg ?? record.weight_kg),
      ht_cm: asNumberOrNull(record.ht_cm ?? record.height_cm),
      aim: asNumberOrNull(record.aim),
      w_a: record.w_a || null,
      h_a: record.h_a || null,
      w_l_h: record.w_l_h || null,
      iron_status: record.iron_status || record.iron_given || null,
      vitamin_a: record.vitamin_a || null,
      vitamin_a_count: record.vitamin_a_count || null,
      fully_immunized: Boolean(record.fully_immunized),
      newborn_babies: Boolean(record.newborn_babies),
      remarks: record.remarks || record.notes || null,
    },
  };

  return { ...shared, ...(fieldsByCategory[category] || {}) };
}

// Upload one record. Returns an error message, or null on success.
async function uploadRecord(category, table, deviceId, localId, record, userId) {
  const payload = buildTableRecord(category, record, deviceId, localId, userId);
  const {
    created_by_user_id: _createdByUserId,
    device_id: _deviceId,
    local_id: _localId,
    ...updates
  } = payload;

  const { data: updated, error: updateError } = await supabase
    .from(table)
    .update(updates)
    .eq('data->>id', String(record.id))
    .eq('created_by_user_id', payload.created_by_user_id)
    .select('data');

  if (!updateError && updated?.length) return null;

  const { error } = await supabase.from(table).insert(payload);
  return error ? error.message : null;
}

async function queueOfflineRecord(category, table, record, session) {
  const { data: { session: currentSession }, error } = await supabase.auth.getSession();
  if (error) throw error;
  const activeSession = currentSession || session;
  if (!activeSession?.access_token) {
    throw new Error('Sign in before queuing this record for background sync.');
  }

  const payload = buildTableRecord(
    category,
    record,
    getDeviceId(),
    localIdForRecord(category, record),
    activeSession.user.id
  );
  const queuedPayload = { ...payload, data: { ...payload.data } };
  ['photo_url', 'residents_photo', 'environmental_sanitation_photo'].forEach((field) => {
    delete queuedPayload.data[field];
    delete queuedPayload[field];
  });

  await queueBackgroundRecordSync({
    category,
    table,
    recordId: record.id,
    userId: activeSession.user.id,
    payload: queuedPayload,
    supabaseUrl,
    anonKey: supabaseAnonKey,
    authStorageKey: getSupabaseAuthStorageKey(),
    queuedAt: new Date().toISOString(),
  });
}

async function clearBackgroundRecordSync(category, recordId, userId) {
  try {
    return await removeBackgroundRecordSync(category, recordId, userId);
  } catch (error) {
    console.error('Could not clear the completed offline record sync request:', error);
    return false;
  }
}

function getPendingSyncLogs() {
  try {
    const logs = JSON.parse(localStorage.getItem(PENDING_SYNC_LOGS_KEY) || '[]');
    return Array.isArray(logs) ? logs : [];
  } catch (error) {
    console.error('Could not read queued sync logs:', error);
    return [];
  }
}

function savePendingSyncLogs(logs) {
  try {
    localStorage.setItem(PENDING_SYNC_LOGS_KEY, JSON.stringify(logs));
    return null;
  } catch (error) {
    console.error('Could not queue sync logs for retry:', error);
    return error.message || 'Local sync-log storage is unavailable.';
  }
}

export async function flushPendingSyncLogs() {
  if (!navigator.onLine) return { errors: ['offline'] };
  const pending = getPendingSyncLogs();
  const remaining = [];
  const errors = [];
  for (const log of pending) {
    const { error } = await supabase.from('sync_log').insert(log);
    if (error) {
      remaining.push(log);
      errors.push(error.message);
    }
  }
  const storageError = savePendingSyncLogs(remaining);
  if (storageError) errors.push(storageError);
  return { errors };
}

export async function writeSyncLog(userId, records, synced, failed) {
  if (records === 0) return null;

  const log = {
    user_id: userId,
    records,
    sync: synced,
    status: failed ? 'failed' : 'success',
  };
  const { error } = await supabase.from('sync_log').insert(log);
  if (!error) return null;

  const pending = getPendingSyncLogs();
  pending.push(log);
  const queueError = savePendingSyncLogs(pending);
  if (queueError) {
    console.error('Sync log could not be saved or queued for retry:', error.message, queueError);
  } else {
    console.warn('Sync log could not be saved and was queued for retry:', error.message);
  }
  return queueError
    ? `${error.message}; local retry queue failed: ${queueError}`
    : error.message;
}

export function syncPendingRecords(options = {}) {
  return withRecordSyncLock(() => syncPendingRecordsUnlocked(options));
}

async function syncPendingRecordsUnlocked({ includeShared = false } = {}) {
  if (!navigator.onLine) return { synced: 0, skipped: 'offline' };

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { synced: 0, skipped: 'not-signed-in' };

  const deviceId = getDeviceId();
  const results = { synced: 0, records: 0, backgroundSynced: 0, errors: [] };
  const pendingLogResult = await flushPendingSyncLogs();
  if (pendingLogResult.errors.length) {
    console.error('Previously queued sync logs are still waiting:', pendingLogResult.errors);
  }
  const reuploadExistingRecords = localStorage.getItem(FIELD_MAPPING_VERSION_KEY) !== FIELD_MAPPING_VERSION;

  for (const deletion of getPendingRecordDeletions()) {
    if (!deletion.created_by_user_id) continue;
    if (
      !includeShared &&
      String(deletion.created_by_user_id || '') !== String(session.user.id)
    ) continue;
    results.records++;
    const error = await deleteRemoteRecord(
      deletion.category,
      deletion.recordId,
      deletion.remoteExpected,
      deletion.created_by_user_id
    );
    if (error) {
      results.errors.push(`${deletion.category} #${deletion.recordId} delete: ${error}`);
      continue;
    }
    removeLegacyRecord(deletion.category, deletion.recordId);
    removePendingRecordDeletion(deletion.category, deletion.recordId);
    results.synced++;
  }

  // 1. Category storage (current app format)
  for (const [category, table] of Object.entries(TABLE_BY_CATEGORY)) {
    const storageKey = storageKeyForCategory(category);
    const records = getRecords(storageKey) || [];

    for (const record of records.filter(
      (item) =>
        Boolean(item.created_by_user_id) &&
        (includeShared ||
          isUnsynced(item) ||
          String(item.created_by_user_id || '') === String(session.user.id)) &&
        (reuploadExistingRecords || isUnsynced(item))
    )) {
      results.records++;
      updateRecordSyncStatus(storageKey, record.id, 'syncing', '', record);
      const err = await uploadRecord(
        category,
        table,
        deviceId,
        localIdForRecord(category, record),
        record,
        session.user.id
      );
      if (err) {
        updateRecordSyncStatus(storageKey, record.id, 'sync_failed', err, record);
        results.errors.push(`${table} #${record.id}: ${err}`);
        continue;
      }
      updateRecordSyncStatus(storageKey, record.id, 'synced', '', record);
      if (await clearBackgroundRecordSync(category, record.id, session.user.id)) {
        results.backgroundSynced++;
      }
      results.synced++;
    }
  }

  // 2. Legacy keys (older saves)
  for (const { key, category } of LEGACY_SOURCES) {
    const table = TABLE_BY_CATEGORY[category];
    const records = readLegacy(key);
    let changed = false;

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      if (!record.created_by_user_id) continue;
      if (getPendingRecordDeletions().some((deletion) =>
        deletion.category === category &&
        String(deletion.recordId) === String(record.id) &&
        String(deletion.created_by_user_id || '') === String(record.created_by_user_id || '')
      )) continue;
      if (
        !includeShared &&
        String(record.created_by_user_id || '') !== String(session.user.id)
      ) continue;
      if (!reuploadExistingRecords && !isUnsynced(record)) continue;

      results.records++;
      records[i] = { ...record, sync_status: 'syncing', sync_error: null };
      localStorage.setItem(key, JSON.stringify(records));
      const err = await uploadRecord(category, table, deviceId, `${key}:${record.id}`, record, session.user.id);
      if (err) {
        records[i] = { ...records[i], sync_status: 'sync_failed', sync_error: err };
        localStorage.setItem(key, JSON.stringify(records));
        results.errors.push(`${table} (${key}) #${record.id}: ${err}`);
        continue;
      }
      records[i] = {
        ...records[i],
        created_by_user_id: record.created_by_user_id,
        status: 'Synced',
        synced: true,
        sync_status: 'synced',
        sync_error: null,
      };
      changed = true;
      if (await clearBackgroundRecordSync(category, record.id, session.user.id)) {
        results.backgroundSynced++;
      }
      results.synced++;
    }

    if (changed) localStorage.setItem(key, JSON.stringify(records));
  }

  if (results.backgroundSynced) {
    await notifyBackgroundRecordSyncComplete(results.backgroundSynced);
  }

  const logError = await writeSyncLog(
    session.user.id,
    results.records,
    results.synced,
    results.errors.length > 0
  );
  if (logError) {
    console.warn('Record sync completed, but its log is waiting to sync:', logError);
  }

  if (results.errors.length) console.error('Sync errors:', results.errors);
  else localStorage.setItem(FIELD_MAPPING_VERSION_KEY, FIELD_MAPPING_VERSION);
  console.log(`Sync finished: ${results.synced} uploaded, ${results.errors.length} failed`);
  return results;
}

export function syncSingleRecord(category, record, options = {}) {
  return withRecordSyncLock(() => syncSingleRecordUnlocked(category, record, options));
}

async function syncSingleRecordUnlocked(category, record, { includeShared = false } = {}) {
  const table = TABLE_BY_CATEGORY[category];
  if (!table) return null;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return 'not-signed-in';
  if (!record.created_by_user_id) return 'record-owner-missing';
  const reconciledRecord =
    !includeShared &&
    String(record.created_by_user_id || '') !== String(session.user.id)
      ? { ...record, created_by_user_id: session.user.id }
      : record;

  if (!navigator.onLine) {
    if (includeShared) return 'offline';
    try {
      await queueOfflineRecord(category, table, reconciledRecord, session);
      return 'offline';
    } catch (error) {
      console.error('Could not queue the offline record for background sync:', error);
      return `offline-queue-failed: ${error.message || 'Unknown queue error.'}`;
    }
  }

  const storageKey = storageKeyForCategory(category);
  updateRecordSyncStatus(storageKey, reconciledRecord.id, 'syncing', '', reconciledRecord, session.user.id);
  const error = await uploadRecord(
    category,
    table,
    getDeviceId(),
    localIdForRecord(category, reconciledRecord),
    reconciledRecord,
    session.user.id
  );
  const logError = await writeSyncLog(session.user.id, 1, error ? 0 : 1, Boolean(error));
  if (error) {
    updateRecordSyncStatus(storageKey, reconciledRecord.id, 'sync_failed', error, reconciledRecord, session.user.id);
    return error;
  }
  updateRecordSyncStatus(storageKey, reconciledRecord.id, 'synced', '', reconciledRecord, session.user.id);
  if (await clearBackgroundRecordSync(category, reconciledRecord.id, session.user.id)) {
    await notifyBackgroundRecordSyncComplete(1);
  }
  if (logError) console.warn(`Record synced, but its log is queued for retry: ${logError}`);
  return null;
}

export async function syncPendingRecordDeletions({ includeShared = false } = {}) {
  if (!navigator.onLine) return { synced: 0, records: 0, skipped: 'offline', errors: [] };
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { synced: 0, records: 0, skipped: 'not-signed-in', errors: [] };

  const results = { synced: 0, records: 0, errors: [] };
  for (const deletion of getPendingRecordDeletions()) {
    const ownerId = String(deletion.created_by_user_id || '');
    if (!ownerId) {
      results.errors.push(`${deletion.category} #${deletion.recordId} delete: record owner is missing`);
      continue;
    }
    if (!includeShared && ownerId !== String(session.user.id)) continue;

    results.records += 1;
    const error = await deleteRemoteRecord(
      deletion.category,
      deletion.recordId,
      deletion.remoteExpected,
      ownerId
    );
    if (error) {
      results.errors.push(`${deletion.category} #${deletion.recordId} delete: ${error}`);
      continue;
    }
    removeLegacyRecord(deletion.category, deletion.recordId);
    removePendingRecordDeletion(deletion.category, deletion.recordId);
    results.synced += 1;
  }

  if (results.records > 0) {
    const logError = await writeSyncLog(
      session.user.id,
      results.records,
      results.synced,
      results.errors.length > 0
    );
    if (logError) console.error(`Record deletion sync completed, but its log is queued for retry: ${logError}`);
  }
  if (results.errors.length) console.error('Record deletion sync errors:', results.errors);
  return results;
}

export async function deleteRemoteRecord(
  category,
  localId,
  _remoteRecordExpected = false,
  ownerId = ''
) {
  if (!navigator.onLine) return 'offline';
  const table = TABLE_BY_CATEGORY[category];
  if (!table) return null;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return 'not-signed-in';

  const ownerIdToDelete = ownerId || session.user.id;
  const columnOwnerDelete = await supabase
    .from(table)
    .delete()
    .eq('data->>id', String(localId))
    .eq('created_by_user_id', ownerIdToDelete)
    .select('data');

  if (columnOwnerDelete.error && !isMissingOwnerColumnError(columnOwnerDelete.error)) {
    return columnOwnerDelete.error.message;
  }
  if (columnOwnerDelete.data?.length) return null;

  const payloadOwnerDelete = await supabase
    .from(table)
    .delete()
    .eq('data->>id', String(localId))
    .eq('data->>created_by_user_id', ownerIdToDelete)
    .select('data');

  if (payloadOwnerDelete.error) return payloadOwnerDelete.error.message;
  if (!payloadOwnerDelete.data?.length) {
    const { data: remainingRecords, error: checkError } = await supabase
      .from(table)
      .select('data')
      .eq('data->>id', String(localId))
      .eq('data->>created_by_user_id', ownerIdToDelete)
      .limit(1);
    if (checkError) return checkError.message;
    if (remainingRecords?.length) {
      return 'The shared record was not deleted. Check that the Supabase DELETE policy is enabled.';
    }
  }
  return null;
}

export async function getSharedHouseholdCountsByPurok() {
  const { data, error } = await supabase.rpc('get_shared_household_counts_by_purok');
  if (error) throw new Error(error.message);

  return (data || []).map((row) => ({
    purok: row.purok,
    count: Number(row.household_count),
  }));
}

export async function getSharedHouseholdCountsByPurokForMonth(monthKey) {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    throw new Error('Choose a valid month to filter household counts.');
  }
  const { data: rpcData, error: rpcError } = await supabase.rpc(
    'get_shared_household_counts_by_purok_for_month',
    { p_month: monthKey }
  );
  if (!rpcError) {
    const counts = new Map();
    (rpcData || []).forEach((row) => {
      const name = normalizePurokName(row.purok);
      if (name) counts.set(name, (counts.get(name) || 0) + Number(row.household_count || 0));
    });
    return Array.from(counts, ([purok, count]) => ({ purok, count }))
      .sort((left, right) => right.count - left.count || left.purok.localeCompare(right.purok, undefined, { numeric: true }))
      .slice(0, 10);
  }
  const [year, month] = monthKey.split('-').map(Number);
  const periodStart = new Date(year, month - 1, 1);
  const periodEnd = new Date(year, month, 1);
  const dateStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const dateEnd = `${periodEnd.getFullYear()}-${String(periodEnd.getMonth() + 1).padStart(2, '0')}-01`;
  const createdAtStart = periodStart.toISOString();
  const createdAtEnd = periodEnd.toISOString();
  const selectFields = [
    'resident_id',
    'purok',
    'visit_date',
    'created_at',
    'updated_at',
    'payload_visit_date:data->>visit_date',
    'payload_last_visit:data->>lastVisit',
  ].join(',');
  const pageSize = 1000;
  const readRows = async (buildQuery) => {
    const rows = [];
    let offset = 0;
    while (true) {
      const { data, error } = await buildQuery()
        .order('resident_id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error(`Could not load household records for ${monthKey}: ${error.message}`);
      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
      offset += pageSize;
    }
    return rows;
  };
  const baseQuery = () => supabase.from('residents').select(selectFields);
  const [visitDateRows, createdDateRows, payloadVisitDateRows, payloadLastVisitRows] =
    await Promise.all([
      readRows(() => baseQuery().gte('visit_date', dateStart).lt('visit_date', dateEnd)),
      readRows(() => baseQuery()
        .is('visit_date', null)
        .gte('created_at', createdAtStart)
        .lt('created_at', createdAtEnd)),
      readRows(() => baseQuery()
        .is('visit_date', null)
        .gte('data->>visit_date', dateStart)
        .lt('data->>visit_date', dateEnd)),
      readRows(() => baseQuery()
        .is('visit_date', null)
        .gte('data->>lastVisit', dateStart)
        .lt('data->>lastVisit', dateEnd)),
    ]);

  const rowsById = new Map();
  [
    ...visitDateRows,
    ...createdDateRows,
    ...payloadVisitDateRows,
    ...payloadLastVisitRows,
  ].forEach((row) => rowsById.set(String(row.resident_id), row));
  const counts = new Map();

  rowsById.forEach((row) => {
    const dateValue =
      row.visit_date ||
      row.payload_visit_date ||
      row.payload_last_visit ||
      row.created_at ||
      row.updated_at;
    if (!dateValue) return;
    const dateOnly = String(dateValue).match(/^(\d{4})-(\d{2})-(\d{2})/);
    const recordDate = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(dateValue);
    if (Number.isNaN(recordDate.getTime()) || recordDate < periodStart || recordDate >= periodEnd) return;

    const name = normalizePurokName(row.purok);
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  });

  return Array.from(counts, ([purok, count]) => ({ purok, count }))
    .sort((left, right) => right.count - left.count || left.purok.localeCompare(right.purok, undefined, { numeric: true }))
    .slice(0, 10);
}