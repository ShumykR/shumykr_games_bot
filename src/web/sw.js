// The service worker. The build fills in the placeholders and writes dist/sw.js (scripts/vite-plugins.ts).
const CACHE = 'conquest-__VERSION__'
const PRECACHE = __PRECACHE__
/** Heavy files of a game that also works offline: kept once the player has opened it. */
const WHEN_OPENED = __WHEN_OPENED__

// No skipWaiting: a new version takes over at the next start, never under a match that is running.
self.addEventListener('install', (event) => {
  // 'reload' goes past the HTTP cache: a stale file must not be frozen into the new version.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('conquest-') && n !== CACHE).map((n) => caches.delete(n))))
      // So that the very first visit already works offline.
      .then(() => self.clients.claim()),
  )
})

const cached = async (request) => (await caches.open(CACHE)).match(request, { ignoreVary: true })
const fetchAndKeep = async (request) => {
  const response = await fetch(request)
  // Without room for it the game still opens, only not offline.
  if (response.ok) await caches.open(CACHE).then((cache) => cache.put(request, response.clone())).catch(() => {})
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  // Pages come from the network, so a new deployment is seen; the cached shell is for when there is none.
  if (request.mode === 'navigate') event.respondWith(fetch(request).catch(async (error) => (await cached('/')) ?? Promise.reject(error)))
  else if (PRECACHE.includes(url.pathname)) event.respondWith(cached(request).then((hit) => hit ?? fetch(request)))
  else if (WHEN_OPENED.includes(url.pathname)) event.respondWith(cached(request).then((hit) => hit ?? fetchAndKeep(request)))
})
