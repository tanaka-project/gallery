const shellCache = 'tanaka-shell-' + BUILD_ID
const publicPostsCache = 'tanaka-public-posts-v1'
const shellURLs = new Set(SHELL_FILES.map((path) => new URL(path, self.location.origin).href))
const boardHosts = new Set(['safebooru.donmai.us', 'testbooru.donmai.us', 'danbooru.donmai.us'])

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(shellCache).then((cache) =>
    cache.addAll(SHELL_FILES.map((path) => new Request(path, { cache: 'reload' })))
  ))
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
      event.respondWith(caches.open(shellCache).then(async (cache) =>
        await cache.match(url.href, { ignoreVary: true }) ?? fetch(request)
      ))
    }
  } else if (isPublicPostRequest(request, url)) {
    event.respondWith(publicPosts(request))
  }
})

async function navigate(request) {
  try {
    return await fetch(request)
  } catch {
    const cache = await caches.open(shellCache)
    return await cache.match('/index.html') ?? Response.error()
  }
}

function isPublicPostRequest(request, url) {
  if (url.protocol !== 'https:' || !boardHosts.has(url.host) ||
      request.credentials === 'include' || request.headers.has('authorization')) return false
  if (/^\/posts\/\d+\.json$/.test(url.pathname)) return url.search === ''
  return url.pathname === '/posts.json' && [...url.searchParams].every(([key, value]) =>
    (key === 'tags' && value === '') || ((key === 'limit' || key === 'page') && /^\d+$/.test(value))
  )
}

async function publicPosts(request) {
  let response
  try {
    response = await fetch(request)
  } catch {
    const cache = await caches.open(publicPostsCache)
    return await cache.match(request) ?? Response.error()
  }
  if (response.ok && response.headers.get('Content-Type')?.includes('application/json') &&
      !/private|no-store/i.test(response.headers.get('Cache-Control') ?? '')) {
    try {
      const cache = await caches.open(publicPostsCache)
      await cache.put(request, response.clone())
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, Math.max(0, keys.length - 40)).map((old) => cache.delete(old)))
    } catch {
      // Storage limits must not interrupt an online request.
    }
  }
  return response
}
