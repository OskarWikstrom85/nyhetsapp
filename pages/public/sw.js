// Sparar appens skal så att den öppnas utan nät. Nyheterna sparas av bridge.js.
const SHELL = 'shell-__VERSION__', FONTS = 'fonts';
const FILES = ['./', 'bridge.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))
    return e.respondWith(caches.open(FONTS).then(async c => await c.match(e.request) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope) || u.pathname.endsWith('/data.json')) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  // Nätet först, men vänta högst tre sekunder.
  e.respondWith(caches.open(SHELL).then(async c => {
    const have = await c.match(key), net = fetch(e.request);
    if (!have) return net;
    return Promise.race([net.then(r => r.ok ? r : have), new Promise(r => setTimeout(r, 3000, have))]).catch(() => have);
  }));
});
