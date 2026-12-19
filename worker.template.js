// The build inserts the exact asset list and a revision of its bytes.
const release = __BUILD__;
const prefix = 'luma-shell:' + self.registration.scope + ':';
const cacheName = prefix + release.id;
const absolute = name => new URL(name, self.registration.scope).href;
const urls = new Set(release.assets.map(absolute));
self.addEventListener('install', event => {
 event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  try {
   await cache.addAll([...urls].map(url => new Request(url, {cache: 'reload'})));
  } catch (error) {
   await caches.delete(cacheName);
   throw error;
  }
 })());
});
// Let open tabs finish edits on their current version before swapping caches.
self.addEventListener('activate', event => {
 event.waitUntil((async () => {
  const existing = await caches.keys();
  await Promise.all(existing.filter(k => k.startsWith(prefix) && k !== cacheName).map(k => caches.delete(k)));
  await self.clients.claim();
 })());
});
self.addEventListener('fetch', event => {
 const request = event.request;
 if (request.method !== 'GET' || request.headers.has('range')) return;
 const url = new URL(request.url);
 if (url.origin !== self.location.origin) return;
 if (request.mode === 'navigate') url.search = '';
 const key = url.href === absolute('./') ? absolute('index.html') : url.href;
 if (!urls.has(key)) return;
 event.respondWith((async () => {
  const cached = await (await caches.open(cacheName)).match(key);
  return cached || fetch(request);
 })());
});
