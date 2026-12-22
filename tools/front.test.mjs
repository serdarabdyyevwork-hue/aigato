// Front-end checks in a real headless Chrome: the page as a tourist gets it, no extra packages.
// Run: node tools/front.test.mjs   (CHROME=/path/to/chrome if Chrome is not in the usual place)
// Only this folder is served; every request to another site (the live assistant, Wikimedia, Google) is blocked,
// so the tests never touch production or count as visitors.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.pbf': 'application/x-protobuf' };

// ---------- Static server with byte ranges (the map file is read in pieces) ----------
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    const idx = path.join(p, 'index.html');
    if (p.startsWith(ROOT) && fs.existsSync(idx)) return send(idx, req, res);
    res.writeHead(404); return res.end();
  }
  send(p, req, res);
});
function send(p, req, res) {
  const size = fs.statSync(p).size, type = TYPES[path.extname(p)] || 'application/octet-stream', m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    const a = +m[1], b = m[2] ? Math.min(+m[2], size - 1) : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes' });
    return fs.createReadStream(p, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(p).pipe(res);
}
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${server.address().port}/`;

// ---------- Chrome over the DevTools protocol ----------
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aigato-front-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--lang=tr', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeLog = '', chromeGone = null;
chrome.stderr.on('data', (d) => { chromeLog = (chromeLog + d).slice(-4000); });
chrome.on('exit', (c) => { chromeGone = c; }); chrome.on('error', (e) => { chromeGone = e.message; });
const portFile = path.join(profile, 'DevToolsActivePort');
for (let i = 0; i < 600 && !fs.existsSync(portFile) && chromeGone === null; i++) await new Promise((r) => setTimeout(r, 100));
if (!fs.existsSync(portFile)) { console.log('Chrome açılmadı (' + CHROME + ', çıkış: ' + chromeGone + ')\n' + chromeLog); server.close(); process.exit(1); }
const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let seq = 0; const waiting = new Map(), handlers = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { const [ok, no] = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
  else if (m.method) handlers.forEach((h) => h(m));
};
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });

const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
const { sessionId: S } = await cdp('Target.attachToTarget', { targetId, flatten: true });
const page = (m, p) => cdp(m, p, S);
const errors = [];
handlers.push((m) => {
  if (m.sessionId !== S) return;
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Fetch.requestPaused') {
    const local = m.params.request.url.startsWith(BASE);
    page(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', local ? { requestId: m.params.requestId } : { requestId: m.params.requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  }
});
await page('Runtime.enable');
await page('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

async function js(expr) {
  const r = await page('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function until(expr, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await js(`return !!(${expr})`).catch(() => false)) return;
  throw new Error('timed out waiting for: ' + expr);
}
async function open(url) { await page('Page.navigate', { url }); await until('window.DATA && document.readyState === "complete"'); }
// The showcase has no window.DATA, so it only waits for the page to finish loading.
async function openStatic(url) { await page('Page.navigate', { url }); await until('document.readyState === "complete"'); }

// ---------- The checks ----------
let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('ilk açılış: tanıtım 5 adım, sonra harita', async () => {
  await open(BASE);
  await until('!document.getElementById("onb").hidden');
  assert.equal(await js('return document.body.classList.contains("onb")'), true);
  for (let i = 0; i < 5; i++) {
    const s = await js(`return { h: document.querySelector('#onb h2').textContent, want: t(ONB[${i}].h), dots: document.querySelectorAll('.onb-dots span').length, on: [...document.querySelectorAll('.onb-dots span')].findIndex(x => x.classList.contains('on')) }`);
    assert.equal(s.h, s.want); assert.equal(s.dots, 5); assert.equal(s.on, i);
    if (i === 2) assert.equal(await js('return document.querySelectorAll("#onb-hotel option").length > 1'), true, 'otel listesi boş');
    await js('document.querySelector("[data-onb=next]").click()');
  }
  assert.equal(await js('return document.getElementById("onb").hidden'), true);
  assert.equal(await js('return localStorage.getItem("rota-onb")'), '1');
  assert.equal(await js('return document.body.classList.contains("onb")'), false);
});

test('tanıtım: geri, dil değişimi, otel kaydı', async () => {
  await js('localStorage.clear()'); await open(BASE);
  await until('!document.getElementById("onb").hidden');
  await js('const l = document.getElementById("onb-lang"); l.value = "en"; l.dispatchEvent(new Event("change", { bubbles: true }))');
  await until('document.querySelector("#onb h2").textContent === "Hi, I\'m Aigato!"');
  await js('document.querySelector("[data-onb=next]").click(); document.querySelector("[data-onb=next]").click()');
  await js('const s = document.getElementById("onb-hotel"); s.value = s.options[1].value; s.dispatchEvent(new Event("change", { bubbles: true }))');
  assert.ok(await js('return JSON.parse(localStorage.getItem("rota-prefs")).hotel.id'), 'otel kaydedilmedi');
  await js('document.querySelector("[data-onb=back]").click()');
  assert.equal(await js('return document.querySelector("#onb h2").textContent'), 'Internet: SIM and eSIM');
  await js('document.querySelector("[data-onb=skip]").click()');
  assert.equal(await js('return localStorage.getItem("rota-onb")'), '1');
  await js('setLang("tr")');
});

test('ikinci açılış: tanıtım yok, harita çiziliyor', async () => {
  await open(BASE);
  await until('document.querySelector("#map canvas")');
  assert.equal(await js('return document.getElementById("onb").hidden'), true);
});

test('yardım: 112 araması görünüyor', async () => {
  await js('location.hash = "#yardim"');
  await until('document.querySelector("#view-yardim a[href=\'tel:112\']")');
});

test('taksi: fiyat ve süre aralığı tutarlı', async () => {
  const r = await js(`
    const out = [];
    for (const [a, b] of [['ayasofya', 'taksim'], ['ist-havalimani', 'sultanahmet'], ['kadikoy-carsi', 'topkapi']]) {
      const o = wayOptions(place(a), place(b)).filter(x => x.mode === 'taxi')[0];
      out.push({ price: o.price, hi: o.priceHi, min: o.min, minHi: o.minHi, txt: taxiPrice(o), floor: DATA.fares.taxi.min });
    }
    return out;`);
  for (const o of r) {
    assert.ok(o.price >= o.floor, 'en düşük ücretin altında');
    assert.ok(o.hi >= o.price && o.hi <= o.price * 2, 'üst fiyat makul değil: ' + JSON.stringify(o));
    assert.ok(o.minHi >= o.min, 'süre aralığı ters');
    assert.match(o.txt, /TL/);
  }
  assert.ok(r[1].price > r[0].price, 'havalimanı yolu daha pahalı olmalı');
});

test('rota trafik çarpanı: gece < öğle < akşam', async () => {
  const j = await js(`const d = (day, h, m) => new Date(2026, 11, day, h, m || 0);   // 15 Dec 2026 = Tuesday, 18 = Friday
    return [rushJam(d(15, 3)), rushJam(d(15, 13)), rushJam(d(15, 18)), rushJam(d(18, 18))];`);
  assert.ok(j[0] < j[1] && j[1] < j[2] && j[2] < j[3], JSON.stringify(j));
});

test('toplu taşıma: uzak yolda en az bir toplu taşıma seçeneği', async () => {
  await js('if (!TRANSIT) await loadTransit()');
  await until('TRANSIT && railIdx');
  const modes = await js(`wayMemo = {}; return wayOptions(place('kadikoy-carsi'), place('taksim')).map(o => o.mode)`);
  assert.ok(modes.some((m) => ['rail', 'mix', 'bus', 'mini', 'ferry'].includes(m)), modes.join(','));
  assert.ok(!modes.includes('walk'), 'Kadıköy–Taksim yürüyüş önerilmemeli');
});

test('yürüyüş: Web Worker içinde, sokaklardan', async () => {
  const r = await js(`walkMemo = {}; const w = await localWalk(place('ayasofya'), place('sultanahmet'));
    return { km: w && w.km, pts: w && w.line.length, worker: !!walkWorker };`);
  assert.equal(r.worker, true);
  assert.ok(r.km > 0.1 && r.km < 2, 'yürüyüş km: ' + r.km);
  assert.ok(r.pts > 2);
});

test('bildirim: iletişim yalnızca işaretlenince gider, sırada en fazla 20', async () => {
  const r = await js(`location.hash = '#ayarlar'; show();
    const q = (id) => document.getElementById(id), form = q('report-form');
    localStorage.setItem('rota-reports', '[]');
    const box0 = q('report-contact-box').hidden, hint = q('report-hint').textContent;
    q('report-want').click(); const box1 = q('report-contact-box').hidden;
    q('report-contact').value = ' t.me/ornek '; q('report-text').value = 'Pazar perşembe';
    form.requestSubmit();
    q('report-contact').value = 'gizli@ornek.com'; q('report-text').value = 'İkinci';   // typed but not ticked: must not go
    form.requestSubmit();
    const two = JSON.parse(localStorage.getItem('rota-reports'));
    localStorage.setItem('rota-reports', JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ text: 'eski' + i }))));
    q('report-text').value = 'yirmi birinci'; form.requestSubmit();
    const full = JSON.parse(localStorage.getItem('rota-reports'));
    localStorage.setItem('rota-reports', '[]');
    return { box0, box1, boxAfter: q('report-contact-box').hidden, hint, want: t('reportHint'), two, n: full.length, first: full[0].text, last: full[19].text, toast: q('toast').textContent, dropped: t('reportDropped') };`);
  assert.equal(r.box0, true); assert.equal(r.box1, false); assert.equal(r.boxAfter, true);
  assert.ok(r.hint && r.hint === r.want);
  assert.equal(r.two.length, 2);
  assert.equal(r.two[0].contact, 't.me/ornek');
  assert.equal(r.two[1].contact, undefined);
  assert.equal(r.n, 20); assert.equal(r.first, 'eski1'); assert.equal(r.last, 'yirmi birinci');
  assert.equal(r.toast, r.dropped);
});

test('yönetim: alanlar kaçışlı, sayfalama, backlog satırları geçerli tablo ve iletişimsiz', async () => {
  await page('Page.navigate', { url: BASE + 'yonetim.html' });
  await until('document.readyState === "complete" && document.getElementById("rows")');
  const r = await js(`
    localStorage.removeItem('rota-admin-seen');
    const asked = [];
    window.fetch = async (url) => { asked.push(url); return new Response(JSON.stringify(url.includes('cursor=')
      ? { reports: [{ key: 'd:3', at: '2026-12-10T08:00:00Z', lang: 'en', text: 'üçüncü' }], more: false, cursor: null }
      : { reports: [{ key: 'd:7', at: '2026-12-14T10:00:00Z', lang: 'tr', place: 'kirazli-pazari', v: 'rota-v112', text: 'a | b\\nc <img src=x>', contact: 'a@b.c', status: 'new' },
          { key: 'r:8264000000000:abc', at: '2026-12-01T10:00:00Z', lang: 'en', text: 'eski' }], more: true, cursor: '7' }), { status: 200 }); };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { window.clip = s; } } });
    document.getElementById('pw').value = 'x';
    document.getElementById('load').click();
    for (let i = 0; i < 50 && document.querySelectorAll('#list .item').length < 2; i++) await new Promise((ok) => setTimeout(ok, 20));
    const meta = document.querySelector('#list .meta').textContent, imgs = document.querySelectorAll('#list img').length, moreShown = !document.getElementById('more').hidden;
    document.querySelectorAll('#list input').forEach((c) => { c.checked = true; });
    document.getElementById('rows').click();
    await new Promise((ok) => setTimeout(ok, 50));
    document.getElementById('more').click();
    for (let i = 0; i < 50 && document.querySelectorAll('#list .item').length < 3; i++) await new Promise((ok) => setTimeout(ok, 20));
    return { meta, imgs, moreShown, clip: window.clip, asked, n: document.querySelectorAll('#list .item').length, seen: localStorage.getItem('rota-admin-seen') };`);
  assert.match(r.meta, /YENİ/); assert.match(r.meta, /sürüm: rota-v112/); assert.match(r.meta, /iletişim: a@b\.c/);
  assert.equal(r.imgs, 0);   // report text is shown as text
  assert.equal(r.moreShown, true);
  const lines = r.clip.split('\n');
  assert.equal(lines.length, 2);
  for (const l of lines) assert.equal(l.split(/(?<!\\)\|/).length, 9, l);   // 7 cells like backlog.md
  assert.equal(lines[0], '| R-20261214-1 | G2 | data | kirazli-pazari: a \\| b c <img src=x> | Fixed in data or code; report marked done | todo | lang=tr, v=rota-v112, report id d:7 |');
  assert.ok(!r.clip.includes('a@b.c'));
  assert.deepEqual([r.asked.length, r.asked[1].endsWith('/reports?cursor=7'), r.n, r.seen], [2, true, 3, '7']);
  await open(BASE);
});

test('diller: 7 dilde sekme adları değişiyor', async () => {
  const seen = new Set();
  for (const l of ['tr', 'en', 'ru', 'de', 'ar', 'fr', 'es']) {
    await js(`setLang('${l}')`);
    await until(`document.documentElement.lang === '${l}'`);
    seen.add(await js('return document.querySelector("#tab-ayarlar span").textContent'));
  }
  assert.equal(seen.size, 7, [...seen].join(' | '));
  await js('setLang("tr")');
});

test('rota bağlantısı: ?rota=<id>&src=qr-<otel> rotayı açıyor, src-qr sayılıyor; paylaş rota sayfasını veriyor', async () => {
  await js('localStorage.removeItem("rota-hits")');
  await open(BASE + '?rota=galata&src=qr-hostel1');
  await until('document.getElementById("route-share")');
  const r = await js(`window.shared = null;
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.shared = d; } });
    document.getElementById('route-share').click();
    return { hits: JSON.parse(localStorage.getItem('rota-hits')), url: location.search + location.hash, routeId, h2: document.querySelector('#route h2').textContent,
      want: tx(DATA.routes.find(x => x.id === 'galata').name), shown: !document.getElementById('view-rotalar').hidden, shared: window.shared };`);
  assert.ok(r.hits.done.includes('src-qr'), JSON.stringify(r.hits));
  assert.equal(r.url, '#rotalar'); assert.equal(r.routeId, 'galata'); assert.equal(r.h2, r.want); assert.equal(r.shown, true);
  assert.equal(r.shared.url, BASE + 'yer/rota-galata.html');
  await open(BASE + '?rota=yok-boyle');   // unknown id: nothing breaks, no route chosen
  assert.equal(await js('return routeId'), null);
});

test('kaynak: ?src=qr-<otel> yalnız "src-qr" olarak sayılıyor, adres temizleniyor', async () => {
  await js('localStorage.removeItem("rota-hits")');
  await open(BASE + '?src=qr-hostel5#rotalar');
  const s = await js('return { hits: JSON.parse(localStorage.getItem("rota-hits")), url: location.search + location.hash }');
  assert.ok(s.hits.done.includes('src-qr'), JSON.stringify(s.hits));
  assert.ok(!JSON.stringify(s.hits).includes('hostel5'), 'otel adı saklandı');
  assert.equal(s.url, '#rotalar');
  await open(BASE + '?src=xyz&lang=tr');
  assert.ok(JSON.parse(await js('return localStorage.getItem("rota-hits")')).done.includes('src-other'));
  assert.equal(await js('return location.search'), '?lang=tr');
});

// The site moved to /aigato/ on the same origin: a map saved under the old address is reused, not downloaded again.
const mapKeys = () => js('return (await (await caches.open("rota-map-v1")).keys()).map((r) => new URL(r.url).pathname)');
async function keysSettle(want, ms = 15000, keys = mapKeys) {
  let k;
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if (JSON.stringify(k = await keys()) === JSON.stringify(want)) return k;
  return k;
}
test('harita: eski adresteki kayıt yeni adrese taşınır', async () => {
  await js(`const c = await caches.open('rota-map-v1');
    const res = await fetch('maps/istanbul.pmtiles');
    await c.delete(new URL('maps/istanbul.pmtiles', location.href).href);
    await c.put(location.origin + '/eski-adres/maps/istanbul.pmtiles', res);`);
  await open(BASE);
  await until('mapFile !== null', 30000);
  assert.deepEqual(await keysSettle(['/maps/istanbul.pmtiles']), ['/maps/istanbul.pmtiles']);
});
test('harita: bozuk eski kayıt taşınmaz', async () => {
  await js(`const c = await caches.open('rota-map-v1');
    for (const r of await c.keys()) await c.delete(r);
    await c.put(location.origin + '/eski-adres/maps/istanbul.pmtiles', new Response(new Blob(['x'])));`);
  await open(BASE);
  assert.deepEqual(await keysSettle([]), []);
  assert.equal(await js('return mapFile'), null);
});
// The downloaded voice pack (about 108 MB) moves the same way, file by file, pack.json last.
const voiceKeys = () => js('return (await (await caches.open("rota-voice-v1")).keys()).map((r) => new URL(r.url).pathname).sort()');
test('ses paketi: eski adresteki paket yeni adrese taşınır', async () => {
  await js(`const c = await caches.open('rota-voice-v1');
    for (const r of await c.keys()) await c.delete(r);
    const old = location.origin + '/eski-adres/';
    await c.put(old + 'voice/model.bin', new Response('abc'));
    await c.put(old + 'voice/pack.json', new Response(JSON.stringify({ v: 99, files: [['voice/model.bin', 3, 'x']] })));`);
  await open(BASE);
  assert.deepEqual(await keysSettle(['/voice/model.bin', '/voice/pack.json'], 15000, voiceKeys), ['/voice/model.bin', '/voice/pack.json']);
  assert.equal(await js('return (await (await caches.open("rota-voice-v1")).match("voice/model.bin")).text()'), 'abc');
  await js('await caches.delete("rota-voice-v1")');
});

// ---------- Cat breeds: one skeleton, six cats, chosen in the settings ----------
const BREEDS = ['sarman', 'smokin', 'van', 'siyam', 'iran', 'british'];
test('kediler: ayarlarda 6 tür, seçim haritadaki kediye geçer ve kalır', async () => {
  await js('localStorage.clear(); localStorage.setItem("rota-onb", "1")'); await open(BASE + '?lang=tr#ayarlar');
  await until('document.querySelectorAll("#cat-set [data-breed]").length === 6 && document.querySelector("#cat .k-all")');
  const state = () => js(`const on = document.querySelectorAll('#cat-set [data-breed][aria-pressed=true]');
    return { ids: [...document.querySelectorAll('#cat-set [data-breed]')].map((b) => b.dataset.breed), on: [...on].map((b) => b.dataset.breed), about: document.getElementById('cat-about').textContent,
      map: document.querySelector('#cat .k-all').innerHTML, saved: JSON.parse(localStorage.getItem('rota-cat') || '{}').breed, label: document.querySelector('#cat .k-all').getAttribute('aria-label') }`);
  const a = await state();
  assert.deepEqual(a.ids, BREEDS); assert.deepEqual(a.on, ['sarman']);
  await js('window._all = document.querySelector("#cat .k-all"); const b = document.querySelector("[data-breed=siyam]"); b.focus(); b.click()');
  const b = await state();
  assert.deepEqual(b.on, ['siyam']); assert.equal(b.saved, 'siyam');
  assert.notEqual(b.map, a.map); assert.notEqual(b.about, a.about); assert.equal(b.label, a.label);
  assert.equal(await js('return window._all === document.querySelector("#cat .k-all")'), true, 'dokunma dinleyicileri kayboldu');
  assert.equal(await js('return document.activeElement.dataset.breed'), 'siyam', 'klavye odağı kayboldu');
  await open(BASE + '?lang=tr&2#ayarlar'); await until('document.querySelector("#cat .k-all")');
  const c = await state();
  assert.deepEqual(c.on, ['siyam']); assert.equal(c.map, b.map);
});

test('kediler: bozuk kayıt sarman olur', async () => {
  for (const bad of ['"yok"', '"constructor"', '5', 'null']) {
    await js(`localStorage.setItem('rota-cat', '{"on":true,"sound":true,"breed":${bad}}')`); await open(BASE + '?lang=tr&b=' + encodeURIComponent(bad) + '#ayarlar');
    await until('document.querySelector("#cat-set [data-breed]")');
    assert.equal(await js('return document.querySelector("#cat-set [data-breed][aria-pressed=true]").dataset.breed'), 'sarman', bad);
  }
});

test('kediler: 6 çizim farklı, her hareketin parçası hepsinde var, resimde yok', async () => {
  const MOVES = ['k-tail', 'k-body', 'k-pawl', 'k-pawr', 'k-head', 'k-earl', 'k-earr', 'k-eo', 'k-pup', 'k-ec', 'k-eh', 'k-m0', 'k-m1', 'k-m2', 'k-arm', 'k-zzz', 'k-love', 'k-bowl'];
  const d = await js(`return RotaCat.breeds.map((id) => ({ id, full: RotaCat.draw(id), still: RotaCat.still(id),
    bad: new DOMParser().parseFromString(RotaCat.still(id), 'image/svg+xml').querySelector('parsererror') !== null }))`);
  assert.deepEqual(d.map((x) => x.id), BREEDS);
  assert.equal(new Set(d.map((x) => x.full)).size, 6);
  for (const x of d) {
    for (const m of MOVES) assert.equal(x.full.split('class="' + m + '"').length, 2, x.id + ' ' + m);
    for (const m of ['k-ec', 'k-eh', 'k-m1', 'k-m2', 'k-arm', 'k-zzz', 'k-love', 'k-bowl']) assert.ok(!x.still.includes('"' + m + '"'), x.id + ' resimde ' + m);
    if (x.id !== 'sarman') assert.ok(!/#E39A4F|#F0B06C|#B86F2A|#B9CF4A/.test(x.full), x.id + ': sarman rengi kalmış');
    assert.equal(x.bad, false, x.id + ': geçersiz SVG'); assert.ok(!x.full.includes('undefined'), x.id);
  }
});

test('kediler: ad ve tanıtım 7 dilde', async () => {
  const keys = ['catPick', ...BREEDS.flatMap((b) => ['catN_' + b, 'catD_' + b])];
  assert.deepEqual(await js(`return ${JSON.stringify(keys)}.filter((k) => !UI[k] || !UI[k].tr || !UI[k].en)`), []);
  for (const l of ['ru', 'de', 'ar', 'fr', 'es']) {
    const ui = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/i18n/' + l + '.json'), 'utf8')).ui;
    assert.deepEqual(keys.filter((k) => !ui[k]), [], l);
  }
});

// ---------- Cat moves and weight ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const catAt = () => js('const r = document.getElementById("cat").getBoundingClientRect(); return { x: Math.round(r.left), mood: RotaCat._.state().mood, want: Math.round(RotaCat._.state().x) }');
async function openCat(breed, q) {
  await js(`localStorage.setItem('rota-onb', '1'); localStorage.setItem('rota-cat-met', '1'); localStorage.removeItem('rota-cat-game'); localStorage.setItem('rota-cat', JSON.stringify({ on: true, sound: false, breed: '${breed}' }))`);
  await open(BASE + '?lang=tr&' + q); await until('document.querySelector("#cat .k-all") && !document.getElementById("cat").hidden');
}
test('kedi hareketi: öbür köşeye yürür, yarı yolda ortadadır', async () => {
  await openCat('van', 'y1');
  const a = await catAt(); await js('RotaCat._.act("walk")'); await wait(900); const b = await catAt();
  assert.equal(b.mood, 'walk'); assert.ok(b.x < a.x - 20 && b.x > 28, `yarı yol: ${a.x} -> ${b.x}`);
  await until('RotaCat._.state().mood === ""'); const c = await catAt();
  assert.equal(c.x, 8); assert.equal(c.want, 8);
});
test('kedi hareketi: yürürken sohbet açılınca olduğu yerde kalmaz, konuşunca durur ve sonra köşesine döner', async () => {
  await openCat('sarman', 'y2');
  await js('RotaCat._.act("walk")'); await wait(900); await js('RotaCat._.set("talk")');
  const a = await catAt(); await wait(300); const b = await catAt();
  assert.equal(b.x, a.x, 'konuşurken yürümeye devam etti'); assert.equal(b.want, b.x); assert.ok(a.x > 20 && a.x < 270, 'x ' + a.x);
  await js('RotaCat._.set(""); RotaCat._.act("lick")'); assert.equal((await catAt()).mood, 'walk', 'köşesine dönmedi');
  await wait(300); await js('RotaCat.ask(null)'); await wait(200); const c = await catAt();
  assert.equal(c.x, c.want); assert.equal(await js('return document.getElementById("cat").getAnimations().length'), 0);
});
test('kedi hareketi: yatar, yuvarlanır, kestirir; kestirme ipucunu susturmaz', async () => {
  await openCat('iran', 'y3');
  for (const m of ['lie', 'roll', 'nap']) {
    const before = await js('RotaCat._.set(""); return getComputedStyle(document.querySelector("#cat .k-all")).transform');
    await js(`RotaCat._.act("${m}")`); await wait(500);
    assert.equal((await catAt()).mood, m); assert.notEqual(await js('return getComputedStyle(document.querySelector("#cat .k-all")).transform'), before, m);
  }
  await until('RotaCat._.state().mood === "nap"'); await js('RotaCat.on("closed")');
  await until('RotaCat._.state().bubble');
});
test('kedi hareketi: türe göre mizaç, kendiliğinden hareket', async () => {
  const T = await js('return Object.fromEntries(RotaCat.breeds.map((b) => [b, RotaCat._.temper(b)]))');
  const share = (b, m) => T[b].acts.filter((x) => m.includes(x)).length / T[b].acts.length;
  const known = ['walk', 'hop', 'lie', 'roll', 'nap', 'lick', 'look', 'ear', 'stretch'];
  for (const b of BREEDS) assert.ok(T[b].acts.length > 5 && T[b].acts.every((x) => known.includes(x)) && T[b].pace > 0, b);
  for (const b of ['iran', 'british']) for (const c of ['sarman', 'smokin', 'van', 'siyam']) { assert.ok(share(b, ['lie', 'nap']) > share(c, ['lie', 'nap']), b + ' ' + c); assert.ok(T[b].pace > T[c].pace, b + ' ' + c); }
  await openCat('van', 'y4'); await until('RotaCat._.state().mood !== ""', 9000);
});
test('kedi hareketi: hareketi azalt açıkken kıpırdamaz', async () => {
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    await openCat('van', 'y5'); const a = await catAt();
    for (const m of ['walk', 'hop', 'roll', 'nap']) { await js(`RotaCat._.act("${m}")`); assert.deepEqual(await catAt(), a, m); }
  } finally { await page('Emulation.setEmulatedMedia', { features: [] }); }
});
test('kedi kilosu: yedikçe tombullaşır, yürüdükçe incelir, kayıtta kalır', async () => {
  await openCat('sarman', 'y6');
  const width = () => js('const e = document.querySelector("#cat .k-body>ellipse"); e.style.transition = "none"; return e.getBoundingClientRect().width');
  const meal = () => js('const g = RotaCat._.game; g.state.fedAt = 0; g.state.coins = 5; g.feed("wet"); return g.state.fat');
  const thin = await width();
  assert.equal(await meal(), 1); assert.ok(await width() > thin);
  for (let i = 0; i < 7; i++) await meal();
  assert.equal(await js('return RotaCat._.game.state.fat'), 5); const fat = await width(); assert.ok(fat > thin * 1.15 && fat < 92, 'en ' + fat);
  const tick = (m) => js(`RotaCat.on('tick', { ms: 0, meters: ${m} }); return RotaCat._.game.state.fat`);
  assert.equal(await tick(3000), 5, 'ilk tik yalnızca başlangıç noktasıdır');
  assert.equal(await tick(5000), 4); assert.equal(await tick(0), 4, 'yeni gezi'); assert.equal(await tick(1000), 3.5);
  await open(BASE + '?lang=tr&y7'); await until('document.querySelector("#cat .k-all")');
  assert.equal(await js('return document.getElementById("cat").style.getPropertyValue("--fat")'), '3.5');
  await tick(0); assert.equal(await tick(90000), 0);
  for (const bad of ['"x"', '-3', '99', 'null']) {
    await js(`localStorage.setItem('rota-cat-game', '{"coins":3,"fat":${bad}}')`); await open(BASE + '?lang=tr&z=' + encodeURIComponent(bad)); await until('document.querySelector("#cat .k-all")');
    const v = Number(await js('return document.getElementById("cat").style.getPropertyValue("--fat")')); assert.ok(v >= 0 && v <= 5, bad + ' ' + v);
  }
  const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cat-game.json'), 'utf8')).chubby;
  assert.ok(L.length >= 2 && L.every((x) => ['tr', 'en', 'ru', 'de', 'ar', 'fr', 'es'].every((l) => x[l])));
});

// ---------- Cat voices ----------
// Every sound the player starts: which file, how fast, and whether the pitch follows the speed.
const listen = () => js(`window._played = []; HTMLMediaElement.prototype.play = function () { _played.push({ src: this.src, rate: this.playbackRate, keep: this.preservesPitch }); setTimeout(() => this.onended && this.onended(), 30); return Promise.resolve(); }`);
const CATLINES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cat.json'), 'utf8'));
const fileOf = (id, l = 'tr') => js(`return audioName(${JSON.stringify(CATLINES[id][l])})`);
async function openTalker(breed, q) {
  await openCat(breed, q); await js('const p = JSON.parse(localStorage.getItem("rota-cat")); p.sound = true; localStorage.setItem("rota-cat", JSON.stringify(p))');
  await open(BASE + '?lang=tr&' + q + 'b'); await until('document.querySelector("#cat .k-all") && RotaCat._.ready()'); await listen();
}
test('kedi sesi: her türün kendi tonu, kayıtlı cümlede duyulur', async () => {
  const tone = await js('return Object.fromEntries(RotaCat.breeds.map((b) => [b, RotaCat._.temper(b).tone]))');
  assert.equal(new Set(Object.values(tone)).size, 6); assert.equal(tone.sarman, 1); assert.ok(tone.siyam > 1 && tone.british < tone.iran && tone.iran < 1);
  for (const b of Object.values(tone)) assert.ok(b >= 0.85 && b <= 1.15);
  for (const b of ['british', 'siyam']) {
    await openTalker(b, 'v' + b); await js('RotaCat.on("start")');
    const p = (await js('return _played'))[0];
    assert.equal(p.rate, tone[b]); assert.equal(p.keep, false); assert.ok(p.src.includes(await fileOf('start')));
  }
});
test('kedi sesi: seçilince kendini tanıtır, okşanınca kendi cümlesini söyler', async () => {
  await openTalker('sarman', 'w1');
  await js('location.hash = "#ayarlar"; show(); setSheet("full"); document.querySelector("[data-breed=van]").click()');
  let p = await js('return _played'); assert.equal(p.length, 1); assert.ok(p[0].src.includes(await fileOf('hello_van')), p[0].src);
  await js('RotaCat.toggle("sound", false); _played.length = 0; document.querySelector("[data-breed=iran]").click()'); assert.equal(await js('return _played.length'), 0, 'ses kapalıyken konuştu');
  await openTalker('siyam', 'w2');
  const c = await js('const r = document.querySelector("#cat .k-all").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }');
  const mouse = (type, x) => page('Input.dispatchMouseEvent', { type, x, y: c.y, button: 'left', buttons: 1, clickCount: 1 });
  await mouse('mousePressed', c.x); for (const d of [15, -15, 15, -15]) await mouse('mouseMoved', c.x + d); await mouse('mouseReleased', c.x);
  const want = await fileOf('pet_siyam'); await until(`_played.some((x) => x.src.includes('${want}'))`, 4000);
});
test('kedi sesi: arada kendi cümlesini söyler, gezide ve sohbette susar', async () => {
  await openTalker('siyam', 'w3');
  const every = await js('return Object.fromEntries(RotaCat.breeds.map((b) => [b, RotaCat._.temper(b).every]))');
  assert.ok(every.siyam >= 4 && Object.entries(every).every(([b, m]) => b === 'siyam' || m > every.siyam) && every.british === Math.max(...Object.values(every)));
  assert.equal(await js('return RotaCat._.chatter(Date.now())'), false, 'süre dolmadan konuştu');
  const later = 'Date.now() + 3600000';
  await js('trip.on = true'); assert.equal(await js(`return RotaCat._.chatter(${later})`), false, 'gezide konuştu'); await js('trip.on = false');
  await js('RotaCat._.set("")'); assert.equal(await js(`return RotaCat._.chatter(${later})`), true);
  const said = (await js('return _played'))[0].src, own = await Promise.all([1, 2, 3].map((n) => fileOf(`talk${n}_siyam`)));
  assert.ok(own.some((f) => said.includes(f)), said);
  await js('RotaCat.ask(null)'); assert.equal(await js('return RotaCat._.chatter(Date.now() + 9e6)'), false, 'sohbet açıkken konuştu');
});
test('kedi sesi: her cümle 7 dilde yazılı ve kayıtlı', async () => {
  const LANGS7 = ['tr', 'en', 'ru', 'de', 'ar', 'fr', 'es'], missing = [];
  for (const b of BREEDS) for (const k of ['hello', 'pet', 'talk1', 'talk2', 'talk3']) assert.ok(CATLINES[k + '_' + b], k + '_' + b);
  for (const [id, x] of Object.entries(CATLINES)) for (const l of LANGS7) {
    assert.ok(x[l], id + ' ' + l);
    const f = path.join(ROOT, 'audio/cat', l, (await fileOf(id, l)) + '.mp3');
    if (!fs.existsSync(f) || fs.statSync(f).size < 3000) missing.push(l + ' ' + id);
  }
  assert.deepEqual(missing, []);
});
test('kedi sesi: tür sunucuya gider, yalnızca seçili kedinin kayıtları iner', async () => {
  await openTalker('british', 'w4');
  const r = await js(`const sent = [], f0 = window.fetch; window.fetch = function (u, o) { sent.push({ u: String(u && u.url || u), b: o && o.body }); return Promise.reject(new Error('Failed to fetch')); };
    await RotaCat._.save(); try { RotaCat._.voiceOnServer('Merhaba'); } catch (e) {} RotaCat.ask(null); const i = document.querySelector('#cat-panel input'); i.value = 'Ne yapalım?'; document.querySelector('#cat-panel form').requestSubmit();
    await new Promise((r) => setTimeout(r, 600)); window.fetch = f0; return sent`);
  const files = r.filter((x) => x.u.includes('audio/cat/')).map((x) => x.u);
  assert.ok(files.some((u) => u.includes('audio/cat/tr/')));
  for (const [id, want] of [['hello_british', true], ['talk3_british', true], ['hello', true], ['hello_van', false], ['pet_siyam', false]]) { const n = await fileOf(id); assert.equal(files.some((u) => u.includes(n)), want, id); }
  const post = (p) => r.filter((x) => x.u.endsWith(p)).map((x) => JSON.parse(x.b))[0];
  assert.equal(post('/tts').breed, 'british'); assert.equal(post('/chat').breed, 'british');
});

// The network is off here, but the page rule (CSP) is checked before it: a blocked address raises the event.
test('ses paketi: sayfanın güvenlik kuralı paketteki her adrese izin verir', async () => {
  const urls = JSON.parse(fs.readFileSync(path.join(ROOT, 'voice/pack.json'), 'utf8')).files.map((f) => f[0]).filter((u) => /^https:/.test(u));
  assert.ok(urls.length);
  await open(BASE + '?csp');
  assert.deepEqual(await js(`const v = []; document.addEventListener('securitypolicyviolation', (e) => v.push(e.blockedURI)); for (const u of ${JSON.stringify([...urls, 'https://example.com/x'])}) await fetch(u).catch(() => {}); await new Promise((r) => setTimeout(r, 200)); return v`), ['https://example.com/x']);
});

// ---------- Showcase page (tanitim/): step tabs, tappable cat, no-JS, layout ----------
const SHOW = BASE + 'tanitim/index.en.html';
const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/showcase/en.json'), 'utf8'));
const pattern = (s) => new RegExp('^' + s.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '[\\d.,\\s\\u00a0]+') + '$');
test('tanıtım sayfası: adım 2 seçilince görsel ve metin değişir', async () => {
  await openStatic(SHOW);
  await js('document.querySelectorAll("[role=tab]")[1].click()');
  const r = await js(`const t = document.querySelectorAll('[role=tab]')[1], p = document.getElementById(t.getAttribute('aria-controls'));
    return { sel: t.getAttribute('aria-selected'), src: document.querySelector('.steps img, img[src*="step"]').getAttribute('src'), text: p.textContent.trim(), hidden: p.hidden };`);
  assert.equal(r.sel, 'true'); assert.ok(r.src.endsWith('step2.webp'), r.src); assert.equal(r.hidden, false);
  assert.match(r.text, pattern(en.steps.items[1].text));
});
test('tanıtım sayfası: kediye dokununca balon değişir', async () => {
  await openStatic(SHOW);
  const [x, y] = await js(`const k = document.querySelector('.kat'); k.scrollIntoView({ block: 'center' }); const b = k.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];`);
  for (const type of ['mousePressed', 'mouseReleased']) await page('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  await until(`document.querySelector('.kat').parentNode.querySelector('.bubble').textContent === ${JSON.stringify(en.cat.lines[1])}`);
});

// Real mouse input on the first cat: press, optional move, optional wait, release.
const catClass = () => js('return document.querySelector(".kat").className');
async function catPress(moveTo, wait = 0) {
  const [x, y] = await js(`const k = document.querySelector('.kat'); k.scrollIntoView({ block: 'center' }); const b = k.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];`);
  const mouse = (type, px, py, buttons) => page('Input.dispatchMouseEvent', { type, x: px, y: py, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: 1 });
  await mouse('mousePressed', x, y, 1);
  if (moveTo) { const [dx, dy] = moveTo(x, y); await mouse('mouseMoved', x + dx / 2, y + dy / 2, 1); await mouse('mouseMoved', x + dx, y + dy, 1); }
  const seen = wait ? (await new Promise((r) => setTimeout(r, wait)), await catClass()) : null;
  await mouse('mouseReleased', moveTo ? moveTo(x, y)[0] + x : x, moveTo ? moveTo(x, y)[1] + y : y, 0);
  return seen;
}
test('tanıtım sayfası: kediye dokununca talk olur', async () => {
  await openStatic(SHOW);
  await catPress();
  assert.match(await catClass(), /\btalk\b/);
});
test('tanıtım sayfası: kedi basılı tutulunca uyur', async () => {
  await openStatic(SHOW);
  assert.match(await catPress(null, 750), /\bsleep\b/);
});
test('tanıtım sayfası: kediyi okşayınca mırlar', async () => {
  await openStatic(SHOW);
  await catPress((x, y) => [30, 0]);
  assert.match(await catClass(), /\bpurr\b/);
});
test('tanıtım sayfası: basılıyken kedinin dışında bırakılınca uyumaz', async () => {
  await openStatic(SHOW);
  await catPress((x, y) => [-150, 0]);   // well outside the cat
  await new Promise((r) => setTimeout(r, 800));
  assert.doesNotMatch(await catClass(), /\bsleep\b/);
});
test('tanıtım sayfası: kedinin ruh hali döngüsü çalışıyor', async () => {
  await openStatic(SHOW);
  const seen = new Set();
  for (let i = 0; i < 13; i++) { seen.add(await catClass()); await new Promise((r) => setTimeout(r, 500)); }
  assert.ok(seen.size > 1, [...seen].join('|'));
});
test('tanıtım sayfası: hareketi azalt açıkken kedi durur', async () => {
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    await openStatic(SHOW);
    const a = await js('return document.querySelector(".kat").className');
    await new Promise((r) => setTimeout(r, 6000));
    assert.equal(await js('return document.querySelector(".kat").className'), a);
  } finally { await page('Emulation.setEmulatedMedia', { features: [] }); }
});
test('tanıtım sayfası: JS kapalıyken metin okunur', async () => {
  await page('Emulation.setScriptExecutionDisabled', { value: true });
  try {
    await openStatic(SHOW);
    const t = await js('return document.body.innerText');
    for (const s of [en.hero.lead, en.steps.items[2].text, en.faq.items[4].q]) assert.ok(t.includes(s), s);
    assert.equal(await js('const i = document.querySelector("img[src*=step]"); return i.complete && i.naturalWidth > 0 && i.getAttribute("src").endsWith("step1.webp")'), true);
  } finally { await page('Emulation.setScriptExecutionDisabled', { value: false }); }
});
test('tanıtım sayfası: QR yalnızca geniş ekranda', async () => {
  try {
    for (const [w, want] of [[1280, true], [390, false]]) {
      await page('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      await openStatic(SHOW);
      assert.equal(await js('return getComputedStyle(document.querySelector(".qr")).display !== "none"'), want, 'width ' + w);
    }
  } finally { await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); }
});
test('tanıtım sayfası: Arapça sağdan sola', async () => {
  await openStatic(BASE + 'tanitim/index.ar.html');
  assert.equal(await js('const t = document.querySelectorAll("[role=tab]"); return t[0].getBoundingClientRect().left > t[2].getBoundingClientRect().left'), true);
});

let failed = 0;
try {
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log('ok  ', name); }
    catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
  }
  // Blocked outside requests show as failed loads, and the map aborts its own tile requests when the language changes; anything else is a real error.
  const real = errors.filter((e) => !/Failed to fetch|ERR_BLOCKED_BY_CLIENT|NetworkError|Load failed|AbortError/i.test(e));
  if (real.length) { failed++; console.log('FAIL sayfada hata\n      ' + real.join('\n      ')); }
} finally {
  ws.close(); chrome.kill(); server.close();
  setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} }, 500);
}
console.log(`\n${passed} geçti, ${failed} kaldı`);
process.exitCode = failed ? 1 : 0;
