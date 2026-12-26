/* Unico Anello. HTML e worker della stessa versione. I file del
   repository audio non entrano nella cache delle pagine. */
const CACHE = 'unico-anello-v33'; // Unico Anello 1.24
const VERSIONE_APP = '1.24';
const BASE = ['./', './index.html', './manifest.webmanifest', './icona-192.png', './icona-512.png', './icona-maschera-512.png', './apple-touch-icon.png'];

// 1.21: i terreni della ruota (circa 5 MB) hanno una cache loro, che resta tra una versione dell'app e l'altra: si scaricano una
// volta. Se cambia un'immagine si alza il numero. c1…c9 sono i terreni riservati, cifrati (sorgenti/src/8-ruote.js).
const CACHE_RUOTE = 'unico-anello-ruote-1';
const RUOTE = ['cornice.webp'].concat(...['passo', 'praterie', 'bosco', 'palude', 'guado', 'rovine', 'cittadina', 'nanosterro', 'miniere', 'abissi'].map(k => [k + '.webp', k + '-p.webp', k + '-m.webp']),
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => 'c' + n + '.bin')).map(f => './ruote/' + f);
let ruoteInCorso = null;
// Prende solo quelle che mancano. Una che non arriva non ferma le altre né l'installazione: al suo posto l'app tiene la ruota di
// sempre, e alla prossima apertura con la rete si riprova
function prendiRuote() {
  if (!ruoteInCorso) ruoteInCorso = (async () => {
    const c = await caches.open(CACHE_RUOTE), gia = new Set((await c.keys()).map(r => r.url));
    await Promise.all(RUOTE.filter(u => !gia.has(new URL(u, self.registration.scope).href)).map(u => c.add(u).catch(() => {})));
  })().catch(() => {}).then(() => { ruoteInCorso = null; });
  return ruoteInCorso;
}

self.addEventListener('install', e => {
  e.waitUntil(installa());
});
async function installa() {
  // Se durante l'aggiornamento arriva ancora il vecchio HTML lascio attivo
  // il worker precedente. La radice e index.html devono avere gli stessi byte.
  const pagina = await fetch('./index.html', { cache: 'no-store' });
  if (!pagina.ok || !(await pagina.clone().text()).includes("const VERSIONE = '" + VERSIONE_APP + "';")) {
    throw new Error('Aggiornamento incompleto di Unico Anello');
  }
  const c = await caches.open(CACHE);
  await c.addAll(BASE.slice(2));
  await c.add('./ruota.jpg').catch(() => {}); // restano gli anelli se manca l'immagine
  // alla prima installazione aspetto le immagini, così poi l'app funziona tutta senza rete; con una rete lenta non più di un minuto
  await Promise.race([prendiRuote(), new Promise(ok => setTimeout(ok, 60000))]);
  await c.put('./', pagina.clone());
  await c.put('./index.html', pagina);
  await self.skipWaiting();
}
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(chiavi => Promise.all(chiavi.filter(k => (/^unico-anello-v\d+$/.test(k) && k !== CACHE) || (/^unico-anello-ruote-\d+$/.test(k) && k !== CACHE_RUOTE)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('script.google.com') || url.hostname.endsWith('googleusercontent.com')) return;
  const percorso = new URL('audio-salvato/',self.registration.scope).pathname;
  if (url.origin === self.location.origin && url.pathname === percorso) {
    e.respondWith(copiaAudio(req,percorso)); return;
  }
  if (/\/(elenco\.json|[^/]+\.(ogg|wav|mp3))$/i.test(url.pathname) || req.destination === 'audio') return;
  const carattere = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!carattere && url.origin !== self.location.origin) return;
  if (!carattere && !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  // i terreni della ruota: quello che c'è basta, senza richiederlo ogni volta alla rete
  if (!carattere && url.pathname.startsWith(new URL('ruote/',self.registration.scope).pathname)) {
    e.respondWith(caches.open(CACHE_RUOTE).then(async c => {
      const inCache = await c.match(req,{ ignoreSearch:true });
      if (inCache) return inCache;
      const r = await fetch(req).catch(() => Response.error());
      if (r.ok) await c.put(req,r.clone()).catch(() => {});
      return r;
    }));
    return;
  }
  if (req.mode === 'navigate') e.waitUntil(prendiRuote());
  e.respondWith(caches.open(CACHE).then(async c => {
    const inCache = await c.match(req, { ignoreSearch: url.origin === self.location.origin });
    const pagina = url.origin === self.location.origin && BASE.slice(0,2).some(x => url.pathname === new URL(x,self.registration.scope).pathname);
    if (pagina && inCache) return inCache;
    const rete = fetch(req).then(async r => {
      if (!pagina && r && (r.ok || r.type === 'opaque')) await c.put(req, r.clone()).catch(() => {});
      return r;
    }).catch(() => inCache || Response.error());
    return inCache || rete;
  }));
});

// Solo richieste virtuali della nostra PWA. La cache contiene sempre file
// interi. Per il lettore ritaglio il singolo intervallo di byte richiesto.
async function copiaAudio(req,percorso) {
  const cache = await caches.open('unicoanello-audio-1:' + percorso);
  const risposta = await cache.match(req.url);
  if (!risposta) return new Response(null,{status:404});
  const range = req.headers.get('Range');
  if (!range) return risposta;
  const parti = /^bytes=(\d*)-(\d*)$/.exec(range);
  const blob = await risposta.blob(), n = blob.size;
  const da = parti && (parti[1] ? Number(parti[1]) : Math.max(0,n - Number(parti[2])));
  const a = parti && parti[1] && parti[2] ? Math.min(n-1,Number(parti[2])) : n-1;
  if (!parti || da > a || da >= n) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+n}});
  return new Response(blob.slice(da,a+1),{status:206,headers:{
    'Accept-Ranges':'bytes','Content-Type':'audio/ogg','Content-Length':String(a-da+1),
    'Content-Range':'bytes '+da+'-'+a+'/'+n
  }});
}
