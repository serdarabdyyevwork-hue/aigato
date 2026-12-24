// Makes data/sketch.json: a small line drawing of every ready route over the real coast, for the route list.
// Run: node tools/build-sketch.mjs   (after the stops of a route change; tools/check-data.mjs says when it is out of date)
// Water comes from our own map file (OpenStreetMap), the line from the app's own directions, so nothing is drawn by hand.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/istanbul.json'), 'utf8'));
const at = Object.fromEntries(DATA.places.map((p) => [p.id, p]));
const W = 120, H = 90;                                    // one drawing, in its own units
// The welcome screen: the mouth of the Bosphorus, with one stop of a boat trip for each of the tour's five steps.
const HERO = { w: 390, h: 240, west: 28.942, east: 29.076, mid: 41.037, trip: [[28.9765, 41.0184], [28.9985, 41.0292], [29.0118, 41.0384], [29.0345, 41.0455], [29.0462, 41.0635]] };

// ---------- Geometry ----------
const merc = ([lng, lat]) => { const s = Math.sin(lat * Math.PI / 180); return [(lng + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };
// The frame of a drawing: the points with some air around them, widened to the drawing's proportions.
function frame(pts, w, h, air) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const min = 1.1 / 40075 / 0.755; const k = Math.max((x1 - x0) / (w * (1 - 2 * air)), (y1 - y0) / (h * (1 - 2 * air)), min / w);   // at least about 1.1 km wide
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - k * w / 2; y0 = cy - k * h / 2;
  return { x0, y0, k, to: ([x, y]) => [(x - x0) / k, (y - y0) / k] };
}
function clip(ring, w, h, m = 3) {
  const edges = [[(p) => p[0] >= -m, 0, -m], [(p) => p[0] <= w + m, 0, w + m], [(p) => p[1] >= -m, 1, -m], [(p) => p[1] <= h + m, 1, h + m]];
  return edges.reduce((r, [inside, ax, v]) => r.flatMap((p, i) => {
    const q = r[(i + r.length - 1) % r.length], out = [];
    if (inside(p) !== inside(q)) { const t = (v - q[ax]) / (p[ax] - q[ax]); out.push([q[0] + t * (p[0] - q[0]), q[1] + t * (p[1] - q[1])]); }
    if (inside(p)) out.push(p);
    return out;
  }), ring);
}
function thin(p, tol) {                                    // Douglas-Peucker
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = len ? Math.abs((p[i][0] - a[0]) * dy - (p[i][1] - a[1]) * dx) / len : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > far) { far = d; at = i; } }
  return far <= tol ? [a, b] : thin(p.slice(0, at + 1), tol).slice(0, -1).concat(thin(p.slice(at), tol));
}
const area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const n1 = (v) => String(Math.round(v * 10) / 10);
const d = (pts, close) => 'M' + pts.map((p) => n1(p[0]) + ' ' + n1(p[1])).join('L') + (close ? 'Z' : '');

// ---------- Water polygons from the map file ----------
function decodeWater(buf) {
  const b = new Uint8Array(buf), td = new TextDecoder(), out = [];
  const vi = (p) => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c & 128); return [r, p]; };
  const walk = (s, e, fn) => { while (s < e) { let v = vi(s); const f = v[0] >> 3, w = v[0] & 7; s = v[1]; if (w === 0) { v = vi(s); fn(f, v[0], 0); s = v[1]; } else if (w === 2) { v = vi(s); fn(f, v[1], v[0]); s = v[1] + v[0]; } else s += w === 5 ? 4 : 8; } };
  const nums = (s, n) => { const o = []; let p = s; while (p < s + n) { const v = vi(p); o.push(v[0]); p = v[1]; } return o; };
  walk(0, b.length, (f, s, n) => {
    if (f !== 3) return;
    let name = '', extent = 4096; const feats = [];
    walk(s, s + n, (f2, s2, n2) => { if (f2 === 1) name = td.decode(b.subarray(s2, s2 + n2)); else if (f2 === 2) feats.push([s2, n2]); else if (f2 === 5) extent = s2; });
    if (name !== 'water') return;
    feats.forEach(([s2, n2]) => {
      let type = 0, geo = [];
      walk(s2, s2 + n2, (f3, s3, n3) => { if (f3 === 3) type = s3; else if (f3 === 4) geo = nums(s3, n3); });
      if (type !== 3) return;
      const rings = []; let x = 0, y = 0, i = 0, r = null;
      while (i < geo.length) {
        const cmd = geo[i] & 7, count = geo[i] >> 3; i++;
        for (let k = 0; k < count; k++) { if (cmd === 7) break; x += (geo[i] >> 1) ^ -(geo[i] & 1); y += (geo[i + 1] >> 1) ^ -(geo[i + 1] & 1); i += 2; if (cmd === 1) rings.push(r = []); r.push([x / extent, y / extent]); }
      }
      out.push(rings);
    });
  });
  return out;
}
const { PMTiles } = new Function(fs.readFileSync(path.join(ROOT, 'lib/pmtiles.js'), 'utf8') + '\nreturn pmtiles;')();
const fd = fs.openSync(path.join(ROOT, 'maps/istanbul.pmtiles'), 'r');
const tiles = new PMTiles({ getKey: () => 'local', getBytes: async (o, l) => { const b = Buffer.alloc(l); fs.readSync(fd, b, 0, l, o); return { data: b.buffer.slice(b.byteOffset, b.byteOffset + l) }; } });
async function water(f, w, h, tol, minArea) {
  const z = Math.min(14, Math.max(9, Math.ceil(Math.log2(1.6 / (f.k * w))))), n = 2 ** z, parts = [];
  for (let x = Math.floor(f.x0 * n); x <= Math.floor((f.x0 + f.k * w) * n); x++) for (let y = Math.floor(f.y0 * n); y <= Math.floor((f.y0 + f.k * h) * n); y++) {
    const t = await tiles.getZxy(z, x, y); if (!t) continue;
    decodeWater(t.data).forEach((rings) => {
      const p = rings.map((r) => clip(r.map(([u, v]) => f.to([(x + u) / n, (y + v) / n])), w, h)).filter((r) => r.length > 2 && area(r) >= minArea)
        .map((r) => thin(r.concat([r[0]]), tol).slice(0, -1)).filter((r) => r.length > 2);
      if (p.length) parts.push(p.map((r) => d(r, true)).join(''));
    });
  }
  return parts.join('');
}

// ---------- The line of each route, from the app itself in a headless Chrome ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (p.startsWith(ROOT) && fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  const size = fs.statSync(p).size, m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''), a = m ? +m[1] : 0, b = m && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  res.writeHead(m ? 206 : 200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${size}` } : {}) });
  fs.createReadStream(p, { start: a, end: b }).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${server.address().port}/`, profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aigato-sketch-'));
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'], { stdio: 'ignore' });
let lines = {};
try {
  const pf = path.join(profile, 'DevToolsActivePort'); for (let i = 0; i < 300 && !fs.existsSync(pf); i++) await new Promise((r) => setTimeout(r, 100));
  const [port, wsPath] = fs.readFileSync(pf, 'utf8').trim().split('\n'), ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let seq = 0; const wait = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
  const cdp = (method, params = {}, sessionId) => new Promise((ok) => { wait.set(++seq, ok); ws.send(JSON.stringify({ id: seq, method, params, sessionId })); });
  const { targetId } = (await cdp('Target.createTarget', { url: BASE + '?lang=en' })).result, S = (await cdp('Target.attachToTarget', { targetId, flatten: true })).result.sessionId;
  const js = async (x) => { const r = (await cdp('Runtime.evaluate', { expression: `(async () => { ${x} })()`, awaitPromise: true, returnByValue: true }, S)).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  for (let i = 0; i < 200 && !(await js('return !!(window.DATA && document.readyState === "complete")').catch(() => false)); i++) await new Promise((r) => setTimeout(r, 100));
  lines = await js(`loadMapLibs(); for (let i = 0; i < 100 && !window.pmtiles; i++) await new Promise((r) => setTimeout(r, 100)); await Promise.all([loadTransit(), loadFerry()]);
    const out = {};
    for (const r of DATA.routes) {
      const stops = r.stops.filter((s) => s.place && place(s.place)).map((s) => place(s.place)), legs = [];
      for (let i = 1; i < stops.length; i++) { const a = stops[i - 1], b = stops[i], w = chosenWay(a, b); const f = await wayFeatures(a, b, w).catch(() => []); legs.push({ mode: w && w.mode, lines: f.filter((x) => x.geometry.type === 'LineString').map((x) => x.geometry.coordinates) }); }
      out[r.id] = legs;
    }
    return out;`);
  ws.close();
} finally { chrome.kill(); server.close(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} }, 600); }

const out = { src: 'OpenStreetMap contributors (ODbL)', w: W, h: H, routes: {} };
for (const r of DATA.routes) {
  const stops = r.stops.filter((s) => s.place).map((s) => merc([at[s.place].lng, at[s.place].lat])), legs = lines[r.id] || [];
  const all = stops.concat(legs.flatMap((l) => l.lines.flat().map(merc))), f = frame(all, W, H, 0.13);
  // A leg without a known street line is drawn straight between its two stops.
  const l = legs.map((g, i) => (g.lines.length ? g.lines : [null]).map((c) => d(thin(c ? c.map((p) => f.to(merc(p))) : [f.to(stops[i]), f.to(stops[i + 1])], 0.5))).join('')).join('');
  out.routes[r.id] = { w: await water(f, W, H, 0.45, 3), l, s: stops.map((p) => f.to(p).map((v) => +n1(v))) };
  console.log(r.id.padEnd(10), 'stops', stops.length, 'legs', legs.map((g) => g.mode + (g.lines.length ? '' : '(straight)')).join(' '), 'bytes', JSON.stringify(out.routes[r.id]).length);
}
const [hx0, hy] = merc([HERO.west, HERO.mid]), k = (merc([HERO.east, HERO.mid])[0] - hx0) / HERO.w, hf = { x0: hx0, y0: hy - k * HERO.h / 2, k, to: ([x, y]) => [(x - hx0) / k, (y - hy) / k + HERO.h / 2] };
const trip = HERO.trip.map((p) => hf.to(merc(p)));
out.hero = { w: await water(hf, HERO.w, HERO.h, 0.5, 6), l: d(trip), s: trip.map((p) => p.map((v) => +n1(v))) };
const file = path.join(ROOT, 'data/sketch.json'); fs.writeFileSync(file, JSON.stringify(out) + '\n'); console.log(path.relative(ROOT, file), fs.statSync(file).size, 'bytes');
