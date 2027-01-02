// Gör att appen fungerar offline.
// VIKTIGT: höj VERSION varje gång någon fil i appen ändras. Annars märker telefonen inte uppdateringen.
const VERSION = '1.2.0';
const PREFIX = 'traningsapp-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'index.html', 'app.css', 'app.js', 'logic.js', 'data.js', 'db.js', 'manifest.webmanifest',
  'fonts/barlow-400.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/barlow-700.woff2',
  'fonts/barlow-semi-600.woff2', 'fonts/barlow-semi-700.woff2',
  'fonts/righteous.woff2', 'fonts/anton.woff2', 'fonts/outfit-400.woff2', 'fonts/outfit-600.woff2', 'fonts/outfit-700.woff2',
  'themes/retro.svg', 'themes/norrsken.svg', 'themes/tavling.svg',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'update') self.skipWaiting();
  if (e.data === 'version') e.ports[0].postMessage(VERSION);
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true });
    return hit ?? fetch(e.request);
  })());
});
