/* Unico Anello: service worker per usare l'app anche senza rete.
   - L'app (index.html, icone, manifest, la ruota dello scontro) e i caratteri vengono serviti dalla cache e aggiornati
     in sottofondo: alla prossima apertura vedi la versione nuova.
   - Le chiamate al foglio del gruppo (script.google.com) passano sempre dalla rete.
   Su GitHub Pages questa app e Taverna stanno sulla stessa origine e quindi vedono le stesse cache:
   all'attivazione cancello solo le MIE cache vecchie (quelle che iniziano con "unico-anello-"), mai
   quelle di Taverna. Taverna 1.8.1 fa lo stesso con le sue ("taverna-").
   Quando pubblichi una versione nuova dell'app puoi cambiare CACHE (es. 'unico-anello-v2')
   per forzare l'aggiornamento su tutti i telefoni. */
const PREFISSO = 'unico-anello-';
const CACHE = PREFISSO + 'v9';   // v2 = 1.1, tema Porte di Durin; v3 = 1.2; v4 = 1.3; v5 = 1.4 (con la ruota dello scontro); v6 = 1.5; v7 = 1.5.1; v8 = 1.6 (il 3D); v9 = 1.7 (la serata con le pause, l'import a pezzi)
const BASE = ['./', './index.html', './manifest.webmanifest', './icona-192.png', './icona-512.png', './icona-maschera-512.png', './apple-touch-icon.png'];

// la ruota dello scontro (dalla 1.4) si mette in cache a parte: se sul sito mancasse, l'app si installa lo stesso
// (con addAll un file solo mancante farebbe fallire tutto) e la ruota resta disegnata con i soli anelli
const ALTRI = ['./ruota.jpg'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE).then(() => Promise.all(ALTRI.map(f => c.add(f).catch(() => null)))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(chiavi => Promise.all(chiavi.filter(k => k.indexOf(PREFISSO) === 0 && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('script.google.com') || url.hostname.endsWith('googleusercontent.com')) return;
  const carattere = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!carattere && url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const inCache = await c.match(req, { ignoreSearch: url.origin === self.location.origin });
    const rete = fetch(req).then(r => {
      if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone());
      return r;
    }).catch(() => inCache || Response.error());
    return inCache || rete;
  }));
});
