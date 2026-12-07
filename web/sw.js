/* Marktküche – Service Worker: App offline, Angebote frisch (Netz zuerst, 4 s Zeitlimit). */
const CACHE = 'marktkueche-v13';
const APP = ['./', 'index.html', 'style.css', 'app.js', 'zutaten.js', 'rezepte.js', 'rezepte-fleisch.js', 'naehrwerte.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API-Aufrufe nie cachen
  if (url.pathname.endsWith('angebote.json')) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const netz = await Promise.race([fetch(e.request), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
        if (netz.ok) c.put(e.request, netz.clone());
        return netz;
      } catch {
        return (await c.match(e.request)) || new Response('{"angebote":[]}', { headers: { 'content-type': 'application/json' } });
      }
    })());
    return;
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match('index.html').then(r => r || fetch(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
