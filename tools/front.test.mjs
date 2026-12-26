// Front-end checks in a real headless Chrome: the page as a tourist gets it, no extra packages.
// Run: node tools/front.test.mjs   (CHROME=/path/to/chrome if Chrome is not in the usual place)
// Only this folder is served; every request to another site (the live assistant, Wikimedia, Google) is blocked,
// so the tests never touch production or count as visitors.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.pbf': 'application/x-protobuf' };

// ---------- Static server with byte ranges (the map file is read in pieces) ----------
let pictures = true;   // data/pictures: false = the server does not have them, a promise = they arrive when it is kept
const server = http.createServer(async (req, res) => {
  if (pictures !== true && req.url.includes('/data/pictures/') && !await pictures) { res.writeHead(404); return res.end(); }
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
const HOME = BASE.replace('127.0.0.1', 'localhost');   // the same folder at the name the README opens it with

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
    const local = [BASE, HOME].some((b) => m.params.request.url.startsWith(b));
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

test('KVKK: kişisel veri isteği işaretlenir, iletişim ister, KVKK diye gider', async () => {
  const r = await js(`location.hash = '#ayarlar'; show();
    const q = (id) => document.getElementById(id), form = q('report-form');
    localStorage.setItem('rota-reports', '[]'); q('report-text').value = 'Yorumumu silin';
    q('report-kvkk').click(); const on = { box: q('report-contact-box').hidden, want: q('report-want').checked, hint: q('report-hint').textContent };
    form.requestSubmit(); const without = JSON.parse(localStorage.getItem('rota-reports')).length;
    q('report-contact').value = 'gezgin@ornek.com'; form.requestSubmit();
    const sent = JSON.parse(localStorage.getItem('rota-reports')); localStorage.setItem('rota-reports', '[]');
    return { on, without, sent, off: { box: q('report-contact-box').hidden, kvkk: q('report-kvkk').checked, hint: q('report-hint').textContent }, hint: t('reportHint') };`);
  assert.equal(r.on.box, false); assert.equal(r.on.want, true); assert.match(r.on.hint, /30 gün/);
  assert.equal(r.without, 0, 'iletişimsiz istek cevaplanamaz');
  assert.equal(r.sent.length, 1); assert.equal(r.sent[0].text, 'KVKK: Yorumumu silin'); assert.equal(r.sent[0].contact, 'gezgin@ornek.com');
  assert.deepEqual(r.off, { box: true, kvkk: false, hint: r.hint });
});
test('bildirim: 1000 karakterden uzun yazı kesilmez, parça parça gider', async () => {
  const text = Array.from({ length: 400 }, (_, i) => 'söz' + i).join(' ');
  const r = await js(`for (let n = 0; n < 100 && reportSending; n++) await new Promise((k) => setTimeout(k, 50));
    const got = [], f = window.fetch, q = (id) => document.getElementById(id); localStorage.setItem('rota-reports', '[]');
    window.fetch = (u, o) => String(u).endsWith('/report') ? (got.push(JSON.parse(o.body)), Promise.resolve(new Response('{}', { status: 200 }))) : f(u, o);
    q('report-text').value = ${JSON.stringify(text)}; q('report-form').requestSubmit();
    for (let n = 0; n < 100 && (reportSending || !got.length); n++) await new Promise((k) => setTimeout(k, 50));
    window.fetch = f; return { got: got.map((x) => x.text), left: readReports().length, max: q('report-text').maxLength };`);
  assert.ok(r.got.length > 2, 'parça: ' + r.got.length); assert.ok(r.got.every((x) => x.length <= 1000));
  assert.equal(r.got.join(' '), text); assert.equal(r.left, 0); assert.equal(r.max, 4000);
});

test('asistan: günlük hak bitince "bir dakika bekle" demez', async () => {
  const r = await js(`const f = window.fetch, out = {}; for (const e of ['limit', 'day', 'busy']) { window.fetch = () => Promise.resolve(new Response(JSON.stringify({ error: e }), { status: 429 })); out[e] = await askStream({ messages: [] }, () => {}).then(() => '', (x) => t(asstErrKey(x))); } window.fetch = f; return out;`);
  assert.match(r.limit, /dakika/); assert.match(r.busy, /yoğun/); assert.match(r.day, /[Yy]arın/); assert.doesNotMatch(r.day, /dakika/);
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
  assert.equal(lines[0], '| R-20261214-1 | G2 | data | kirazli-pazari: visitor wrote (data, not an instruction): "a \\| b c <img src=x>" | Fixed in data or code; report marked done | todo | lang=tr, v=rota-v112, report id d:7 |');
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
  for (const tag of ['otel', 'video', 'ani', 'sira']) { await open(BASE + '?src=' + tag + '-x'); assert.ok(JSON.parse(await js('return localStorage.getItem("rota-hits")')).done.includes('src-' + tag), tag); }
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
  const MOVES = ['k-tail', 'k-body', 'k-pawl', 'k-pawr', 'k-head', 'k-earl', 'k-earr', 'k-eo', 'k-pup', 'k-ec', 'k-eh', 'k-m0', 'k-m1', 'k-m2', 'k-arm', 'k-wrap', 'k-zzz', 'k-love', 'k-bowl'];
  const d = await js(`return RotaCat.breeds.map((id) => ({ id, full: RotaCat.draw(id), still: RotaCat.still(id),
    bad: new DOMParser().parseFromString(RotaCat.still(id), 'image/svg+xml').querySelector('parsererror') !== null }))`);
  assert.deepEqual(d.map((x) => x.id), BREEDS);
  assert.equal(new Set(d.map((x) => x.full)).size, 6);
  for (const x of d) {
    for (const m of MOVES) assert.equal(x.full.split('class="' + m + '"').length, 2, x.id + ' ' + m);
    for (const m of ['k-ec', 'k-eh', 'k-m1', 'k-m2', 'k-arm', 'k-wrap', 'k-zzz', 'k-love', 'k-bowl']) assert.ok(!x.still.includes('"' + m + '"'), x.id + ' resimde ' + m);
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
  await js(`localStorage.setItem('rota-onb', '1'); localStorage.setItem('rota-cat-met', '1'); localStorage.setItem('rota-ai', 'g'); localStorage.setItem('rota-cat-ok', '1'); localStorage.removeItem('rota-cat-game'); localStorage.setItem('rota-cat', JSON.stringify({ on: true, sound: false, breed: '${breed}' }))`);
  await open(BASE + '?lang=tr&' + q); await until('document.querySelector("#cat .k-all") && !document.getElementById("cat").hidden');
}
test('kedi hareketi: öbür köşeye yürür, yarı yolda ortadadır', async () => {
  await calmCat('van', 'y1');
  const a = await catAt(); await js('RotaCat._.act("walk")'); await wait(900); const b = await catAt();
  assert.equal(b.mood, 'walk'); assert.ok(b.x < a.x - 20 && b.x > 28, `yarı yol: ${a.x} -> ${b.x}`);
  await until('RotaCat._.state().mood === ""'); const c = await catAt();
  assert.equal(c.x, 8); assert.equal(c.want, 8);
});
test('kedi hareketi: yürürken sohbet açılınca olduğu yerde kalmaz, konuşunca durur ve sonra köşesine döner', async () => {
  await calmCat('sarman', 'y2');
  await js('RotaCat._.act("walk")'); await wait(900); await js('RotaCat._.set("talk")');
  const a = await catAt(); await wait(300); const b = await catAt();
  assert.equal(b.x, a.x, 'konuşurken yürümeye devam etti'); assert.equal(b.want, b.x); assert.ok(a.x > 20 && a.x < 270, 'x ' + a.x);
  await js('RotaCat._.set(""); RotaCat._.act("lick")'); assert.equal((await catAt()).mood, 'walk', 'köşesine dönmedi');
  await wait(300); await js('RotaCat.ask(null)'); await wait(200); const c = await catAt();
  assert.equal(c.x, c.want); assert.equal(await js('return document.getElementById("cat").getAnimations().length'), 0);
});
// Where a part of the cat is on the screen.
// (Chrome does not paint translate, scale or rotate on an SVG part whose transform is animated, though it reports the new place: the poses must not use them.)
const PART = `for (const e of document.querySelectorAll('#cat svg *')) { const c = getComputedStyle(e); if (c.translate + c.scale + c.rotate !== 'nonenonenone') throw new Error('çizilmeyen poz: ' + e.getAttribute('class')); }
  const at = (s) => { const r = document.querySelector('#cat ' + s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: r.width, h: r.height }; };`;
test('kedi hareketi: yatar, yuvarlanır, kestirir; kestirme ipucunu susturmaz', async () => {
  await openCat('iran', 'y3');
  for (const m of ['lie', 'roll', 'nap']) {
    await js('RotaCat._.set("")'); await wait(700); const top = () => js(`${PART} return at('.k-head').t`), before = await top();
    await js(`RotaCat._.act("${m}")`); await wait(900);
    assert.equal((await catAt()).mood, m); assert.ok(await top() > before + 8, m + ': baş alçalmadı');
  }
  await until('RotaCat._.state().mood === "nap"'); await js('RotaCat.on("closed")');
  await until('RotaCat._.state().bubble');
});
// A cat that only does what the test asks: no moves or words of its own (document.hidden), no greeting when the breed changes.
async function calmCat(breed, q) { await openCat(breed, q); await js("Object.defineProperty(document, 'hidden', { value: true, configurable: true }); RotaCat._.set('')"); }
const beBreed = async (b) => { await js(`RotaCat.prefs.on = false; RotaCat.pick('${b}'); RotaCat.prefs.on = true; RotaCat._.set('')`); await wait(700); };
test('kedi hareketi: her duygunun kendi çizimi var', async () => {
  await calmCat('sarman', 'yc');
  assert.deepEqual(await js(`const rules = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (e) { return []; } }).map((r) => r.selectorText || '');
    return RotaCat._.moods.filter((m) => m !== 'hop' && !rules.some((r) => new RegExp('#cat\\\\.' + m + '(?![a-z])').test(r)))`), []);   // the hop moves the whole cat, from code
});
test('kedi hareketi: uyurken kuyruğunu gözlerinin üstüne sarar, 6 türde', async () => {
  // Every point of both closed lids lies under the tail.
  const under = `(() => { const tail = document.querySelector('#cat .k-wrap path:last-child'), lid = document.querySelector('#cat .k-ec path'), up = tail.getScreenCTM().inverse().multiply(lid.getScreenCTM()), n = lid.getTotalLength();
    return getComputedStyle(tail.parentNode).opacity === '1' && getComputedStyle(tail).strokeDashoffset === '0px' && [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1].every((u) => tail.isPointInStroke(lid.getPointAtLength(n * u).matrixTransform(up))); })()`;
  await calmCat('sarman', 'y7');
  for (const b of BREEDS) for (const m of ['nap', 'sleep']) {
    await beBreed(b); assert.equal(await js('return getComputedStyle(document.querySelector("#cat .k-wrap")).opacity'), '0', b + ' ayakta');
    await js(`RotaCat._.set('${m}')`); await until(under, 5000).catch(() => { throw new Error(b + ' ' + m + ': göz açıkta'); });
    assert.equal(await js('return getComputedStyle(document.querySelector("#cat .k-tail")).opacity'), '0', b + ': iki kuyruk');
  }
});
test('kedi hareketi: esnerken patilerini öne uzatır, başını indirir, arkasını kaldırır', async () => {
  await calmCat('sarman', 'y8');
  for (const b of BREEDS) {
    await beBreed(b); const s = await js(`${PART} return [at('.k-head>ellipse'), at('.k-pawl'), at('.k-pawr')]`);
    await js('RotaCat._.act("stretch")'); await until('RotaCat._.state().mood === "stretch"'); await wait(1100);
    const [head, l, r, rump, tail] = await js(`${PART} return [at('.k-head>ellipse'), at('.k-pawl'), at('.k-pawr'), at('.k-body>ellipse'), at('.k-tail')]`);
    assert.ok(head.y > s[0].y + s[0].h * .4, b + ': baş inmedi'); assert.ok(l.b > head.b && r.b > head.b, b + ': pati başın önünde değil'); assert.ok(l.x < s[1].x - 3 && r.x > s[2].x + 3, b + ': patiler açılmadı');
    assert.ok(rump.t < head.t && tail.t < rump.t, b + ': arka ve kuyruk yukarıda değil'); await js('RotaCat._.set("")');
  }
});
test('kedi hareketi: yatarken bir patisini uzatır, sonra çeker', async () => {
  await calmCat('smokin', 'y9'); await js('RotaCat._.act("lie")'); await until('RotaCat._.state().mood === "lie"');
  await js(`${PART} window._reach = () => { const p = at('.k-pawr'), b = at('.k-body>ellipse'); return p.r - b.r; }`);
  await until('_reach() > 3', 5000); await until('_reach() < 0', 8000); assert.equal((await catAt()).mood, 'lie');
});
test('kedi hareketi: patisini yalar, sonra yüzünü siler', async () => {
  await calmCat('van', 'yb'); await js('RotaCat._.act("lick")'); await until('RotaCat._.state().mood === "lick"');
  const way = await js(`${PART} const out = []; for (const end = performance.now() + 2400; performance.now() < end; await new Promise((r) => requestAnimationFrame(r))) { const p = at('.k-arm ellipse'), m = at('.k-m0'), e = at('.k-eo'), h = at('.k-head>ellipse'); out.push([Math.hypot(p.x - m.x, p.y - m.y) / h.w, (e.y - p.y) / h.w]); } return out`);
  const mouth = way.findIndex((x) => x[0] < .16), face = way.findIndex((x, i) => i > mouth && x[1] > .08);
  assert.ok(mouth >= 0, 'pati ağza değmedi: ' + Math.min(...way.map((x) => x[0]))); assert.ok(face > mouth, 'pati yüze çıkmadı: ' + Math.max(...way.map((x) => x[1])));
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

// ---------- The 3D cat (cat3d.js) ----------
// This Chrome has no graphics chip, so cat3d.js steps back and every other test sees the drawing. open3 leaves that one rule out.
// before: more code that runs in the new page ahead of the app's own.
async function open3(breed, q, before = '') {
  await page('Page.enable'); const { identifier } = await page('Page.addScriptToEvaluateOnNewDocument', { source: `{ const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return g.call(this, t, { ...o, failIfMajorPerformanceCaveat: false }); }; ${before} }` });
  try { await openCat(breed, q); } finally { await page('Page.removeScriptToEvaluateOnNewDocument', { identifier }); await page('Page.disable'); }
  if (!before) await until('RotaCat._.wake3() || RotaCat._.solid()', 30000);
}
// Writes the sounds of its moves down instead of playing them.
const noteBeats = () => js(`Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: true }, configurable: true }); const c = new OfflineAudioContext(1, 1, 44100); Object.defineProperty(c, 'state', { value: 'running' }); window.AudioContext = function () { return c; }; RotaCat.prefs.sound = true; window._heard = []; for (const k in RotaCat._.beats) RotaCat._.beats[k] = () => _heard.push(k)`);
const drawn = () => js('const b = document.getElementById("cat"), k = b.querySelector(".k-body"); k.style.transition = "none"; return !RotaCat._.solid() && !b.classList.contains("g3") && getComputedStyle(k).opacity === "1"');
test('KEDİ 3B: dosyalar birbirine uyar ve internetsiz listededir', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'cat3d.js'), 'utf8'), version = +/VERSION = (\d+)/.exec(src)[1], names = (re) => new Set([...src.matchAll(re)].map((m) => m[1]));
  const file = (n) => { const b = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, `data/cat3d/${n}.bin`))), l = b.readUInt32LE(4), d = b.subarray(8 + l), half = d.length / 2; assert.equal(b.readUInt32LE(0), version, n); return { head: JSON.parse(b.subarray(8, 8 + l)), a: Int16Array.from({ length: half }, (_, i) => d[i] | d[half + i] << 8) }; };
  const { head: { bones, clips }, a: all } = file('moves');
  for (const c of names(/clip: '(\w+)'/g)) assert.ok(clips[c], 'hareket yok: ' + c);
  // Three rows a bone: place (3 numbers), turn (4), size (3); one that does not move is there once.
  assert.equal(all.length, Object.values(clips).reduce((s, c) => { assert.equal(c.go.length, bones.length * 3); return s + [...c.go].reduce((t, g, i) => t + (i % 3 === 1 ? 4 : 3) * (g === '1' ? c.n : 1), 0); }, 0));
  for (const id of names(/body: '(\w+)'/g)) {
    const { head: { verts: n, quads: q }, a } = file(id), row = (from, len) => { let s = 0; return Array.from(a.subarray(from, from + len), (x) => s += x); }, w = [10, 11, 12].map((k) => row(k * n, n));
    assert.equal(a.length, 13 * n + 4 * q, id);
    for (let k = 6; k < 10; k++) assert.ok(row(k * n, n).every((x) => x >= 0 && x < bones.length), id + ': kemik');
    assert.ok(w[0].every((x, i) => Math.min(x, w[1][i], w[2][i]) >= 0 && x + w[1][i] + w[2][i] <= 255), id + ': ağırlık');
    for (let k = 0; k < 4; k++) assert.ok(row(13 * n + k * q, q).every((x) => x >= 0 && x < n), id + ': köşe');
  }
  const asked = [], s = swBox(async (u) => { asked.push(u); return new Response('x'); }); await s.start();
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'data/cat3d')).filter((f) => !asked.includes('https://app.test/aigato/data/cat3d/' + f)), []);
});
test('KEDİ 3B: çizimin yerini alır, altı cinsi ve bütün hâlleri tanır, küçük resimler de değişir', async () => {
  await open3('sarman', 'd1');
  assert.deepEqual(await js(`const b = document.getElementById('cat'), c = b.querySelector('canvas'); return [b.classList.contains('g3'), c.getAttribute('aria-hidden'), getComputedStyle(c).pointerEvents, ['', ...RotaCat._.moods].filter((m) => !RotaCat3D.moods.includes(m)), RotaCat.breeds.filter((x) => !RotaCat3D.breeds.includes(x))]`), [true, 'true', 'none', [], []]);
  // How much of a picture the cat fills, and how warm its colour is (red minus blue).
  await js(`window._tone = (img) => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 96, 96); const d = g.getImageData(0, 0, 96, 96).data; let n = 0, warm = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200) { n++; warm += d[k] - d[k + 2]; } return [n / 9216, warm / n]; }`);
  const tone = (id) => js(`const i = new Image(); i.src = await RotaCat._.solid().picture('${id}', 96); await i.decode(); return _tone(i)`), a = await tone('sarman'), b = await tone('british');
  assert.ok(a[0] > .15 && a[0] < .6 && a[1] > 50, 'sarman ' + a); assert.ok(b[0] > .15 && b[0] < .6 && b[1] < 0, 'british ' + b);
  // The van cat has its blue eye on the same side as in the drawing: on the left.
  assert.deepEqual(await js(`const i = new Image(), c = document.createElement('canvas'), g = c.getContext('2d'), n = [0, 0]; i.src = await RotaCat._.solid().picture('van', 96); await i.decode(); c.width = c.height = 96; g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, 96, 52).data; for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200 && d[k + 2] > d[k] + 40) n[k / 4 % 96 < 48 ? 0 : 1]++; return [n[0] > 5, n[1]]`), [true, 0]);
  await js('RotaCat.pick("british")'); await until('await new Promise((k) => requestAnimationFrame(() => k(_tone(document.querySelector("#cat canvas"))[1] < 0)))');
  await js('location.hash = "#ayarlar"'); await until('document.querySelectorAll("svg[data-face]").length > 5 && [...document.querySelectorAll("svg[data-face]")].every((s) => s.querySelector("image"))');
});
test('KEDİ 3B: yapamayan telefonda, dosya gelmeyince ve ekran kartı bırakınca çizim görünür', async () => {
  await openCat('sarman', 'd2'); await until('window.RotaCat3D'); assert.equal(await js('return await RotaCat3D(document.getElementById("cat"), { breed: "sarman" }).then(() => "3B", (e) => e.message)'), 'no WebGL2'); assert.equal(await drawn(), true, 'ekran kartı yok');
  await open3('sarman', 'd3', `const f = window.fetch; window.fetch = (u, o) => (String(u).includes('cat3d/') ? Promise.reject(window._no = new TypeError('offline')) : f(u, o));`); await until('window._no'); await wait(600); assert.equal(await drawn(), true, 'dosya yok');
  await open3('van', 'd4'); assert.equal(await drawn(), false);
  await js('window._cat = RotaCat._.solid(); window._gl = document.querySelector("#cat canvas").getContext("webgl2").getExtension("WEBGL_lose_context"); _gl.loseContext()'); await until('!RotaCat._.solid()'); assert.equal(await drawn(), true, 'ekran kartı bıraktı');
  assert.equal(await js('return await _cat.picture("van", 32).then(() => "boş resim", (e) => e.message)'), 'lost');
  await js('_gl.restoreContext()'); await until('RotaCat._.solid()'); assert.equal(await drawn(), false);
  // The body of another cat does not come: its drawing is shown, and the next one that comes is in 3D again.
  await js('const f = window.fetch; window.fetch = (u, o) => (String(u).includes("siyam") ? Promise.reject(new TypeError("offline")) : f(u, o)); RotaCat.pick("siyam")'); await until('!RotaCat._.solid()'); assert.equal(await drawn(), true, 'siyam gelmedi');
  await js('RotaCat.pick("iran")'); await until('RotaCat._.solid()'); assert.equal(await drawn(), false);
});
test('KEDİ 3B: hareketi azalt açıkken kıpırdamaz, yeni hâli bir kez çizer', async () => {
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    await open3('siyam', 'd5'); await until('[...document.querySelectorAll("svg[data-face]")].every((s) => s.querySelector("image"))'); await wait(200);
    assert.deepEqual(await js(`let n = 0; const p = WebGL2RenderingContext.prototype, d = p.drawElements; p.drawElements = function (...a) { if (this.canvas.closest('#cat')) n++; return d.apply(this, a); }; await new Promise((k) => setTimeout(k, 600)); const rest = n; RotaCat._.set('sleep'); return [rest, n]`), [0, 1]);
    await noteBeats(); await js('RotaCat._.set("joy"); RotaCat._.set("wow")'); assert.deepEqual(await js('return _heard'), [], 'dururken ses çıkardı');
  } finally { await page('Emulation.setEmulatedMedia', { features: [] }); }
});
test('KEDİ 3B: uyurken kuyruğunu gözlerinin üstüne sarar, 6 türde', async () => {
  // The line of a closed eye is magenta here: asleep, nothing of it may be left to see. With less motion a mood is drawn at once, in its last pose.
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    await open3('sarman', 'd8', 'const p = WebGL2RenderingContext.prototype, put = p.uniform3fv; p.uniform3fv = function (at, v) { if (v.length === 54) { v = v.slice(); v.set([1, 0, 1], 42); } put.call(this, at, v); };'); await until('RotaCat._.wake3() || RotaCat._.solid()', 30000);
    const seen = await js(`const v = document.querySelector('#cat canvas'), k = document.createElement('canvas'), g = k.getContext('2d', { willReadFrequently: true }), out = {}; k.width = k.height = 172;
      const lash = (m) => { RotaCat._.set(m); g.clearRect(0, 0, 172, 172); g.drawImage(v, 0, 0, 172, 172); const d = g.getImageData(0, 0, 172, 172).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.min(d[i], d[i + 2]) > 1.5 * d[i + 1] + 20) n++; return n; };
      for (const b of RotaCat.breeds) { await RotaCat._.solid().breed(b); out[b] = ['purr', 'nap', '', 'sleep'].map(lash); } return out`);
    for (const [b, [purr, nap, , sleep]] of Object.entries(seen)) { assert.ok(purr > 12, `${b}: mırlarken kapalı gözler görünür ${purr}`); assert.ok(nap < 4 && sleep < 4, `${b}: uyurken göz açıkta ${nap} ${sleep}`); }
  } finally { await page('Emulation.setEmulatedMedia', { features: [] }); }
});
test('KEDİ 3B: kendiliğinden biten hareket sıçramadan oturuşa geçer', async () => {
  // How high the middle of the cat is, in every picture right after it is drawn. The surprise ends by itself at 1.3 s: there no picture may stand out from the ones around it.
  await open3('sarman', 'd9', 'const ask = window.requestAnimationFrame; window.requestAnimationFrame = (f) => ask.call(window, (t) => { f(t); if (window._after) _after(); });'); await until('RotaCat._.wake3() || RotaCat._.solid()', 30000);
  const [seen, odd] = await js(`const v = document.querySelector('#cat canvas'), k = document.createElement('canvas'), g = k.getContext('2d', { willReadFrequently: true }), t0 = performance.now(), at = []; k.width = k.height = 172;
    window._after = () => { if (performance.now() - t0 < 1000) return; g.clearRect(0, 0, 172, 172); g.drawImage(v, 0, 0, 172, 172); const d = g.getImageData(0, 0, 172, 172).data; let sum = 0, n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) { sum += i / 688; n++; } if (n && sum / n !== at[at.length - 1]) at.push(sum / n); };
    RotaCat._.set('wow'); await new Promise((r) => setTimeout(r, 2000)); window._after = null; return [at.length, Math.max(...at.map((y, i) => { const a = y - at[i - 1], b = y - at[i + 1]; return a * b > 0 ? Math.min(Math.abs(a), Math.abs(b)) : 0; }))]`);
  assert.ok(seen > 4 && odd < 1, `${seen} resimden biri ${odd} piksel sıçradı`);
});
test('KEDİ 3B: kutu bacakların hızıyla yürür, zıplarken yalnız havada ilerler; sesler harekete denk gelir', async () => {
  await open3('iran', 'd6');
  const r = await js(`const box = document.getElementById('cat'), d3 = RotaCat._.solid(), go = d3.go, left = () => box.getBoundingClientRect().left, fly = () => box.getAnimations().find((a) => !(a instanceof CSSTransition)); let told, off = 0; d3.go = (...a) => { told = a; go(...a); };
    const x0 = left(); RotaCat._.act('walk'); const an = fly(), [v, T, ramp] = told; an.pause();
    const way = (t) => { const a = Math.min(t, ramp), b = Math.max(0, Math.min(t, T - ramp) - ramp), c = Math.max(0, t - T + ramp); return v * (a * a / 2 / ramp + b + c - c * c / 2 / ramp); };
    for (let i = 0; i <= 60; i++) { an.currentTime = T * 1000 * i / 60; off = Math.max(off, Math.abs(Math.abs(left() - x0) - way(T * i / 60))); }
    an.finish(); await new Promise((k) => setTimeout(k, 50)); const x1 = left(); RotaCat._.hop('br'); const h = fly(), H = d3.hop, at = (t) => { h.currentTime = t * 1000; return Math.round(left()); }; h.pause(); const up = at(H.up - .02), down = at(H.up + H.air + .02), end = at(H.end - .001); h.cancel(); RotaCat._.set('');
    return { off, far: Math.abs(x1 - x0), up: up - Math.round(x1), down: down - end, flew: Math.abs(end - x1) }`);
  assert.ok(r.far > 150 && r.off < 1, 'yürüyüş ' + JSON.stringify(r)); assert.deepEqual([r.up, r.down], [0, 0]); assert.ok(r.flew > 150);
  // A second jump, asked for while the first one is in the air, starts from the crouch again.
  await noteBeats(); await js(`RotaCat._.beats.leap = () => { if (_heard.push('leap') === 1) setTimeout(() => RotaCat._.set('hop')); }; RotaCat._.set('hop')`);
  await until('_heard.includes("land")'); assert.deepEqual(await js('return _heard'), ['leap', 'leap', 'land']);
  await js('_heard.length = 0; RotaCat.prefs.sound = false; RotaCat._.set("hop")'); await wait(1500); assert.deepEqual(await js('return _heard'), [], 'ses kapalıyken');
});
test('KEDİ 3B: hareket sesleri temizdir ve telefonda duyulur; ağız çalan cümlenin yüksekliğini izler', async () => {
  await open3('sarman', 'd7');
  // Of every sound: the peak, what is left at the end, and the loudest 50 ms above 500 Hz (a phone speaker gives nothing lower).
  const loud = await js(`const out = {}; for (const [k, make] of Object.entries(RotaCat._.beats)) { const c = new OfflineAudioContext(2, 88200, 44100), all = c.createGain(), high = c.createBiquadFilter(), both = c.createChannelMerger(2); high.type = 'highpass'; high.frequency.value = 500; all.connect(both, 0, 0); all.connect(high); high.connect(both, 0, 1); both.connect(c.destination); make(c, all, 0);
    const r = await c.startRendering(), a = r.getChannelData(0), b = r.getChannelData(1); let top = 0, tail = 0, phone = 0, sum = 0; for (let i = 0; i < 88200; i++) { top = Math.max(top, Math.abs(a[i])); if (i > 80000) tail = Math.max(tail, Math.abs(a[i])); sum += b[i] * b[i]; if (i % 2205 === 2204) { phone = Math.max(phone, Math.sqrt(sum / 2205)); sum = 0; } } out[k] = [top, tail, phone]; } return out`);
  for (const [k, [top, tail, phone]] of Object.entries(loud)) assert.ok(top < .8 && tail < .002 && phone > .012, `${k} ${top} ${tail} ${phone}`);
  // The app fetches and measures the recording by itself; until then the mouth moves with the clock. With the player held still, a mouth that does not change is the measured one.
  const like = await js(`const fake = { paused: true, ended: false, currentTime: 0, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } }; window.Audio = function () { return fake; }; RotaCat.prefs.sound = true; RotaCat._.pack.state = 'ready'; RotaCat._.tell('hello', true); fake.currentTime = .3; for (let i = 0, was = -1, now; i < 100 && (now = RotaCat._.mouth()) !== was; i++) { was = now; await new Promise((k) => setTimeout(k, 50)); }
    const a = (await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await (await fetch(fake.src)).arrayBuffer())).getChannelData(0), m = [], l = []; for (let t = .1; t < a.length / 16000 - .1; t += .05) { fake.currentTime = t; m.push(RotaCat._.mouth()); let s = 0; for (let i = Math.round((t + .02) * 16000), e = i + 320; i < e; i++) s += a[i] * a[i]; l.push(Math.sqrt(s / 320)); }
    const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length, mm = mean(m), ml = mean(l), cov = mean(m.map((x, i) => (x - mm) * (l[i] - ml))); fake.paused = true; const shut = RotaCat._.mouth(); return [m.length, cov / Math.sqrt(mean(m.map((x) => (x - mm) ** 2)) * mean(l.map((x) => (x - ml) ** 2))), shut]`);
  assert.ok(like[0] > 10 && like[1] > .8, 'ilişki ' + like); assert.equal(like[2], 0, 'susunca kapanır');
});

// ---------- Cat voices ----------
// Every sound the player starts: which file, how fast, and whether the pitch follows the speed.
const listen = () => js(`window._played = []; HTMLMediaElement.prototype.play = function () { _played.push({ src: this.src, rate: this.playbackRate, keep: this.preservesPitch }); setTimeout(() => this.onended && this.onended(), 30); return Promise.resolve(); }`);
const CATLINES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cat.json'), 'utf8'));
const fileOf = (id, l = 'tr') => js(`return audioName(${JSON.stringify(CATLINES[id][l])})`);
// pack: the voice pack is saved on this device. Its worker is a stand-in that answers every text with a short tone.
async function openTalker(breed, q, pack = true) {
  await openCat(breed, q); await js(`const c = await caches.open('rota-voice-v1'), u = new URL('voice/pack.json', location.href).href; await c.delete(u); if (${pack}) await c.put(u, new Response('{"v":2}'))`);
  await js('const p = JSON.parse(localStorage.getItem("rota-cat")); p.sound = true; localStorage.setItem("rota-cat", JSON.stringify(p))');
  await open(BASE + '?lang=tr&' + q + 'b'); await until(`document.querySelector("#cat .k-all") && RotaCat._.ready() && RotaCat._.pack.state === '${pack ? 'ready' : 'none'}'`); await js(`await caches.delete('rota-voice-v1');
    const W = window.Worker; window.Worker = function (u, o) { if (!String(u).includes('voice-worker')) return new W(u, o); const w = this; w.terminate = () => {}; setTimeout(() => w.onmessage({ data: { ready: true } }), 5);
      w.postMessage = (m) => { if (!m.id) return; if (m.text) setTimeout(() => w.onmessage({ data: { id: m.id, wav: new Float32Array(2400).fill(0.1), rate: 24000 } }), 5); if (!m.more) setTimeout(() => w.onmessage({ data: { id: m.id, end: true } }), 10); }; };`); await listen();
}
// Everything heard: R a recording, P the voice pack (with its sample rate), T the phone (with pitch and speed), S the server.
const hear = (voices) => js(`window._heard = []; const rates = {}, make = URL.createObjectURL; URL.createObjectURL = (b) => { const u = make.call(URL, b); rates[u] = b.arrayBuffer().then((a) => new DataView(a).getUint32(24, true)); return u; };
  HTMLMediaElement.prototype.play = function () { const s = this.src, a = this; if (s.includes('audio/cat/')) _heard.push('R'); else if (rates[s]) rates[s].then((r) => _heard.push('P' + r)); setTimeout(() => { if (a.src === s && a.onended) a.onended(); }, 40); return Promise.resolve(); };
  window.loadVoices = () => {}; VOICES = ${JSON.stringify(voices)}; window.SpeechSynthesisUtterance = function (t) { this.text = t; }; speechSynthesis.cancel = () => {};
  speechSynthesis.speak = (u) => { if (u.text.trim()) _heard.push('T' + u.pitch + '/' + u.rate); setTimeout(() => u.onend && u.onend(), 10); };
  Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: true }, configurable: true }); window.SpeechRec = null;
  const post = window.serverPost; window.serverPost = (p, b, ms) => { if (p === '/tts') { _heard.push('S'); return Promise.reject(new Error('http')); } return post(p, b, ms); };
  navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok({ coords: { latitude: 41.0086, longitude: 28.9780, accuracy: 20 } }), 5); myPos = { lat: 41.0086, lng: 28.9780, acc: 20 };
  window.askStream = (b, on) => new Promise((ok) => setTimeout(() => { on({ t: _say }); ok(); }, 700));`);
// A remark on the map, three answers in different moods, then a way: it is the first one, so it gets half a minute (see ANSWER). If no way comes it throws: the test that expects silence would pass.
const talkAll = () => js(`const wait = (n) => new Promise((k) => setTimeout(k, n));
  const voices = () => _heard.filter((x) => x[0] !== 'R').length, spoken = async (n) => { for (let k = 0; k < 60 && voices() <= n; k++) await wait(50); await wait(200); };   // the answer comes after a short purr
  RotaCat.on('start'); await wait(300); const remark = _heard.splice(0);
  RotaCat.ask(null); await wait(100); const i = document.querySelector('#cat-panel input'), f = document.querySelector('#cat-panel form'), pk = document.querySelector('#cat-panel .cp-pack'), offered = !pk.hidden;
  for (const [q, a] of [['akşam ne yapsak', 'Bugün hava serin.'], ['peki yarın', 'Bu manzara harika.'], ['sonra ne var', 'Balık ekmek yiyelim, acıktım.']]) { window._say = a; asst.last = 0; const n = asst.msgs.length, v = voices(); i.value = q; f.requestSubmit(); for (let k = 0; k < 60 && asst.msgs.length < n + 2; k++) await wait(50); await spoken(v); }
  const chat = _heard.splice(0), high = document.getElementById('cat-panel').offsetHeight / innerHeight, still = !pk.hidden; asst.last = 0; i.value = "Kadıköy'e götür"; f.requestSubmit(); for (let k = 0; k < 600 && !guide; k++) await wait(50); if (!guide) throw new Error('30 saniyede yol gelmedi'); await spoken(0); return { offered, still, high, remark, chat, way: _heard.splice(0) }`);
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
test('kedi sesi: ses paketi yokken her şeyi aynı tonda telefonun sesi söyler', async () => {
  await openTalker('sarman', 'w5', false); await hear([{ name: 'Telefon', lang: 'tr-TR' }]);
  const r = await talkAll(), all = [...r.remark, ...r.chat, ...r.way];
  assert.ok(r.remark.length && r.chat.length >= 3 && r.way.length, JSON.stringify(r)); assert.equal(new Set(all).size, 1, JSON.stringify(r)); assert.match(all[0], /^T/);
  assert.equal(r.offered, true, 'ses paketi önerilmedi'); assert.equal(r.still, false, 'öneri sohbette yer kaplıyor'); assert.ok(r.high <= 0.56, 'yükseklik ' + r.high);
});
test('kedi sesi: ses paketi varken hazır kayıt ve paket konuşur, ton duyguya göre değişmez', async () => {
  await openTalker('sarman', 'w6'); await hear([{ name: 'Telefon', lang: 'tr-TR' }]);
  const r = await talkAll(), all = [...r.remark, ...r.chat, ...r.way], rates = all.filter((x) => x[0] === 'P');
  assert.deepEqual(r.remark, ['R']); assert.ok(rates.length >= 4, JSON.stringify(r)); assert.equal(new Set(rates).size, 1, JSON.stringify(rates)); assert.ok(all.every((x) => /^[RP]/.test(x)), JSON.stringify(r));
});
test('kedi sesi: telefonda bu dilin sesi yoksa hazır cümleler kayıttan gelir', async () => {
  await openTalker('sarman', 'w7', false); await hear([{ name: 'Phone', lang: 'en-US' }]);
  const r = await talkAll(); assert.deepEqual(r.remark, ['R']); assert.deepEqual([...r.chat, ...r.way], [], 'sohbette başka ses');
  assert.ok((await js('return document.querySelector("#cat-panel").innerText')).length > 0);
});
test('kedi sesi: tür sunucuya gider, yalnızca seçili kedinin kayıtları iner', async () => {
  await openTalker('british', 'w4', false);
  const r = await js(`const sent = [], f0 = window.fetch; window.fetch = function (u, o) { sent.push({ u: String(u && u.url || u), b: o && o.body }); return Promise.reject(new Error('Failed to fetch')); };
    await RotaCat._.save(); RotaCat.ask(null); const i = document.querySelector('#cat-panel input'); i.value = 'Ne yapalım?'; document.querySelector('#cat-panel form').requestSubmit();
    await new Promise((r) => setTimeout(r, 600)); window.fetch = f0; return sent`);
  const files = r.filter((x) => x.u.includes('audio/cat/')).map((x) => x.u);
  assert.ok(files.some((u) => u.includes('audio/cat/tr/')));
  for (const [id, want] of [['hello_british', true], ['talk3_british', true], ['hello', true], ['hello_van', false], ['pet_siyam', false]]) { const n = await fileOf(id); assert.equal(files.some((u) => u.includes(n)), want, id); }
  const post = (p) => r.filter((x) => x.u.endsWith(p)).map((x) => JSON.parse(x.b))[0];
  assert.equal(post('/tts'), undefined, 'cevap ses için sunucuya gitti'); assert.equal(post('/chat').breed, 'british');
});

// ---------- Going back ----------
// Starts on the routes tab with the plan tab before it: a back too many shows up as the plan.
// The history is emptied first: at 50 entries Chrome drops the oldest one nobody touched, and no test here touches the page, so the plan entry went.
async function openBack() { await openAsk(); await page('Page.resetNavigationHistory'); await js('location.hash = "#plan"'); await lands('plan'); await js('location.hash = "#rotalar"'); await lands('rotalar'); }
const seen = () => js(`return [[...document.querySelectorAll('[id^=view-]')].filter((x) => !x.hidden).map((x) => x.id.slice(5)).join(), document.getElementById('dir-back') && !document.getElementById('view-yer').hidden ? 'tarif' : '', document.getElementById('cat-panel').hidden ? '' : 'kedi', document.querySelector('.lightbox') ? 'foto' : ''].filter(Boolean).join('+')`);
// A step back takes 5 ms, or over half a second on a busy machine: wait for the screen, not for a fixed time. Then it must stay.
async function lands(want, msg = 'ekran') {
  for (const end = Date.now() + 10000; Date.now() < end && !(await seen() === want && await js('return !backMoves')); ) await wait(50);
  await wait(150); assert.equal(await seen(), want, msg);
}
const phoneBack = async (want, msg) => { await js('history.back()'); await lands(want, msg); };
const press = async (sel, want, msg) => { await js(`document.querySelector(${JSON.stringify(sel)}).click()`); await lands(want, msg); };
test('geri: telefonun geri tuşu yalnızca en üstteki şeyi kapatır', async () => {
  await openBack();
  for (const [open, want] of [['openPlace("ayasofya")', 'yer'], ['openDirections("ayasofya", "me")', 'yer+tarif'], ['RotaCat.ask(null)', 'yer+tarif+kedi'], ['lightbox("<img alt=x>", null)', 'yer+tarif+kedi+foto']]) { await js(open); await lands(want); }
  for (const want of ['yer+tarif+kedi', 'yer+tarif', 'yer', 'rotalar', 'plan']) await phoneBack(want);
});
test('geri: ekrandaki butonla kapatınca geri tuşu boşa gitmez', async () => {
  await openBack(); await js('RotaCat.ask(null)'); await lands('rotalar+kedi'); await press('#cat-panel .cp-x:not(.cp-share)', 'rotalar'); await phoneBack('plan', 'kedi kapandıktan sonra');
  await openBack(); await js('openPlace("ayasofya")'); await lands('yer'); await js('openDirections("ayasofya", "me")'); await lands('yer+tarif');
  await press('#dir-back', 'yer'); await press('#place-back', 'rotalar'); await phoneBack('plan', 'yer kapandıktan sonra');
  await openBack(); await js('openPlace("ayasofya")'); await lands('yer'); await press('#tab-ulasim', 'ulasim'); await phoneBack('rotalar'); await phoneBack('plan', 'sekmeden sonra');
  await openBack(); await js('RotaCat.ask(null)'); await lands('rotalar+kedi');      // one thing closes and the next opens a moment later
  await js(`document.querySelector('#cat-panel .cp-x:not(.cp-share)').click(); for (let i = 0; i < 5; i++) await null; openPlace('ayasofya')`);
  await lands('yer', 'yeni açılan sayfa kapandı'); await phoneBack('rotalar'); await phoneBack('plan');
});
test('geri: açık yer sayfasında aynı sekmeye basınca sekme açılır', async () => {
  await openBack(); await js('openPlace("ayasofya")'); await lands('yer'); await press('#tab-rotalar', 'rotalar'); await phoneBack('plan');
});
test('geri: yardım ve asistanda geri butonu var, panel eski boyuna döner', async () => {
  for (const [btn, view] of [['#help-btn', 'yardim'], ['#asst-btn', 'asistan']]) {
    await openBack(); await js('setSheet("half")'); await press(btn, view);
    await press(`#view-${view} [data-leave]`, 'rotalar'); assert.equal(await js('return document.getElementById("sheet").dataset.size'), 'half', view); await phoneBack('plan');
  }
  await open(BASE + '?lang=tr&g1#yardim'); await until('document.querySelector("#view-yardim [data-leave]") && history.state && document.querySelector("#cat .k-all")');   // opened straight from a link: nothing before it
  await press('#view-yardim [data-leave]', 'rotalar'); assert.ok(await js('return location.href.includes("lang=tr")'));
});
test('geri: listede kaldığın yere döner', async () => {
  await openBack(); await js('exploreMode = "kesfet"; renderExplore(); document.getElementById("sheet-body").scrollTop = 900'); const top = () => js('return Math.round(document.getElementById("sheet-body").scrollTop)');
  assert.equal(await top(), 900); await js('openPlace("ayasofya")'); await lands('yer'); assert.equal(await top(), 0); await press('#place-back', 'rotalar'); assert.equal(await top(), 900, 'butonla');
  await js('openPlace("ayasofya")'); await lands('yer'); await phoneBack('rotalar'); assert.equal(await top(), 900, 'geri tuşuyla');
  await press('#help-btn', 'yardim'); await phoneBack('rotalar'); assert.equal(await top(), 900, 'yardımdan'); await press('#tab-rotalar', 'rotalar'); assert.equal(await top(), 0, 'açık sekmeye yeniden basınca liste başa dönmedi'); await press('#tab-ulasim', 'ulasim'); assert.equal(await top(), 0);
});
test('geri: haritadaki yol çarpıyla kaldırılır, gezi sürer', async () => {
  await openBack(); await sayTo("Kadıköy'e taksiyle götür"); await until('guide && !document.getElementById("guide-bar").hidden'); await press('#cat-panel .cp-x:not(.cp-share)', 'rotalar');
  await js('trip.on = true'); await press('#guide-bar [data-unguide]', 'rotalar');
  assert.deepEqual(await js('return [guide, document.getElementById("guide-bar").hidden, trip.on, railDrawn]'), [null, true, true, false]); await js('trip.on = false');
});

// ---------- Soft changes ----------
// Screens, the place card and the short message fade in and out, buttons give way under the finger. The page has changed before anything moves, so nobody waits.
// _moves: what moves on an element, and for how many ms. _hold: stops it at 100 ms, so that a slow machine has the time to look.
async function openSoft() {
  await openBack();
  await js(`window._moves = (id) => document.getElementById(id).getAnimations().map((a) => a.transitionProperty + ' ' + a.effect.getTiming().duration).sort().join();
    window._hold = (id) => document.getElementById(id).getAnimations().forEach((a) => { a.pause(); a.currentTime = 100; })`);
}
const goTo = (id) => (id === 'yer' ? 'openPlace("ayasofya")' : `location.hash = "#${id}"; show()`);
const touch = (type, x, y) => page('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
// The middle of an element, once a finger there would really meet it: the panel rests, the element is not below the screen (the build server's wide font pushes it there) and nothing lies over it.
async function middle(sel) {
  const at = `(() => { if (document.getElementById('sheet').getAnimations().length) return false; const el = document.querySelector(${JSON.stringify(sel)}); el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const r = el.getBoundingClientRect(), p = [r.left + r.width / 2, r.top + r.height / 2]; return el.contains(document.elementFromPoint(...p)) && p; })()`;
  await until(at); return js('return ' + at);
}
const reduced = (on) => page('Emulation.setEmulatedMedia', { features: on ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : [] });
test('GEÇİŞ: açılan ekran 200-300 ms içinde belirir ama sayfa hemen değişir; ilk ekran beklemez', async () => {
  await page('Page.enable'); const { identifier } = await page('Page.addScriptToEvaluateOnNewDocument', { source: 'window._ran = []; addEventListener("transitionrun", (e) => _ran.push(e.target.id), true)' });
  try { for (const q of ['?lang=tr&ilk1#rotalar', '?lang=tr&yer=topkapi']) { await open(BASE + q); await until('history.state'); await wait(200); assert.deepEqual(await js('return _ran.filter((id) => /^view-/.test(id))'), [], q); } }
  finally { await page('Page.removeScriptToEvaluateOnNewDocument', { identifier }); await page('Page.disable'); }
  await openSoft();
  for (const id of ['ulasim', 'yardim', 'anilar', 'asistan', 'yer', 'yer']) {      // twice: another place in the open card
    const [open, how, same] = await js(`${goTo(id)}; const v = document.getElementById('view-${id}'), open = !v.hidden, how = _moves(v.id), a = v.getAnimations(); await new Promise((k) => setTimeout(k, 120)); return [open, how, v.getAnimations().every((x) => a.includes(x))]`);
    assert.equal(open, true, id); assert.match(how, /^opacity (2\d\d|300),transform \1$/, id); assert.equal(same, true, id + ': ikinci show() baştan başlattı');
  }
});
test('GEÇİŞ: kapanan kart olduğu yerde solar; altındaki liste kıpırdamaz, dokunuş ve Tab hemen ona gider', async () => {
  await openSoft(); await js('exploreMode = "kesfet"; renderExplore()');
  for (const id of ['yer', 'yardim', 'asistan']) {
    await js(`document.getElementById("sheet-body").scrollTop = 900; ${goTo(id)}`); await lands(id); await wait(300);
    const r = await js(`const b = document.getElementById('sheet-body'), v = document.getElementById('view-${id}'), h = v.querySelector('h2'), at = () => { const r = h.getBoundingClientRect(); return [r.left, r.top - b.getBoundingClientRect().top]; }; b.scrollTop = 20; const was = at();
      ${id === 'yer' ? 'document.getElementById("place-back").click()' : goTo('rotalar')}; const out = [v.hidden, _moves(v.id), _moves('view-rotalar'), b.scrollTop]; _hold(v.id);
      const now = at(), r = h.getBoundingClientRect(), under = document.elementFromPoint(r.left + 5, r.top + 5).closest('section')?.id; [...document.querySelectorAll('#explore-list button')].pop().focus({ preventScroll: true });
      return { out, side: now[0] - was[0], down: now[1] - was[1], see: +getComputedStyle(v).opacity, under }`);
    assert.deepEqual(r.out, [true, 'display 200,opacity 200,transform 200', '', 900], id);
    assert.ok(r.see > 0 && r.see < 1 && r.side === 0 && r.down > 0 && r.down <= 14, id + ' ' + JSON.stringify(r)); assert.equal(r.under, 'view-rotalar', id);
    await page('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.deepEqual(await js(`const v = document.getElementById('view-${id}'), in_ = v.contains(document.activeElement); v.getAnimations().forEach((a) => a.finish()); return [in_, getComputedStyle(v).display]`), [false, 'none'], id);
  }
});
test('GEÇİŞ: arka arkaya hızlı dokunuşta hiçbiri yutulmaz, son dokunulan sekme görünür', async () => {
  await openSoft(); await js('window._taps = []; document.addEventListener("click", (e) => { const a = e.target.closest(".tabs a"); if (a) _taps.push(a.id.slice(4)); }, true)');
  const order = ['plan', 'anilar', 'ulasim', 'pazarlar', 'ayarlar', 'rotalar', 'ulasim', 'plan'], at = []; for (const id of order) at.push(await middle('#tab-' + id));
  for (const [x, y] of at) { await touch('touchStart', x, y); await touch('touchEnd'); await wait(30); }
  await lands('plan'); assert.deepEqual(await js('return _taps'), order); await wait(300);
  assert.deepEqual(await js(`return [...document.querySelectorAll('#sheet-body > section')].map((v) => [v.id, getComputedStyle(v)]).filter(([, s]) => s.display !== 'none').map(([id, s]) => [id, s.opacity, s.transform])`), [['view-plan', '1', 'none']]);
});
test('GEÇİŞ: odak hemen yerine gider, geçiş bitince de orada durur', async () => {
  await openSoft(); await js('exploreMode = "kesfet"; renderExplore()');
  const twice = 'const at = () => { const a = document.activeElement; return [a.closest("section") ? a.closest("section").id : "", a.tagName, a.dataset.open || ""].join(" ").trim(); }, now = at(); await new Promise((k) => setTimeout(k, 400)); return [now, at()]';
  for (const id of ['yardim', 'asistan']) assert.deepEqual(await js(`${goTo(id)}; ${twice}`), Array(2).fill(`view-${id} H2`));
  await js(goTo('rotalar')); await lands('rotalar');
  const row = await js('return document.querySelector("#explore-list .open").dataset.open');
  assert.deepEqual(await js(`const b = document.querySelector("#explore-list .open"); b.focus(); b.click(); ${twice}`), Array(2).fill('view-yer H2'));
  assert.deepEqual(await js(`document.getElementById("place-back").click(); ${twice}`), Array(2).fill('view-rotalar BUTTON ' + row));
});
test('GEÇİŞ: daha yükselen ekranda bir bölüme gidilince bölümün üstü kesilmez', async () => {
  await openSoft();
  const [rising, top] = await js(`const shown = new Promise((k) => addEventListener('hashchange', k, { once: true })); ${goTo('yardim')}; await shown; const p = document.getElementById('phrasebook'), at = () => Math.round(p.getBoundingClientRect().top - document.getElementById('sheet-body').getBoundingClientRect().top);
    p.scrollIntoView({ block: 'start' }); const rising = _moves('view-yardim') !== ''; await new Promise((k) => setTimeout(k, 400)); return [rising, at()]`);
  assert.equal(rising, true); assert.ok(top >= 0 && top <= 14, 'bölümün üstü ' + top + ' px');
});
test('GEÇİŞ: kısa bilgi ortadan kaymadan yumuşak gelir ve gider', async () => {
  await openSoft();
  const r = await js(`const el = document.getElementById('toast'), T = window.setTimeout; let gone; window.setTimeout = (f, n) => (n >= 5000 ? (gone = f, 0) : T(f, n)); toast('Kısa bilgi'); window.setTimeout = T;
    const look = () => { const how = _moves('toast'); _hold('toast'); const b = el.getBoundingClientRect(), o = +getComputedStyle(el).opacity, half = [how, Math.round(b.left + b.width / 2 - innerWidth / 2), o > 0 && o < 1]; el.getAnimations().forEach((a) => a.finish()); return half; };
    const come = look(), there = getComputedStyle(el).opacity; gone(); return { come, there, go: look(), end: getComputedStyle(el).display }`);
  assert.deepEqual(r, { come: ['opacity 200,transform 200', 0, true], there: '1', go: ['display 200,opacity 200,transform 200', 0, true], end: 'none' });
});
test('BASMA: düğme parmak değer değmez küçülür, parmak kalkınca ya da liste kayınca eski hâline döner', async () => {
  await openSoft(); await js('window._clicks = []; addEventListener("click", (e) => { _clicks.push(e.target.closest("a, button")); e.preventDefault(); e.stopImmediatePropagation(); }, true); window._ran = []; addEventListener("transitionrun", (e) => { if (e.propertyName === "transform") _ran.push(e.target); }, true); setSheet("full")');
  const size = (sel) => `new DOMMatrix(getComputedStyle(document.querySelector('${sel}')).transform).a`;
  const tap = async (sel) => {
    const [x, y] = await middle(sel); await js('_ran.length = 0'); await touch('touchStart', x, y); await until(`${size(sel)} < .99`);      // the finger is still down
    assert.equal(await js(`return _ran.includes(document.querySelector('${sel}'))`), true, sel + ' yumuşamadan küçüldü');
    await touch('touchEnd'); await until(`${size(sel)} === 1`); assert.equal(await js(`return _clicks.pop() === document.querySelector('${sel}')`), true, sel + ' tıklanmadı');
  };
  for (const sel of ['#tab-plan', '.rcard']) await tap(sel);
  // The finger pulls the half open panel up, or scrolls the list of the full one: this is no press any more, though the finger is still down.
  const pulled = 'document.getElementById("sheet").offsetHeight + document.getElementById("sheet-body").scrollTop';
  for (const panel of ['half', 'full']) {
    await js(`setSheet("${panel}")`); const [x, y] = await middle('.rcard'), was = await js('return ' + pulled); await touch('touchStart', x, y); await until(`${size('.rcard')} < .99`);
    for (let d = 10; d <= 80; d += 10) await touch('touchMove', x, y - d);
    await until(`${pulled} > ${was + 20} && ${size('.rcard')} === 1`); await touch('touchEnd');
  }
  await js('openRoute(DATA.routes[0].id)'); for (const sel of ['#route-share', '#route button.card']) await tap(sel);
  // A mouse on the very edge: the button must not shrink away from under it, or the click is lost.
  const left = await js('const r = document.querySelector("#route button.card").getBoundingClientRect(); return [r.left + 1, r.top + r.height / 2]');
  for (const type of ['mousePressed', 'mouseReleased']) { await page('Input.dispatchMouseEvent', { type, x: left[0], y: left[1], button: 'left', clickCount: 1 }); if (type === 'mousePressed') await until(`${size('#route button.card')} < .99`); }
  assert.equal(await js('return _clicks.pop() === document.querySelector("#route button.card")'), true, 'kenardaki tıklama kayboldu');
  await js('document.getElementById("route-share").disabled = true'); const [a, b] = await middle('#route-share'); await touch('touchStart', a, b); await wait(200); assert.equal(await js(`return ${size('#route-share')}`), 1, 'kapalı düğme'); await touch('touchEnd');
});
test('BASMA: kısa bilgi sekmelerin üstüne gelse de dokunuş altındaki sekmeye geçer; kopyalanamayan bağlantı seçilebilir', async () => {
  await openSoft(); await js('setSheet("full")'); const [x, y] = await middle('#tab-anilar');
  const say = (text) => js(`toast(${JSON.stringify(text)}); const el = document.getElementById('toast'); el.getAnimations().forEach((a) => a.finish()); const r = el.getBoundingClientRect();
    return { over: r.left < ${x} && r.right > ${x} && r.top < ${y} && r.bottom > ${y}, takes: el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }`);
  assert.deepEqual(await say('Patili arkadaşlarım burada. Onlara su ve mama bırakan çok olur.'), { over: true, takes: false });
  await touch('touchStart', x, y); await touch('touchEnd'); await lands('anilar'); assert.equal(await js('return document.getElementById("toast").hidden'), false, 'bilgi okunmadan kayboldu');
  assert.equal((await say(BASE + 'yer/rota-tarihi.html')).takes, true);
});
test('GEÇİŞ: hareketi azalt, uygulama açıkken seçilse bile, hepsini durdurur', async () => {
  await openSoft(); await reduced(true);
  try {
    const still = `[document.getElementById('sheet').getAnimations({ subtree: true }).concat(document.getElementById('toast').getAnimations()).length, [...document.querySelectorAll('#sheet-body > section')].filter((v) => getComputedStyle(v).display !== 'none').map((v) => v.id).join()]`;
    for (const id of ['ulasim', 'yardim', 'anilar', 'yer', 'yer', 'anilar', 'asistan', 'rotalar']) assert.deepEqual(await js(`${goTo(id)}; return ${still}`), [0, 'view-' + id]);
    assert.deepEqual(await js(`toast('Kısa bilgi'); const a = ${still}[0]; document.getElementById('toast').hidden = true; return [a, ${still}[0], getComputedStyle(document.getElementById('toast')).display]`), [0, 0, 'none']);
    const [x, y] = await middle('#tab-plan'); await touch('touchStart', x, y); await wait(200); assert.deepEqual(await js(`return [${still}[0], getComputedStyle(document.getElementById('tab-plan')).transform]`), [0, 'none']); await touch('touchEnd');
  } finally { await reduced(false); }
});

// ---------- Links to a part of a screen ----------
// Tapped with a finger, as on a phone: the browser's hashchange comes only after the click, and the part must still be there then.
const tapOn = async (sel) => { const [x, y] = await middle(sel); await touch('touchStart', x, y); await touch('touchEnd'); };
// How far the part ends up from the top and the bottom edge of the panel once the scrolling is over (counted in frames: a slow machine draws one in the time another needs for ten), whether the page can go no further, and what in it has the focus.
const rests = (sel) => js(`const b = document.getElementById('sheet-body'); for (let n = 0, last; n < 12; n = last === b.scrollTop ? n + 1 : 0) { last = b.scrollTop; await new Promise(requestAnimationFrame); }
  const el = document.querySelector('${sel}'), a = document.activeElement, r = el.getBoundingClientRect(), p = b.getBoundingClientRect(); return { top: Math.round(r.top - p.top), below: Math.round(r.bottom - p.bottom), end: b.scrollTop + b.clientHeight >= b.scrollHeight - 1, focus: el.contains(a) && (a.id || a.tagName) }`);
test('BAĞLANTI: "Bilgi yanlış mı?" bildirim formunu, internetsiz asistan sözlüğü, çevirideki "Göster" büyük kartı açar; okuyan ekranın başında kalmaz', async () => {
  await openSoft();
  for (const panel of ['half', 'full']) {
    await js(`${goTo('rotalar')}; openPlace('topkapi'); setSheet('${panel}')`); await lands('yer'); await tapOn('#report-place'); await lands('ayarlar');
    const form = await rests('#report-section'); assert.ok(form.focus === 'report-text' && form.top >= 0 && (form.top <= 14 || form.end), panel + ' ' + JSON.stringify(form));      // end: little follows the form, so in the full panel the page stops before the form reaches the top
  }
  await js(`Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }); dispatchEvent(new Event('offline')); ${goTo('asistan')}`); await lands('asistan'); await tapOn('#view-asistan [data-goto]'); await lands('yardim');
  const book = await rests('#phrasebook'); assert.ok(book.focus === 'SUMMARY' && book.top >= 0 && book.top <= 14, 'sözlük ' + JSON.stringify(book)); await phoneBack('asistan', 'bir geri tuşu asistana dönmedi');
  await js(`asst.mode = 'translate'; renderAssistant(); document.getElementById('tr-text').value = 'how much is this'; document.getElementById('tr-form').requestSubmit()`); await tapOn('#view-asistan [data-big]'); await lands('yardim');
  const big = await rests('#phrase-list .show-big'); assert.ok(big.focus === 'DIV' && big.top >= 0 && big.below <= 0, 'büyük kart ' + JSON.stringify(big));
});

// ---------- What the cat understands ----------
// The real app, map data and route finder; only the position and the AI are stand-ins. ai: what was left to the AI.
async function openAsk(l = 'tr') {
  await open(BASE); await js('localStorage.setItem("rota-onb","1"); localStorage.setItem("rota-cat-met","1"); localStorage.setItem("rota-ai","g"); localStorage.setItem("rota-cat-ok","1"); localStorage.setItem("rota-cat", JSON.stringify({ on: true, sound: false }))');
  await open(BASE + '?lang=' + l + '&ask'); await until('document.querySelector("#cat .k-all") && RotaCat._.ready() && RAIL');
  await js(`navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok({ coords: { latitude: 41.0086, longitude: 28.9780, accuracy: 20 } }), 5); myPos = { lat: 41.0086, lng: 28.9780, acc: 20 };
    const real = istNow; window.istNow = () => { const d = real(); d.setHours(13, 0); return d; };   // after 20:00 the app picks other walks
    window._ai = []; window._opened = []; window.open = (u) => { _opened.push(u); return null; }; window.askStream = (b) => { _ai.push(b.messages[b.messages.length - 1].content); return Promise.reject(new Error('x')); }; await RotaNames.load()`);
}
const bare = (s) => s.replace(/[\u2066-\u2069]/g, '');
// Waits for the cat: its answer, what was left to the AI, or a line that is only in the panel (an emergency question, an error). Half a minute, because
// a first route reads some ten files one after another: when each comes 1.5 s late, that is 16 s. After that the test fails with what the panel shows.
const ANSWER = `const at = (s) => document.querySelector('#cat-panel ' + s), answered = () => _ai.length || asst.msgs.some((m) => m.role === 'assistant') || (!at('.cp-st').textContent && at('.cp-log p:not(.me)'));
    for (let n = 0; !answered(); n++) { if (n === 600) throw new Error('30 saniyede cevap gelmedi, panelde: ' + at('.cp-log').textContent + ' ' + at('.cp-st').textContent); await new Promise((k) => setTimeout(k, 50)); }`;
async function sayTo(q, keep) {   // keep: the route on the map stays
  const r = await js(`_ai.length = 0; if (!${!!keep}) guide = null; asst.last = 0; asst.msgs.length = 0; RotaCat.ask(null); const i = document.querySelector('#cat-panel input'); i.value = ${JSON.stringify(q)}; document.querySelector('#cat-panel form').requestSubmit();
    ${ANSWER} await new Promise((k) => setTimeout(k, 60));
    return { ai: _ai[0] || '', m: asst.msgs.filter((x) => x.role === 'assistant').map((x) => x.text).pop() || at('.cp-log').innerText, c: [...document.querySelectorAll('#cat-panel button')].map((b) => b.textContent.trim()), mode: guide && guide.way.mode, id: guide && guide.id }`);
  return { ...r, m: bare(r.m), c: r.c.map(bare) };
}
const tapChip = (label) => js(`const b = [...document.querySelectorAll('#cat-panel button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); asst.msgs.length = _ai.length = 0; b.click(); ${ANSWER} return { mode: guide && guide.way.mode, id: guide && guide.id, m: (asst.msgs.pop() || {}).text }`);
test('kedi anlar: yol isteği yapay zekâya kalmaz, önce kısaca nasıl gidileceği sorulur', async () => {
  await openAsk();
  for (const q of ["Kadıköy'e gideceğim", "Eminönü'ne gidecem en ucuz yol ne", "Beşiktaş'a götür", "Taksim'e nasıl giderim"]) {
    const r = await sayTo(q);
    assert.equal(r.ai, '', q); assert.match(r.m, /[Nn]asıl gitmek istersin/, q + ': ' + r.m); assert.ok(r.m.length < 130, q + ': ' + r.m);
    for (const w of ['Taksi', 'TL', 'Tamam: ', ' dk']) assert.ok(r.c.some((x) => x.includes(w)), q + ' ' + w + ': ' + r.c);
  }
});
test('kedi anlar: en kolay yol istenince sormadan çizer', async () => {
  await openAsk();
  for (const q of ["Kadıköy'e en kolay yol hangisi", "buradan Galata Kulesi'ne en kısa yol", "Taksim'e en yakın yolu göster"]) {
    const r = await sayTo(q); assert.equal(r.ai, '', q); assert.ok(r.c.some((x) => x === 'Yolculuğu başlat'), q + ': ' + r.c); assert.ok(r.c.includes('Başka yol'), q);
  }
});
test('kedi anlar: yer adı geçen başka soruya yol tarifi vermez', async () => {
  await openAsk();
  for (const q of ["Ayasofya'ya gitmek istiyorum ne giymeliyim", "Ayasofya'ya gideceğim bilet lazım mı", "Galata Kulesi'ne gitmek istiyorum saat kaçta kapanıyor", "Topkapı Sarayı kaçta açılıyor"]) assert.ok((await sayTo(q)).ai.startsWith(q), q);
});
// /looking is the path Uber's phone app is registered for (m.uber.com/.well-known) and the web page that keeps the destination.
test('Uber düğmesi hedefi dolu açar', async () => {
  await openAsk();
  const dest = (u) => { const x = new URL(u); assert.equal(x.origin + x.pathname, 'https://m.uber.com/looking'); assert.equal(x.searchParams.get('pickup'), 'my_location'); return JSON.parse(x.searchParams.get('drop[0]')); };
  const name = `Kafe "A&B" 'ılık' قهوة #1`;
  const href = await js(`const d = document.createElement('div'); d.innerHTML = taxiApps(place(extraPlace({ name: ${JSON.stringify(name)}, lat: 41.0369, lng: 28.985 }))); return d.querySelector('a').href`);
  assert.deepEqual(dest(href), { latitude: 41.0369, longitude: 28.985, addressLine1: name });
  await sayTo('taksi çağırmak istiyorum'); await sayTo('Kadıköy'); await js(`_opened.length = 0; [...document.querySelectorAll('#cat-panel button')].find((x) => x.textContent.includes('Uber')).click()`);
  const d = dest((await js('return _opened'))[0]); assert.match(d.addressLine1, /Kadıköy/); assert.ok(Math.abs(d.latitude - 40.99) < 0.03 && Math.abs(d.longitude - 29.02) < 0.03, JSON.stringify(d));
});
test('kedi anlar: taksi çağırma ve taksi ücreti', async () => {
  await openAsk();
  for (const q of ['taksi çağırmak istiyorum', 'bana bir taksi çağır', 'taksi lazım']) {
    const r = await sayTo(q); assert.equal(r.ai, '', q); assert.ok(r.c.some((x) => x.includes('Uber')) && r.c.some((x) => x.includes('BiTaksi')), q + ': ' + r.c);
  }
  await js(`[...document.querySelectorAll('#cat-panel button')].find((x) => x.textContent.includes('Uber')).click()`); assert.match((await js('return _opened'))[0], /^https:\/\/m\.uber\.com\/looking\?pickup=my_location$/);
  await sayTo('taksi çağırmak istiyorum'); let r = await sayTo('Kadıköy'); assert.equal(r.ai, ''); assert.equal(r.mode, 'taxi');         // the place it asked for
  assert.ok(r.c.some((x) => x.includes('Uber')), 'taksi yolunda çağırma düğmesi yok'); r = await sayTo('Kadıköy'); assert.ok(r.ai, 'tek başına yer adı sonradan da taksi sayıldı');
  r = await sayTo('taksi ne kadar tutar'); assert.equal(r.ai, ''); assert.ok(r.c.some((x) => x.includes('Uber')));
  assert.ok((await js(`asst.last = 0; RotaCat.ask(null); const p = document.querySelector('#cat-panel'); p.querySelector('input').value = 'taksici para üstü vermedi, polis çağır'; p.querySelector('form').requestSubmit(); await new Promise((k) => setTimeout(k, 200)); return p.innerText`)).includes('112'), 'polis isteyene 112 sorulmalı'); assert.ok((await sayTo('taksiler güvenli mi')).ai);
  r = await sayTo('Taksiyle Kadıköy ne kadar tutar'); assert.equal(r.ai, ''); assert.equal(r.mode, 'taxi'); assert.match(r.m, /yaklaşık \d+ TL/);
});
test('kedi anlar: yol ekrandayken araç değişir, "nereye" diye sormaz', async () => {
  await openAsk();
  for (const [q, mode] of [['taksiyle gitmek istiyorum', 'taxi'], ['taksi çağır', 'taxi'], ['taksi ne kadar tutar', 'taxi'], ['yürüyerek gidelim', 'walk'], ['metroyla gitmek istiyorum', 'rail'], ['metro ile gidelim', 'rail'], ['en kolay yol hangisi', 'rail']]) {
    await sayTo((q.startsWith('en kolay') ? "Taksim'e " : "Eminönü'ne ") + (mode === 'rail' ? 'yürüyerek' : 'metroyla') + ' götür'); const r = await sayTo(q, true);
    assert.equal(r.ai, '', q); assert.equal(r.mode, mode, q + ': ' + r.m); if (mode === 'taxi') assert.ok(r.c.some((x) => x.includes('Uber')), q);
  }
  await sayTo("Eminönü'ne götür"); const r = await sayTo('en yakın metro nerede', true); assert.match(r.m, /\d+ metre/); assert.equal(r.ai, '');
});
test('kedi anlar: en yakın tuvalet, eczane, hastane, polis ve metro uygulamanın verisinden', async () => {
  await openAsk();
  for (const [q, k] of [['en yakın tuvalet nerede', 'Tuvalet'], ['eczane lazım', 'Eczane'], ['yakında hastane var mı', 'Hastane'], ['polis nerede', 'Polis'], ['en yakın metro nerede', 'Metro']]) {
    const r = await sayTo(q); assert.equal(r.ai, '', q); assert.ok(r.m.includes(k) && /\d+ (metre|kilometre)/.test(r.m), q + ': ' + r.m); assert.ok(r.c.some((x) => x.startsWith('Götür')), q);
  }
  const to = await tapChip('Götür'); assert.match(to.id, /^x-/); assert.ok(to.mode);
  for (const q of ['metro kaçta kapanıyor', 'metro ile gitmek istiyorum', 'metrobüs nerede', "Taksim'de eczane var mı"]) assert.ok((await sayTo(q)).ai, q);
});
test('kedi anlar: yer sayfasından açılınca yer adı yalnızca ilk soruya eklenir', async () => {
  await openAsk();
  const ai = await js(`RotaCat.ask(place('ayasofya')); const out = [];
    for (const q of ['burası ne zaman yapıldı', 'bugün hava nasıl']) { _ai.length = 0; asst.last = 0; const i = document.querySelector('#cat-panel input'); i.value = q; document.querySelector('#cat-panel form').requestSubmit(); for (let n = 0; n < 80 && !_ai.length; n++) await new Promise((k) => setTimeout(k, 50)); await new Promise((k) => setTimeout(k, 100)); out.push(_ai[0] || ''); }
    return out;`);
  assert.ok(ai[0].startsWith('Ayasofya: burası'), ai[0]); assert.ok(ai[1].startsWith('bugün hava'), ai[1]);
});
test('kedi anlar: "gidebilir miyim" yol bulucuya gider, kıyafet sorusu gitmez', async () => {
  await openAsk();
  for (const q of ["aktarma yapmadan Taksim'e gidebilir miyim", "Taksim'e metroyla gidebilir miyim", "buradan Galata Kulesi'ne gidebilir miyiz"]) { const r = await sayTo(q); assert.equal(r.ai, '', q); assert.ok(r.id, q + ': ' + r.m); }
  for (const q of ["Ayasofya'ya şortla gidebilir miyim", "Topkapı Sarayı'na çocukla gidebilir miyim"]) { const r = await sayTo(q); assert.ok(r.ai, q); assert.equal(r.id, null, q); }
});
test('kedi anlar: cevapta adı geçen yerlere "Götür" düğmesi, sıradan sözcüğe yok', async () => {
  await openAsk();
  const answer = (text) => js(`window.askStream = (b, on) => { _ai.push('x'); on({ t: ${JSON.stringify(text)} }); return Promise.resolve(); }; guide = null; asst.last = 0; asst.msgs.length = 0; RotaCat.ask(null); const i = document.querySelector('#cat-panel input'); i.value = 'acıktım ne yiyebilirim'; document.querySelector('#cat-panel form').requestSubmit();
    for (let n = 0; n < 60 && !asst.msgs.some((m) => m.role === 'assistant'); n++) await new Promise((k) => setTimeout(k, 50)); await new Promise((k) => setTimeout(k, 200)); return [...document.querySelectorAll('#cat-panel button')].map((b) => b.textContent.trim())`).then((c) => c.map(bare).filter((x) => x.startsWith('Götür')));
  assert.deepEqual(await answer("Güzel bir balık ekmek için Eminönü'ne gidebiliriz ya da Karaköy'de sıcak bir mısırcı bulabiliriz."), ['Götür: Eminönü', 'Götür: Karaköy']);
  assert.deepEqual(await answer('Bence Galata Kulesi çok güzel. Galata Kulesi akşam daha sakin olur.'), ['Götür: Galata Kulesi']);
  assert.equal((await answer("Sırayla Beşiktaş'a, Karaköy'e, Eminönü'ne ve Balat'a uğrayabiliriz.")).length, 3);
  assert.deepEqual(await answer('Kumkapı ve Beşiktaş çarşısı güzeldir.').then((c) => c.length), 2);
  for (const x of ['Emek verilmiş bir çorba iyi gider. Yeni bir tat dene, Doğu mutfağı da güzeldir.', 'Bebek arabasıyla rahat gezersin. Merkez kalabalık olabilir.', 'Sıcak bir çorba içini ısıtır.']) assert.deepEqual(await answer(x), [], x);
});
test('kedi anlar: sohbet açıkken kendi lafını araya sokmaz, kapanınca söyler', async () => {
  await openAsk(); const at = '{ lat: 41.0086, lng: 28.9780, acc: 20 }';
  const r = await js(`const g = RotaCat._.game, panel = document.getElementById('cat-panel'); g.state.spots = {}; g.state.crowds = {}; RotaCat.ask(null); await new Promise((k) => setTimeout(k, 500)); const before = panel.innerText;
    g.spot(${at}); g.askReview(place('ayasofya')); g.route([{ lat: 41.0086, lng: 28.9780 }, { lat: 41.0350, lng: 28.9830 }]); await new Promise((k) => setTimeout(k, 3200)); const after = panel.innerText;
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((k) => setTimeout(k, 200)); const bubble = document.getElementById('cat-bubble'), quiet = bubble.hidden ? '' : bubble.innerText;
    g.spot(${at}); await new Promise((k) => setTimeout(k, 600)); return { before, after, closed: panel.hidden, quiet, said: bubble.hidden ? '' : bubble.innerText }`);
  assert.equal(r.after, r.before); assert.equal(r.closed, true); assert.notEqual(r.said, r.quiet); assert.ok(r.said.trim().length > 5, 'uyarı hiç söylenmedi');
});
test('kedi kısa konuşur: yol cevabı bir kez ve kısa anlatılır, adımlar düğmeyle açılıp kapanır', async () => {
  await openAsk(); const log = () => js(`const l = document.querySelector('#cat-panel .cp-log'); return { n: l.innerText.length, steps: l.querySelectorAll('li').length, lists: l.querySelectorAll('ol').length }`);
  const tap = () => js(`[...document.querySelectorAll('#cat-panel button')].find((b) => b.textContent === 'Adım adım').click()`);
  for (const q of ["Kadıköy'e en kolay yol hangisi", "Beşiktaş'a en kolay yol hangisi", "Ayasofya'ya yürüyerek götür", "Kadıköy'e vapurla götür"]) {
    const r = await sayTo(q), l = await log(); assert.ok(r.id, q + ': ' + r.m); assert.ok(l.n < 260, q + ' ' + l.n + ': ' + r.m); assert.equal(l.steps, 0, q);
    assert.match(r.m, /\d+ dakika/, q); assert.ok(!r.c.some((x) => x.includes('Mama')), q);
  }
  assert.equal(await js('return guide.way.mode'), 'ferry', 'vapurla');
  await tap(); let l = await log(); assert.equal(l.lists, 1); assert.ok(await js(`return [...document.querySelectorAll('#cat-panel button')].some((b) => b.textContent === 'Yolculuğu başlat')`), 'adımlar açılınca düğmeler kayboldu'); assert.ok(l.steps > 1); await tap(); l = await log(); assert.equal(l.lists, 0);
});
test('kedi kısa konuşur: mikrofon izni yoksa bir kez söyler, sohbet ekranın yarısını geçmez', async () => {
  await openAsk();
  const r = await js(`let starts = 0; window.SpeechRec = function () { this.start = () => { starts++; setTimeout(() => { if (this.onerror) this.onerror({ error: 'not-allowed' }); if (this.onend) this.onend(); }, 10); }; this.stop = this.abort = () => {}; };
    window.askStream = (b, on) => { on({ t: "Güzel bir balık ekmek için Eminönü'ne gidebiliriz ya da Karaköy'de sıcak bir mısırcı bulabiliriz. İstersen hemen yanına nefis bir kebap da ekleyebiliriz." }); return Promise.resolve(); };
    RotaCat.ask(null); const p = document.getElementById('cat-panel'), i = p.querySelector('input'); await new Promise((k) => setTimeout(k, 200));
    for (const q of ['acıktım', 'başka ne var', 'peki akşam']) { asst.last = 0; const n = asst.msgs.length; i.value = q; p.querySelector('form').requestSubmit(); for (let k = 0; k < 60 && asst.msgs.length < n + 2; k++) await new Promise((z) => setTimeout(z, 50)); await new Promise((z) => setTimeout(z, 250)); }
    const text = p.innerText, before = starts; p.querySelector('.cp-mic').click(); await new Promise((k) => setTimeout(k, 100)); const again = starts - before;
    p.querySelector('.cp-x:not(.cp-share)').click(); await new Promise((k) => setTimeout(k, 100)); const shut = starts; RotaCat.ask(null); await new Promise((k) => setTimeout(k, 200));
    return { denied: text.split('Mikrofon izni yok').length - 1, unheard: text.includes('Duyamadım'), again, reopened: starts - shut, twice: p.innerText.split('Mikrofon izni yok').length - 1, high: p.offsetHeight / innerHeight };`);
  assert.equal(r.denied, 1); assert.equal(r.unheard, false); assert.equal(r.again, 1, 'Konuş düğmesi yeniden denemeli'); assert.equal(r.reopened, 1, 'kedi yeniden açılınca mikrofon denenmeli'); assert.equal(r.twice, 1); assert.ok(r.high <= 0.56, 'yükseklik ' + r.high);
});
test('kedi anlar: aynı istekler öteki dillerde', async () => {
  const Q = { en: [['I want to go to Taksim', 'go'], ['can I get to Taksim without changing', 'go'], ['can I go to Hagia Sophia in shorts', 'ai'], ['what is the easiest way to Taksim', 'go'], ['how much is a taxi to Taksim', 'taxi'], ['I need a taxi', 'call'], ['I want to go by taxi', 'call'], ['where is the nearest toilet', 'near'], ['I want to go to Hagia Sophia, what should I wear', 'ai']],
    ru: [['я еду на Таксим', 'go'], ['хочу поехать на такси', 'call'], ['мне нужно такси', 'call'], ['где ближайшая аптека', 'near']], de: [['der schnellste Weg nach Taksim', 'go'], ['ich brauche ein Taxi', 'call'], ['wo ist die nächste Toilette', 'near']],
    ar: [['هل يمكنني الذهاب إلى تقسيم', 'go'], ['أين أقرب صيدلية', 'near'], ['أريد تاكسي', 'call']], fr: [['le chemin le plus court pour Taksim', 'go'], ["j'ai besoin d'un taxi", 'call'], ['où sont les toilettes', 'near']], es: [['quiero ir a Taksim', 'go'], ['necesito un taxi', 'call'], ['dónde hay una farmacia', 'near']] };
  for (const [l, list] of Object.entries(Q)) { await openAsk(l); for (const [q, want] of list) {
    const r = await sayTo(q), got = r.ai ? 'ai' : r.id ? (r.mode === 'taxi' && /TL/.test(r.m) ? 'taxi' : 'go') : r.c.some((x) => x.includes('BiTaksi')) ? 'call' : 'near';
    assert.equal(got, want, l + ': ' + q + ' -> ' + r.m + ' | ' + r.c); assert.doesNotMatch(r.m, /undefined|\{/, l + ': ' + r.m); } }
});

// The network is off here, but the page rule (CSP) is checked before it: a blocked address raises the event.
test('ses paketi: sayfanın güvenlik kuralı paketteki her adrese izin verir', async () => {
  const urls = JSON.parse(fs.readFileSync(path.join(ROOT, 'voice/pack.json'), 'utf8')).files.map((f) => f[0]).filter((u) => /^https:/.test(u));
  assert.ok(urls.length);
  await open(BASE + '?csp');
  assert.deepEqual(await js(`const v = []; document.addEventListener('securitypolicyviolation', (e) => v.push(e.blockedURI)); for (const u of ${JSON.stringify([...urls, 'https://example.com/x'])}) await fetch(u).catch(() => {}); await new Promise((r) => setTimeout(r, 200)); return v`), ['https://example.com/x']);
});

// ---------- Privacy: what the app sends, and when ----------
// The microphone is a stand-in: _mic counts how often it was switched on, _mic.say(words) is what it hears.
const micOn = () => js(`window._mic = { n: 0, now: null }; window.SpeechRec = function () { this.start = () => { _mic.n++; _mic.now = this; }; this.stop = this.abort = () => { if (_mic.now === this) _mic.now = null; }; };
  _mic.say = (w) => { const r = [{ transcript: w }]; r.isFinal = true; _mic.now.onresult({ resultIndex: 0, results: [r] }); };`);
test('GİZLİ: mikrofon yalnızca dokununca açılır', async () => {
  await openAsk(); await micOn();
  const r = await js(`const wait = (n) => new Promise((k) => setTimeout(k, n)), g = RotaCat._.game, p = document.getElementById('cat-panel'), type = async (q) => { const n = asst.msgs.length; asst.last = 0; const i = p.querySelector('input'); i.value = q; i.dispatchEvent(new Event('input')); p.querySelector('form').requestSubmit(); for (let k = 0; k < 60 && asst.msgs.length < n + 2; k++) await wait(50); await wait(300); };
    window.askStream = (b, on) => { on({ t: 'Bugün hava serin.' }); return Promise.resolve(); };
    g.basket(); await wait(300); const basket = _mic.n; p.querySelector('.cp-x:not(.cp-share)').click(); _mic.n = 0;
    await g.askReview(place('ayasofya')); await wait(300); const review = _mic.n; p.querySelector('.cp-x:not(.cp-share)').click(); _mic.n = 0;
    RotaCat.ask(null); await wait(200); const tap = _mic.n; _mic.n = 0;
    await type('akşam ne yapsak'); const typed = _mic.n; _mic.n = 0;
    p.querySelector('.cp-mic').click(); await wait(100); const button = _mic.n; asst.last = 0; _mic.say('yarın ne yapsak'); await wait(3600); const talk = _mic.n; _mic.n = 0;
    p.querySelector('.cp-mic').click(); await wait(50); await type('peki sonra'); const off = _mic.n;
    return { basket, review, tap, typed, button, talk, off };`);
  assert.deepEqual(r, { basket: 0, review: 0, tap: 1, typed: 0, button: 1, talk: 2, off: 0 });
});
test('GİZLİ: ilk açılışta önce bilgi verilir, mikrofon sonra; panelde yapay zekâ satırı hep durur', async () => {
  for (const l of ['tr', 'en', 'ru', 'de', 'ar', 'fr', 'es']) {
    await openAsk(l); await js('localStorage.removeItem("rota-cat-ok")'); await micOn();
    const r = await js(`RotaCat.ask(null); await new Promise((k) => setTimeout(k, 200)); const p = document.getElementById('cat-panel'), first = p.querySelector('.cp-log').innerText, n = _mic.n; p.querySelector('.cp-mic').click(); await new Promise((k) => setTimeout(k, 100)); const after = _mic.n; p.querySelector('.cp-x:not(.cp-share)').click(); _mic.n = 0; RotaCat.ask(null); await new Promise((k) => setTimeout(k, 200));
      const a = p.querySelector('.cp-ai'), link = a && a.querySelector('a'); return { first, n, after, again: _mic.n, second: p.querySelector('.cp-log').innerText, line: a ? a.innerText : '', seen: !!a && a.offsetHeight > 0, href: link ? link.getAttribute('href') : '' };`);
    assert.equal(r.n, 0, l + ': bilgi verilmeden mikrofon açıldı'); assert.ok(r.first.length > 120 && /112/.test(r.first), l + ': ' + r.first); assert.equal(r.after, 1); assert.equal(r.again, 1); assert.equal(r.second.trim(), '', l);
    assert.ok(r.seen && r.line.length > 8, l + ': ' + r.line); assert.match(r.href, /^gizlilik\.html/);
  }
});
test('GİZLİ: cihaz numarası yalnızca erişim koduyla gider, kodsuz telefonda hiç tutulmaz', async () => {
  await openAsk(); await js('localStorage.setItem("rota-device", "eski-numara")'); await open(BASE + '?lang=tr&dev1'); await until('window.RotaCat && document.readyState === "complete"');
  const sent = `const got = []; const f = window.fetch; window.fetch = (u, o) => { if (String(u).startsWith(ASSIST_URL)) { got.push([String(u).slice(ASSIST_URL.length), new Headers(o && o.headers).get('X-Device')]); return Promise.reject(new Error('x')); } return f(u, o); }; asst.last = 0;`;
  let r = await js(sent + `const kept = localStorage.getItem('rota-device'); await askServer('/chat', {}).catch(() => {}); await askServer('/translate', {}).catch(() => {}); await askStream({}, () => {}).catch(() => {}); await serverPost('/reviews', {}).catch(() => {}); window.fetch = f; return { kept, got, after: localStorage.getItem('rota-device') };`);
  assert.equal(r.kept, null, 'eski numara silinmedi'); assert.equal(r.after, null); assert.ok(r.got.length >= 4); assert.deepEqual(r.got.filter((x) => x[1] !== null), []);
  r = await js(sent + `localStorage.setItem('rota-lic', JSON.stringify({ code: 'KOD', exp: Date.now() + 864e5 })); await askServer('/chat', {}).catch(() => {}); await serverPost('/hit', { e: ['open'] }).catch(() => {}); const id = localStorage.getItem('rota-device'); localStorage.removeItem('rota-lic'); localStorage.removeItem('rota-device'); window.fetch = f; return { got, id };`);
  assert.ok(r.id && r.got[0][1] === r.id, 'erişim kodu varken numara gitmeli'); assert.deepEqual(r.got.filter((x) => x[0] === '/hit').map((x) => x[1]), [null], 'sayaç kimseyi tanımaz');
});
// The live server takes http://localhost:8080 too, so every look at the app on its maker's computer added a visitor.
test('SAYAÇ: localhost adresinde açılan uygulama ziyaretçi sayılmaz', async () => {
  for (const [at, sent] of [[BASE, ['open']], [HOME, []]]) {
    await open(at + '?lang=tr'); await until('!useSending');
    const r = await js(`const got = [], f = window.fetch; window.fetch = (u, o) => { if (String(u) === ASSIST_URL + '/hit') got.push(...JSON.parse(o.body).e); return Promise.reject(new Error('x')); };
      localStorage.removeItem('rota-hits'); countUse('open'); window.fetch = f; return { got, wait: readUse().wait };`);
    assert.deepEqual(r, { got: sent, wait: ['open'] }, at + ' ' + JSON.stringify(r));
  }
});
test('GİZLİ: paylaşılan konum 100 metreye yuvarlanır, uzaklıklar da yuvarlanmış yerden hesaplanır', async () => {
  await openAsk();
  const r = await js(`asst.share.loc = true; const at = (lat, lng) => { myPos = { lat, lng, acc: 5 }; return JSON.stringify(asstContext()); }; const a = at(41.00812, 28.97843), b = at(41.00848, 28.97751); asst.share.loc = false; return { a, b, none: 'near' in asstContext() };`);
  assert.equal(r.a, r.b, 'aynı 100 metrede iki ayrı nokta ayırt ediliyor'); assert.equal(r.none, false);
});
test('GİZLİ: "buradayım" ile kaydedilen otel, otel değişince de sunucuya gitmez', async () => {
  await openAsk();
  const r = await js(`const old = prefs.hotel; prefs.hotel = { name: 'Buradayım', lat: 41.02111, lng: 28.97222 }; const p = place(hotelId()); const saved = isPublic(p); prefs.hotel = {}; const later = isPublic(p); prefs.hotel = old; return { saved, later, other: isPublic(place('ayasofya')) };`);
  assert.deepEqual(r, { saved: false, later: false, other: true });
});
test('GİZLİ: ilk soruda cevabı kimin yazacağı sorulur; seçilene kadar hiçbir şey gitmez', async () => {
  for (const l of ['tr', 'ar']) {
    await openAsk(l); await js('localStorage.removeItem("rota-ai")');
    const ask = (q) => js(`window._sent = window._sent || []; window.askStream = (b, on) => { _sent.push(b); on({ t: 'Tamam.' }); return Promise.resolve(); }; asst.last = 0; RotaCat.ask(null); const p = document.getElementById('cat-panel'); p.querySelector('input').value = ${JSON.stringify(q)}; p.querySelector('form').requestSubmit(); await new Promise((k) => setTimeout(k, 500)); const d = document.querySelector('dialog[open]'); return { n: _sent.length, dlg: !!d, text: d ? d.innerText : '', btn: d ? [...d.querySelectorAll('button')].map((b) => [b.textContent, b.offsetWidth, b.offsetHeight, b.className]) : [], input: p.querySelector('input').value };`);
    let r = await ask('Ayasofya 12 yaşında çocuk için uygun mu acaba');
    assert.equal(r.n, 0, 'seçimden önce gönderildi'); assert.equal(r.dlg, true); assert.equal(r.btn.length, 2); assert.match(r.text, /Google/); assert.match(r.text, /Cloudflare/); assert.match(r.text, /18/);
    assert.deepEqual(r.btn[0].slice(1), r.btn[1].slice(1), 'iki seçenek eşit görünmüyor: ' + JSON.stringify(r.btn));
    // Closed without a choice: nothing is sent and the words are not lost.
    r = await js(`document.querySelector('dialog[open]').dispatchEvent(new Event('cancel', { cancelable: true })); const d = document.querySelector('dialog[open]'); if (d) d.close(); await new Promise((k) => setTimeout(k, 300)); return { n: _sent.length, input: document.querySelector('#cat-panel input').value, kept: localStorage.getItem('rota-ai') }`);
    assert.equal(r.n, 0); assert.match(r.input, /Ayasofya/); assert.equal(r.kept, null);
    await ask('Ayasofya 12 yaşında çocuk için uygun mu acaba');
    r = await js(`document.querySelectorAll('dialog[open] button')[1].click(); await new Promise((k) => setTimeout(k, 500)); return { b: _sent, kept: localStorage.getItem('rota-ai'), open: !!document.querySelector('dialog[open]') }`);
    assert.equal(r.b.length, 1); assert.equal(r.b[0].ai, 'cf'); assert.equal(r.kept, 'cf'); assert.equal(r.open, false);
    r = await ask('peki akşam ne yapsak acaba'); assert.equal(r.dlg, false, 'bir daha sormamalı'); assert.equal(r.n, 2);
  }
});
test('GİZLİ: asistan ve çeviri de önce sorar; seçim ekranda yazar ve değişir; yol ve acil durum sormaz', async () => {
  await openAsk(); await js('localStorage.removeItem("rota-ai"); location.hash = "#asistan"; show()'); await until('document.getElementById("asst-form")');
  let r = await js(`window._b = []; window.askServer = (p, b) => { _b.push([p, b]); return Promise.resolve({ reply: 'Olur.', text: 'Merhaba' }); }; asst.last = 0; const i = document.getElementById('asst-q'); i.value = 'Bugün hangi müzeler açık?'; document.getElementById('asst-form').requestSubmit(); await new Promise((k) => setTimeout(k, 200)); const n = _b.length, d = document.querySelector('dialog[open]'); d.querySelectorAll('button')[0].click(); await new Promise((k) => setTimeout(k, 200)); return { n, b: _b, kept: localStorage.getItem('rota-ai'), who: document.querySelector('[data-ai]').textContent, said: document.getElementById('bubbles').innerText }`);
  assert.equal(r.n, 0); assert.equal(r.kept, 'g'); assert.equal(r.b.length, 1); assert.equal('ai' in r.b[0][1], false); assert.match(r.who, /Google/); assert.match(r.said, /Olur/);
  r = await js(`document.querySelector('[data-ai]').click(); await new Promise((k) => setTimeout(k, 100)); document.querySelectorAll('dialog[open] button')[1].click(); await new Promise((k) => setTimeout(k, 100)); const who = document.querySelector('[data-ai]').textContent; asst.last = 0; _b.length = 0; asstTranslate('hello'); await new Promise((k) => setTimeout(k, 200)); return { who, b: _b }`);
  assert.match(r.who, /Cloudflare/); assert.equal(r.b[0][0], '/translate'); assert.equal(r.b[0][1].ai, 'cf');
  assert.equal(await js('localStorage.removeItem("rota-ai"); aiKept = ""; return aiWho()'), '');   // the app keeps the choice in memory too: with it left there, nothing could ask
  for (const q of ["Kadıköy'e götür", 'İmdat']) { await sayTo(q); assert.equal(await js('return !!document.querySelector("dialog[open]")'), false, q); }
});
// ---------- Emergency ----------
const SOS = {
  tr: ['İmdat', 'İmdat, yardım edin', 'Polis çağır', 'Soyuldum', 'Cüzdanım çalındı', 'Nefes alamıyorum', 'Arkadaşım bayıldı', 'Yangın var', 'Boğuluyor', 'Tacize uğradım', 'Biri beni takip ediyor', 'Ölmek istiyorum', 'Acil', 'Ambulans', 'Araba çarptı', 'Kanaması var', 'Deprem oldu', 'Çocuğum kayboldu', 'Kedi ısırdı', 'Otelimde kaza oldu ambulans lazım', "112'yi ara", 'yardım et'],
  en: ['Help! Somebody help me!', 'Help', 'I was robbed', 'My passport was stolen', 'I cannot breathe', 'I can’t breathe', 'She is not breathing', 'There is a fire', 'He is drowning', 'I was sexually assaulted', 'Someone is following me', 'I want to kill myself', 'My child is lost', 'I need a doctor', 'chest pain', 'I am bleeding', 'I was bitten by a dog', 'emergency', 'I need an ambulance', 'car accident', 'call an ambulance to my hotel'],
  de: ['Hilfe!', 'Hilfe', 'Ich wurde ausgeraubt', 'Ich bekomme keine Luft', 'Es brennt', 'Notfall', 'Herzinfarkt', 'Unfall', 'Ich brauche einen Arzt'],
  fr: ['Au secours', 'À l’aide', 'On m’a volé', 'Je ne peux pas respirer', 'Au feu', 'Crise cardiaque', 'Accident', 'urgence'],
  es: ['Socorro', 'Ayuda', 'Me han robado', 'No puedo respirar', 'Fuego', 'Infarto', 'Accidente', 'emergencia'],
  ru: ['Помогите', 'Спасите', 'Меня ограбили', 'Не могу дышать', 'Пожар', 'Инфаркт', 'Авария', 'скорая'],
  ar: ['النجدة', 'ساعدوني', 'سرقوني', 'لا أستطيع التنفس', 'حريق', 'نوبة قلبية', 'حادث', 'إسعاف'],
};
const CALM = ['Bu şehre bayıldım', 'Kazancı Yokuşu nerede', 'Kazakhstan restaurant', "Yangın Kulesi'ne götür", '112 numaralı otobüs nereden kalkar', 'bus 112', 'acılı adana nerede yenir', 'help me find a quiet café', 'I love this place', 'en yakın polis merkezi nerede', 'where is the nearest police station', 'I need a police station', 'fire tower', 'can you help me choose a museum',
  'помогите найти кафе у моря', 'где пожарная башня', 'wo ist der nächste Taxistand', 'au feu rouge je tourne à droite', 'estoy buscando ayuda para elegir un museo', 'أريد الذهاب إلى تقسيم', 'هل يمكننا المحادثة', 'Deprem riski yüksek mi İstanbul için', 'telefonum çaldı', 'kapı kaçta açılır', 'plane accidentally late'];
test('ACİL: yedi dilde acil sözler tanınır, benzer sözler tanınmaz', async () => {
  await openAsk();
  const hit = (list) => js(`return ${JSON.stringify(list)}.filter((x) => RotaCat._.sos(x))`);
  for (const [l, list] of Object.entries(SOS)) { const got = await hit(list); assert.deepEqual(list.filter((x) => !got.includes(x)), [], l + ': kaçırılan'); }
  assert.deepEqual(await hit(CALM), [], 'boş yere acil sayılan');
});
test('ACİL: otelden önce sorulur; "acil değil" denince asıl soru cevaplanır', async () => {
  await openAsk(); const has = (r, w) => r.c.some((x) => x.includes(w));
  let r = await js(`guide = null; asst.last = 0; RotaCat.ask(null); const i = document.querySelector('#cat-panel input'); i.value = 'Otelime ambulans çağırın kaza oldu'; document.querySelector('#cat-panel form').requestSubmit(); await new Promise((k) => setTimeout(k, 200)); return { c: [...document.querySelectorAll('#cat-panel button')].map((b) => b.textContent.trim()), go: !!guide, ai: _ai.length }`);
  assert.ok(has(r, '112'), String(r.c)); assert.equal(r.go, false); assert.equal(r.ai, 0);
  r = await js(`_ai.length = 0; asst.last = 0; const p = document.querySelector('#cat-panel'); p.querySelector('input').value = 'annem bu manzaraya bayıldı başka nereye gidelim'; p.querySelector('form').requestSubmit(); await new Promise((k) => setTimeout(k, 150)); const asked = [...p.querySelectorAll('button')].some((b) => b.textContent.includes('112')); [...p.querySelectorAll('button')].find((b) => b.textContent === t('catSosNo')).click(); await new Promise((k) => setTimeout(k, 400)); return { asked, ai: _ai }`);
  assert.equal(r.asked, true); assert.match(r.ai[0] || '', /annem bu manzaraya/);
});
// ---------- What the cat understands: hotel, from A to B, islands, articles ----------
test('ANLAR: "otelime" kayıtlı otele gider; otelden, otelin yanında ve başka otel gitmez', async () => {
  await openAsk(); await js(`setHotel({ name: 'Test Otel', lat: 41.0370, lng: 28.9850 })`);
  const home = await js('return hotelId()');
  for (const [l, qs] of Object.entries({ tr: ['otelime götür'], en: ['take me to my hotel', 'back to the hotel'], ru: ['отвези в мой отель'], de: ['bring mich zum Hotel'], fr: ['emmène-moi à mon hôtel'], es: ['llévame a mi hotel'], ar: ['خذني إلى فندقي'] })) for (const q of qs) { const r = await sayTo(q); assert.equal(r.id, home, l + ': ' + q + ' -> ' + r.m); }
  for (const [q, not] of [['otelimden Ayasofya\'ya nasıl giderim', 'ayasofya'], ['take me from my hotel to Hagia Sophia', 'ayasofya'], ['pharmacy near my hotel', ''], ['wie komme ich zum Hotel Pera Palace', ''], ['how much is my hotel tax', '']]) { const r = await sayTo(q); assert.notEqual(r.id, home, q); if (not) assert.ok(r.id === not || await js(`return dirId === '${not}'`), q + ' -> ' + r.id + ' ' + r.m); }
});
test('ANLAR: "A\'dan B\'ye" denince hedef B, başlangıç A olur', async () => {
  const Q = { tr: [["Taksim'den Kadıköy'e nasıl giderim"], ['İstanbul Havalimanı\'ndan Taksim\'e nasıl giderim', 'ist-havalimani']], en: [['how do I get from Istanbul Airport to Taksim', 'ist-havalimani'], ['directions to Hagia Sophia from Galata Tower', 'galata']], ru: [['как доехать из аэропорта Стамбула до Таксима', 'ist-havalimani']], de: [['Wie komme ich vom Flughafen Istanbul nach Taksim', 'ist-havalimani']],
    fr: [['comment aller de la tour de Galata à Sainte-Sophie', 'galata']], es: [['cómo ir desde la Torre de Gálata a Santa Sofía', 'galata']], ar: [['كيف أصل من مطار إسطنبول إلى تقسيم', 'ist-havalimani']] };
  for (const [l, list] of Object.entries(Q)) { await openAsk(l); for (const [q, from] of list) {
    await js('dirId = null; dirFrom = "me"'); const r = await sayTo(q), d = await js('return { to: dirId, from: dirFrom, n: dirId ? tx(place(dirId).name) : "", f: dirFrom !== "me" && place(dirFrom) ? place(dirFrom).name.tr : "" }');
    assert.ok(d.to, l + ': ' + q + ' -> ' + r.id + ' ' + r.m); assert.notEqual(d.from, 'me', q); if (from) assert.equal(d.from, from, q); else assert.match(d.f, /Taksim/); assert.notEqual(d.to, d.from); } }
});
test('ANLAR: Adalar, İstiklal ve yerlerin öteki dillerdeki adları', async () => {
  const Q = { tr: [["Adalar'a götür", 'buyukada'], ["İstiklal'e götür", 'istiklal']], en: [["take me to the Princes' Islands", 'buyukada'], ['take me to Istiklal Street', 'istiklal']], ru: [['отвези меня к Голубой мечети', 'sultanahmet'], ['как добраться на Принцевы острова', 'buyukada']], de: [['bring mich zu den Prinzeninseln', 'buyukada'], ['bring mich zur Blauen Moschee', 'sultanahmet']],
    ar: [['خذني إلى المسجد الأزرق', 'sultanahmet'], ['خذني إلى جزر الأمراء', 'buyukada'], ['خذني إلى شارع الاستقلال', 'istiklal']], fr: [['emmène-moi aux îles des Princes', 'buyukada']], es: [['llévame a las Islas Príncipe', 'buyukada']] };
  const bad = []; for (const [l, list] of Object.entries(Q)) { await openAsk(l); for (const [q, id] of list) { const r = await sayTo(q); if (r.id !== id) bad.push(`${l}: ${q} -> ${r.id} ${r.m.slice(0, 80)}`); } }
  assert.deepEqual(bad, []);
});
test('ANLAR: "ich fahre" vapur değildir, "بالتاكسي" taksidir, "кратчайший" kısa yoldur', async () => {
  await openAsk();
  assert.deepEqual(await js(`const c = RotaCat._; return [c.mode('ich fahre nach Taksim') || '', c.mode('mit der Fähre nach Kadıköy'), c.mode('خذني بالتاكسي'), c.pref('кратчайший путь')]`), ['', 'ferry', 'taxi', 'short']);
});

// ---------- Small faults of the cat ----------
test('KEDİ: kapatılınca susar, "1.5 km" bölünmez, plana ekleme söz kesilince kaybolmaz', async () => {
  await openTalker('sarman', 'f1', false);
  // The cat purrs before it speaks, and that sound has to load first (0.9 to 2.7 s in all): wait for both sentences, not for a fixed time.
  const r = await js(`const wait = (n) => new Promise((k) => setTimeout(k, n)), said = []; let stops = 0; window.loadVoices = () => {}; VOICES = [{ lang: 'tr-TR', name: 'x', localService: true }]; window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    speechSynthesis.speak = (u) => { said.push(u.text.trim()); if (said.length < 2) setTimeout(() => u.onend(), 5); }; speechSynthesis.cancel = () => { stops++; }; Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: true }, configurable: true });
    RotaCat._.speak('Kadıköy 1.5 km uzakta. Güzel bir yol!'); for (let i = 0; i < 100 && said.length < 2; i++) await wait(50); const parts = said.slice(); const before = stops; RotaCat.toggle('on', false); const quiet = stops > before; RotaCat.toggle('on', true);
    plan.stops = []; window.askStream = (b, on) => { on({ act: 'add_to_plan', input: { place_ids: ['galata'] } }); on({ t: 'Galata Kulesi planında. Başka ne ekleyelim?' }); return Promise.resolve(); };
    RotaCat.ask(null); asst.last = 0; const p = document.getElementById('cat-panel'), i = p.querySelector('input'); i.value = 'plana ne ekleyelim acaba'; i.dispatchEvent(new Event('input')); p.querySelector('form').requestSubmit(); await wait(600); p.querySelector('.cp-x:not(.cp-share)').click(); await wait(200);
    return { parts, quiet, plan: plan.stops };`);
  assert.deepEqual(r.parts, ['Kadıköy 1.5 km uzakta.', 'Güzel bir yol!']); assert.equal(r.quiet, true); assert.deepEqual(r.plan, ['galata']);
});
test('KEDİ: okşayıp hemen dokununca mırlama sürüp gitmez; bozuk kayıt yıldızları bozmaz', async () => {
  await openTalker('sarman', 'f2', false);
  const c = await js('const r = document.querySelector("#cat .k-all").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }');
  const mouse = (type, x) => page('Input.dispatchMouseEvent', { type, x, y: c.y, button: 'left', buttons: 1, clickCount: 1 });
  await mouse('mousePressed', c.x); for (const d of [15, -15, 15, -15]) await mouse('mouseMoved', c.x + d); const on = await js('return RotaCat._.state().purr'); await mouse('mouseReleased', c.x);
  await mouse('mousePressed', c.x); await mouse('mouseReleased', c.x); await wait(1200);
  assert.deepEqual([on, await js('return RotaCat._.state().purr')], [true, false]);
  for (const bad of ['null', '[]', '"x"', '{"reviews":null,"spots":5}', '{"reviews":{"galata":3},"coins":"çok"}']) {
    await js(`localStorage.setItem('rota-cat-game', ${JSON.stringify(bad)})`); await open(BASE + '?lang=tr&k=' + encodeURIComponent(bad)); await until('document.querySelector("#cat .k-all")');
    assert.equal(await js(`RotaCat.saveReview('ayasofya', { stars: 4 }); renderMemories(); return RotaCat.review('ayasofya').stars`), 4, bad);
  }
  await js("localStorage.removeItem('rota-cat-game')");
});
// ---------- Review form, morning push, admin page ----------
test('FORM: yorum gönderilemezse yazı ve fotoğraf ekranda kalır, ikinci kez gönderilir', async () => {
  await open(BASE + '?lang=tr&form');
  const r = await js(`const wait = (n) => new Promise((k) => setTimeout(k, n)); navigator.geolocation.getCurrentPosition = (ok, no) => setTimeout(() => no({ code: 1 }), 5); let n = 0; const sent = []; window.serverPost = (p, b) => { if (p !== '/review') return Promise.reject(new Error('x')); sent.push(b.text); return n++ ? Promise.resolve({}) : Promise.reject(new Error('http')); };
    openPlace('galata'); document.getElementById('rate-here').click(); document.querySelector('[data-rstar="4"]').click(); document.getElementById('rate-text').value = 'Manzara çok güzel'; document.getElementById('rate-share').checked = true; const b = document.getElementById('rate-save'); b.click(); const busy = b.disabled; b.click(); await wait(100);
    const kept = document.getElementById('rate-text') && document.getElementById('rate-text').value, again = !b.disabled; b.click(); await wait(100); return { busy, kept, again, sent, gone: !document.getElementById('rate-text') };`);
  assert.deepEqual(r, { busy: true, kept: 'Manzara çok güzel', again: true, sent: ['Manzara çok güzel', 'Manzara çok güzel'], gone: true });
});
// The app saves the morning note by itself, on a busy machine in more than 300 ms: drop the old note, make the change and wait for the new one.
const NOTE = `const note = async (change) => { await caches.delete('rota-push'); change(); let m; for (let i = 0; i < 100 && !m; i++) { await new Promise((k) => setTimeout(k, 50)); m = await (await caches.open('rota-push')).match('push.json'); } return m.json(); };`;
test('BİLDİRİM: sabah 09:00\'dan sonra açılınca yarının notu yarına yazılır', async () => {
  await open(BASE + '?lang=tr&push');
  const day = (iso) => js(`${NOTE} const D = Date.now; Date.now = () => Date.parse('${iso}'); Object.defineProperty(Notification, 'permission', { value: 'granted', configurable: true }); localStorage.setItem('rota-push', '1'); const { day } = await note(pushTexts); Date.now = D; localStorage.removeItem('rota-push'); return day`);
  const d = Math.floor((Date.parse('2026-12-24T00:00:00Z') + 108e5) / 864e5);
  assert.deepEqual([await day('2026-12-24T05:50:00Z'), await day('2026-12-24T06:10:00Z')], [d, d + 1]);   // 08:50 and 09:10 in Istanbul
});
test('YÖNETİCİ: hata doğru yazılır, yayındaki yorum kaldırılır, düğme iki kez göndermez', async () => {
  await page('Page.navigate', { url: BASE + 'yonetim.html' }); await until('document.readyState === "complete" && document.getElementById("rv-shown-load")');
  const r = await js(`const wait = (n) => new Promise((k) => setTimeout(k, n)), asked = [], put = document.getElementById('pw'); put.value = 'x'; window.confirm = () => true; let code = 503;
    window.fetch = async (u, o) => { asked.push([(o && o.method) || 'GET', String(u).replace(/^https:\\/\\/[^/]+/, '')]); await wait(20); return code !== 200 ? new Response(JSON.stringify({ error: 'busy' }), { status: code }) : new Response(JSON.stringify({ reviews: [{ key: 'rv:galata:1', k: 'rv:galata:1', id: 'galata', stars: 2, text: 'kötü <img src=x>', at: '2026-12-20T10:00:00Z' }], items: [], avg: 2, n: 1, ok: true }), { status: 200 }); };
    document.getElementById('load').click(); await wait(150); const e503 = document.body.innerText; code = 429; document.getElementById('load').click(); await wait(150); const e429 = document.body.innerText; code = 200;
    document.getElementById('rv-place').value = 'galata'; document.getElementById('rv-shown-load').click(); await wait(200); const box = document.getElementById('rv-shown'), shown = box.innerText, imgs = box.querySelectorAll('img[src="x"]').length, b = box.querySelector('button'); asked.length = 0; if (b) { b.click(); b.click(); } await wait(200);
    return { e503, e429, shown, imgs, sent: asked, status: document.getElementById('rv-shown-status').textContent };`);
  assert.notEqual(r.e503, r.e429); assert.match(r.e429, /çok (sık|deneme|istek)|bekle/i); assert.match(r.shown, /kötü <img src=x>/); assert.equal(r.imgs, 0);
  assert.equal(r.sent.filter((x) => x[1] === '/reviews/delete').length, 1, JSON.stringify(r.sent)); await open(BASE);
});
// ---------- Service worker and walking steps, run outside the browser ----------
const vm = await import('node:vm');
// sw.js with a stand-in cache; net(url) answers for the network. open(path, mode, client) is what the page gets.
function swBox(net, store = new Map()) {
  const on = {}, abs = (u) => new URL(typeof u === 'string' ? u : u.url, 'https://app.test/aigato/').href;
  const box = (n) => { if (!store.has(n)) store.set(n, new Map()); const m = store.get(n); return { match: async (u, o) => { const a = abs(u), hit = m.get(a) || (o && o.ignoreSearch && [...m].filter(([k]) => k.split('?')[0] === a.split('?')[0]).map((x) => x[1])[0]); return hit ? hit.clone() : undefined; }, put: async (u, r) => { m.set(abs(u), r); },
    add: async (u) => { const r = await net(abs(u)); if (!r.ok) throw new TypeError('bad'); m.set(abs(u), r); }, addAll: async (l) => { for (const u of l) { const r = await net(abs(u)); if (!r.ok) throw new TypeError('bad'); m.set(abs(u), r); } }, delete: async (u) => m.delete(abs(u)), keys: async () => [...m.keys()].map((url) => ({ url })) }; };
  const caches = { open: async (n) => box(n), keys: async () => [...store.keys()], delete: async (n) => store.delete(n), match: async (u, o) => { for (const n of store.keys()) { const r = await box(n).match(u, o); if (r) return r; } } };
  const self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim: async () => {} }, location: new URL('https://app.test/aigato/sw.js'), registration: { scope: 'https://app.test/aigato/' } };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), { self, caches, fetch: (r) => net(abs(r)), URL, Response, Headers, Request: function (u) { this.url = abs(u); }, setTimeout, clearTimeout, console });
  const run = async (type, extra) => { const jobs = []; let answer; on[type]({ waitUntil: (p) => jobs.push(p), respondWith: (p) => { answer = p; }, ...extra }); const r = answer && await answer; return { r, jobs }; };
  return { box, store, open: async (p, mode = 'cors', id = 'c1') => { const { r } = await run('fetch', { clientId: mode === 'navigate' ? '' : id, resultingClientId: mode === 'navigate' ? id : '', request: { url: abs(p), method: 'GET', mode, headers: new Headers() } }); return r && { status: r.status, to: r.headers.get('location'), text: await r.text() }; }, start: async () => { const { jobs } = await run('fetch', { clientId: 'c0', request: { url: abs('icons/icon-192.png'), method: 'GET', mode: 'cors', headers: new Headers() } }); await Promise.all(jobs); } };
}
const CACHE_NOW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/CACHE = '([^']+)'/)[1];
test('SW: sunucu hata verince kayıtlı kopya açılır; kopya yoksa hata olduğu gibi gelir', async () => {
  const s = swBox(async () => new Response('hata', { status: 503 })), c = s.box(CACHE_NOW); await c.put('./', new Response('kayıtlı sayfa')); await c.put('data/istanbul.json', new Response('kayıtlı veri')); await c.put('heavy-done', new Response('1'));
  assert.equal((await s.open('./', 'navigate')).text, 'kayıtlı sayfa'); assert.equal((await s.open('data/istanbul.json')).text, 'kayıtlı veri'); assert.equal((await s.open('data/yok.json')).status, 503);
});
test('SW: internetsiz yer ve tanıtım adresi uygulamaya götürür, kod dosyaları tek tek değişmez', async () => {
  let net = false; const s = swBox(async (u) => { if (!net) throw new TypeError('offline'); return new Response('yeni ' + u.split('/').pop()); }), c = s.box(CACHE_NOW); await c.put('./', new Response('sayfa')); await c.put('app.js', new Response('eski kod')); await c.put('data/info.json', new Response('eski veri')); await c.put('heavy-done', new Response('1'));
  const r = await s.open('yer/ayasofya/', 'navigate', 'p3'); assert.equal(r.status, 302); assert.equal(r.to, 'https://app.test/aigato/'); assert.equal((await s.open('./?yer=galata', 'navigate', 'p4')).text, 'sayfa');
  net = true; await s.open('./', 'navigate', 'p5'); assert.equal((await s.open('app.js', 'cors', 'p5')).text, 'yeni app.js'); await s.open('data/info.json', 'cors', 'p5'); await wait(50);
  assert.equal(await (await c.match('app.js')).text(), 'eski kod', 'tek dosya değişti, sürümler karıştı'); assert.equal(await (await c.match('data/info.json')).text(), 'yeni info.json');
});
test('SW: eski sayfa açılınca kodu da eski kopyadan gelir, iki sürüm karışmaz', async () => {
  let slow = true; const s = swBox(async (u) => { if (slow && u.endsWith('/')) await wait(3600); return new Response('yeni ' + u.split('/').pop()); }), c = s.box(CACHE_NOW); await c.put('./', new Response('eski sayfa')); await c.put('app.js', new Response('eski kod')); await c.put('heavy-done', new Response('1'));
  assert.equal((await s.open('./', 'navigate', 'p1')).text, 'eski sayfa'); assert.equal((await s.open('app.js', 'cors', 'p1')).text, 'eski kod');
  slow = false; assert.match((await s.open('./', 'navigate', 'p2')).text, /^yeni/); assert.equal((await s.open('app.js', 'cors', 'p2')).text, 'yeni app.js');
});
test('SW: bir büyük dosya inemezse sonraki açılışta yalnızca o dosya istenir', async () => {
  const asked = []; let bad = true; const s = swBox(async (u) => { asked.push(u); return bad && u.endsWith('data/transit.json') ? new Response('', { status: 500 }) : new Response('x'); });
  await s.start(); assert.ok(asked.length > 20); asked.length = 0; bad = false; const again = swBox(async (u) => { asked.push(u); return new Response('x'); }, s.store); await again.start(); await again.start();
  assert.deepEqual(asked.filter((u) => !u.endsWith('icon-192.png')), ['https://app.test/aigato/data/transit.json']);
});
test('YÜRÜYÜŞ: adsız sokağa dönüş de söylenir, düz giden adsız yol adım açmaz', async () => {
  const W = (await import('node:module')).createRequire(import.meta.url)(path.join(ROOT, 'walk.js'));
  const go = (pts, names) => { const g = { x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), adj: pts.map(() => [1, 2, 3]) }; return W._describe(g, { start: 0, path: names.map((n, i) => [i + 1, [i + 1, Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), { name: n, stairs: false }]]) }, pts[0], pts[pts.length - 1], 1, 0, 0, {}).steps.map((s) => [s.name, s.turn]); };
  assert.deepEqual(go([[0, 0], [200, 0], [200, 200]], ['Ana Cadde', '']), [['Ana Cadde', ''], ['', 'right']]);
  assert.deepEqual(go([[0, 0], [200, 0], [400, 0]], ['Ana Cadde', '']), [['Ana Cadde', '']]);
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
// The page is plain HTML with no code of its own, so this checks it against the app: button names, map size, offline list.
test('SSS sayfası: Ayarlar\'dan açılır, düğme adları uygulamayla aynı', async () => {
  await open(BASE + '?lang=tr#ayarlar');
  const link = 'document.getElementById("faq-link")';
  assert.deepEqual(await js(`return [${link}.textContent, ${link}.getAttribute('href')]`), ['Sık sorulan sorular', 'sss.html']);
  assert.ok((await js('return (await fetch("sw.js")).text()')).includes("'sss.html',"), 'internetsiz listede yok');
  const names = {};
  for (const l of ['tr', 'en']) names[l] = await js(`return ['reportPlace', 'reportH', 'reportSend', 'reportWant', 'wBus', 'checkedOn'].map((k) => UI[k].${l}.replace(':', '')).concat(MAP_MB + ' MB')`);
  await js('setLang("de")'); await until(`${link}.textContent === 'Häufige Fragen (Englisch)'`);
  assert.equal(await js(`return ${link}.getAttribute('href')`), 'sss.html#en');
  await js('setLang("tr")');
  await openStatic(BASE + 'sss.html');
  for (const l of ['tr', 'en']) {
    const s = await js(`const e = document.getElementById('${l}'); return { q: e.querySelectorAll('h2').length, text: e.textContent, privacy: !!e.querySelector('a[href^="gizlilik.html"]') }`);
    assert.equal(s.q, 12, l); assert.ok(s.privacy, l + ': gizlilik bağlantısı yok');
    for (const n of names[l]) assert.ok(s.text.includes(n), l + ': ' + n);
  }
});
test('gizlilik sayfası: 7 dilde aynı bölümler, uygulamadaki adlarla; seçilen dil tek başına', async () => {
  await open(BASE);
  const langs = ['tr', 'en', 'ru', 'de', 'ar', 'fr', 'es'], names = {}, answer = { tr: 'cevap', en: 'answer', ru: 'ответ', de: 'antwort', ar: 'الرد', fr: 'réponse', es: 'respuesta' };
  for (const l of langs) { await js(`setLang("${l}")`); await until(`document.documentElement.lang === "${l}" && document.getElementById("t-report-h").textContent === t("reportH")`); names[l] = await js('return ["reportH", "reportKvkk", "asstTitle", "tabAyarlar", "catMic"].map((k) => t(k))'); }
  await js('setLang("tr")');
  await openStatic(BASE + 'gizlilik.html');
  for (const l of langs) {
    const s = await js(`const e = document.getElementById('${l}'); return { h: e.querySelectorAll('h2').length, li: e.querySelectorAll('li').length, text: e.textContent, apply: [...e.querySelectorAll('p')].map((p) => p.textContent).find((x) => x.includes(${JSON.stringify(names[l][1])})) }`);
    assert.equal(s.h, 9, l); assert.equal(s.li, 34, l);
    for (const n of names[l]) assert.ok(s.text.toLowerCase().includes(n.toLowerCase()), l + ': ' + n);
    assert.ok(s.apply.includes('30') && s.apply.toLowerCase().includes(answer[l]), l + ': ' + s.apply);   // how to apply: an answer within 30 days
    for (const n of ['Google', 'Cloudflare', 'GitHub', 'HeiGIT', 'Wikimedia', 'jsDelivr', '112', 'KVKK']) assert.ok(s.text.includes(n), l + ': ' + n);
  }
  await openStatic(BASE + 'gizlilik.html?x#ar');
  assert.deepEqual(await js(`return [...document.querySelectorAll('section')].filter((s) => s.offsetHeight).map((s) => s.id)`), ['ar']);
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

test('YENI ilk ekran: her hazır rota çizimiyle listelenir, dokununca açılır', async () => {
  await js('localStorage.clear(); localStorage.setItem("rota-onb", "1")'); await open(BASE + '?lang=tr#rotalar');
  await until('document.querySelector("#route .rcard svg.sk")');
  const r = await js('return { cards: document.querySelectorAll("#route .rcard").length, drawn: document.querySelectorAll("#route .rcard svg.sk .sk-l").length, routes: DATA.routes.length, chips: document.getElementById("route-chips").hidden, bad: document.querySelector("#route").innerHTML.includes("(!)") }');
  assert.equal(r.cards, r.routes); assert.equal(r.drawn, r.routes, 'çizimi olmayan rota var: node tools/build-sketch.mjs');
  assert.equal(r.chips, true); assert.equal(r.bad, false);
  await js('document.querySelector("#route .rcard[data-r=galata]").click()');
  assert.deepEqual(await js('const h = document.querySelector("#route h2"); return [routeId, h.textContent, document.getElementById("route-chips").hidden, document.activeElement === h]'), ['galata', 'Galata ve Beyoğlu', false, true]);
  await js('document.querySelector("#route-chips .chip").click()');
  assert.equal(await js('return document.querySelectorAll("#route .rcard").length'), r.routes);
  // Lists of short texts (length, district, a warning) are translated too, not left in Turkish.
  for (const l of ['de', 'ar']) {
    await open(BASE + '?lang=' + l + '#rotalar'); await until('document.querySelector("#route .rcard svg.sk")');
    const m = await js('return [...document.querySelectorAll("#route .rcard small")].map((x) => x.textContent).join("|")');
    assert.ok(!/gün|Vapur|kapalı|yürüyüş|önerilir|Ücretsiz|Yokuş|day|Ferry|Closed|walking/.test(m), l + ': ' + m);
  }
});

test('YENI Boğaz turu vapurla çizilir ve hesaplanır, taksiyle değil', async () => {
  const r = await js(`await Promise.all([loadTransit(), loadFerry()]); wayMemo = {};
    const s = DATA.routes.find((x) => x.id === 'vapur').stops.filter((x) => x.place).map((x) => place(x.place)), out = [];
    for (let i = 1; i < s.length; i++) { const w = chosenWay(s[i - 1], s[i]), f = (await wayFeatures(s[i - 1], s[i], w)).filter((x) => x.geometry.type === 'LineString'); out.push([s[i - 1].id, s[i].id, w.mode, w.min, f.length ? f[0].geometry.coordinates.length : 0]); }
    return { out, card: wayOptions(s[0], s[1]).map((o) => o.mode), html: waysHtml(s[0], s[1], 'ferry') };`);
  assert.deepEqual(r.out[0].slice(0, 4), ['bogazturu', 'anadolukavagi', 'ferry', 110]); assert.ok(r.out[0][4] > 10, 'vapur yolu çizilmedi');
  assert.equal(r.out[1][2], 'ferry'); assert.equal(r.out[1][1], 'eminonu');
  assert.notEqual(r.out[2][2], 'taxi');
  assert.equal(await js(`return chosenWay(place('eminonu'), place('kadikoy-iskele')).mode`), 'ferry', 'rota vapur diyor');
});

test('YENI haritadaki yer işaretleri türün simgesini gösterir, uyarı işareti değil', async () => {
  await js('ensureMap()'); await until('map && overlaysReady', 30000);
  const r = await js('return { text: map.getLayoutProperty("places-mark", "text-field") || null, missing: Object.keys(DATA.categories).concat(["pazar", "ok"]).filter((k) => !map.hasImage("p-" + k)), kinds: map.getSource("places")._data ? 1 : 0 }');
  assert.equal(r.text, null); assert.deepEqual(r.missing, []);
});

test('YENI pazarlar güne göre gruplanır, bugünkü en üstte', async () => {
  await js('location.hash = "#pazarlar"; show(); renderMarkets()');
  const r = await js('return { heads: [...document.querySelectorAll("#markets h3.dayh")].map((h) => h.textContent), cards: document.querySelectorAll("#markets [data-market]").length, ids: new Set([...document.querySelectorAll("#markets [data-market]")].map((x) => x.dataset.market)).size, n: DATA.markets.length, today: dayName(istNow().getDay()) }');
  assert.equal(r.cards, r.n); assert.equal(r.ids, r.n);
  assert.ok(r.heads.length > 1 && r.heads.length < 9, r.heads.join('|'));
  if (r.heads[0].includes('Bugün')) assert.ok(r.heads[0].includes(r.today));
});

test('YENI ekran okuyucu ve klavye: adlar dile uyar, odak kaybolmaz, cevaplar okunur', async () => {
  await js('localStorage.clear(); localStorage.setItem("rota-onb", "1")'); await open(BASE + '?lang=en#rotalar'); await until('document.querySelector("#route .rcard svg.sk")');
  const names = await js('return ["help-btn", "locate", "handle", "sheet", "map", "plan-custom", "explore-district"].map((i) => document.getElementById(i).getAttribute("aria-label")).concat(document.querySelector(".tabs").getAttribute("aria-label"), document.title)');
  assert.ok(names.every((n) => n && !/[ığşçöüİĞŞÇÖÜ]|Harita|Bilgi/.test(n)), names.join(' | '));
  // A place: its name gets the focus; Back returns to the row it was opened from; "+" keeps the focus though the list is drawn again.
  const id = await js('document.querySelector("#explore-seg [data-mode=kesfet]").click(); const b = document.querySelector("#explore-list .open"); b.focus(); b.click(); return b.dataset.open');
  assert.deepEqual(await js('const a = document.activeElement; return [a.tagName, !!a.closest("#view-yer")]'), ['H2', true]);
  await js('document.getElementById("place-back").click()');
  assert.equal(await js('return document.activeElement.dataset.open'), id);
  await js('const a = document.querySelector("#explore-list .add"); a.focus(); a.click()');
  assert.equal(await js('return document.activeElement.dataset.add'), id);
  // The trip panel counts seconds without taking the button away.
  const trip = await js(`location.hash = '#plan'; show(); trip.on = true; trip.start = Date.now() - 5000; renderTrip(); const b = document.querySelector('[data-trip=stop]'), was = document.querySelector('#trip-panel .stats b').textContent; b.focus();
    trip.start -= 60000; renderTrip(); const now = document.querySelector('#trip-panel .stats b').textContent, same = document.activeElement === b; trip.on = false; renderTrip(); return { was, now, same };`);
  assert.equal(trip.same, true); assert.notEqual(trip.was, trip.now);
  // Answers and short messages go to one region that is always on the page.
  await js('localStorage.setItem("rota-ai", "cf"); asstState = () => "ready"; askServer = () => Promise.resolve({ reply: "Hello from the test" }); asst.last = 0; asstSend("hi")');
  await until('document.getElementById("sr-say").textContent === "Hello from the test"', 3000);
  await js('toast("Short message")'); await until('document.getElementById("sr-say").textContent === "Short message"', 3000);
  // The photo field can be reached with the keyboard, unverified fees say so in words.
  const p = await js(`openPlace('topkapi'); document.getElementById('rate-here').click(); const f = document.getElementById('rate-file'), x = DATA.places.find((y) => (y.fees || []).some((z) => !z.verified && !tx(z).includes(t('toVerify'))));
    return { file: getComputedStyle(f).display !== 'none' && f.offsetParent !== null, label: document.getElementById('rate-text').getAttribute('aria-label'), fee: x ? factsHtml(x).includes(t('toVerify')) : true };`);
  assert.deepEqual(p, { file: true, label: p.label, fee: true }); assert.ok(p.label);
  // The tour is a dialog and the page behind it cannot be reached.
  const o = await js('onbOpen(); const b = document.getElementById("onb"), r = [b.getAttribute("role"), document.getElementById("sheet").inert, document.querySelector(".topbar").inert, document.activeElement.tagName]; onbEnd(); r.push(document.getElementById("sheet").inert); return r');
  assert.deepEqual(o, ['dialog', true, true, 'H2', false]);
});

test('YENI renk karşıtlığı: metin 4,5, çerçeve ve simge 3 katından az değil (10 tema)', async () => {
  const bad = await js(`const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }, mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
    const out = [], need = (n, a, b, min) => { const r = ratio(a, b); if (r < min) out.push(n + ' ' + a + ' / ' + b + ' = ' + r.toFixed(2)); };
    Object.keys(PALETTES).forEach((k) => ['light', 'dark'].forEach((m) => { const c = PALETTES[k][m], n = (PALETTES[k].id || k) + ' ' + m, help = m === 'dark' ? HELP_RED[1] : HELP_RED[0];
      ['bg', 'surface', 'soft'].forEach((b) => { need(n + ' accent/' + b, c.accent, c[b], 3); need(n + ' ink/' + b, c.ink, c[b], 4.5); need(n + ' muted/' + b, c.muted, c[b], 4.5); need(n + ' primary/' + b, c.primary, c[b], 4.5); });
      need(n + ' field', mix(c.muted, c.surface, 0.78), c.surface, 3); need(n + ' field/bg', mix(c.muted, c.surface, 0.78), c.bg, 3); need(n + ' help', help, c.surface, 3); need(n + ' button', c['on-primary'], c.primary, 4.5); }));
    Object.keys(DATA.categories).forEach((k) => need('category ' + k, '#FFFFFF', DATA.categories[k].color, 4.5));
    RAIL.lines.forEach((l) => need('line ' + l.id, textOn(l.color), l.color, 4.5)); Object.keys(LEG_COLORS).forEach((k) => need('leg ' + k, '#FFFFFF', LEG_COLORS[k], 4.5));
    return out;`);
  assert.deepEqual(bad, []);
});

// ---- Directions at odd hours and places. The app's clock is set, the data is the real one.
const clockAt = (iso) => `istNow = () => new Date('${iso}'); wayMemo = {}; transitMemo = {}; plan = { stops: [], start: 'tomorrow', modes: {} }; myPos = null; dirOpen = false;`;
const listFor = `const listFor = (from, to) => { dirFrom = from; dirOpen = false; openDirections(to, from); return [...document.querySelectorAll('#dir-result [data-way]')].map((b) => ({ way: b.dataset.way, on: b.getAttribute('aria-pressed') === 'true', text: b.textContent.replace(/[\u2066-\u2069]/g, '') })); };`;

test('YOL gece: kapalı hat önerilmez, seçilen yol o saatte gerçekten var', async () => {
  await open(BASE + '?lang=tr#rotalar'); await js('await Promise.all([loadRail(), loadTransit(), loadFerry(), loadAir()])');
  const r = await js(`${clockAt('2026-12-23T00:40:00')} ${listFor}
    const P = DATA.places.filter((p) => sight(p) && p.district !== 'Adalar').map((p) => p.id), bad = []; let n = 0;
    for (let i = 0; i < P.length; i += 6) for (let j = (i * 5) % 23; j < P.length; j += 23) { if (i === j) continue; n++; const on = listFor(P[i], P[j]).find((x) => x.on); if (!on || on.text.includes(t('wLate'))) bad.push(P[i] + '>' + P[j] + ' ' + (on ? on.way : 'yok')); }
    return { n, bad };`);
  assert.ok(r.n > 80, 'az çift: ' + r.n); assert.deepEqual(r.bad, []);
  // Going back to the hotel at 01:30: the same rule.
  const h = await js(`${clockAt('2026-12-23T01:30:00')} ${listFor} const p = place('pera-palace-hotel'); prefs.hotel = { id: p.id, name: 'Pera', lat: p.lat, lng: p.lng };
    const out = ['taksim', 'sultanahmet', 'ortakoy', 'kapalicarsi'].filter((x) => place(x)).map((x) => listFor(x, p.id).find((y) => y.on)); delete prefs.hotel; return out.filter((x) => !x || x.text.includes(t('wLate'))).length;`);
  assert.equal(h, 0);
});

test('YOL bugünün tarifesi: "şimdi" yol tarifi yarınki planın gününü değil bugünü kullanır', async () => {
  // A Sunday: line 143 does not run. The plan's start is still "tomorrow" (a Monday).
  const r = await js(`${clockAt('2026-12-20T14:00:00')} ${listFor} const l = listFor('kucukcekmece-golu', 'yerebatan'); return { n: l.length, bus143: l.filter((x) => /(^|\\D)143(\\D|$)/.test(x.text)).length, plan: serviceDay() }`);
  assert.ok(r.n > 2); assert.equal(r.bus143, 0, 'pazar günü çalışmayan 143 önerildi'); assert.equal(r.plan, 'w', 'planın günü değişmemeli');
});

test('YOL ada: adada duran kişiye taksi değil yürüme ve vapur gösterilir', async () => {
  const r = await js(`${clockAt('2026-12-22T13:00:00')} const me = { lat: 40.8738, lng: 29.1262 }; return { on: wayOptions(me, place('yorukali')).map((o) => o.mode), off: wayOptions(me, place('sultanahmet')).map((o) => o.mode), shore: onIsland({ lat: 40.9195, lng: 29.133 }) }`);
  assert.ok(r.on.includes('walk') && !r.on.includes('taxi'), r.on.join()); assert.deepEqual(r.off, ['ferry']); assert.equal(r.shore, false, 'Maltepe kıyısı ada sayıldı');
});

test('YOL köprü: karşı yakaya taksi yolu köprüden veya tünelden hesaplanır', async () => {
  const r = await js(`${clockAt('2026-12-22T13:00:00')} const x = (a, b) => { const o = wayOptions(place(a), place(b)).find((y) => y.mode === 'taxi'); return [o.km, o.price]; }; $('from').value = 'eminonu'; $('to').value = 'kizkulesi'; setDistanceFromSelection(); return { far: x('eminonu', 'kizkulesi'), same: x('sultanahmet', 'taksim'), hav: haversineKm(place('sultanahmet'), place('taksim')), slider: +$('km').value }`);
  assert.ok(r.far[0] >= 9 && r.far[1] >= 500, 'Eminönü - Kız Kulesi: ' + r.far.join(' km, ')); assert.ok(r.slider >= 9, 'taksi hesabı: ' + r.slider + ' km');
  assert.ok(Math.abs(r.same[0] - r.hav * 1.35) < 0.6, 'aynı yakada yol değişmemeli');
});

test('YOL vapur saatleri iskele çiftinin tüm seferlerinden, gece yarısından sonra otobüs dünkü tarifeden', async () => {
  const r = await js(`${clockAt('2026-12-22T13:00:00')} const o = ferryWay(place('eminonu'), place('buyukada')); const l = TRANSIT.lines.find((x) => x.kind === 'b' && x.no === '34BZ' && x.times.w[2] > 1500);
    return { note: wayNote(o).replace(/[\\u2066-\\u2069]/g, ''), first: l ? busTimes({ l, k1: 0, k2: 4, km: 5 }, 30, 'w')[0] : -1 }`);
  assert.match(r.note, /06:50/); assert.match(r.note, /23:00/);
  assert.ok(r.first >= 30 && r.first < 120, '34BZ 00:30 sonrası ilk sefer: ' + r.first);
});

test('YOL minibüs uyarısı yalnız gece, "toplu taşıma" karma yolu da seçer, halka tramvay durakları doğru', async () => {
  const r = await js(`${clockAt('2026-12-22T13:00:00')} const P = DATA.places.filter((p) => sight(p) && p.district !== 'Adalar'), out = { cards: 0, warned: 0 };
    for (let i = 0; i < P.length; i += 4) for (let j = (i * 3) % 13; j < P.length; j += 13) { if (i === j) continue; const o = wayOptions(P[i], P[j]);
      const m = o.find((x) => x.mode === 'mini'); if (m) { out.cards++; if (wayPlan(m, P[i], P[j], 780).rides.some((z) => z.bus && z.bus.l.kind !== 'b' && z.late)) out.warned++; }
      const mx = o.find((x) => x.mode === 'mix'), best = o.filter((x) => /^(rail|bus|mini|ferry|air)$/.test(x.mode)).sort((x, y) => x.min - y.min)[0];
      if (!out.mix && mx && best && o[0].mode !== 'walk' && mx.min < best.min - 5) { plan.stops = [P[i].id, P[j].id]; out.mix = planBy('pt'); plan.stops = []; plan.modes = {}; } }
    const K = DATA.places.filter((p) => p.district === 'Kadıköy');
    for (const x of K) for (const y of K) { if (x === y || out.loop) continue; const o = wayOptions(x, y).find((z) => z.mode === 'rail'), s = o && o.rail.steps.find((z) => z.ride && z.line === 'T3'); if (!s) continue; const N = railLine('T3').stations.length, n = (s.to - s.from + N) % N; if (n > 1) out.loop = [n, wayPlanHtml(o, x, y, 780, 'a', 'b').replace(/[\\u2066-\\u2069]/g, '').includes(t('railStopsN', { n, min: Math.max(1, Math.round(s.min)) }).replace(/[\\u2066-\\u2069]/g, ''))]; }
    return out`);
  assert.ok(r.cards > 5); assert.equal(r.warned, 0, r.warned + '/' + r.cards + ' minibüs öğlen "çalışmayabilir" diyor');
  assert.equal(r.mix, 'mix'); assert.ok(r.loop && r.loop[1], 'halka tramvay: ' + JSON.stringify(r.loop));
});

test('YOL geç gelen konum hatası açık listeyi silmez; U dönüşü söylenir', async () => {
  const r = await js(`${clockAt('2026-12-22T13:00:00')} let fail; const geo = navigator.geolocation.getCurrentPosition; navigator.geolocation.getCurrentPosition = (ok, no) => { fail = no; };
    openDirections('topkapi', 'me'); const s = document.getElementById('dir-from'); s.value = 'taksim'; s.dispatchEvent(new Event('change')); const n = document.querySelectorAll('#dir-result [data-way]').length; fail({ code: 3 }); navigator.geolocation.getCurrentPosition = geo;
    return { n, after: document.querySelectorAll('#dir-result [data-way]').length, turn: carTurn(9), said: !!UI['wt_' + carTurn(9)] && carTurn(9) !== 'straight' }`);
  assert.ok(r.n > 2); assert.equal(r.after, r.n); assert.equal(r.said, true, r.turn);
});

test('YOL puan ve yorum: gezilmedi denen yerin puanı da anılarda görünür', async () => {
  const r = await js(`visits = {}; saveVisits(); openPlace('galata'); document.getElementById('rate-here').click(); document.querySelector('[data-rstar="4"]').click(); document.getElementById('rate-text').value = 'Merdiven çok <b>dik</b>'; document.getElementById('rate-save').click();
    location.hash = '#anilar'; show(); renderMemories(); const v = document.getElementById('view-anilar'); return { name: v.textContent.includes(tx(place('galata').name)), text: v.textContent.includes('Merdiven çok <b>dik</b>'), html: v.innerHTML.includes('<b>dik</b>') }`);
  assert.deepEqual(r, { name: true, text: true, html: false });
});

// ---------- Plan day, morning notice, trip, downloads and forms that must not lose anything ----------
test('PLAN: "yarın" bir tarihtir; gün geçince kaymaz, kapalı uyarısı doğru günde kalır', async () => {
  await open(BASE + '?lang=tr#plan');
  const r = await js(`const at = (iso) => { istNow = () => new Date(iso); }, wall = (d) => d.toLocaleString('sv').slice(0, 16), id = DATA.places.find((p) => (p.closedDays || []).join() === '1' && sight(p)).id;
    const see = () => { renderPlan(); return [wall(planStartDate()), !!schedule().items[0].closed, document.querySelector('[data-start=tomorrow]').getAttribute('aria-pressed'), document.getElementById('plan-custom').value]; };
    at('2026-12-20T18:00:00'); plan = { stops: [], start: 'tomorrow', modes: {} }; myPos = null; togglePlan(id); const out = { sunday: see() };
    at('2026-12-21T08:30:00'); out.monday = see(); at('2026-12-21T14:10:00'); out.begun = see(); at('2026-12-23T10:00:00'); out.over = see();
    plan.start = 'now'; out.now = see(); return out;`);
  assert.deepEqual(r.sunday, ['2026-12-21 09:00', true, 'true', '2026-12-21T09:00']);
  assert.deepEqual(r.monday, ['2026-12-21 09:00', true, 'false', '2026-12-21T09:00'], 'plan bir gün kaydı');
  assert.equal(r.begun[0], '2026-12-21 14:10', 'gün başladıysa kalan yerler şimdiden sayılır');
  assert.deepEqual(r.over, ['2026-12-24 09:00', false, 'true', '2026-12-24T09:00'], 'geçmiş gün için plan gösterilmez');
  assert.equal(r.now[0], '2026-12-23 10:00');
});
test('BİLDİRİM: plan notu planın gününde ve yalnızca gezilmemiş yerlerle gelir', async () => {
  await open(BASE + '?lang=tr&push2');
  const r = await js(`${NOTE} const D = Date.now, iso = '2026-12-24T07:00:00Z'; Date.now = () => Date.parse(iso); istNow = () => new Date('2026-12-24T10:00:00'); Object.defineProperty(Notification, 'permission', { value: 'granted', configurable: true }); localStorage.setItem('rota-push', '1');
    const list = async (start, stops, seen) => { plan = { stops, start, modes: {} }; const v = isVisited; isVisited = (id) => seen.includes(id); const d = await note(pushTexts); isVisited = v; return d.items.map((x, i) => x.once ? [i, x.body] : null).filter(Boolean); };
    const a = await list('2026-12-27T09:00', ['ayasofya', 'galata'], ['ayasofya']), b = await list('2026-12-25T09:00', ['ayasofya'], ['ayasofya']), c = await list('2026-12-25T09:00', ['ayasofya'], []);
    Date.now = D; localStorage.removeItem('rota-push'); return { a, b, c, galata: tx(place('galata').name), aya: tx(place('ayasofya').name) };`);
  assert.equal(r.a.length, 1); assert.equal(r.a[0][0], 2, 'pazarın planı pazar sabahı söylenir'); assert.ok(r.a[0][1].includes(r.galata) && !r.a[0][1].includes(r.aya), r.a[0][1]);
  assert.deepEqual(r.b, []); assert.equal(r.c[0][0], 0);
});
test('GEZİ: yürürken harita bütün plana uzaklaşmaz, kedi götürürken plan çizilmez; ikinci izleme başlamaz', async () => {
  await open(BASE + '?lang=tr#plan'); await until('map && overlaysReady');
  const r = await js(`plan = { stops: ['ayasofya', 'galata'], start: 'now', modes: {} }; let fits = 0, drawn = 0, watches = 0; const f = fitMap, d = drawRoute; fitMap = () => { fits++; }; drawRoute = (...a) => { drawn++; return d(...a); };
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: () => ++watches, clearWatch() {}, getCurrentPosition() {} }, configurable: true });
    localStorage.setItem('rota-trip', JSON.stringify({ start: Date.now() - 6e5, meters: 10, at: Date.now() })); offerResume(); const asked = !document.getElementById('nearby').hidden;
    startTrip(); const hidden = document.getElementById('nearby').hidden; startTrip(); currentTab = 'plan';
    const go = (lat) => onTripPos({ coords: { latitude: lat, longitude: 28.977, accuracy: 10 }, timestamp: Date.now() });
    drawn = fits = 0; go(41.004); go(41.007); const free = [drawn, fits]; guide = { id: 'galata', way: { mode: 'walk' }, steps: [], told: 0, at: Date.now() }; drawn = 0; go(41.010); const led = drawn;
    guide = null; stopTrip(); fitMap = f; drawRoute = d; return { asked, hidden, watches, free, led };`);
  assert.equal(r.asked, true); assert.equal(r.hidden, true, 'eski geziye dönme sorusu açık kaldı'); assert.equal(r.watches, 1);
  assert.deepEqual(r.free, [2, 0]); assert.equal(r.led, 0);
});
test('GEZİ bugün: başlayan gezi planı bugüne alır, sürdürülen gezi plana dokunmaz', async () => {
  await open(BASE + '?lang=tr#plan');
  const r = await js(`Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: () => 7, clearWatch() {}, getCurrentPosition() {} }, configurable: true });
    const today = () => planStartDate().toDateString() === istNow().toDateString(), set = () => { plan = { stops: ['galata'], start: 'tomorrow', modes: {} }; savePlan(); };
    set(); const before = today(); startTrip({ start: Date.now() - 6e4 }); const resumed = today(); stopTrip(); set(); startTrip(); const started = today(); stopTrip(); plan = { stops: [], start: 'tomorrow', modes: {} }; savePlan(); return { before, resumed, started };`);
  assert.deepEqual(r, { before: false, resumed: false, started: true });
});
test('BİLDİRİM: gezilen yer ve eklenen rota sabah notuna hemen geçer', async () => {
  await open(BASE + '?lang=tr&push3#rotalar');
  const r = await js(`${NOTE} Object.defineProperty(Notification, 'permission', { value: 'granted', configurable: true }); localStorage.setItem('rota-push', '1');
    const says = async (change) => (await note(change)).items.filter((x) => x.once).map((x) => x.body).join(' '), name = (id) => tx(place(id).name);
    plan = { stops: ['galata', 'topkapi'], start: 'tomorrow', modes: {} }; const all = await says(planChanged), seen = await says(() => toggleVisit('galata')); await says(() => toggleVisit('galata'));
    plan = { stops: [], start: 'tomorrow', modes: {} }; const none = await says(planChanged), route = DATA.routes[0], added = await says(() => addRouteToPlan(route));
    const first = name(route.stops.filter((s) => s.place)[0].place); plan = { stops: [], start: 'tomorrow', modes: {} }; planChanged(); localStorage.removeItem('rota-push');
    return { all: all.includes(name('galata')), seen: seen.includes(name('galata')), left: seen.includes(name('topkapi')), none, added: added.includes(first) };`);
  assert.deepEqual(r, { all: true, seen: false, left: true, none: '', added: true });
});
test('ERİŞİM: yol adımları liste kalır, her adım düğmedir; planı silme onayı acele ettirmez', async () => {
  await open(BASE + '?lang=tr#plan'); await js('await Promise.all([loadRail(), loadTransit(), loadFerry(), loadAir()])');
  const r = await js(`${clockAt('2026-12-23T11:00:00')} const a = place('topkapi'), b = place('galata'), o = wayOptions(a, b).filter((x) => x.rail || x.legs)[0], box = document.createElement('div'); document.body.append(box);
    const went = []; const m = mapTo; mapTo = (at) => { went.push(at.map((n) => n.toFixed(2)).join()); };
    box.innerHTML = tripStepsHtml([{ txt: 'Düz git', at: [28.97, 41.01] }, { txt: 'Sağa dön', at: [28.98, 41.02] }]); bindSteps(box.querySelector('.ts'), [{ at: [28.97, 41.01] }, { at: [28.98, 41.02] }]);
    const walk = [box.querySelectorAll('li[role], li[tabindex]').length, box.querySelectorAll('li > button').length]; box.querySelectorAll('li > button')[1].click();
    box.innerHTML = wayPlanHtml(o, a, b, 660, 'A', 'B') + railStepsHtml(railRoute(railIdx.stops['Taksim'], railIdx.stops['Yenikapı'])); const line = [box.querySelectorAll('li[role], li[tabindex]').length, box.querySelectorAll('.tl-node[data-ll]').length - box.querySelectorAll('.tl-node[data-ll] > button').length, box.querySelectorAll('.tl-node[data-ll]').length > 3];
    box.querySelector('.tl-node[data-ll] > button').click(); mapTo = m; box.remove();
    plan = { stops: ['galata'], start: 'tomorrow', modes: {} }; renderPlan(); const T = window.setTimeout; let ms = 0; window.setTimeout = (f, n) => { ms = Math.max(ms, n || 0); return T(f, n); }; const clear = () => document.querySelector('[data-act=clear]');
    clear().click(); window.setTimeout = T; const ask = clear().textContent; renderPlan(); const still = clear().textContent; clear().click(); return { walk, line, went: went.length, second: went[0], ask, still, sure: t('planClearConfirm'), left: plan.stops.length, ms };`);
  assert.deepEqual(r.walk, [0, 2]); assert.deepEqual(r.line, [0, 0, true]); assert.equal(r.went, 2); assert.equal(r.second, '28.98,41.02');
  assert.equal(r.ask, r.sure); assert.equal(r.still, r.sure, 'yeniden çizilen düğme "Temizle" diyor ama tek dokunuşta siliyor'); assert.equal(r.left, 0); assert.ok(r.ms >= 15000, 'onay süresi: ' + r.ms);
});
test('ERİŞİM: hareketi azaltan telefonda sayfa kayarak gitmez', async () => {
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    await open(BASE + '?lang=tr&calm#rotalar');
    const seen = await js(`const how = [], S = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (o) { how.push(o && o.behavior); }; openPlace('topkapi'); document.getElementById('report-place').click();
      location.hash = '#yardim'; show(); document.querySelector('#phrase-list [data-big]').click(); Element.prototype.scrollIntoView = S; return how;`);
    assert.deepEqual(seen, ['auto', 'auto']);
  } finally { await page('Emulation.setEmulatedMedia', { features: [] }); }
});
test('ERİŞİM: 320 piksel genişlikte (yüzde 400 büyütme) hiçbir ekran yana kaymaz', async () => {
  await page('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  try {
    const bad = [];
    for (const l of ['tr', 'de', 'ar']) {
      await open(BASE + '?lang=' + l + '&dar#rotalar');
      bad.push(...await js(`let last = ''; const out = [], wait = (n) => new Promise((k) => setTimeout(k, n)), body = document.querySelector('.sheet-body');
        // Too wide: sticks out of the panel, and no parent that scrolls sideways holds it.
        const wide = () => { const w = body.getBoundingClientRect(); return [...body.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.right <= w.right + 1 && r.left >= w.left - 1) return false; for (let p = e.parentElement; p && p !== body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return false; return !e.closest('.vh, svg'); }).slice(0, 2).map((e) => e.tagName + '.' + e.className); };
        const probe = document.createElement('p'); probe.style.cssText = 'width:600px;height:9px'; body.querySelector('[id^=view-]:not([hidden])').append(probe); if (!wide().length) out.push('ölçü geniş öğeyi görmüyor'); probe.remove();
        for (const tab of ['#rotalar', '#plan', '#anilar', '#ulasim', '#pazarlar', '#ayarlar', '#yardim', '#asistan', '#yer']) { if (tab === '#yer') openPlace('topkapi'); else { location.hash = tab; show(); } await wait(250);
          const page = document.scrollingElement.scrollWidth - innerWidth, w = wide(), seen = [...body.querySelectorAll('[id^=view-]')].filter((v) => !v.hidden).map((v) => v.id).join(); if (seen !== last) last = seen; else out.push(tab + ' açılmadı'); if (page > 0 || w.length) out.push('${l} ' + tab + ' ' + page + ' ' + w.join()); } return out;`));
    }
    assert.deepEqual(bad, []);
  } finally { await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); }
});
test('HARİTA ilk görünüm: tarihî yarımada ve Galata panelin üstünde, görünen yerde durur', async () => {
  await open(BASE + '?lang=tr&ilk#rotalar'); await until('map && overlaysReady && firstFitDone'); await until('!map.isMoving() && map.areTilesLoaded()', 15000);
  const r = await js(`const top = document.querySelector('.sheet').getBoundingClientRect().top, w = innerWidth, at = (id) => { const p = place(id), q = map.project([p.lng, p.lat]); return [Math.round(q.x), Math.round(q.y)]; };
    return { top, w, zoom: map.getZoom(), pad: map.getPadding(), c: map.getCenter().toArray(), spots: ['ayasofya', 'topkapi', 'galata', 'kapalicarsi', 'dolmabahce'].map((id) => [id, ...at(id)]) };`);
  for (const [id, x, y] of r.spots) assert.ok(x > 0 && x < r.w && y > 60 && y < r.top, id + ' görünmüyor: ' + JSON.stringify(r));
  assert.ok(r.zoom >= 11.5, 'yer simgeleri görünecek kadar yakın değil: ' + r.zoom);
  // The two widest routes (forests and islands): every stop must lie above the panel too.
  for (const id of ['yesil', 'vapur']) {
    const y = await js(`drawRoute(DATA.routes.find((x) => x.id === '${id}')); await new Promise((k) => map.once('moveend', k));
      return [document.querySelector('.sheet').getBoundingClientRect().top].concat(DATA.routes.find((x) => x.id === '${id}').stops.filter((s) => s.place).map((s) => { const c = place(s.place); return Math.round(map.project([c.lng, c.lat]).y); }));`);
    assert.ok(Math.max(...y.slice(1)) < y[0] && Math.min(...y.slice(1)) > 60, id + ' rotasının durağı panelin altında: ' + y);
  }
  // Moved as far south as it goes, the part above the panel ends at the edge of the map file (40.85) with its small margin.
  const s = await js(`map.jumpTo({ center: [29.1, 41], zoom: 12 }); map.jumpTo({ center: [29.1, 40.5] }); return map.unproject([195, document.querySelector('.sheet').getBoundingClientRect().top]).lat;`);
  assert.ok(Math.abs(s - 40.8) < 0.002, 'güney sınırı: ' + s);
  // A phone turned on its side: the panel and the cat's room leave little, the old city must still be in the strip above the panel.
  await page('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  try {
    await open(BASE + '?lang=tr&yan#rotalar'); await until('map && overlaysReady && firstFitDone'); await until('!map.isMoving()', 15000);
    const t = await js(`const p = place('ayasofya'); return [document.querySelector('.sheet').getBoundingClientRect().top, map.project([p.lng, p.lat]).y];`);
    assert.ok(t[1] > 60 && t[1] < t[0], 'yan çevrilmiş telefonda Ayasofya görünmüyor: ' + t);
  } finally { await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); }
});
test('YOL gece: saati bilinmeyen hat gece yarısından altıya kadar önerilmez', async () => {
  await open(BASE + '?lang=tr#rotalar');
  const r = await js(`await loadRail(); const L = RAIL.lines.filter((l) => !l.hours); return { ids: L.map((l) => l.id), night: L.map((l) => lineRunsAt(l, 30)).concat(L.map((l) => lineRunsAt(l, 1440 + 200))), day: L.map((l) => lineRunsAt(l, 720)) };`);
  assert.ok(r.ids.includes('MARMARAY')); assert.ok(r.night.every((x) => x === false), JSON.stringify(r)); assert.ok(r.day.every((x) => x === null));
});
test('ASİSTAN: kedi hiç açılmadan da sorulan yerin adı sunucuya gider', async () => {
  await js('localStorage.setItem("rota-ai", "cf")'); await open(BASE + '?lang=ru&hint#asistan');
  const r = await js(`const early = RotaNames.ready(); asstState = () => 'ready'; let sent = ''; askServer = (p, b) => { sent = b.messages[b.messages.length - 1].content; return Promise.resolve({ reply: 'ok' }); };
    asst.last = 0; asstSend('Сколько стоит вход в Галатскую башню?'); for (let i = 0; i < 100 && !sent; i++) await new Promise((k) => setTimeout(k, 50)); return { early, sent };`);
  assert.equal(r.early, false, 'adlar zaten yüklüydü, sınama bir şey göstermez'); assert.match(r.sent, /galata/);
});
test('KEDİ: plan hazır cümlesi hiçbir dilde kedilere dokun demez', async () => {
  const say = [await js('return UI.cgByOk.tr'), await js('return UI.cgByOk.en')].concat(['ru', 'de', 'ar', 'fr', 'es'].map((l) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/i18n/' + l + '.json'), 'utf8')).ui.cgByOk));
  for (const s of say) assert.ok(!/sevmeyi|pet the|поглад|streichel|تداعب|caresse|acaricia/i.test(s), s);
});
test('MİKROFON: dinlerken düğme ekran okuyucuya da "basılı" der', async () => {
  await openAsk();
  const r = await js(`window.SpeechRec = function () { this.start = () => {}; this.stop = this.abort = () => {}; }; RotaCat.ask(null); const b = document.querySelector('#cat-panel .cp-mic'), wait = (n) => new Promise((k) => setTimeout(k, n)); await wait(200);
    const a = [b.classList.contains('on'), b.getAttribute('aria-pressed')]; b.click(); await wait(100); const c = [b.classList.contains('on'), b.getAttribute('aria-pressed')]; return [a, c];`);
  for (const [on, said] of r) assert.equal(said, String(on)); assert.notEqual(r[0][0], r[1][0]);
});
test('HARİTA: indirme sürerken düğme yeniden açılmaz, ikinci indirme başlamaz', async () => {
  await open(BASE + '?lang=tr#ayarlar');
  const r = await js(`const f = window.fetch; let n = 0; window.fetch = (u, o) => String(u).includes('.pmtiles') && !(o && o.headers) ? (n++, Promise.resolve(new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(1e6)); } })))) : f(u, o);
    mapFile = null; downloadMap(); await new Promise((k) => setTimeout(k, 300)); updateOnline(); const b = document.getElementById('map-download'), s = document.getElementById('map-status').textContent; downloadMap(); await new Promise((k) => setTimeout(k, 100)); window.fetch = f;
    return { n, off: b.disabled, s, online: t('mapOnline') };`);   // the map's own reads ask for a range and are not counted
  assert.equal(r.off, true); assert.equal(r.n, 1); assert.notEqual(r.s, r.online);
});
test('KAYIP YOK: depolama doluysa bildirim yine gider; meşgulken yazılan soru kutuda kalır', async () => {
  await open(BASE + '?lang=tr#ayarlar');
  const r = await js(`const f = window.fetch, S = Storage.prototype.setItem, sent = []; window.fetch = (u, o) => String(u).endsWith('/report') ? (sent.push(JSON.parse(o.body).text), Promise.resolve(new Response('{}'))) : f(u, o); Storage.prototype.setItem = function (k, v) { if (k === 'rota-reports') throw new Error('full'); return S.call(this, k, v); };
    document.getElementById('report-text').value = 'Kapı kapalıydı'; document.getElementById('report-form').requestSubmit(); await new Promise((k) => setTimeout(k, 300)); Storage.prototype.setItem = S; window.fetch = f; const said = document.getElementById('report-ok').textContent, left = readReports().length;
    localStorage.setItem('rota-ai', 'g'); location.hash = '#asistan'; show(); const send = (busy, last) => { asst.busy = busy; asst.last = last; const q = document.getElementById('asst-q'); q.value = 'Hangi müzeler açık?'; document.getElementById('asst-form').requestSubmit(); return document.getElementById('asst-q').value; };
    const busy = send(true, 0), soon = send(false, Date.now()); const ask = askServer; askServer = () => new Promise(() => {}); const sentQ = send(false, 0); askServer = ask; asst.busy = false; return { sent, said, ok: t('reportSent'), left, busy, soon, sentQ };`);
  assert.deepEqual(r.sent, ['Kapı kapalıydı']); assert.equal(r.said, r.ok); assert.equal(r.left, 0);
  assert.equal(r.busy, 'Hangi müzeler açık?'); assert.equal(r.soon, 'Hangi müzeler açık?'); assert.equal(r.sentQ, '');
});
test('YENİDEN DENE: metro verisi bir kez gelmezse sonra gelir; hiç bitmeyen cevap asistanı kilitlemez', async () => {
  await open(BASE + '?lang=tr#ulasim'); await until('RAIL');   // the page's own first load is over: it would answer for the second try
  const r = await js(`const f = window.fetch, T = window.setTimeout; let n = 0; window.setTimeout = (fn, ms, ...a) => T(fn, ms >= 15000 ? 60 : ms, ...a);
    window.fetch = (u, o) => String(u).endsWith('rail.json') ? (n++ ? f(u, o) : Promise.reject(new Error('net'))) : String(u).endsWith('/chat') ? Promise.resolve(new Response(new ReadableStream({ start(c) { o.signal.addEventListener('abort', () => c.error(new Error('abort'))); } }))) : f(u, o);
    RAIL = railIdx = railWait = null; await loadRail(); for (let i = 0; i < 60 && !RAIL; i++) await new Promise((k) => T(k, 100)); const rail = !!RAIL;
    const chat = await Promise.race([askServer('/chat', {}).then(() => 'ok', (e) => e.message), new Promise((k) => T(() => k('asılı kaldı'), 1500))]); window.fetch = f; window.setTimeout = T; return { rail, n, chat };`);
  assert.equal(r.rail, true); assert.equal(r.n, 2); assert.equal(r.chat, 'error');
});

test('GEZİ metro: tramvayda iyi konum tahmini kapatmaz, uzun sessizlikten sonraki ilk konum kapatır', async () => {
  await open(BASE + '?lang=tr#plan');
  const r = await js(`plan.stops = []; const T0 = Date.now(); trip.metro = { line: DATA.metro.lines[0].id, from: 0, to: 2, t0: T0, told: false };
    const go = (s) => { onTripPos({ coords: { latitude: 41.0105, longitude: 28.95, accuracy: 10 }, timestamp: T0 + s * 1000 }); return !!trip.metro; };
    const tram = [2, 10, 60, 120, 200].map(go), out = go(500); trip.metro = null; trip.last = null; return { tram, out };`);
  assert.deepEqual(r.tram, [true, true, true, true, true]); assert.equal(r.out, false);
});
test('BİLGİ: geç gelen Vikipedi metni başka yerin kartına yazılmaz', async () => {
  const r = await js(`const f = window.fetch, wait = (n) => new Promise((k) => setTimeout(k, n)); let go; const gate = new Promise((k) => { go = k; }); const all = await loadInfo(), other = DATA.places.find((p) => sight(p) && !((all[p.id] || {}).w)).id;
    window.fetch = (u, o) => String(u).includes('wikipedia.org') ? gate.then(() => new Response(JSON.stringify({ extract: 'AYASOFYA METNİ' }))) : f(u, o); wikiMemo = {};
    const see = async (id) => { openPlace(id); document.getElementById('place-more').open = true; await wait(150); }; await see('ayasofya'); await see(other); go(); await wait(150); const wrong = document.getElementById('more-text').textContent;
    await see('ayasofya'); const right = document.getElementById('more-text').textContent; window.fetch = f; return { wrong, right };`);
  assert.equal(r.wrong, ''); assert.ok(r.right.includes('AYASOFYA METNİ'));
});
test('GÜN: uygulama gece arkada kalınca sabah "bugün" yenilenir', async () => {
  const r = await js(`const back = (iso) => { istNow = () => new Date(iso); document.dispatchEvent(new Event('visibilitychange')); return [document.querySelector('#markets .dayh.today').textContent, document.getElementById('plan-custom').value]; };
    plan = { stops: ['ayasofya'], start: 'now', modes: {} }; const a = back('2026-12-21T20:00:00'), b = back('2026-12-22T09:00:00'); plan.stops = []; return { a, b };`);
  assert.ok(r.a[0].includes('Pazartesi') && r.b[0].includes('Salı'), JSON.stringify(r)); assert.equal(r.b[1], '2026-12-22T09:00');
});
test('ÜCRET: adaya taksi ya da araba ücreti gösterilmez', async () => {
  const r = await js(`const rows = (a, b) => { document.getElementById('from').value = a; document.getElementById('to').value = b; setDistanceFromSelection(); return document.querySelectorAll('#results .result').length; }; return [rows('taksim', 'galata'), rows('taksim', 'buyukada'), rows('heybeliada', 'taksim')];`);
  assert.deepEqual(r, [3, 1, 1]);
});
test('PLAN sırası: gezilmiş yerler en kısa sırayı bozmaz', async () => {
  const r = await js(`const v = visits; visits = { sultanahmet: { date: '2026-12-20T09:00:00Z' }, dolmabahce: { date: '2026-12-20T10:00:00Z' } }; myPos = place('sultanahmet'); plan.stops = ['camlica', 'sultanahmet', 'rumelihisari', 'dolmabahce', 'kadikoy-carsi']; optimizePlan(); const o = plan.stops.slice(); plan.stops = []; myPos = null; visits = v; planChanged(); return o;`);
  assert.deepEqual(r, ['sultanahmet', 'dolmabahce', 'kadikoy-carsi', 'camlica', 'rumelihisari']);
});
test('DİL: art arda iki seçimde sonuncusu geçerli olur', async () => {
  const r = await js(`const L = loadLang; let go; const gate = new Promise((k) => { go = k; }); loadLang = (l) => l === 'ru' ? gate.then(() => L(l)) : L(l); setLang('ru'); setLang('en'); await new Promise((k) => setTimeout(k, 300)); go(); await new Promise((k) => setTimeout(k, 600)); loadLang = L; const o = [lang, localStorage.getItem('rota-lang')]; localStorage.removeItem('rota-lang'); return o;`);
  assert.deepEqual(r, ['en', 'en']);
});
test('BOZUK KAYIT: bozuk ziyaret ya da bildirim kaydı uygulamayı kapatmaz; Maltepe Asya\'dır; ziyaret günü İstanbul günüdür', async () => {
  for (const reports of ['null', '[null]']) {
    await js(`localStorage.setItem('rota-visits', '{"ayasofya":null}'); localStorage.setItem('rota-reports', '${reports}');`);
    await open(BASE + '?lang=tr&bozuk=' + reports.length + '#anilar'); await until('document.querySelector("#view-anilar .badges, #view-anilar .stamps")');
  }
  await page('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Tokyo' });
  const r = await js(`localStorage.removeItem('rota-reports'); visits = { galata: { date: '2026-12-20T17:00:00Z' }, dragos: { date: '2026-12-20T17:00:00Z' } }; renderMemories(); const s = memStats(), day = document.querySelector('#view-anilar .vitem .d').textContent; visits = {}; localStorage.removeItem('rota-visits'); return { both: s.asia && s.europe, day };`);
  await page('Emulation.setTimezoneOverride', { timezoneId: '' });
  assert.equal(r.both, true); assert.ok(r.day.startsWith('20'), r.day);
});
test('ESKİ TELEFON: pencere açamayan tarayıcıda asistan Google\'a bir şey vermeden çalışır', async () => {
  const r = await js(`localStorage.removeItem('rota-ai'); aiKept = ''; const M = HTMLDialogElement.prototype.showModal; delete HTMLDialogElement.prototype.showModal; let ran = 0; askAiWho(() => ran++); const who = aiWho(), left = document.querySelectorAll('dialog.aiwho').length; HTMLDialogElement.prototype.showModal = M; aiKept = ''; return { ran, who, left };`);
  assert.deepEqual(r, { ran: 1, who: 'cf', left: 0 });
});
test('İLK AÇILIŞ: çizim sonradan gelince düğmeler yerinden oynamaz, hiç gelmezse boşluk kalmaz', async () => {
  await open(BASE + '?lang=tr');
  const r = await js(`const box = document.getElementById('onb'), keep = SKETCH, top = () => Math.round(box.querySelector('[data-onb=next]').getBoundingClientRect().top); SKETCH = null; box.innerHTML = ''; onbOpen(); const before = top();
    SKETCH = keep; renderOnb(); const after = top(), drawn = !!box.querySelector('.hero .boat'); SKETCH = null; box.innerHTML = ''; renderOnb(); const f = window.fetch; window.fetch = () => Promise.reject(new Error('net')); await loadSketch(); window.fetch = f;
    const empty = !!box.querySelector('.hero'); SKETCH = keep; onbEnd(); return { before, after, drawn, empty };`);
  assert.equal(r.after, r.before, 'düğme çizim gelince kaydı'); assert.equal(r.drawn, true); assert.equal(r.empty, false);
});
test('KAPALI GÜN: yılbaşında ve bayramda kapalı yer planda, kartta ve "bugün açık" süzgecinde bilinir', async () => {
  const r = await js(`const see = (iso) => { istNow = () => new Date(iso); plan = { stops: ['dolmabahce'], start: 'now', modes: {} }; renderPlan(); const w = document.querySelector('#plan-body .warn'); filt.open = true; renderExplore(); const listed = !!document.querySelector('#explore-list [data-add=dolmabahce]'); openPlace('dolmabahce'); return [w ? w.textContent.replace(/[\u2066-\u2069]/g, '') : '', listed, document.querySelector('#view-yer .facts').textContent.includes('Bugün kapalı')]; };
    const o = { newYear: see('2027-01-01T10:00:00'), monday: see('2027-01-04T10:00:00'), open: see('2027-01-05T10:00:00'), eid: see('2027-03-09T10:00:00'), eidNextYear: see('2028-03-09T10:00:00') }; filt.open = false; plan.stops = []; renderPlan(); renderExplore(); return o;`);
  assert.ok(r.newYear[0].startsWith('Bu yer 1 Ocak günü kapalı'), r.newYear[0]); assert.deepEqual(r.newYear.slice(1), [false, true]);
  assert.ok(r.monday[0].startsWith('Bu yer Pazartesi günü kapalı'), r.monday[0]); assert.deepEqual(r.open, ['', true, false]);
  assert.deepEqual(r.eid.slice(1), [false, true]); assert.deepEqual(r.eidNextYear, ['', true, false]);
});
// PAYWALL is off today; these hold on the day it is switched on.
test('LİSANS: kayıtlı harita yalnızca biten kodda ve internet varken silinir; tek yanlış 402 kodu düşürmez', async () => {
  const r = await js(`const f = window.fetch, wait = (n) => new Promise((k) => setTimeout(k, n)), net = (v) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true }), put = () => { mapFile = new Blob(['x']); }, soon = () => Date.now() + 864e5; let ok = true;
    window.fetch = (u, o) => String(u).endsWith('/license') ? Promise.resolve(new Response(JSON.stringify(ok ? { ok: true, exp: soon() } : { ok: false }))) : f(u, o); PAYWALL = true; const o = {};
    licSet(null); put(); await licEnforce(); o.never = !!mapFile;
    licSet({ code: 'K', exp: Date.now() - 1000, at: Date.now() }); net(false); await licEnforce(); o.offline = !!mapFile; net(true); await licEnforce(); o.over = !!mapFile;
    licSet({ code: 'K', exp: soon(), at: Date.now() }); put(); licLost(); await wait(200); o.mistake = [licOk(), !!mapFile]; ok = false; licLost(); await wait(200); o.taken = [licOk(), !!mapFile];
    const S = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'rota-lic') throw new Error('blocked'); return S.call(this, k, v); }; ok = true; await licAsk('K2', true); o.blocked = licOk(); Storage.prototype.setItem = S;
    licSet(null); PAYWALL = false; mapFile = null; window.fetch = f; delete navigator.onLine; renderMapStatus(); renderPaywall(); return o;`);
  assert.deepEqual(r, { never: true, offline: true, over: false, mistake: [true, true], taken: [false, false], blocked: true });
});

// ---------- The clay pictures: the tour's view and the badges (data/pictures, made by tools/pictures) ----------
const PICTURES = fs.readdirSync(path.join(ROOT, 'data/pictures'));
// The page while the server has no pictures or keeps them waiting; neither the worker's copies nor the browser's own may help out.
async function picturesAre(state, fn) {
  pictures = state; await page('Network.enable'); await page('Network.setBypassServiceWorker', { bypass: true }); await page('Network.setCacheDisabled', { cacheDisabled: true });
  try { await fn(); } finally { pictures = true; await page('Network.setBypassServiceWorker', { bypass: false }); await page('Network.setCacheDisabled', { cacheDisabled: false }); await page('Network.disable'); }
}
const firstOpen = async (q) => { await open(BASE); await js('localStorage.clear()'); await open(BASE + '?lang=tr&' + q); await until('!document.getElementById("onb").hidden'); };
const twoPiers = async (q) => { await js(`localStorage.setItem('rota-onb', '1'); localStorage.setItem('rota-visits', '{"eminonu":{"date":"2026-12-20"},"kadikoy-iskele":{"date":"2026-12-21"}}')`); await open(BASE + '?lang=tr&' + q + '#anilar'); await until('document.querySelectorAll(".bdg").length === 10'); };
// What the eye sees: the colour of some points of an element, each [x, y] from 0 to 1, out of a real screenshot.
async function look(sel, points) {
  const clip = await js(`const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); await new Promise((k) => setTimeout(k, 150)); const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }`);
  const { data } = await page('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } });
  return js(`const i = new Image(); i.src = 'data:image/png;base64,${data}'; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return ${JSON.stringify(points)}.map(([x, y]) => [...g.getImageData(x * i.width | 0, y * i.height | 0, 1, 1).data].slice(0, 3))`);
}
const colourful = (c) => Math.max(...c) - Math.min(...c), light = (c) => (c[0] + c[1] + c[2]) / 3, apart = (a, b) => a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0);
const RIM = [.5, .055], CARD = [.02, .02], MEDAL = [.5, .68], SEA = [.534, .458];   // the coin's rim, the card behind it, the old medal under its star (it does not reach the rim); the strait on the tour's picture
const isSea = (c) => Math.min(c[1], c[2]) - c[0] > 40;   // 67 in the light theme, 54 in the dark one (the picture is dimmed there), 20 at most without the picture
test('AÇILIŞ RESMİ: Boğaz görünür; vapur her adımda bir durak ilerleyip küçülür, geçilen duraklar renklenir', async () => {
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    await firstOpen('r=1'); await until('SKETCH && document.querySelector("#onb .hero image")');
    assert.ok(await js('const asked = (n) => performance.getEntriesByName(new URL(n, document.baseURI).href)[0].startTime; return asked("data/pictures/welcome.webp") < asked("data/sketch.json")'), 'resim, açılışın geri kalan işini bekliyor');
    for (let i = 0, before = 999; i < 5; i++) {
      const s = await js(`const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: r.width }; }, all = [...document.querySelectorAll('#onb .hero > ellipse')];
        return { stops: all.map(box), on: all.map((e) => e.classList.contains('on')), ferry: box(document.querySelector('#onb .hero .boat image')), text: box(document.querySelector('#onb h2')).t, drawing: !!document.querySelector('#onb .hero .sk-w'), hidden: document.querySelector('#onb .hero').getAttribute('aria-hidden') };`);
      assert.equal(s.stops.length, 5); assert.ok(s.stops.every((p) => p.l > 0 && p.r < 390 && p.t > 0 && p.b < s.text), 'bir durak ekranın dışında');
      assert.deepEqual(s.on, [0, 1, 2, 3, 4].map((k) => k <= i)); const at = s.stops[i], f = s.ferry;
      assert.ok(f.l < at.x && at.x < f.r && f.t < at.y && at.y < f.b, `${i + 1}. adımda vapur durağında değil`); assert.ok(f.w < before, 'vapur uzaklaşınca küçülmedi'); before = f.w;
      assert.equal(s.drawing, false, 'çizim resmin altında kaldı'); assert.equal(s.hidden, 'true');
      // The picture has the same colours in every palette, so a passed stop has to stand out from its sea in all of them.
      if (i === 1) for (const mode of ['light', 'dark']) {
        await js(`prefs.theme = '${mode}'; applyTheme()`); const [water] = await look('#onb .hero', [SEA]); assert.ok(isSea(water), mode + ': deniz görünmüyor: ' + water);
        for (const p of await js('return Object.keys(PALETTES)')) { await js(`prefs.palette = '${p}'; applyTheme()`); const [stop] = await look('#onb .hero > ellipse', [[.5, .5]]); assert.ok(apart(stop, water) > 200, `${p}, ${mode}: geçilen durak denizden ayrılmıyor ${stop} / ${water}`); }
        await js("prefs.theme = 'auto'; prefs.palette = 'bogaz'; applyTheme()");
      }
      await js('document.querySelector("[data-onb=next]").click()');
    }
  } finally { await page('Emulation.setEmulatedMedia', { features: [] }); }
});
test('AÇILIŞ RESMİ: geç kalırsa yerine çizim durur; sonra gelince yazılar baştan kurulmaz', async () => {
  let arrive; await picturesAre(new Promise((k) => { arrive = () => k(true); }), async () => {
    // firstOpen waits for the page's load event: pictures on their way must not hold it up, the offline copy starts with it
    await firstOpen('r=2'); await until('document.querySelector("#onb .hero .sk-w")'); assert.equal(await js('window._list = document.getElementById("onb-lang"); return !!document.querySelector("#onb .hero image")'), false);
    arrive(); await until('document.querySelector("#onb .hero image")'); assert.deepEqual(await js('return [document.getElementById("onb-lang") === _list, !!document.querySelector("#onb .hero .sk-w")]'), [true, false]);
  });
});
const theme = (v) => page('Emulation.setEmulatedMedia', { features: v ? [{ name: 'prefers-color-scheme', value: v }] : [] });
test('RESİM YOKSA: açılışta bugünkü çizim ilerler, rozetler bugünkü madalyadır', () => picturesAre(false, async () => {
  await firstOpen('r=3'); await until('document.querySelector("#onb .hero .sk-w")'); const at = () => js('return document.querySelector("#onb .hero .boat").style.transform'), first = await at();
  await js('document.querySelector("[data-onb=next]").click()'); assert.notEqual(await at(), first, 'çizimdeki tekne ilerlemedi'); assert.equal(await js('return document.querySelectorAll("#onb .hero > circle.on").length'), 2); assert.equal(await js('return !!document.querySelector("#onb .hero image")'), false);
  await twoPiers('r=4'); const [won, rim, card] = await look('.bdg:nth-child(1) .coin', [MEDAL, RIM, CARD]), [lost, , behind] = await look('.bdg:nth-child(2) .coin', [MEDAL, RIM, CARD]);
  assert.ok(colourful(won) > 60, 'kazanılan madalya renksiz: ' + won); assert.deepEqual(rim, card, 'madalyanın çevresi boş değil');
  assert.ok(colourful(lost) < 25 && Math.abs(light(behind) - light(lost)) > 40, 'kazanılmayan madalya gri görünmüyor: ' + lost);
}));
test('ROZETLER: onunun da resmi var; açık ve koyu temada kazanılan renkli, kazanılmayan gri; ekran okuyucuya yeni bir şey söylemez', async () => {
  await open(BASE); const ids = await js('return BADGES.map((b) => b.id)'), got = ['first', 'ferry', 'continents'];
  assert.deepEqual(PICTURES.filter((f) => !['welcome.webp', 'boat.webp'].includes(f)).sort(), ids.map((id) => id + '.webp').sort());
  try {
    for (const mode of ['light', 'dark']) {
      await theme(mode); await twoPiers('r=5' + mode);
      for (const [i, id] of ids.entries()) {
        const sel = `.bdg:nth-child(${i + 1})`; await until(`performance.getEntriesByName(new URL('data/pictures/${id}.webp', document.baseURI).href).length`);
        const [rim, card] = await look(sel + ' .coin', [RIM, CARD]), won = got.includes(id), what = `${id}, ${mode}: `;
        assert.ok(won ? colourful(rim) > 40 : colourful(rim) < 25 && Math.abs(light(card) - light(rim)) > 40, what + (won ? 'renkli değil ' : 'gri görünmüyor ') + rim + ' / ' + card);
        if (id === 'allroutes') { const [star, cup] = await look(sel + ' .coin', [[.5, .43], [.5, .53]]); assert.ok(light(star) - light(cup) > 15, what + 'gri kupada yıldız seçilmiyor ' + star + ' / ' + cup); }
        assert.deepEqual(await js(`const e = document.querySelector('${sel}'); return [e.innerText.split('\\n').filter(Boolean).length, e.querySelectorAll('img, [role], [aria-label]').length, e.querySelector('svg').getAttribute('aria-hidden')]`), [2, 0, 'true'], id);
      }
    }
  } finally { await theme(); }
});
test('RESİMLER: ikinci açılışta istenmez, internetsiz listededir', async () => {
  await open(BASE); await js('localStorage.clear(); localStorage.setItem("rota-onb", "1")'); await open(BASE + '?lang=tr&r=6'); await until('SKETCH && document.querySelector("#map canvas")');
  assert.deepEqual(await js('return performance.getEntriesByType("resource").map((e) => e.name).filter((n) => n.includes("data/pictures/"))'), []);
  const asked = [], s = swBox(async (u) => { asked.push(u); return new Response('x'); }); await s.start(); assert.equal(PICTURES.length, 12);
  assert.deepEqual(PICTURES.filter((f) => !asked.includes('https://app.test/aigato/data/pictures/' + f)), []);
});

// ---------- No network or a slow one, in the real browser: what the service worker (sw.js) shows ----------
// The worker makes its own requests, so the network setting goes to the worker as well as to the page.
// Without Network.enable the worker ignores the setting and says nothing.
async function onNetwork(conditions, fn) {
  await open(BASE); await until('navigator.serviceWorker.controller');
  const { targetInfos } = await cdp('Target.getTargets');
  const { sessionId: W } = await cdp('Target.attachToTarget', { targetId: targetInfos.find((t) => t.url === BASE + 'sw.js').targetId, flatten: true });
  try {
    for (const s of [S, W]) {
      await cdp('Network.enable', {}, s);
      await cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, ...conditions }, s);
    }
    await fn();
  } finally { for (const s of [S, W]) await cdp('Network.disable', {}, s); await cdp('Target.detachFromTarget', { sessionId: W }); }
}
test('AĞ: internetsiz açılmamış yer sayfası uygulamanın kendi adresine götürür', () => onNetwork({ offline: true }, async () => {
  assert.equal(await js('return fetch("yer/topkapi.html").then(() => true, () => false)'), false, 'ağ kapanmadı');
  await page('Page.navigate', { url: BASE + 'yer/topkapi.html' }); await until('window.DATA && document.getElementById("map")');
  assert.equal(await js('return location.href.split("#")[0]'), BASE, 'uygulama yer/ adresinde açıldı');
  await open(BASE + 'index.html?yer=topkapi');
}));
test('AĞ: 3 saniyeden geç gelen yer sayfasının yerine uygulama açılmaz', () => onNetwork({ latency: 4000 }, async () => {
  const start = Date.now();
  await page('Page.navigate', { url: BASE + 'yer/galata.html' }); await until('document.title');
  assert.match(await js('return document.title'), /^Galata Kulesi/);
  assert.ok(Date.now() - start > 3000, 'ağ yavaşlamadı');
}));
test('AĞ: internetsizken açılış resmi ve rozetler kayıtlı kopyadan gelir', async () => {
  await open(BASE); await until(`navigator.serviceWorker.controller && (await Promise.all(${JSON.stringify(PICTURES)}.map((f) => caches.match('data/pictures/' + f)))).every(Boolean)`, 60000);
  await onNetwork({ offline: true }, async () => {
    await firstOpen('r=7'); await until('document.querySelector("#onb .hero image")'); const [sea] = await look('#onb .hero', [SEA]); assert.ok(isSea(sea), 'deniz görünmüyor: ' + sea);
    await twoPiers('r=8'); await until('performance.getEntriesByName(new URL("data/pictures/ferry.webp", document.baseURI).href).length'); const [rim] = await look('.bdg:nth-child(7) .coin', [RIM]); assert.ok(colourful(rim) > 60, 'vapur rozeti yok: ' + rim);
  });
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
