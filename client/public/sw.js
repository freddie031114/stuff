/* The Resident: service worker. Push notifications, click-through, and a tiny offline fallback. Never touches /api or /panel. */
const CACHE = 'resident-shell-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.add('/')).catch(() => {})); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /^\/(api|panel|ws|blog|moment|day)/.test(u.pathname)) return;
  // network first; fall back to the last copy so the shell opens even with a bad connection
  e.respondWith(fetch(r).then((res) => { if (res.ok && (r.mode === 'navigate' || /\.(js|css|png|webmanifest)$/.test(u.pathname))) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r.mode === 'navigate' ? '/' : r, copy)); } return res; }).catch(() => caches.match(r.mode === 'navigate' ? '/' : r).then((m) => m || Response.error())));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'The Resident', body: e.data ? e.data.text() : '' }; }
  const url = typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/';
  e.waitUntil(self.registration.showNotification(String(d.title || 'The Resident').slice(0, 80), { body: String(d.body || '').slice(0, 240), tag: d.tag || 'resident', icon: '/icon-192.png', badge: '/icon-192.png', data: { url }, renotify: false }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
    for (const c of list) {
      if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
        try { await c.focus(); if ('navigate' in c) await c.navigate(target); return; } catch (_) { /* fall through to a new window */ }
      }
    }
    return self.clients.openWindow(target);
  }));
});

// the browser rotated or dropped the subscription: tell the app so it can subscribe again next visit
self.addEventListener('pushsubscriptionchange', (e) => { e.waitUntil(self.clients.matchAll().then((l) => l.forEach((c) => c.postMessage({ type: 'resubscribe' })))); });
