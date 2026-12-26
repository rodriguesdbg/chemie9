/* © 2026 Luca Rodrigues. Alle Rechte vorbehalten. */
/* Service Worker der Begleitseite Klasse 9 (liegt öffentlich neben index.html in rodriguesdbg/chemie9,
   Quelle: k9/oeffentlich/sw.js in chemie8-quelle). Gleiches Verhalten wie bei Klasse 8 (oeffentlich/sw.js).
   WICHTIG: Beide Seiten liegen unter rodriguesdbg.github.io und teilen sich den Zwischenspeicher des Browsers.
   Dieser Service Worker fasst deshalb nur Einträge an, deren Name mit chemie9- beginnt.
   - Mit Internet: Die Seite kommt immer frisch vom Server (Updates automatisch, kein Strg+F5 nötig).
     Antwortet der Server nicht innerhalb von 4 Sekunden, startet die gespeicherte Fassung und die neue
     wird im Hintergrund nachgeladen.
   - Ohne Internet: Die zuletzt geladene Fassung startet aus dem Zwischenspeicher.
   Der Spielstand liegt NICHT hier, sondern im Browser-Speicher der Seite (src/store.js).
   Neue Symbole oder Dateien: VERSION erhöhen. */
const VERSION = 'chemie9-v2';
const DATEIEN = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];
const WARTEN = 4000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(DATEIEN.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('chemie9-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* Seiten-Adresse ohne ?…, damit /chemie9/ und /chemie9/?x denselben Speicherplatz benutzen */
function schluessel(url) { const u = new URL(url); u.search = ''; u.hash = ''; if (u.pathname.endsWith('/index.html')) u.pathname = u.pathname.slice(0, -10); return u.href; }

function seite(req) {
  const key = schluessel(req.url);
  const netz = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => {
    if (r && r.ok) { const k = r.clone(); caches.open(VERSION).then(c => c.put(key, k)); }
    return r;
  });
  return caches.open(VERSION).then(c => c.match(key)).then(alt => {
    if (!alt) return netz;
    const spaet = new Promise(res => setTimeout(() => res(alt), WARTEN));
    return Promise.race([netz.then(r => (r && r.ok) ? r : alt, () => alt), spaet]);
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { e.respondWith(seite(req)); return; }
  /* Symbole und Manifest: erst Zwischenspeicher, sonst Netz */
  if (/\/(icons\/[\w-]+\.png|manifest\.webmanifest)$/.test(url.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
  }
});
