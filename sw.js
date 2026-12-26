// Aigato service worker: keeps the app and city data working offline.
// Bump CACHE when you change index.html, app.js or the icons.
const CACHE = 'rota-v139';
// The big map file (maps/istanbul.pmtiles) is NOT in this list. The app saves it in its own
// cache, 'rota-map-v1', only when the user taps "Download map".
const MAP_CACHE = 'rota-map-v1';
// The cat's voice pack (voice/ and its library) is saved by cat.js in its own cache, also only on request.
const VOICE_CACHE = 'rota-voice-v1';
// The morning tips the app wrote, in the visitor's language (see pushTexts in app.js). Kept across updates.
const PUSH_CACHE = 'rota-push';
const FONTS = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'];
const RANGES = ['0-255', '256-511', '768-1023', '8192-8447'];
// Spoken phrasebook sentences (audio/tr/<name>.mp3). The list is written by tools/build-audio.mjs.
const AUDIO = ['03dd4cb9', '0552e2c6', '05ede5ac', '0724b493', '0e4a368e', '19198a5c', '1af1bbb9', '1c6665f2', '2526ab6d', '25aac1e4', '26949bfb', '27b98ca4', '2e1e0ed6', '2e4c6264', '35fb2ea2', '3b9d3bdc', '4d385e9b', '4d47d13d', '549a1c4a', '5862c4f7', '596aa816', '5f5fa1b6', '6302b60e', '63d6488f', '645af8e3', '69b0596b', '6a4d9719', '6d8a54d5', '6e2770ec', '7210ac1f', '77da22b4', '7d575e66', '804e6436', '80f42830', '81b3280c', '826321cc', '839734aa', '86a164aa', '95b5adf1', '9bcb2d7f', '9f8e3aba', 'a4c15c60', 'a7d3894f', 'ac1c96be', 'af5c6f9a', 'b2b630b1', 'b316857a', 'b4011bdd', 'b4287238', 'ba0bde9d', 'ba7f6c8e', 'c3d28244', 'cb0a3040', 'cb6638ca', 'd79253e0', 'd93ba763', 'd9edec19', 'dfaec8d5', 'e045217e', 'eb46f1e3', 'f10dece2', 'f644238d', 'fa7d080e', 'fb6b59c4'];
// CORE: saved during install, all or nothing (the app cannot start offline without them).
const SHELL = [
  './',
  'index.html',
  'gizlilik.html',
  'sss.html',
  'app.js',
  'cat.js',
  'cat3d.js',
  'walk.js',
  'route-worker.js',
  'names.js',
  'voice-worker.js',
  'data/cat.json',
  'manifest.webmanifest',
  'data/istanbul.json',
  'data/sketch.json',
  'data/rail.json',
  'data/rail-access.json',
  'data/rail-exits.json',
  'data/airports.json',
  'data/cat-game.json',
  'data/info.json',
  'data/i18n/ru.json',
  'data/i18n/de.json',
  'data/i18n/ar.json',
  'data/i18n/fr.json',
  'data/i18n/es.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'maps/sprites/light.json',
  'maps/sprites/light.png',
  'maps/sprites/light@2x.json',
  'maps/sprites/light@2x.png',
  'lib/maplibre-gl.css',
  'lib/maplibre-gl.js',
  'lib/pmtiles.js',
  'lib/basemaps.js'
];
// HEAVY (~5 MB): saved one by one after install; a failed file is skipped and tried again next time.
const HEAVY = [
  // the tour's view and the badges; small, so they go first
  ...['welcome', 'boat', 'first', 'five', 'ten', 'history', 'domes', 'nature', 'ferry', 'continents', 'route', 'allroutes'].map((n) => `data/pictures/${n}.webp`),
  'data/transit.json',
  'data/names.json',
  'data/elev.bin',
  'data/transit-geo.json',
  'data/safety.json',
  'data/ferry.json',
  ...['moves', 'sarman', 'van', 'siyam', 'iran', 'british'].map((n) => `data/cat3d/${n}.bin`),
  ...FONTS.flatMap((f) => RANGES.map((r) => `maps/fonts/${f}/${r}.pbf`)),
  ...AUDIO.map((n) => `audio/tr/${n}.mp3`),
  'sounds/purr.mp3',
  'sounds/eat.mp3'
];
let heavyRun = null;
// Big files are fetched fresh once per version, one at a time; a failed file keeps the copy carried over from the
// old version (see activate) and is tried again when the worker next starts. HEAVY_DONE lists the ones already fetched.
const HEAVY_DONE = 'heavy-done';
function saveHeavy() {
  if (!heavyRun) {
    heavyRun = caches.open(CACHE).then((c) => c.match(HEAVY_DONE).then((r) => (r ? r.json() : [])).catch(() => []).then((done) => {
      if (!Array.isArray(done)) return;   // older mark: everything is there
      return HEAVY.filter((u) => !done.includes(u)).reduce((prev, u) => prev.then(() => c.add(new Request(u, { cache: 'reload' }))
        .then(() => { done.push(u); return c.put(HEAVY_DONE, new Response(JSON.stringify(done))); }).catch(() => {})), Promise.resolve());
    }));
  }
  return heavyRun;
}
// Copies the big files from the old version's cache, so they still work offline while the new ones download.
function carryHeavy(oldKeys) {
  return caches.open(CACHE).then((c) => Promise.all(HEAVY.map((u) => c.match(u).then((hit) => hit || oldKeys.reduce((p, k) => p.then((r) => r || caches.open(k).then((o) => o.match(u))), Promise.resolve(undefined))
    .then((r) => r && c.put(u, r))))));
}

// With these two headers the browser lets the voice pack use several processor cores. Browsers that do not know
// "credentialless" (Safari) ignore it and the voice uses one core.
function isolated(res) {
  if (!res || res.type === 'opaque' || res.type === 'opaqueredirect' || res.status === 0) return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
// The page and its code are saved together at install and never one by one, so the saved set is always one version.
const CODE = new Set(SHELL.filter((u) => u === './' || /\.(html|js)$/.test(u)).map((u) => new URL(u, self.location).pathname));
// Pages opened from the saved copy (slow or broken network): their code comes from there too. (A fresh page whose code
// file hangs still gets the saved one after 3 s; that can only differ in the minutes after a release.)
const oldPages = new Set();
self.addEventListener('install', (event) => {
  // cache: 'reload' skips the browser's own HTTP cache, so a new version never saves old files.
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => keys.filter((k) => /^rota-/.test(k) && k !== CACHE && k !== MAP_CACHE && k !== VOICE_CACHE && k !== PUSH_CACHE))
      .then((old) => carryHeavy(old).catch(() => {}).then(() => Promise.all(old.map((k) => caches.delete(k)))))
      .then(() => self.clients.claim())
      // Not awaited: the big files must not hold up the app. Fetch events below keep the worker alive for them.
      .then(() => { saveHeavy(); })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  // Keep the worker alive until the big files are saved (the browser may stop an idle worker).
  event.waitUntil(saveHeavy());
  const url = new URL(req.url);

  // The map file is read in small pieces (Range requests). Let those go straight to the
  // network; when offline, the app reads the saved copy itself instead of asking for it.
  if (url.pathname.endsWith('.pmtiles')) return;
  if (url.pathname.includes('/voice/') || url.hostname === 'cdn.jsdelivr.net') return;
  // Place photos come straight from Wikimedia Commons, online only; they are not stored on the phone.
  if (url.hostname.endsWith('.wikimedia.org')) return;
  // Wikipedia answers (photo and text of the map's sights) differ only by their query: never from the saved copies.
  if (url.hostname.endsWith('.wikipedia.org')) return;
  // The assistant server's answers (admin lists, stats) are live data: never from a saved copy.
  if (url.origin === ASSIST) return;

  // The page, the app code and the city data: always from the network when online, so the
  // page and app.js can never come from two different versions. The saved copy is the offline fallback.
  const sameOrigin = url.origin === self.location.origin;
  const isAppFile = req.mode === 'navigate' || (sameOrigin && (url.pathname.endsWith('/') || /\.(html|js|json|webmanifest)$/.test(url.pathname)));
  if (isAppFile) {
    const nav = req.mode === 'navigate', page = nav ? event.resultingClientId : event.clientId;
    const network = fetch(req, { cache: 'no-store' });
    // Registered before the response below, so the copy is made before the page reads the body.
    event.waitUntil(network.then((res) => {
      if (res && res.ok && !CODE.has(url.pathname)) {
        const copy = res.clone();
        // Kept without the query (?yer=...): one copy per file, not one per shared link. Reads ignore the query anyway.
        return caches.open(CACHE).then((c) => c.put(url.origin + url.pathname, copy));
      }
    }).catch(() => {}));
    const saved = () => caches.match(req, { ignoreSearch: true }).then((cached) => { if (cached && nav) oldPages.add(page); return cached; });
    // No network and nothing saved for this address (a place or showcase page): the app itself opens instead.
    const home = () => (nav ? Response.redirect(new URL('./', self.location).href) : Response.error());
    event.respondWith(new Promise((resolve) => {
      if (!nav && oldPages.has(page)) { saved().then((cached) => (cached ? resolve(cached) : network.then(resolve, () => resolve(home())))); return; }
      // Hanging network (one bar, captive Wi-Fi): after 3 s use the saved copy if there is one, else keep waiting.
      const timer = setTimeout(() => saved().then((cached) => { if (cached) resolve(cached); }), 3000);
      // A server error is no page: the saved copy is better, if there is one.
      network.then((res) => { clearTimeout(timer); if (res.ok || res.type === 'opaqueredirect') resolve(res); else saved().then((cached) => resolve(cached || res)); },
        () => { clearTimeout(timer); saved().then((cached) => resolve(cached || home())); });
    }).then(isolated));
    return;
  }

  // Safari's <audio> asks for pieces (Range) and will not play a whole file given instead: cut the saved copy,
  // or let the network answer when there is none.
  if (req.headers.has('range')) {
    event.respondWith(caches.match(req, { ignoreSearch: true }).then((cached) => (cached ? piece(cached, req.headers.get('range')) : fetch(req))));
    return;
  }

  // Libraries, fonts, icons: saved copy first, refreshed in the background.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {   // a 206 piece cannot be saved
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
      return cached || network;
    })
  );
});
// "bytes=a-b", "bytes=a-" or "bytes=-n" of a saved file, as a 206 answer.
function piece(res, range) {
  return res.arrayBuffer().then((buf) => {
    const m = /bytes=(\d*)-(\d*)/.exec(range || ''), size = buf.byteLength;
    let a = m && m[1] ? +m[1] : 0, b = m && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (m && !m[1] && m[2]) { a = Math.max(0, size - +m[2]); b = size - 1; }
    if (!m || a > b || a >= size) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
    return new Response(buf.slice(a, b + 1), { status: 206, headers: {
      'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg', 'Content-Range': 'bytes ' + a + '-' + b + '/' + size, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes' } });
  });
}

// ---------- Morning tip ----------
// The push from the server carries no words: today's tip is picked from the list the app saved.
const istDayNo = () => Math.floor((Date.now() + 108e5) / 864e5);   // Istanbul day number (UTC+3)
self.addEventListener('push', (event) => {
  event.waitUntil(caches.open(PUSH_CACHE).then((c) => c.match('push.json')).then((r) => (r ? r.json() : null)).catch(() => null).then((d) => {
    const items = d && Array.isArray(d.items) && d.items.length ? d.items : [{ title: 'Aigato', body: '🐱', url: './' }];
    const n = Math.max(0, istDayNo() - (d && d.day || 0));
    const rest = items.filter((x) => !x.once);   // the app has not been opened for a while: go round the tips, not the old plan
    const it = n < items.length ? items[n] : rest.length ? rest[n % rest.length] : items[0];
    return self.registration.showNotification(it.title, { body: it.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'rota-daily', data: { url: it.url || './' } });
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((w) => w.url.startsWith(self.registration.scope));
    // navigate() rejects for a window this worker does not control: open a new one then.
    return open ? open.navigate(url).then((w) => (w || open).focus()).catch(() => self.clients.openWindow(url)) : self.clients.openWindow(url);
  }));
});
// The browser may replace the subscription; tell the Worker the new address, or the tips stop without a sign.
const ASSIST = 'https://aigato.aigato.workers.dev';
const tellWorker = (path, sub) => fetch(ASSIST + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
self.addEventListener('pushsubscriptionchange', (event) => {
  const old = event.oldSubscription;
  event.waitUntil((event.newSubscription ? Promise.resolve(event.newSubscription) : self.registration.pushManager.subscribe(old ? old.options : { userVisibleOnly: true }))
    .then((sub) => Promise.all([tellWorker('/push/sub', sub), old && old.endpoint !== sub.endpoint ? tellWorker('/push/unsub', old).catch(() => null) : null]))
    .catch(() => null));
});
