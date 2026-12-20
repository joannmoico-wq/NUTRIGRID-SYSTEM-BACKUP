// NutriGrid Service Worker - Offline-First PWA
// This enables offline functionality and app installation

const CACHE_NAME = 'nutrigrid-v7';
const RUNTIME_CACHE = 'nutrigrid-runtime-v5';

// Assets to cache on install
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png'
];

// Install event - Cache essential files
self.addEventListener('install', (event) => {
  console.log('🔧 Service Worker installing...');
  
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('✅ Caching essential files');
      return cache.addAll(ASSETS_TO_CACHE);
    }).catch((error) => {
      console.error('❌ Cache installation failed:', error);
    })
  );
  
  // Skip waiting - activate immediately
  self.skipWaiting();
});

// Activate event - Clean up old caches
self.addEventListener('activate', (event) => {
  console.log('🚀 Service Worker activating...');
  
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
            if (cacheName !== CACHE_NAME && cacheName !== RUNTIME_CACHE) {
            console.log(`🗑️ Deleting old cache: ${cacheName}`);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch event - Serve from cache, fallback to network
self.addEventListener('fetch', (event) => {
  const { request } = event;
  
  // Skip cross-origin requests
  if (!request.url.startsWith(self.location.origin)) {
    return;
  }
  
  // Handle GET requests only
  if (request.method !== 'GET') {
    return;
  }
  
  // Serve a cached app shell when an offline navigation requests a deep link.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((response) => {
        if (response && response.status === 200) {
          const responseToCache = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put('/', responseToCache));
        }
        return response;
      }).catch(async () => (
        await caches.match(request) ||
        await caches.match('/') ||
        await caches.match('/index.html') ||
        cacheNotFound()
      ))
    );
    return;
  }

  // Network-first for app assets so deployments replace stale API configuration.
  if (isAsset(request.url)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!response || response.status !== 200) return response;
          const responseToCache = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, responseToCache));
          return response;
        })
        .catch(() => caches.match(request) || cacheNotFound())
    );
  } else {
    // API/HTML - Network first
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!response || response.status !== 200) {
            return response;
          }
          
          const responseToCache = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => {
            cache.put(request, responseToCache);
          });
          
          return response;
        })
        .catch(() => {
          // Offline - return cached response
          return caches.match(request) || cacheNotFound();
        })
    );
  }
});

// Helper: Check if URL is an asset
function isAsset(url) {
  return /\.(js|css|png|jpg|jpeg|svg|gif|webp|woff|woff2|ttf|eot)(\?|$)/i.test(url);
}

// Helper: Return offline page
function cacheNotFound() {
  return new Response(
    `
    <!DOCTYPE html>
    <html>
      <head>
        <title>NutriGrid - Offline</title>
        <style>
          body { font-family: Arial; padding: 20px; text-align: center; }
          h1 { color: #3b82f6; }
          p { color: #666; }
        </style>
      </head>
      <body>
        <h1>📴 You're Offline</h1>
        <p>NutriGrid works offline!</p>
        <p>Open the app or refresh to load cached data.</p>
      </body>
    </html>
    `,
    { headers: { 'Content-Type': 'text/html' } }
  );
}

// Message handler - For app communication
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-records') {
    event.waitUntil(syncRecordsInBackground());
  }
});

const SYNC_TABLES = new Set([
  'residents',
  'environmental_sanitation',
  'infant_feeding',
  'lactating_women',
  'pregnant_women',
  'monthly_natality',
]);
const SYNC_STORES = {
  residents: 'residents',
  environmental: 'environmental',
  infantfeeding: 'infantfeeding',
  lactatingwoman: 'lactatingwoman',
  pregnantwoman: 'pregnantwoman',
  monthlynatal: 'monthlynatal',
};
const AUTH_DATABASE_NAME = 'nutrigrid-auth';
const AUTH_DATABASE_VERSION = 1;
const AUTH_STORE_NAME = 'sessions';

function openSyncDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('nutriGrid');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open offline storage.'));
  });
}

function openAuthDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(AUTH_DATABASE_NAME, AUTH_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(AUTH_STORE_NAME)) {
        request.result.createObjectStore(AUTH_STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open saved sign-in storage.'));
  });
}

function getQueuedAnonKey(item) {
  return item.anonKey || item.supabaseAnonKey;
}

async function readAuthSession(storageKey) {
  const database = await openAuthDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(AUTH_STORE_NAME, 'readonly')
        .objectStore(AUTH_STORE_NAME)
        .get(storageKey);
      request.onsuccess = () => {
        try {
          resolve(request.result?.value ? JSON.parse(request.result.value) : null);
        } catch (error) {
          reject(new Error(`Could not read the saved sign-in session: ${error.message}`));
        }
      };
      request.onerror = () => reject(request.error || new Error('Could not read the saved sign-in session.'));
    });
  } finally {
    database.close();
  }
}

async function writeAuthSession(storageKey, session) {
  const database = await openAuthDatabase();
  try {
    await new Promise((resolve, reject) => {
      const request = database.transaction(AUTH_STORE_NAME, 'readwrite')
        .objectStore(AUTH_STORE_NAME)
        .put({ key: storageKey, value: JSON.stringify(session) });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('Could not save the refreshed sign-in session.'));
    });
  } finally {
    database.close();
  }
}

async function getValidAccessToken(item) {
  if (!item.authStorageKey) throw new Error('The offline sync request has no sign-in session key.');
  const anonKey = getQueuedAnonKey(item);
  if (!anonKey) throw new Error('The offline sync request has no Supabase API key.');
  const session = await readAuthSession(item.authStorageKey);
  if (!session?.user?.id || String(session.user.id) !== String(item.userId)) {
    throw new Error('The signed-in account changed. Open NutriGrid and sign in as the account that saved this record.');
  }

  const expiresAt = Number(session.expires_at || 0) * 1000;
  if (session.access_token && expiresAt > Date.now() + 60_000) {
    return session.access_token;
  }
  if (!session.refresh_token) {
    throw new Error('The sign-in session expired. Open NutriGrid and sign in again to sync this record.');
  }

  const refreshResponse = await fetch(
    `${item.supabaseUrl.replace(/\/+$/, '')}/auth/v1/token?grant_type=refresh_token`,
    {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    }
  );
  const refreshed = await refreshResponse.json().catch(() => null);
  if (!refreshResponse.ok || !refreshed?.access_token || !refreshed?.refresh_token) {
    throw new Error(
      refreshed?.msg ||
      refreshed?.message ||
      'The sign-in session could not be refreshed. Open NutriGrid and sign in again.'
    );
  }
  if (String(refreshed.user?.id || session.user.id) !== String(item.userId)) {
    throw new Error('The refreshed session belongs to a different account; this record was not synced.');
  }

  const nextSession = {
    ...session,
    ...refreshed,
    user: refreshed.user || session.user,
    expires_at: Number(refreshed.expires_at) ||
      Math.floor(Date.now() / 1000) + Number(refreshed.expires_in || 3600),
  };
  await writeAuthSession(item.authStorageKey, nextSession);
  return nextSession.access_token;
}

async function readQueuedSyncRecords() {
  const database = await openSyncDatabase();
  try {
    if (!database.objectStoreNames.contains('syncQueue')) return [];
    return await new Promise((resolve, reject) => {
      const request = database.transaction('syncQueue', 'readonly')
        .objectStore('syncQueue')
        .getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error('Could not read the offline sync queue.'));
    });
  } finally {
    database.close();
  }
}

async function removeQueuedSyncRecord(queueId) {
  const database = await openSyncDatabase();
  try {
    await new Promise((resolve, reject) => {
      const request = database.transaction('syncQueue', 'readwrite')
        .objectStore('syncQueue')
        .delete(queueId);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('Could not remove a synced offline record.'));
    });
  } finally {
    database.close();
  }
}

async function readLocalSyncRecord(item) {
  const storeName = SYNC_STORES[item.category];
  if (!storeName) throw new Error('The offline record category is not supported.');

  const database = await openSyncDatabase();
  try {
    return await new Promise((resolve, reject) => {
      if (!database.objectStoreNames.contains(storeName)) {
        reject(new Error('The offline record is no longer available on this device.'));
        return;
      }
      const request = database.transaction(storeName, 'readonly')
        .objectStore(storeName)
        .get(item.recordId);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error('Could not read the offline record.'));
    });
  } finally {
    database.close();
  }
}

async function uploadQueuedRecord(item) {
  const anonKey = getQueuedAnonKey(item);
  if (
    !SYNC_TABLES.has(item.table) ||
    !item.userId ||
    !item.payload ||
    !item.supabaseUrl ||
    !anonKey
  ) {
    throw new Error('The offline record sync request is incomplete.');
  }

  const localRecord = await readLocalSyncRecord(item);
  if (!localRecord) throw new Error('The offline record is no longer available on this device.');
  const payload = { ...item.payload, data: localRecord };
  if (item.category === 'residents') {
    payload.residents_photo = localRecord.residents_photo || localRecord.photo_url || null;
  } else if (item.category === 'environmental') {
    payload.environmental_sanitation_photo =
      localRecord.environmental_sanitation_photo || localRecord.photo_url || null;
  }

  const baseUrl = item.supabaseUrl.replace(/\/+$/, '');
  const filters = new URLSearchParams({
    'data->>id': `eq.${String(payload.data.id ?? item.recordId)}`,
    created_by_user_id: `eq.${item.userId}`,
    select: 'data',
  });
  const accessToken = item.authStorageKey
    ? await getValidAccessToken(item)
    : item.accessToken && (!item.expiresAt || item.expiresAt > Date.now() + 60_000)
      ? item.accessToken
      : null;
  if (!accessToken) {
    throw new Error('The saved sign-in session expired. Open NutriGrid to retry syncing.');
  }
  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
  const {
    created_by_user_id: _createdByUserId,
    device_id: _deviceId,
    local_id: _localId,
    ...updates
  } = payload;
  const patch = await fetch(`${baseUrl}/rest/v1/${item.table}?${filters.toString()}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(updates),
  });
  if (!patch.ok) {
    throw new Error(`Could not sync the offline record (HTTP ${patch.status}).`);
  }
  const updatedRows = await patch.json();
  if (Array.isArray(updatedRows) && updatedRows.length) return;

  const insert = await fetch(`${baseUrl}/rest/v1/${item.table}`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify(payload),
  });
  if (!insert.ok) {
    throw new Error(`Could not save the offline record (HTTP ${insert.status}).`);
  }
}

async function syncRecordsInBackground() {
  const sync = () => syncQueuedRecordsInBackground();
  if (self.navigator.locks?.request) {
    await self.navigator.locks.request('nutrigrid-record-sync', sync);
    return;
  }
  await sync();
}

async function showRecordSyncNotification(body) {
  try {
    await self.registration.showNotification('NutriGrid data synced', {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'nutrigrid-record-sync',
      data: { url: '/' },
    });
  } catch (error) {
    console.error('Background records synced, but the notification could not be shown:', error);
  }
}

async function syncQueuedRecordsInBackground() {
  const queuedRecords = await readQueuedSyncRecords();
  let synced = 0;
  const errors = [];
  for (const item of queuedRecords) {
    try {
      await uploadQueuedRecord(item);
      await removeQueuedSyncRecord(item.queueId);
      synced++;
      if (synced === 1) {
        await showRecordSyncNotification(
          queuedRecords.length > 1
            ? 'An offline record synced to the Admin Dashboard. NutriGrid is checking the remaining records.'
            : 'Your offline record synced to the Admin Dashboard.'
        );
      }
    } catch (error) {
      console.error('Background record sync failed:', error);
      errors.push(error);
    }
  }

  if (synced) {
    await showRecordSyncNotification(
      `${synced} offline ${synced === 1 ? 'record was' : 'records were'} synced to the Admin Dashboard.`
    );
  }
  if (errors.length) throw errors[0];
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const appWindow = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (appWindow) {
      await appWindow.focus();
      return;
    }
    await self.clients.openWindow(event.notification.data?.url || '/');
  })());
});

console.log('✅ NutriGrid Service Worker loaded');