// RELEASES, BUILD_ID and SHELL_FILES are injected above this file by the tanaka-offline-shell
// plugin in vite.config.mts. Everything here runs in the worker; keep it plain JavaScript.

const shellCache = 'tanaka-shell-' + BUILD_ID
const publicPostsCache = 'tanaka-public-posts-v1'
const mediaCache = 'tanaka-media-v1'
const fontCache = 'tanaka-fonts-v1'
// Only the optional editor waits until first use. Both files still participate
// in BUILD_ID so a new release cannot reuse an old editor.
const editorFiles = SHELL_FILES.filter(path => /^\/assets\/shortcutEditor-[^/]+\.(js|css)$/.test(path))
const shellURLs = new Set(SHELL_FILES.map((path) => new URL(path, self.location.origin).href))
const boardHosts = new Set(['safebooru.donmai.us', 'testbooru.donmai.us', 'danbooru.donmai.us'])
const mediaHosts = new Set(['cdn.donmai.us', 'safebooru.donmai.us', 'testbooru.donmai.us', 'danbooru.donmai.us'])
const publicPostsLimit = 300
// Chrome reports opaque (no-cors) responses without a size, so budget them at a typical sample.
const opaqueEstimate = 1024 * 1024

// Shared with src/modules/offlineDb.ts: the same database, version and stores.
const dbName = 'tanaka-offline'
const dbVersion = 1
const defaultMedia = { mode: 'recent', budget: 2 * 1024 * 1024 * 1024 }

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(shellCache).then((cache) =>
    cache.addAll(SHELL_FILES.filter(path => !editorFiles.includes(path)).map((path) => new Request(path, { cache: 'reload' })))
  ))
})

// A new worker waits until the page asks for it, so an open session is never
// swapped under the user (see src/modules/updates.ts).
self.addEventListener('message', (event) => {
  if (event.data === 'get-releases') {
    event.source?.postMessage({ type: 'worker-releases', releases: RELEASES })
  }
  // A deep link may load the editor before the first worker takes control.
  if (event.data === 'cache-shortcut-editor') {
    event.waitUntil(caches.open(shellCache).then(cache => cache.addAll(editorFiles)))
  }
  if (event.data === 'skip-waiting') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith('tanaka-shell-') && name !== shellCache)
      .map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate' && !/^\/tanaka-api(?:\/|$)/.test(url.pathname)) {
      event.respondWith(navigate(request))
    } else if (shellURLs.has(url.href)) {
      // Built assets have identical bytes for both navigation and module requests.
      event.respondWith(caches.open(shellCache).then(async (cache) => {
        const cached = await cache.match(url.href, { ignoreVary: true })
        if (cached) return cached
        const response = await fetch(request)
        if (response.ok && editorFiles.includes(url.pathname)) {
          await cache.put(request, response.clone()).catch(() => {})
        }
        return response
      }))
    }
  } else if (request.destination === 'image' && mediaHosts.has(url.host)) {
    event.respondWith(image(event, request))
  } else if (url.host === 'fonts.gstatic.com') {
    event.respondWith(font(request, true))
  } else if (url.host === 'fonts.googleapis.com') {
    event.respondWith(font(request, false))
  } else if (isPublicPostRequest(request, url)) {
    event.respondWith(publicPosts(request, canStore(event)))
  }
})

async function navigate(request) {
  try {
    return await fetch(request)
  } catch {
    const cache = await caches.open(shellCache)
    return await cache.match('/index.html') ?? new Response(offlinePage, {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
    })
  }
}

const offlinePage = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tanaka</title>
<body style="font-family:system-ui,sans-serif;background:#1A1F2D;color:#e8ecf5;margin:0;padding:24px;min-height:100vh;box-sizing:border-box">
<h1 style="font-size:1.25rem">Tanaka is offline</h1>
<p>This device has not opened Tanaka yet, so the app is not saved here. Connect once and it will be available offline.</p>
<p><button onclick="location.reload()" style="font:inherit;padding:8px 14px;border-radius:8px;border:0">Try again</button></p>
</body></html>`

function isPublicPostRequest(request, url) {
  if (url.protocol !== 'https:' || !boardHosts.has(url.host) ||
      request.credentials === 'include' || request.headers.has('authorization')) return false
  if (/^\/posts\/\d+\.json$/.test(url.pathname)) return url.search === ''
  return url.pathname === '/posts.json' && [...url.searchParams].every(([key, value]) =>
    (key === 'tags' && value === '') || ((key === 'limit' || key === 'page') && /^\d+$/.test(value))
  )
}

// Ask the initiating tab on every request. Unknown clients may read cached
// responses but never add entries or update the eviction order.
async function canStore(event) {
  try {
    const client = event.clientId && await self.clients.get(event.clientId)
    if (!client) return false
    const { port1, port2 } = new MessageChannel()
    return await new Promise((resolve) => {
      const finish = (allowed) => {
        clearTimeout(timer)
        port1.close()
        resolve(allowed)
      }
      const timer = setTimeout(() => finish(false), 1500)
      port1.onmessage = ({ data }) => finish(data === true)
      client.postMessage('tanaka-can-store', [port2])
    })
  } catch {
    return false
  }
}

async function publicPosts(request, allowed) {
  let response
  try {
    response = await fetch(request)
  } catch {
    const cache = await caches.open(publicPostsCache)
    return await cache.match(request) ?? Response.error()
  }
  if (response.ok && await allowed && response.headers.get('Content-Type')?.includes('application/json') &&
      !/private|no-store/i.test(response.headers.get('Cache-Control') ?? '')) {
    try {
      const cache = await caches.open(publicPostsCache)
      // Delete then put, so the entry becomes the most recent one in the cache's order.
      await cache.delete(request)
      await cache.put(request, response.clone())
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, Math.max(0, keys.length - publicPostsLimit)).map((old) => cache.delete(old)))
    } catch {
      // Storage limits must not interrupt an online request.
    }
  }
  return response
}

// ---- Fonts ----------------------------------------------------------------

async function font(request, immutable) {
  const cache = await caches.open(fontCache)
  const cached = await cache.match(request.url)
  if (cached && immutable) return cached
  const fresh = fetch(request).then((response) => {
    if (response.ok || response.type === 'opaque') cache.put(request.url, response.clone()).catch(() => {})
    return response
  }).catch(() => undefined)
  return cached ?? (await fresh) ?? Response.error()
}

// ---- Images ---------------------------------------------------------------

function mediaTier(url) {
  if (/\/(?:preview|previews|thumb|thumbs)\//.test(url.pathname)) return 'thumb'
  if (/\/(?:sample|samples)\//.test(url.pathname)) return 'sample'
  return 'original'
}

async function image(event, request) {
  const allowed = canStore(event)
  const cache = await caches.open(mediaCache)
  const cached = await cache.match(request.url)
  // An opaque entry (from a plain <img>) cannot satisfy a CORS image load
  // (ambient glow or Copy image); fetch with CORS and replace the opaque copy.
  if (cached && (request.mode !== 'cors' || cached.type !== 'opaque')) {
    event.waitUntil(allowed.then((ok) => ok && touch(request.url)))
    return cached
  }
  const response = await fetch(request)
  if (!await allowed) return response
  const settings = await readMedia()
  if (settings.mode !== 'off' && (response.ok || response.type === 'opaque')) {
    event.waitUntil(store(cache, request.url, mediaTier(new URL(request.url)), response.clone()))
  }
  return response
}

async function store(cache, url, tier, response) {
  let bytes
  if (response.type === 'opaque') {
    bytes = opaqueEstimate
    await cache.put(url, response)
  } else {
    // Read once, then cache a new Response over the same bytes, so the size is exact.
    const blob = await response.blob()
    bytes = blob.size
    await cache.put(url, new Response(blob, { headers: response.headers, status: response.status }))
  }
  const existing = await dbGet('media', url)
  await dbPut('media', { url, tier, bytes, lastUsed: Date.now(), pinned: existing?.pinned ?? 0 })
  await enforceBudget(cache)
}

async function touch(url) {
  const existing = await dbGet('media', url)
  await dbPut('media', existing ? { ...existing, lastUsed: Date.now() } : {
    url, tier: 'original', bytes: 0, lastUsed: Date.now(), pinned: 0
  })
}

// Removes the least recently used unpinned images until the total fits the
// budget. Pinned copies (a favorite's images) are never removed, so when they
// alone exceed the budget, new images are simply not kept.
async function enforceBudget(cache) {
  const settings = await readMedia()
  if (settings.budget === null) return
  const rows = (await dbAll('media')).sort((a, b) => a.lastUsed - b.lastUsed)
  let total = rows.reduce((sum, row) => sum + row.bytes, 0)
  for (const row of rows) {
    if (total <= settings.budget) break
    if (row.pinned) continue
    await cache.delete(row.url)
    await dbDelete('media', row.url)
    total -= row.bytes
  }
}

async function readMedia() {
  const row = await dbGet('settings', 'media').catch(() => undefined)
  return row ? { mode: row.mode, budget: row.budget } : defaultMedia
}

// ---- IndexedDB (shared with the page) -------------------------------------

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, dbVersion)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true })
      if (!db.objectStoreNames.contains('mirror')) db.createObjectStore('mirror', { keyPath: 'key' })
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' })
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'url' }).createIndex('lastUsed', 'lastUsed')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function dbRun(store, mode, work) {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const request = work(db.transaction(store, mode).objectStore(store))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

const dbGet = (store, key) => dbRun(store, 'readonly', (objectStore) => objectStore.get(key))
const dbAll = (store) => dbRun(store, 'readonly', (objectStore) => objectStore.getAll())
const dbPut = (store, value) => dbRun(store, 'readwrite', (objectStore) => objectStore.put(value))
const dbDelete = (store, key) => dbRun(store, 'readwrite', (objectStore) => objectStore.delete(key))
