import Dexie from 'dexie';
import { DEFAULT_MONTHLY_REPORT_LINES, mergeMonthlyReportLines } from './monthlyReportTemplate';
import { calculateAgeInYears } from './childGrowth';
import { formatVitaminADose } from './vitaminA';

/** Shared localStorage keys (Field Worker + Admin) */
export const STORAGE_KEYS = {
  residents: 'records_residents',
  environmental: 'records_environmental',
  infantfeeding: 'records_infantfeeding',
  lactatingwoman: 'records_lactatingwoman',
  pregnantwoman: 'records_pregnantwoman',
  monthlynatal: 'records_monthlynatal',
  monthlyReport: 'bns_admin_monthly_report',
  pendingVisits: 'pendingVisits',
  accountProfiles: 'nutrigrid_account_profiles',
  activeAccount: 'nutrigrid_active_account',
  pendingRecordDeletions: 'nutrigrid_pending_record_deletions',
};

const MONTHLY_REPORT_DELETED_SLUGS_KEY = 'bns_admin_monthly_report_deleted_slugs';
export const RECORDS_CHANGED_SIGNAL_KEY = 'nutrigrid_records_changed_at';

export function getDeletedMonthlyReportSlugs() {
  try {
    return new Set(JSON.parse(localStorage.getItem(MONTHLY_REPORT_DELETED_SLUGS_KEY) || '[]'));
  } catch (error) {
    console.error('Could not read deleted monthly report indicators:', error);
    return new Set();
  }
}

function updateDeletedMonthlyReportSlug(slug, deleted) {
  const slugs = getDeletedMonthlyReportSlugs();
  if (deleted) slugs.add(String(slug));
  else slugs.delete(String(slug));
  localStorage.setItem(MONTHLY_REPORT_DELETED_SLUGS_KEY, JSON.stringify([...slugs]));
}

const CATEGORY_TABLES = {
  [STORAGE_KEYS.residents]: 'residents',
  [STORAGE_KEYS.environmental]: 'environmental',
  [STORAGE_KEYS.infantfeeding]: 'infantfeeding',
  [STORAGE_KEYS.lactatingwoman]: 'lactatingwoman',
  [STORAGE_KEYS.pregnantwoman]: 'pregnantwoman',
  [STORAGE_KEYS.monthlynatal]: 'monthlynatal',
};

class NutriGridDatabase extends Dexie {
  constructor() {
    super('nutriGrid');
    this.version(1).stores({
      residents: 'id',
      environmental: 'id',
      infantfeeding: 'id',
      lactatingwoman: 'id',
      pregnantwoman: 'id',
      monthlynatal: 'id',
      syncQueue: '++queueId, category, recordId, updatedAt',
    });
    this.version(2).stores({
      residents: 'id',
      environmental: 'id',
      infantfeeding: 'id',
      lactatingwoman: 'id',
      pregnantwoman: 'id',
      monthlynatal: 'id',
      syncQueue: '++queueId, category, recordId, updatedAt',
      accounts: 'contact',
    });
  }
}

export const bnsDatabase = new NutriGridDatabase();

const tableForStorageKey = (key) =>
  CATEGORY_TABLES[key] ? bnsDatabase.table(CATEGORY_TABLES[key]) : null;

const PHOTO_FIELDS = ['photo_url', 'residents_photo', 'environmental_sanitation_photo'];
const photoCache = new Map();

function photoCacheKey(key, recordId, field) {
  return `${key}:${recordId}:${field}`;
}

function cacheRecordPhotos(key, records) {
  records.forEach((record) => {
    PHOTO_FIELDS.forEach((field) => {
      const cacheKey = photoCacheKey(key, record.id, field);
      if (Object.prototype.hasOwnProperty.call(record, field)) {
        if (record[field]) photoCache.set(cacheKey, record[field]);
        else photoCache.delete(cacheKey);
      }
    });
  });
}

function replaceCachedRecordPhotos(key, records) {
  const prefix = `${key}:`;
  Array.from(photoCache.keys())
    .filter((cacheKey) => cacheKey.startsWith(prefix))
    .forEach((cacheKey) => photoCache.delete(cacheKey));
  cacheRecordPhotos(key, records);
}

function withoutPhotos(records) {
  return records.map((record) => {
    const metadata = { ...record };
    PHOTO_FIELDS.forEach((field) => delete metadata[field]);
    return metadata;
  });
}

function readStoredRecords(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]');
  } catch {
    return [];
  }
}

function publishRecords(key, records) {
  replaceCachedRecordPhotos(key, records);
  localStorage.setItem(key, JSON.stringify(withoutPhotos(records)));
  window.dispatchEvent(new CustomEvent('bns-records-changed', { detail: { key } }));
}

function persistCategoryRecords(key, records, change) {
  const table = tableForStorageKey(key);
  if (!table) return Promise.resolve();
  if (change?.operation === 'delete') {
    return bnsDatabase.transaction('rw', table, () => table.delete(change.recordId));
  }
  if (['upsert', 'realtime-upsert', 'sync-status'].includes(change?.operation)) {
    const recordId = change.record?.id ?? change.recordId;
    const record = records.find((item) => String(item.id) === String(recordId));
    if (record) return bnsDatabase.transaction('rw', table, () => table.put(record));
  }
  return bnsDatabase.transaction('rw', table, async () => {
    await table.clear();
    if (records.length) await table.bulkPut(records);
  });
}

export async function initializeLocalDatabase() {
  await bnsDatabase.open();
  await Promise.all(Object.keys(CATEGORY_TABLES).map(async (key) => {
    const table = tableForStorageKey(key);
    const localStorageValue = localStorage.getItem(key);
    const indexedRecords = await table.toArray();
    if (localStorageValue !== null) {
      const indexedById = new Map(indexedRecords.map((record) => [String(record.id), record]));
      const localRecords = readStoredRecords(key).map((localRecord) => {
        const indexedRecord = indexedById.get(String(localRecord.id)) || {};
        const record = { ...indexedRecord, ...localRecord };
        PHOTO_FIELDS.forEach((field) => {
          if (
            !Object.prototype.hasOwnProperty.call(localRecord, field) &&
            indexedRecord[field]
          ) record[field] = indexedRecord[field];
        });
        return record;
      });
      replaceCachedRecordPhotos(key, localRecords);
      const localStorageRecords = JSON.stringify(withoutPhotos(localRecords));
      if (localStorageValue !== localStorageRecords) {
        localStorage.setItem(key, localStorageRecords);
      }
      const localIds = new Set(localRecords.map((record) => String(record.id)));
      const recordsToPersist = localRecords.filter((record) => {
        const indexedRecord = indexedById.get(String(record.id));
        return !indexedRecord ||
          JSON.stringify(withoutPhotos([record])[0]) !==
            JSON.stringify(withoutPhotos([indexedRecord])[0]);
      });
      const staleIds = indexedRecords
        .filter((record) => !localIds.has(String(record.id)))
        .map((record) => record.id);
      if (recordsToPersist.length || staleIds.length) {
        await bnsDatabase.transaction('rw', table, async () => {
          if (recordsToPersist.length) await table.bulkPut(recordsToPersist);
          if (staleIds.length) await table.bulkDelete(staleIds);
        });
      }
      return;
    }

    if (indexedRecords.length) {
      publishRecords(key, indexedRecords);
      return;
    }

    const legacyRecords = readStoredRecords(key);
    if (legacyRecords.length) {
      replaceCachedRecordPhotos(key, legacyRecords);
      localStorage.setItem(key, JSON.stringify(withoutPhotos(legacyRecords)));
      await table.bulkPut(legacyRecords);
    }
  }));

  const accounts = await bnsDatabase.table('accounts').toArray();
  if (accounts.length) {
    localStorage.setItem(
      STORAGE_KEYS.accountProfiles,
      JSON.stringify(accounts.map(({ fullName, age, contact, createdAt }) => ({
        fullName,
        age,
        contact,
        createdAt,
      })))
    );
  }
}

export async function queueBackgroundRecordSync(entry) {
  const isInstalledPwa =
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    navigator.standalone === true;
  if (!isInstalledPwa) return false;

  await bnsDatabase.open();
  const queue = bnsDatabase.table('syncQueue');
  const existing = await queue.where('category').equals(entry.category).toArray();
  const matching = existing.filter(
    (item) =>
      String(item.recordId) === String(entry.recordId) &&
      String(item.userId) === String(entry.userId)
  );
  if (matching.length) await queue.bulkDelete(matching.map((item) => item.queueId));
  await queue.add(entry);

  if (!('serviceWorker' in navigator)) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration || !('sync' in registration)) return false;
    await registration.sync.register('sync-records');
    return true;
  } catch (error) {
    console.warn('Offline record saved, but background sync could not be registered:', error);
    return false;
  }
}

export async function removeBackgroundRecordSync(category, recordId, userId) {
  await bnsDatabase.open();
  const queue = bnsDatabase.table('syncQueue');
  const matching = (await queue.where('category').equals(category).toArray()).filter(
    (item) =>
      String(item.recordId) === String(recordId) &&
      String(item.userId) === String(userId)
  );
  if (!matching.length) return false;
  await queue.bulkDelete(matching.map((item) => item.queueId));
  return true;
}

export async function notifyBackgroundRecordSyncComplete(count) {
  if (
    count < 1 ||
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted' ||
    !('serviceWorker' in navigator)
  ) return false;

  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) return false;
    await registration.showNotification('NutriGrid data synced', {
      body: `${count} offline ${count === 1 ? 'record was' : 'records were'} synced to the Admin Dashboard.`,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: `nutrigrid-record-sync-${Date.now()}`,
      data: { url: '/' },
    });
    return true;
  } catch (error) {
    console.error('Could not show the offline record sync notification:', error);
    return false;
  }
}

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function derivePasswordHash(password, salt) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure local account storage is unavailable in this browser context. Open the installed app or use HTTPS.');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' },
    key,
    256
  );
}

export async function registerLocalAccount({ fullName, age, contact, password }) {
  const normalizedContact = contact.trim().toLowerCase();
  const accounts = bnsDatabase.table('accounts');
  if (await accounts.get(normalizedContact)) {
    throw new Error('An account with this email or phone number is already registered on this device.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const passwordHash = await derivePasswordHash(password, salt);
  const account = {
    contact: normalizedContact,
    fullName: fullName.trim(),
    age: Number(age),
    passwordSalt: toHex(salt),
    passwordHash: toHex(passwordHash),
    createdAt: new Date().toISOString(),
  };
  await accounts.add(account);
  const profiles = getRecords(STORAGE_KEYS.accountProfiles);
  profiles.push({
    fullName: account.fullName,
    age: account.age,
    contact: account.contact,
    createdAt: account.createdAt,
  });
  localStorage.setItem(STORAGE_KEYS.accountProfiles, JSON.stringify(profiles));
  return { email: account.contact, fullName: account.fullName, age: account.age };
}

export async function authenticateLocalAccount({ contact, password }) {
  const normalizedContact = contact.trim().toLowerCase();
  const account = await bnsDatabase.table('accounts').get(normalizedContact);
  if (!account) throw new Error('No account is saved on this device for that email or phone number. Register while online first.');

  const salt = Uint8Array.from(account.passwordSalt.match(/.{2}/g), (byte) => parseInt(byte, 16));
  const actualHash = toHex(await derivePasswordHash(password, salt));
  let difference = actualHash.length ^ account.passwordHash.length;
  for (let index = 0; index < Math.min(actualHash.length, account.passwordHash.length); index += 1) {
    difference |= actualHash.charCodeAt(index) ^ account.passwordHash.charCodeAt(index);
  }
  if (difference !== 0) throw new Error('The password is incorrect.');

  return { email: account.contact, fullName: account.fullName, age: account.age };
}

export async function restoreLocalSession() {
  const contact = localStorage.getItem(STORAGE_KEYS.activeAccount);
  if (!contact) return null;

  const account = await bnsDatabase.table('accounts').get(contact);
  if (!account) {
    localStorage.removeItem(STORAGE_KEYS.activeAccount);
    return null;
  }

  return { email: account.contact, fullName: account.fullName, age: account.age };
}

export function saveLocalSession(userData) {
  localStorage.setItem(STORAGE_KEYS.activeAccount, userData.email.toLowerCase());
}

export function clearLocalSession() {
  localStorage.removeItem(STORAGE_KEYS.activeAccount);
}

export function getRecords(key) {
  const records = readStoredRecords(key);
  cacheRecordPhotos(key, records);
  return records.map((record) => {
    const hydrated = { ...record };
    PHOTO_FIELDS.forEach((field) => {
      const cachedPhoto = photoCache.get(photoCacheKey(key, record.id, field));
      if (cachedPhoto && !hydrated[field]) hydrated[field] = cachedPhoto;
    });
    return hydrated;
  });
}

export async function getRecordsWithPhotos(key) {
  const records = getRecords(key);
  const table = tableForStorageKey(key);
  if (!table || records.length === 0) return records;

  const indexedRecords = await table.toArray();
  const indexedById = new Map(indexedRecords.map((record) => [String(record.id), record]));
  const hydratedRecords = records.map((record) => {
    const indexedRecord = indexedById.get(String(record.id)) || {};
    const hydrated = { ...record };
    PHOTO_FIELDS.forEach((field) => {
      if (!hydrated[field] && indexedRecord[field]) hydrated[field] = indexedRecord[field];
    });
    return hydrated;
  });
  cacheRecordPhotos(key, hydratedRecords);
  return hydratedRecords;
}

export function setRecords(key, records, change = null) {
  publishRecords(key, records);
  const persistence = persistCategoryRecords(key, records, change);
  persistence.catch((error) => {
    console.error(`Could not persist ${key} in IndexedDB:`, error);
  });
  if (change) {
    window.dispatchEvent(new CustomEvent('bns-records-changed', { detail: { key, ...change } }));
    persistence.then(
      () => {
        try {
          localStorage.setItem(RECORDS_CHANGED_SIGNAL_KEY, `${Date.now()}-${Math.random()}`);
        } catch (error) {
          console.error('Could not notify other tabs about the record change:', error);
        }
      },
      () => {}
    );
  }
  return persistence;
}

export function getRecordSyncStatus(record) {
  if (record?.synced === true || String(record?.status || '').toLowerCase() === 'synced') {
    return 'synced';
  }
  const status = String(record?.sync_status || '').toLowerCase();
  if (['pending_sync', 'syncing', 'synced', 'sync_failed'].includes(status)) return status;
  return 'pending_sync';
}

export function updateRecordSyncStatus(
  key,
  recordId,
  syncStatus,
  syncError = '',
  expectedRecord = null,
  ownerUserId = ''
) {
  const records = getRecords(key);
  let updated = false;
  const nextRecords = records.map((record) => {
    if (String(record.id) !== String(recordId)) return record;
    if (
      expectedRecord &&
      String(expectedRecord.id || recordId) !== String(recordId) &&
      expectedRecord.id != null
    ) return record;

    updated = true;
    return {
      ...record,
      ...(ownerUserId ? { created_by_user_id: ownerUserId } : {}),
      sync_status: syncStatus,
      sync_error: syncError || null,
      ...(syncStatus === 'synced' ? { synced: true, status: 'Synced' } : {}),
    };
  });
  if (updated) setRecords(key, nextRecords, { operation: 'sync-status', recordId: String(recordId) });
  return updated;
}

export function deleteRecordById(key, id) {
  const records = getRecords(key);
  const recordToDelete = records.find((record) => String(record.id) === String(id));
  if (categoryIdForStorageKey(key) === 'monthlyreport' && recordToDelete?.slug) {
    updateDeletedMonthlyReportSlug(recordToDelete.slug, true);
  }
  setRecords(
    key,
    records.filter((r) => String(r.id) !== String(id)),
    { operation: 'delete', recordId: recordToDelete?.id ?? id }
  );
}

export function upsertRecord(key, record) {
  const category = categoryIdForStorageKey(key);
  if (category) removePendingRecordDeletion(category, record.id);
  if (category === 'monthlyreport' && record.slug) {
    updateDeletedMonthlyReportSlug(record.slug, false);
  }
  const list = getRecords(key);
  const idx = category === 'monthlyreport' && record.slug
    ? list.findIndex((r) => String(r.slug) === String(record.slug))
    : list.findIndex((r) => String(r.id) === String(record.id));
  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      ...record,
      updated_at: record.updated_at || new Date().toISOString(),
    };
  } else {
    list.push(record);
  }
  return setRecords(key, list, { operation: 'upsert', record });
}

export function getPendingRecordDeletions() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.pendingRecordDeletions) || '[]');
  } catch (error) {
    console.error('Could not read pending record deletions:', error);
    return [];
  }
}

export function queueRecordDeletion(
  category,
  recordId,
  remoteExpected = false,
  createdByUserId = ''
) {
  const deletions = getPendingRecordDeletions();
  const existing = deletions.find(
    (item) => item.category === category && String(item.recordId) === String(recordId)
  );
  if (existing) {
    existing.remoteExpected = existing.remoteExpected || remoteExpected;
    existing.created_by_user_id = createdByUserId || existing.created_by_user_id || '';
  } else {
    deletions.push({
      category,
      recordId: String(recordId),
      remoteExpected,
      created_by_user_id: createdByUserId,
      queuedAt: new Date().toISOString(),
    });
  }
  localStorage.setItem(STORAGE_KEYS.pendingRecordDeletions, JSON.stringify(deletions));
}

export function removePendingRecordDeletion(category, recordId) {
  const deletions = getPendingRecordDeletions().filter(
    (item) => item.category !== category || String(item.recordId) !== String(recordId)
  );
  localStorage.setItem(STORAGE_KEYS.pendingRecordDeletions, JSON.stringify(deletions));
}

export function nextRecordId() {
  return Date.now();
}

const CATEGORY_STORAGE_MAP = {
  residents: STORAGE_KEYS.residents,
  environmental: STORAGE_KEYS.environmental,
  infantfeeding: STORAGE_KEYS.infantfeeding,
  lactatingwoman: STORAGE_KEYS.lactatingwoman,
  pregnantwoman: STORAGE_KEYS.pregnantwoman,
  monthlynatal: STORAGE_KEYS.monthlynatal,
  monthlyreport: STORAGE_KEYS.monthlyReport,
};

export function storageKeyForCategory(categoryId) {
  return CATEGORY_STORAGE_MAP[categoryId] || `records_${categoryId}`;
}

export function categoryIdForStorageKey(storageKey) {
  return (
    Object.entries(CATEGORY_STORAGE_MAP).find(([, key]) => key === storageKey)?.[0] || null
  );
}

const NON_SEARCHABLE_FIELDS = new Set([
  'id',
  'created_at',
  'updated_at',
  'created_by_user_id',
  'synced',
  'status',
  'no',
  '_raw',
  'photo_url',
  'residents_photo',
  'environmental_sanitation_photo',
  'gps_lat',
  'gps_lng',
]);

const SEARCH_FIELDS_BY_CATEGORY = {
  residents: ['household_head', 'purok', 'total_members', 'visit_date', 'head', 'members', 'lastVisit'],
  environmental: [
    'purok', 'household_head', 'total_hh', 'total_families', 'compost_pit', 'garbage_collect', 'garbage_others',
    'water_level_i', 'water_level_ii', 'water_level_iii', 'without_potable_water',
    'toilet_sanitary', 'toilet_not_sanitary', 'selling_iodized_sari', 'selling_fortified_grocery',
    'selling_fortified_sari', 'selling_fortified_carenderia', 'selling_fortified_hotel',
    'establishments_bakery', 'establishments_carenderia', 'establishments_restaurant',
    'totalHH', 'totalFamilies', 'garbageCompostPit', 'garbageCollect', 'garbageOthers',
    'waterLevelI', 'waterLevelII', 'waterLevelIII', 'withoutPotableWater', 'toiletWithSanitary',
    'toiletWithoutSanitary', 'iodizedSaltSariSari', 'fortifiedFoodsGrocery', 'estBakery',
    'estCarenderia', 'estRestaurant',
  ],
  infantfeeding: [
    'purok', 'visit_date', 'mother_name', 'child_name', 'feeding_1_week', 'feeding_1_month',
    'feeding_2_month', 'feeding_3_month', 'feeding_4_month', 'feeding_5_month',
    'feeding_6_month', 'feeding_7_month', 'feeding_8_month',
    'motherName', 'childName', 'week1', 'month1', 'month2', 'month3', 'month4', 'month5',
    'month6', 'month7', 'month8',
  ],
  lactatingwoman: [
    'purok', 'date_of_registration', 'family_serial_number', 'last_name', 'first_name',
    'middle_name', 'spouse_name', 'contact_number', 'birthday', 'age', 'civil_status',
    'philhealth_member', 'four_ps_beneficiary', 'weight', 'height', 'bmi', 'muac',
    'date_delivered', 'dateRegistration', 'familySerial', 'lastName', 'firstName',
    'middleName', 'spouseName', 'contactNumber', 'civilStatus', 'philhealth', 'fourPs',
    'wt', 'ht', 'dateDelivered',
    'iron_folic_acid', 'vitamin_a', 'vitamin_a_count',
  ],
  pregnantwoman: [
    'purok', 'date_of_registration', 'family_serial_number', 'last_name', 'first_name',
    'middle_name', 'spouse_name', 'contact_number', 'birthday', 'age', 'civil_status', 'lmp',
    'expected_date_of_delivery', 'philhealth_member', 'four_ps_beneficiary', 'weight', 'height',
    'bmi', 'muac', 'dateRegistration', 'familySerial', 'lastName', 'firstName', 'middleName',
    'spouseName', 'contactNumber', 'civilStatus', 'expectedDelivery', 'philhealth', 'fourPs',
    'wt', 'ht', 'iron_folic_acid', 'iron_folic_acid_type',
    'ironFolicAcid', 'ironFolicAcidType',
  ],
  monthlynatal: [
    'purok', 'mother_name', 'mother_birthday', 'mother_age', 'child_name', 'sex', 'dob', 'birth_weight', 'birth_weight_kg',
    'dow', 'weight_kg', 'length_cm', 'height_cm', 'aim', 'w_a', 'h_a', 'w_l_h',
    'iron_status', 'iron_given', 'vitamin_a', 'vitamin_a_count', 'fully_immunized', 'newborn_babies', 'remarks', 'notes', 'month', 'motherName', 'childName',
    'birthWeight', 'weight', 'length', 'height', 'wA', 'hA', 'wLH', 'ironStatus',
  ],
};

function getCategorySearchFields(categoryId) {
  if (!categoryId) return null;
  const normalized = String(categoryId).toLowerCase();
  return SEARCH_FIELDS_BY_CATEGORY[normalized] || null;
}

function recordHasSearchMatch(data, query, categoryId) {
  const fields = getCategorySearchFields(categoryId);
  const searchableData = fields
    ? Object.fromEntries(fields.filter((field) => field in data).map((field) => [field, data[field]]))
    : data;
  return Object.entries(searchableData).some(([field, value]) => valueMatchesQuery(value, query, 0, field));
}

function isNonSearchableField(fieldName) {
  const normalized = fieldName.toLowerCase();
  return (
    NON_SEARCHABLE_FIELDS.has(normalized) ||
    normalized.endsWith('_id') ||
    normalized === 'uuid' ||
    normalized === 'user_id'
  );
}

function valueMatchesQuery(value, q, depth = 0, fieldName = '') {
  if (value == null || depth > 4) return false;
  if (isNonSearchableField(fieldName)) return false;
  if (typeof value === 'object') {
    if (Array.isArray(value)) {
      return value.some((item) => valueMatchesQuery(item, q, depth + 1, fieldName));
    }
    return Object.entries(value).some(([key, item]) =>
      valueMatchesQuery(item, q, depth + 1, key)
    );
  }
  return String(value).toLowerCase().includes(q);
}

export function recordMatchesSearch(record, query) {
  if (!query.trim()) return true;
  const q = query.trim().toLowerCase();
  const categoryId = record.categoryId || record.category;
  if (record.data && typeof record.data === 'object') {
    return recordHasSearchMatch(record.data, q, categoryId);
  }
  return recordHasSearchMatch(record, q, categoryId);
}

export function filterRecordsBySearch(records, query) {
  if (!query.trim()) return records;
  return records.filter((r) => recordMatchesSearch(r, query));
}

/** Categories included in global search (field worker + admin) */
export const SEARCH_CATALOG = [
  { categoryId: 'residents', storageKey: STORAGE_KEYS.residents, categoryName: 'Residents', tab: 'residents' },
  {
    categoryId: 'environmental',
    storageKey: STORAGE_KEYS.environmental,
    categoryName: 'Environmental Sanitation',
    tab: 'environmentalSanitation',
  },
  { categoryId: 'infantfeeding', storageKey: STORAGE_KEYS.infantfeeding, categoryName: 'Infant Feeding', tab: 'infantFeeding' },
  { categoryId: 'lactatingwoman', storageKey: STORAGE_KEYS.lactatingwoman, categoryName: 'Lactating Woman', tab: 'lactatingWoman' },
  { categoryId: 'pregnantwoman', storageKey: STORAGE_KEYS.pregnantwoman, categoryName: 'Pregnant Woman', tab: 'pregnantWoman' },
  { categoryId: 'monthlynatal', storageKey: STORAGE_KEYS.monthlynatal, categoryName: 'Monthly Natality', tab: 'monthlyNatality' },
  {
    categoryId: 'monthlyReport',
    storageKey: STORAGE_KEYS.monthlyReport,
    categoryName: 'Monthly Report',
    tab: 'monthlyReport',
  },
];

export function getRecordDisplayTitle(data = {}) {
  return (
    data.household_head ||
    data.mother_name ||
    data.child_name ||
    [data.first_name, data.last_name].filter(Boolean).join(' ') ||
    data.purok ||
    data.subcategory ||
    data.category ||
    'Record'
  );
}

/** Flat list of all saved records for type-ahead search */
export function buildSavedRecords() {
  const saved = [];
  SEARCH_CATALOG.forEach(({ categoryId, storageKey, categoryName, tab }) => {
    getRecords(storageKey).forEach((record) => {
      saved.push({
        id: record.id,
        categoryId,
        categoryName,
        tab,
        data: record,
        timestamp: record.created_at || record.visit_date || record.date_of_registration || '',
        synced: Boolean(record.synced),
      });
    });
  });
  return saved;
}

/**
 * Case-insensitive, partial search over categories and user-facing record fields.
 */
export function performRecordSearch(savedRecords, query) {
  if (query.trim() === '') return [];

  const lowerQuery = query.trim().toLowerCase();

  return savedRecords.filter((record) => {
    return recordHasSearchMatch(record.data || {}, lowerQuery, record.categoryId);
  });
}

export function countPendingAcrossCategories() {
  const keys = [
    STORAGE_KEYS.residents,
    STORAGE_KEYS.environmental,
    STORAGE_KEYS.infantfeeding,
    STORAGE_KEYS.lactatingwoman,
    STORAGE_KEYS.pregnantwoman,
    STORAGE_KEYS.monthlynatal,
  ];
  let pending = 0;
  keys.forEach((key) => {
    getRecords(key).forEach((r) => {
      if (!r.synced) pending += 1;
    });
  });
  const visits = getRecords(STORAGE_KEYS.pendingVisits).filter((v) => !v.synced);
  const queuedDeletions = getPendingRecordDeletions().length;
  return pending + visits.length + queuedDeletions;
}

// --- Admin table mappers (read from field-worker shape) ---

export function sortRecordsNewestFirst(records) {
  const timestamp = (record) => {
    const updatedAtDates = [
      record.updated_at,
      record._raw?.updated_at,
      record.data?.updated_at,
      record._raw?.data?.updated_at,
    ]
      .filter((value) => value && !Number.isNaN(Date.parse(value)))
      .map((value) => Date.parse(value));
    if (updatedAtDates.length) return Math.max(...updatedAtDates);

    const date = [
      record.created_at,
      record._raw?.created_at,
      record.data?.created_at,
      record.visit_date,
      record.date_of_registration,
      record.dow,
      record.month,
    ].find((value) => value && !Number.isNaN(Date.parse(value)));
    return date ? Date.parse(date) : 0;
  };
  return [...records].sort((left, right) =>
    timestamp(right) - timestamp(left) ||
    String(right.id ?? '').localeCompare(String(left.id ?? ''), undefined, { numeric: true })
  );
}

export function isRecordEdited(record) {
  const explicitEdit = [
    record?.last_edited_at,
    record?._raw?.last_edited_at,
    record?.data?.last_edited_at,
  ].some((value) => value && !Number.isNaN(Date.parse(value)));
  if (explicitEdit) return true;

  const updatedAt = [
    record?.updated_at,
    record?._raw?.updated_at,
    record?.data?.updated_at,
  ]
    .filter((value) => value && !Number.isNaN(Date.parse(value)))
    .map((value) => Date.parse(value));
  const createdAt = [
    record?.created_at,
    record?._raw?.created_at,
    record?.data?.created_at,
  ]
    .filter((value) => value && !Number.isNaN(Date.parse(value)))
    .map((value) => Date.parse(value));

  if (!updatedAt.length || !createdAt.length) return false;
  return Math.max(...updatedAt) - Math.min(...createdAt) > 1000;
}

export function toAdminResidents(records) {
  return sortRecordsNewestFirst(records).map((r, i) => ({
    id: r.id ?? i + 1,
    purok: r.purok || '—',
    head: r.household_head || '—',
    members: r.total_members ?? '—',
    status: r.synced ? 'Synced' : 'Pending',
    lastVisit: r.visit_date || (r.created_at ? r.created_at.split('T')[0] : '—'),
    notes: r.notes || '—',
    _raw: {
      ...r,
      photo_url: r.photo_url || r.residents_photo || null,
    },
  }));
}

export function fromAdminResident(row) {
  const raw = row._raw || {};
  return {
    ...raw,
    photo_url: raw.photo_url || raw.residents_photo || row.photo_url || null,
    id: row.id || nextRecordId(),
    category: 'residents',
    purok: row.purok,
    household_head: row.head,
    total_members: row.members,
    visit_date: row.lastVisit,
    notes: row.notes === '—' ? '' : row.notes,
    synced: row.status === 'Synced',
    status: 'pending',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

export function toAdminInfantFeeding(records) {
  return sortRecordsNewestFirst(records).map((r, i) => ({
    id: r.id ?? i + 1,
    no: String(i + 1).padStart(2, '0'),
    purok: r.purok || '—',
    visitDate: r.visit_date || '—',
    motherName: r.mother_name || '—',
    childName: r.child_name || '—',
    week1: r.feeding_1_week || '—',
    month1: r.feeding_1_month || '—',
    month2: r.feeding_2_month || '—',
    month3: r.feeding_3_month || '—',
    month4: r.feeding_4_month || '—',
    month5: r.feeding_5_month || '—',
    month6: r.feeding_6_month || '—',
    month7: r.feeding_7_month || '—',
    month8: r.feeding_8_month || '—',
    notes: r.notes || '—',
    status: r.status || (r.synced ? 'Synced' : 'Pending'),
    _raw: r,
  }));
}

export function fromAdminInfantFeeding(row) {
  const raw = row._raw || {};
  return {
    ...raw,
    id: row.id || nextRecordId(),
    category: 'infantfeeding',
    purok: row.purok,
    visit_date: row.visitDate === '—' ? '' : row.visitDate,
    mother_name: row.motherName,
    child_name: row.childName,
    feeding_1_week: row.week1,
    feeding_1_month: row.month1,
    feeding_2_month: row.month2,
    feeding_3_month: row.month3,
    feeding_4_month: row.month4,
    feeding_5_month: row.month5,
    feeding_6_month: row.month6,
    feeding_7_month: row.month7,
    feeding_8_month: row.month8,
    notes: row.notes === '—' ? '' : row.notes,
    synced: false,
    status: 'pending',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

export function toAdminLactating(records) {
  return sortRecordsNewestFirst(records).map((r, i) => ({
    id: r.id ?? i + 1,
    no: i + 1,
    purok: r.purok || '—',
    dateRegistration: r.date_of_registration || '—',
    familySerial: r.family_serial_number || '—',
    lastName: r.last_name || '—',
    firstName: r.first_name || '—',
    middleName: r.middle_name || '—',
    spouseName: r.spouse_name || '—',
    contactNumber: r.contact_number || '—',
    birthday: r.birthday || '—',
    age: r.age ?? '—',
    civilStatus: r.civil_status || '—',
    philhealth: r.philhealth_member || '—',
    fourPs: r.four_ps_beneficiary || '—',
    wt: r.weight ?? '—',
    ht: r.height ?? '—',
    bmi: r.bmi ?? '—',
    muac: r.muac ?? '—',
    ironFolicAcid: r.iron_folic_acid || '—',
    vitaminAStatus: r.vitamin_a === 'Post-partum Women (200,000 IU)' ? 'Given' : 'Not Given',
    vitaminADose: r.vitamin_a === 'Post-partum Women (200,000 IU)'
      ? formatVitaminADose(r.vitamin_a_count)
      : '—',
    dateDelivered: r.date_delivered || '—',
    notes: r.notes || '—',
    status: r.status || (r.synced ? 'Synced' : 'Pending'),
    _raw: r,
  }));
}

export function fromAdminLactating(row) {
  const raw = row._raw || {};
  return {
    ...raw,
    id: row.id || nextRecordId(),
    category: 'lactatingwoman',
    purok: row.purok,
    date_of_registration: row.dateRegistration,
    family_serial_number: row.familySerial,
    last_name: row.lastName,
    first_name: row.firstName,
    middle_name: row.middleName,
    spouse_name: row.spouseName,
    contact_number: row.contactNumber,
    birthday: row.birthday,
    age: row.age,
    civil_status: row.civilStatus,
    philhealth_member: row.philhealth,
    four_ps_beneficiary: row.fourPs,
    weight: row.wt,
    height: row.ht,
    bmi: row.bmi,
    muac: row.muac,
    iron_folic_acid: row.ironFolicAcid,
    vitamin_a: row.vitaminAStatus === 'Post-partum Women (200,000 IU)' ||
      row.vitaminAStatus === 'Given'
      ? 'Post-partum Women (200,000 IU)'
      : 'Not Given',
    vitamin_a_count: row.vitaminAStatus === 'Given'
      ? String(row.vitaminADose || '').replace(/\D/g, '')
      : row.vitaminAStatus === 'Post-partum Women (200,000 IU)'
        ? String(row.vitaminADose || '').replace(/\D/g, '')
        : '',
    date_delivered: row.dateDelivered,
    notes: row.notes === '—' ? '' : row.notes,
    synced: false,
    status: 'pending',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

export function toAdminPregnant(records) {
  return sortRecordsNewestFirst(records).map((r, i) => ({
    id: r.id ?? i + 1,
    no: i + 1,
    purok: r.purok || '—',
    dateRegistration: r.date_of_registration || '—',
    familySerial: r.family_serial_number || '—',
    lastName: r.last_name || '—',
    firstName: r.first_name || '—',
    middleName: r.middle_name || '—',
    spouseName: r.spouse_name || '—',
    contactNumber: r.contact_number || '—',
    birthday: r.birthday || '—',
    age: r.age ?? '—',
    civilStatus: r.civil_status || '—',
    lmp: r.lmp || '—',
    expectedDelivery: r.expected_date_of_delivery || '—',
    philhealth: r.philhealth_member || '—',
    fourPs: r.four_ps_beneficiary || '—',
    wt: r.weight ?? '—',
    ht: r.height ?? '—',
    bmi: r.bmi ?? '—',
    muac: r.muac ?? '—',
    ironFolicAcid: r.iron_folic_acid || '—',
    ironFolicAcidType: r.iron_folic_acid_type || '—',
    notes: r.notes || '—',
    status: r.status || (r.synced ? 'Synced' : 'Pending'),
    _raw: r,
  }));
}

export function fromAdminPregnant(row) {
  const raw = row._raw || {};
  return {
    ...raw,
    id: row.id || nextRecordId(),
    category: 'pregnantwoman',
    purok: row.purok,
    date_of_registration: row.dateRegistration,
    family_serial_number: row.familySerial,
    last_name: row.lastName,
    first_name: row.firstName,
    middle_name: row.middleName,
    spouse_name: row.spouseName,
    contact_number: row.contactNumber,
    birthday: row.birthday,
    age: row.age,
    civil_status: row.civilStatus,
    lmp: row.lmp,
    expected_date_of_delivery: row.expectedDelivery,
    philhealth_member: row.philhealth,
    four_ps_beneficiary: row.fourPs,
    weight: row.wt,
    height: row.ht,
    bmi: row.bmi,
    muac: row.muac,
    iron_folic_acid: row.ironFolicAcid,
    iron_folic_acid_type: row.ironFolicAcidType,
    notes: row.notes === '—' ? '' : row.notes,
    synced: false,
    status: 'pending',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

export function toAdminNatality(records) {
  return sortRecordsNewestFirst(records).map((r, i) => ({
    id: r.id ?? i + 1,
    no: i + 1,
    purok: r.purok || '—',
    motherName: r.mother_name || '—',
    motherBirthday: r.mother_birthday || '—',
    motherAge: calculateAgeInYears(r.mother_birthday) || r.mother_age || '—',
    childName: r.child_name || '—',
    sex: r.sex === 'boys' ? 'Male' : r.sex === 'girls' ? 'Female' : '—',
    dob: r.dob || '—',
    birthWeight: r.birth_weight ?? r.birth_weight_kg ?? '—',
    dow: r.dow || '—',
    weight: r.weight_kg ?? '—',
    length: r.length_cm ?? '—',
    height: r.height_cm ?? '—',
    aim: r.aim ?? '—',
    wA: r.w_a || '—',
    hA: r.h_a || '—',
    wLH: r.w_l_h || '—',
    ironStatus: r.iron_status || r.iron_given || '—',
    vitaminA: r.vitamin_a || '—',
    vitaminACount: formatVitaminADose(r.vitamin_a_count),
    fullyImmunized: r.fully_immunized ? 'Yes' : 'No',
    newbornBabies: r.newborn_babies ? 'Yes' : 'No',
    remarks: r.remarks || r.notes || '—',
    month: r.month || '—',
    status: r.status || (r.synced ? 'Synced' : 'Pending'),
    _raw: r,
  }));
}

export function fromAdminNatality(row) {
  const raw = row._raw || {};
  return {
    ...raw,
    id: row.id || nextRecordId(),
    category: 'monthlynatal',
    purok: row.purok,
    mother_birthday: row.motherBirthday === '—' ? '' : row.motherBirthday,
    mother_age: row.motherAge === '—' ? '' : row.motherAge,
    birth_weight: row.birthWeight,
    mother_name: row.motherName,
    child_name: row.childName,
    sex: row.sex === 'Male' ? 'boys' : row.sex === 'Female' ? 'girls' : '',
    dob: row.dob,
    dow: row.dow,
    weight_kg: row.weight,
    length_cm: row.length,
    height_cm: row.height,
    aim: row.aim,
    w_a: row.wA,
    h_a: row.hA,
    w_l_h: row.wLH,
    iron_status: row.ironStatus,
    vitamin_a: row.vitaminA,
    vitamin_a_count: String(row.vitaminACount || '').replace(/\D/g, ''),
    fully_immunized: row.fullyImmunized === 'Yes',
    newborn_babies: row.newbornBabies === 'Yes',
    remarks: row.remarks,
    month: row.month,
    synced: false,
    status: 'pending',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

export function fromAdminEnvironmental(row) {
  const raw = row._raw || {};
  const asBool = (v) => Number(v) > 0;
  return {
    ...raw,
    id: row.id || nextRecordId(),
    category: 'environmental',
    purok: row.purok,
    total_hh: Number(row.totalHH) || raw.total_hh || 0,
    total_families: Number(row.totalFamilies) || raw.total_families || 0,
    male_count: Number(row.maleCount) || raw.male_count || 0,
    female_count: Number(row.femaleCount) || raw.female_count || 0,
    total_population: Number(row.totalPopulation) || raw.total_population || 0,
    hh_with_occupation: Number(row.hhWithOccupation) || raw.hh_with_occupation || 0,
    electricity_owned: asBool(row.electricityOwned),
    electricity_connected: asBool(row.electricityConnected),
    has_veg_garden: asBool(row.vegetableGarden),
    has_herbal_garden: asBool(row.herbalGarden),
    has_backyard_poultry: asBool(row.backyardPoultry),
    has_swine: asBool(row.swine),
    has_fish_pond: asBool(row.fishPond),
    uses_iodized_salt: asBool(row.usesIodizedSalt),
    has_malunggay_tree: asBool(row.malunggayTree),
    child_re: asBool(row.childReceivingRe),
    father_re: asBool(row.fatherReceivingRe),
    household_nonsmoker: asBool(row.householdNonsmoker),
    household_smoker: asBool(row.householdSmoker),
    water_source: row.waterSource || raw.water_source || '',
    toilet_type: row.toiletType || raw.toilet_type || '',
    toilet_communal: asBool(row.toiletCommunal),
    toilet_none: asBool(row.toiletNone),
    compost_pit: asBool(row.garbageCompostPit),
    garbage_collect: asBool(row.garbageCollect),
    garbage_others: asBool(row.garbageOthers),
    water_level_i: asBool(row.waterLevelI),
    water_level_ii: asBool(row.waterLevelII),
    water_level_iii: asBool(row.waterLevelIII),
    without_potable_water: asBool(row.withoutPotableWater),
    toilet_sanitary: asBool(row.toiletWithSanitary),
    toilet_not_sanitary: asBool(row.toiletWithoutSanitary),
    selling_iodized_sari: asBool(row.iodizedSaltSariSari),
    selling_iodized_restaurant: asBool(row.iodizedSaltRestaurant),
    selling_iodized_hotel: asBool(row.iodizedSaltHotel),
    selling_fortified_grocery: asBool(row.fortifiedFoodsGrocery),
    selling_fortified_sari: asBool(row.fortifiedFoodsSari),
    selling_fortified_carenderia: asBool(row.fortifiedFoodsCarenderia),
    selling_fortified_hotel: asBool(row.fortifiedFoodsHotel),
    establishments_bakery: asBool(row.estBakery),
    establishments_carenderia: asBool(row.estCarenderia),
    establishments_restaurant: asBool(row.estRestaurant),
    establishments_hotel: asBool(row.estHotelRest),
    establishments_hospital: asBool(row.estHospital),
    synced: false,
    status: 'pending',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

export function toAdminEnvironmental(records) {
  return sortRecordsNewestFirst(records).map((r, i) => ({
    id: r.id ?? i + 1,
    purok: r.purok || '—',
    totalHH: Number(r.total_hh) || 0,
    totalFamilies: Number(r.total_families) || 0,
    maleCount: Number(r.male_count) || 0,
    femaleCount: Number(r.female_count) || 0,
    totalPopulation: Number(r.total_population) || 0,
    hhWithOccupation: Number(r.hh_with_occupation) || 0,
    toiletVS: r.toilet_sanitary ? 1 : 0,
    toiletOP: r.toilet_not_sanitary ? 1 : 0,
    toiletCommunal: r.toilet_type === 'Communal' || r.toilet_communal ? 1 : 0,
    toiletNone: r.toilet_type === 'None' ||
      r.toilet_type === 'No Sanitary Toilet' ||
      r.toilet_none ? 1 : 0,
    electricityOwned: r.electricity_owned ? 1 : 0,
    electricityConnected: r.electricity_connected ? 1 : 0,
    electricityNone: !r.electricity_owned && !r.electricity_connected ? 1 : 0,
    vegetableGarden: r.has_veg_garden ? 1 : 0,
    herbalGarden: r.has_herbal_garden ? 1 : 0,
    backyardPoultry: r.has_backyard_poultry ? 1 : 0,
    swine: r.has_swine ? 1 : 0,
    fishPond: r.has_fish_pond ? 1 : 0,
    usesIodizedSalt: r.uses_iodized_salt ? 1 : 0,
    malunggayTree: r.has_malunggay_tree ? 1 : 0,
    childReceivingRe: r.child_re ? 1 : 0,
    fatherReceivingRe: r.father_re ? 1 : 0,
    householdNonsmoker: r.household_nonsmoker ? 1 : 0,
    householdSmoker: r.household_smoker ? 1 : 0,
    waterSource: r.water_source || '—',
    toiletType: r.toilet_type || '—',
    garbageCompostPit: r.compost_pit ? 1 : 0,
    garbageCollect: r.garbage_collect ? 1 : 0,
    garbageOthers: r.garbage_others ? 1 : 0,
    garbageBurned: r.garbage_others ? 1 : 0,
    sellingIodizedSari: r.selling_iodized_sari ? 1 : 0,
    sellingFortifiedGrocery: r.selling_fortified_grocery ? 1 : 0,
    waterLevelI: r.water_level_i ? 1 : 0,
    waterLevelII: r.water_level_ii ? 1 : 0,
    waterLevelIII: r.water_level_iii ? 1 : 0,
    waterSourceI: r.water_source === 'Level I' ? 1 : 0,
    waterSourceII: r.water_source === 'Level II' ? 1 : 0,
    waterSourceIII: r.water_source === 'Level III' ? 1 : 0,
    withoutPotableWater: r.without_potable_water ? 1 : 0,
    withoutPotableWater: r.without_potable_water ? 1 : 0,
    toiletWithSanitary: r.toilet_sanitary ? 1 : 0,
    toiletWithoutSanitary: r.toilet_not_sanitary ? 1 : 0,
    iodizedSaltSariSari: r.selling_iodized_sari ? 1 : 0,
    iodizedSaltGrocery: r.selling_iodized_grocery ? 1 : 0,
    iodizedSaltBakery: r.selling_iodized_bakery ? 1 : 0,
    iodizedSaltCarenderia: r.selling_iodized_carenderia ? 1 : 0,
    iodizedSaltRestaurant: r.selling_iodized_restaurant ? 1 : 0,
    iodizedSaltHotel: r.selling_iodized_hotel ? 1 : 0,
    fortifiedFoodsGrocery: r.selling_fortified_grocery ? 1 : 0,
    fortifiedFoodsBakery: r.selling_fortified_bakery ? 1 : 0,
    fortifiedFoodsRestaurant: r.selling_fortified_restaurant ? 1 : 0,
    fortifiedFoodsSari: r.selling_fortified_sari ? 1 : 0,
    fortifiedFoodsCarenderia: r.selling_fortified_carenderia ? 1 : 0,
    fortifiedFoodsHotel: r.selling_fortified_hotel ? 1 : 0,
    estBakery: r.establishments_bakery ? 1 : 0,
    estCarenderia: r.establishments_carenderia ? 1 : 0,
    estRestaurant: r.establishments_restaurant ? 1 : 0,
    estHotelRest: r.establishments_hotel ? 1 : 0,
    estHospital: r.establishments_hospital ? 1 : 0,
    estGrocery: r.establishments_grocery ? 1 : 0,
    estSari: r.establishments_sari ? 1 : 0,
    visitDate: r.visit_date || '—',
    notes: r.notes || '—',
    environmentalSanitationPhoto: r.environmental_sanitation_photo || '—',
    status: r.status || (r.synced ? 'Synced' : 'Pending'),
    _raw: r,
  }));
}

export function reloadAllAdminData(userId) {
  let monthlyReportData = getRecords(STORAGE_KEYS.monthlyReport);
  if (monthlyReportData.length === 0) {
    monthlyReportData = DEFAULT_MONTHLY_REPORT_LINES;
    setRecords(STORAGE_KEYS.monthlyReport, monthlyReportData);
  } else {
    monthlyReportData = mergeMonthlyReportLines(monthlyReportData);
  }
  const deletedMonthlyReportSlugs = getDeletedMonthlyReportSlugs();
  monthlyReportData = monthlyReportData.filter((record) => !deletedMonthlyReportSlugs.has(String(record.slug)));

  const getOwnedRecords = (key) => {
    const records = getRecords(key);
    return userId
      ? records.filter(
          (record) =>
            record.synced ||
            String(record.status || '').toLowerCase() === 'synced' ||
            String(record.created_by_user_id || '') === String(userId)
        )
      : records;
  };

  return {
    households: toAdminResidents(getOwnedRecords(STORAGE_KEYS.residents)),
    environmentalSanitationData: toAdminEnvironmental(getOwnedRecords(STORAGE_KEYS.environmental)),
    infantFeedingData: toAdminInfantFeeding(getOwnedRecords(STORAGE_KEYS.infantfeeding)),
    lactatingWomenData: toAdminLactating(getOwnedRecords(STORAGE_KEYS.lactatingwoman)),
    pregnantWomenData: toAdminPregnant(getOwnedRecords(STORAGE_KEYS.pregnantwoman)),
    natalityData: toAdminNatality(getOwnedRecords(STORAGE_KEYS.monthlynatal)),
    monthlyReportData,
  };
}
