// Lets Training Log open without a connection, and makes it installable as a phone app.
// Your training data isn't touched here: it lives in IndexedDB (and your Google Drive).
//
//  - Pages: network first, so a new version shows up as soon as you're online.
//  - Built files (assets/, hashed names never change) and fonts: cache first.
//  - Demo and map-region data: use the cached copy, refresh it in the background.
//  - Anything on another site (Google, map tiles) is left alone.
const CACHE = 'tl-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icons/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { if (res.ok) put('./', res.clone()); return res; })
      .catch(() => caches.match('./', { cacheName: CACHE })));
    return;
  }
  if (url.pathname.includes('/assets/') || url.pathname.includes('/icons/')) {
    e.respondWith(caches.match(req, { cacheName: CACHE }).then((hit) => hit || fetch(req).then((res) => { if (res.ok) put(req, res.clone()); return res; })));
    return;
  }
  if (url.pathname.includes('/demo/') || url.pathname.includes('/geo/')) {
    e.respondWith(caches.match(req, { cacheName: CACHE, ignoreSearch: true }).then((hit) => {
      const fresh = fetch(req).then((res) => { if (res.ok) put(req, res.clone()); return res; });
      if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
      return fresh;
    }));
  }
});

function put(key, res) { return caches.open(CACHE).then((c) => c.put(key, res)); }
