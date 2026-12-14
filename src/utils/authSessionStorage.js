const AUTH_DATABASE_NAME = 'nutrigrid-auth';
const AUTH_DATABASE_VERSION = 1;
const AUTH_STORE_NAME = 'sessions';

let databasePromise;

function openAuthDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(AUTH_DATABASE_NAME, AUTH_DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(AUTH_STORE_NAME)) {
          database.createObjectStore(AUTH_STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open NutriGrid session storage.'));
      request.onblocked = () => reject(new Error('NutriGrid session storage is blocked by another tab.'));
    }).catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

async function readSessionValue(key) {
  const database = await openAuthDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(AUTH_STORE_NAME, 'readonly')
      .objectStore(AUTH_STORE_NAME)
      .get(key);
    request.onsuccess = () => resolve(request.result?.value ?? null);
    request.onerror = () => reject(request.error || new Error('Could not read the saved sign-in session.'));
  });
}

async function writeSessionValue(key, value) {
  const database = await openAuthDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(AUTH_STORE_NAME, 'readwrite')
      .objectStore(AUTH_STORE_NAME)
      .put({ key, value });
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error || new Error('Could not save the sign-in session.'));
  });
}

async function deleteSessionValue(key) {
  const database = await openAuthDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(AUTH_STORE_NAME, 'readwrite')
      .objectStore(AUTH_STORE_NAME)
      .delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error || new Error('Could not clear the sign-in session.'));
  });
}

function readLegacySession(key) {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch (error) {
    console.warn('Could not read the previous browser session storage:', error);
    return null;
  }
}

function writeLegacySession(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch (error) {
    console.warn('Could not mirror the session to browser storage:', error);
  }
}

function deleteLegacySession(key) {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch (error) {
    console.warn('Could not remove the previous browser session:', error);
  }
}

export const authSessionStorage = {
  async getItem(key) {
    const stored = await readSessionValue(key);
    if (stored !== null) return stored;

    const legacy = readLegacySession(key);
    if (legacy !== null) await writeSessionValue(key, legacy);
    return legacy;
  },

  async setItem(key, value) {
    await writeSessionValue(key, value);
    writeLegacySession(key, value);
  },

  async removeItem(key) {
    await deleteSessionValue(key);
    deleteLegacySession(key);
  },
};

export function getSupabaseAuthStorageKey() {
  return 'supabase.auth.token';
}
