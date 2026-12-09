// ePharm pharmacist cabinet as an installable app (INK-444, 09.12.2026).
// Scope /learn only: the admin console is never controlled. Pages always come from the network, so a pharmacist
// never sees stale data; only when there is no connection a page of the cabinet shows the offline notice.
// API responses, media and personal data are never cached.
const CACHE = 'epharm-learn-v1'
const OFFLINE_URL = '/pwa/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(OFFLINE_URL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('epharm-learn-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.mode !== 'navigate' || request.method !== 'GET') return
  event.respondWith(
    fetch(request).catch(() => caches.open(CACHE).then((cache) => cache.match(OFFLINE_URL)).then((page) => page || Response.error())),
  )
})
