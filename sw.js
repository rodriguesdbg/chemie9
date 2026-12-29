/* © 2026 Luca Rodrigues. Alle Rechte vorbehalten. */
/* Service Worker der Begleitseite Klasse 9 (liegt öffentlich neben index.html in rodriguesdbg/chemie9,
   Quelle: k9/oeffentlich/sw.js in chemie8-quelle). Gleiches Verhalten wie bei Klasse 8 (oeffentlich/sw.js).
   WICHTIG: Beide Seiten liegen unter rodriguesdbg.github.io und teilen sich den Zwischenspeicher des Browsers.
   Dieser Service Worker fasst deshalb nur Einträge an, deren Name mit chemie9- beginnt.
   - Mit Internet: Die Seite kommt immer frisch vom Server (Updates automatisch, kein Strg+F5 nötig). Hat sich nichts
     geändert, antwortet der Server nur kurz („304“), übertragen wird dann nichts.
   - Ist die neue Fassung nicht innerhalb von 4 Sekunden VOLLSTÄNDIG da (Schulnetz mit 30 Geräten, Funkloch), startet die
     gespeicherte; die neue lädt im Hintergrund fertig und kommt beim nächsten Öffnen. Eine halb geladene Seite erscheint so nie.
   - Ohne Internet: Die zuletzt geladene Fassung startet aus dem Zwischenspeicher.
   - Gespeichert wird nur die echte und ganze Seite: Die Antwort eines Schulfilters oder einer WLAN-Anmeldung ist viel kleiner (KLEINST)
     oder umgeleitet, eine abgeschnittene endet nicht mit </html>.
   Der Spielstand liegt NICHT hier, sondern im Browser-Speicher der Seite (src/store.js).
   Die drei sw.js (Klasse 8, 9, 10) unterscheiden sich nur in diesem Kopf und in VERSION (prüft build.py): Änderungen in allen dreien.
   Neue Symbole oder Dateien: VERSION erhöhen. */
const VERSION = 'chemie9-v2';
const DATEIEN = ['./manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];
const WARTEN = 4000, KLEINST = 1e6;

/* Seiten-Adresse ohne ?… und #…, damit alle Aufrufe denselben Speicherplatz benutzen */
function schluessel(url) { const u = new URL(url); u.search = ''; u.hash = ''; if (u.pathname.endsWith('/index.html')) u.pathname = u.pathname.slice(0, -10); return u.href; }
/* Die Seite als Antwort zum Aufheben. ETag = Kennung der Fassung beim Server */
const antwort = (daten, etag) => new Response(daten, { headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, etag ? { ETag: etag } : {}) });
/* Antwort r vollständig lesen, prüfen und aufheben; scheitert, wenn es nicht die Begleitseite ist */
function aufheben(key, r) {
  if (!r.ok || r.redirected) return Promise.reject(new Error('keine Seite: ' + r.status));
  return r.arrayBuffer().then(b => {
    if (b.byteLength < KLEINST) throw new Error('nicht die Begleitseite');
    if (new TextDecoder().decode(b.slice(-200)).indexOf('</html>') < 0) throw new Error('Seite unvollständig');
    const neu = antwort(b, r.headers.get('ETag'));
    return caches.open(VERSION).then(c => c.put(key, neu.clone())).catch(() => {}).then(() => neu);
  });
}

/* Seite vom Server holen. alt = gespeicherte Fassung: Ist sie noch aktuell (gleicher ETag), gilt sie, ohne etwas zu laden. Läuft schon ein
   Abruf, gilt der: Neuladen im langsamen Netz beginnt nicht noch einmal von vorn. Ergebnis {seit, fertig: Promise<Antwort>} */
const LAUF = {}, halte = (e, p) => { try { e.waitUntil(p); } catch (_) { /* ältere Safari nehmen das nur sofort an; es geht auch ohne */ } };
function holen(key, alt) {
  const da = LAUF[key];
  if (da && Date.now() - da.seit < 120000) return da;
  const l = LAUF[key] = { seit: Date.now() }, ende = () => { if (LAUF[key] === l) delete LAUF[key]; };
  /* Die Kennung schicken wir selbst mit: Der Zwischenspeicher des Browsers hebt so große Seiten nicht immer auf */
  const etag = alt && alt.headers.get('ETag');
  l.fertig = fetch(key, etag ? { cache: 'no-store', credentials: 'same-origin', headers: { 'If-None-Match': etag } } : { cache: 'no-cache', credentials: 'same-origin' })
    .then(r => (etag && r.status === 304 ? alt : aufheben(key, r)));
  l.fertig.then(ende, ende);
  return l;
}

self.addEventListener('install', e => {
  /* Die Seite muss da sein (meist aus dem Zwischenspeicher des Browsers, der sie gerade geladen hat), Symbole dürfen fehlen:
     Ein einziges verlorenes Bild verhindert sonst den Start ohne Internet */
  e.waitUntil(caches.open(VERSION).then(c => Promise.all([holen(schluessel(new URL('./', self.location.href).href)).fertig]
    .concat(DATEIEN.map(u => c.add(new Request(u, { cache: 'no-cache' })).catch(() => {}))))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('chemie9-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function seite(e) {
  const key = schluessel(e.request.url);
  return caches.open(VERSION).then(c => c.match(key)).catch(() => null).then(alt => {
    if (!alt) { /* noch nichts gespeichert (oder vom Browser geräumt): direkt vom Server, dabei aufheben */
      return fetch(e.request).then(r => { halte(e, aufheben(key, r.clone()).catch(() => {})); return r; });
    }
    const l = holen(key, alt), neu = l.fertig.then(r => r.clone(), () => alt.clone());
    halte(e, neu);
    return Promise.race([neu, new Promise(res => setTimeout(() => res(alt.clone()), Math.max(0, WARTEN - (Date.now() - l.seit))))]);
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { e.respondWith(seite(e)); return; }
  /* Symbole und Manifest: erst Zwischenspeicher, sonst Netz */
  if (/\/(icons\/[\w-]+\.png|manifest\.webmanifest)$/.test(url.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
  }
});
