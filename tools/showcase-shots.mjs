// Makes tanitim/img/step1..3.webp: app screenshots for the showcase page (390 px wide, at most 80 KB each).
// Run: node tools/showcase-shots.mjs   (CHROME=/path/to/chrome if Chrome is not in the usual place; needs python with Pillow)
// Same approach as front.test.mjs: fresh Chrome profile, local static server with byte ranges, every other site blocked.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(ROOT, 'tanitim', 'img');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.pbf': 'application/x-protobuf' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { const idx = path.join(p, 'index.html'); if (p.startsWith(ROOT) && fs.existsSync(idx)) return send(idx, req, res); res.writeHead(404); return res.end(); }
  send(p, req, res);
});
function send(p, req, res) {
  const size = fs.statSync(p).size, type = TYPES[path.extname(p)] || 'application/octet-stream', m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (m) { const a = +m[1], b = m[2] ? Math.min(+m[2], size - 1) : size - 1; res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes' }); return fs.createReadStream(p, { start: a, end: b }).pipe(res); }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' }); fs.createReadStream(p).pipe(res);
}
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aigato-shots-'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aigato-shots-png-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--lang=en', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeGone = null;
chrome.on('exit', (c) => { chromeGone = c; }); chrome.on('error', (e) => { chromeGone = e.message; });
const portFile = path.join(profile, 'DevToolsActivePort');
for (let i = 0; i < 600 && !fs.existsSync(portFile) && chromeGone === null; i++) await new Promise((r) => setTimeout(r, 100));
if (!fs.existsSync(portFile)) { console.log('Chrome did not start: ' + chromeGone); server.close(); process.exit(1); }
const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let seq = 0; const waiting = new Map(), handlers = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const [ok, no] = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } else if (m.method) handlers.forEach((h) => h(m)); };
const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
const { sessionId: S } = await cdp('Target.attachToTarget', { targetId, flatten: true });
const page = (m, p) => cdp(m, p, S);
handlers.push((m) => {
  if (m.sessionId !== S || m.method !== 'Fetch.requestPaused') return;
  const local = m.params.request.url.startsWith(BASE);
  page(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', local ? { requestId: m.params.requestId } : { requestId: m.params.requestId, errorReason: 'BlockedByClient' }).catch(() => {});
});
await page('Runtime.enable');
await page('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
async function js(expr) {
  const r = await page('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function until(expr, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await js(`return !!(${expr})`).catch(() => false)) return;
  throw new Error('timed out waiting for: ' + expr);
}
const settle = (ms = 600) => new Promise((r) => setTimeout(r, ms));
const mapDone = () => until('map && map.loaded() && !document.querySelector(".maplibregl-compact-show")', 40000);   // all tiles drawn, credits folded
async function go(url) { await page('Page.navigate', { url: 'about:blank' }); await settle(200); await page('Page.navigate', { url }); await settle(800); }   // via a blank page, so the waits below see the new document
async function shot(name) {
  const { data } = await page('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(tmp, name + '.png'), Buffer.from(data, 'base64'));
}

let code = 0;
try {
  // step1: first run, welcome screen (fresh profile, so nothing personal)
  await go(BASE + '?lang=en');
  await until('window.DATA && document.readyState === "complete" && !document.getElementById("onb").hidden');
  await js('RotaCat.talk(t("onbC1"))');   // the cat's first line; its bubble folds away after a few seconds, so say it again for the shot
  await until('(b => b && !b.hidden && /^Meow, welcome!/.test(b.textContent))(document.getElementById("cat-bubble"))', 5000);
  await settle(300); await shot('step1');
  // step2: Settings, map download card in view
  await js('localStorage.setItem("rota-onb", "1")');
  await go(BASE + '?lang=en#ayarlar');
  await until('window.DATA && document.readyState === "complete" && !document.getElementById("map-download").hidden');
  await js('document.getElementById("map-download").scrollIntoView({ block: "center" })');
  await mapDone(); await settle(); await shot('step2');
  // step3: Getting around, one real metro route from the app's own finder
  await go(BASE + '?lang=en#ulasim');
  await until('window.DATA && document.readyState === "complete"');
  await js('if (!RAIL) await loadTransit()');
  await until('railIdx && document.getElementById("rail-go")');
  await js(`document.getElementById('rail-from').value = 'Yenikapı · M1A M2 Marmaray';`);   // placeholder, replaced below by the real label
  const labels = await js(`const f = (p) => railChoices().filter((c) => c.kind === 'stop' && c.stop.n.indexOf(p) === 0)[0].label;
    return [f('Yenikapı'), f('Taksim')];`);
  await js(`document.getElementById('rail-from').value = ${JSON.stringify(labels[0])}; document.getElementById('rail-to').value = ${JSON.stringify(labels[1])}; document.getElementById('rail-go').click();`);
  await until('document.querySelector("#rail-result .tl")');
  await js('document.getElementById("rail-result").scrollIntoView({ block: "start" }); window.scrollBy(0, -140)');
  await mapDone(); await settle(); await shot('step3');
  console.log('route:', labels.join(' -> '));

  // 390 px wide WebP, quality lowered until each file is at most 80 KB
  const py = `import sys, os
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
for n in ('step1', 'step2', 'step3'):
    im = Image.open(os.path.join(src, n + '.png')).convert('RGB')
    im = im.resize((390, round(im.height * 390 / im.width)), Image.LANCZOS)
    for q in range(90, 20, -5):
        out = os.path.join(dst, n + '.webp'); im.save(out, 'WEBP', quality=q, method=6)
        if os.path.getsize(out) <= 80 * 1024: break
    print(n, im.size, 'q=' + str(q), os.path.getsize(out), 'bytes')`;
  fs.mkdirSync(OUT, { recursive: true });
  const r = spawnSync('python', ['-I', '-c', py, tmp, OUT], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('webp conversion failed');
} catch (e) { console.log('FAIL', e.message); code = 1; }
finally {
  ws.close(); chrome.kill(); server.close();
  setTimeout(() => { for (const d of [profile, tmp]) try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} }, 500);
}
process.exitCode = code;
