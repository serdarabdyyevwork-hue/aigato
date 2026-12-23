// Builds the 7-language showcase page (tanitim/). Text lives in tools/showcase/<lang>.json, source en.json.
// Run: node tools/build-showcase.mjs
// The committed pages are built with Node 26.13.1: rebuild them with that version, because dates and numbers follow Node's ICU data.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TEXT_DIR = path.join(here, 'showcase');
export const LANGS = ['tr', 'en', 'ru', 'de', 'ar', 'fr', 'es'];

const holders = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort();

// Every language must match en.json: same keys, same array lengths, same {placeholders}, no long dashes.
function check(lang, ref, val, p, errs) {
  const at = p.join('.');
  if (typeof ref === 'string') {
    if (typeof val !== 'string' || !val.trim()) return void errs.push(`${lang}: ${at} is empty or not a string`);
    if (/[\u2013\u2014]/.test(val)) errs.push(`${lang}: ${at} contains a long dash`);
    const want = holders(ref), got = holders(val);
    const miss = want.filter((h) => !got.includes(h)), extra = got.filter((h) => !want.includes(h));
    if (miss.length || extra.length) {
      errs.push(`${lang}: ${at} placeholders differ` + (miss.length ? `, missing ${miss.join(' ')}` : '') + (extra.length ? `, unexpected ${extra.join(' ')}` : ''));
    }
  } else if (Array.isArray(ref)) {
    if (!Array.isArray(val)) return void errs.push(`${lang}: ${at} is not an array`);
    if (val.length !== ref.length) errs.push(`${lang}: ${at} has ${val.length} items, en has ${ref.length}`);
    ref.forEach((r, i) => i < val.length && check(lang, r, val[i], [...p, i], errs));
  } else {
    if (!val || typeof val !== 'object' || Array.isArray(val)) return void errs.push(`${lang}: ${at} is not an object`);
    for (const k of Object.keys(ref)) {
      if (!(k in val)) errs.push(`${lang}: ${[...p, k].join('.')} missing`);
      else check(lang, ref[k], val[k], [...p, k], errs);
    }
    for (const k of Object.keys(val)) if (!(k in ref)) errs.push(`${lang}: ${[...p, k].join('.')} not in en.json`);
  }
}

export function readTexts(dir = TEXT_DIR) {
  const out = {};
  for (const l of LANGS) out[l] = JSON.parse(fs.readFileSync(path.join(dir, l + '.json'), 'utf8'));
  const errs = [];
  for (const l of LANGS) if (l !== 'en') check(l, out.en, out[l], [], errs);
  check('en', out.en, out.en, [], errs); // dashes and empty strings in the source too
  if (errs.length) throw new Error(errs.join('\n'));
  return out;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// "Your *safe guide* to Istanbul." -> "Your <span>safe guide</span> to Istanbul."
export const emph = (s) => esc(s).replace(/\*(.+?)\*/, '<span>$1</span>');

const LOCALES = { tr: 'tr-TR', en: 'en-GB', ru: 'ru-RU', de: 'de-DE', ar: 'ar-u-nu-latn', fr: 'fr-FR', es: 'es-ES' };
export const fmtNum = (n, lang) => new Intl.NumberFormat(LOCALES[lang]).format(n);
export const fmtDate = (iso, lang) =>
  new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

// cat.js keeps its art in "var SVG = '...' + ..." and "var CSS = ..." string sums that use SIZE; evaluate them as written.
export function readCat(src) {
  const size = src.match(/var SIZE = (\d+);/);
  const grab = (name) => {
    const at = src.indexOf('var ' + name + ' = ');
    const end = at < 0 ? -1 : src.slice(at).search(/';\r?\n/);
    if (end < 0 || !size) throw new Error('cat.js: ' + name + ' not found');
    const expr = src.slice(at + name.length + 7, at + end + 1);
    return new Function('SIZE', 'return ' + expr)(Number(size[1]));
  };
  const svg = grab('SVG');
  const css = grab('CSS').replace(/#cat(?![-\w])/g, '.kat');
  return { svg, css };
}

export function facts(root) {
  const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
  const { fares } = JSON.parse(read('data/istanbul.json'));
  const mb = read('app.js').match(/var MAP_MB = (\d+);/);
  const t = fares && fares.taxi;
  const out = {
    start: t && t.start, perKm: t && t.perKm, min: t && t.min, checked: t && t.checked,
    roadPct: fares && typeof fares.roadFactor === 'number' ? Math.round((fares.roadFactor - 1) * 100) : undefined,
    mapMb: mb ? Number(mb[1]) : undefined,
  };
  for (const [k, v] of Object.entries(out)) if (v === undefined || Number.isNaN(v)) throw new Error('facts: ' + k + ' missing');
  return out;
}

export const BASE = 'https://serdarabdyyevwork-hue.github.io/aigato/';
export const pageFile = (lang) => (lang === 'tr' ? 'index.html' : `index.${lang}.html`);
const NATIVE = { tr: 'Türkçe', en: 'English', ru: 'Русский', de: 'Deutsch', ar: 'العربية', fr: 'Français', es: 'Español' };
// The page's only script (step tabs, cat moods). The CSP allows it by its hash, worked out from this text at build time.
const SCRIPT = String.raw`(function () {
  var LINES = __LINES__;
  var MOODS = ['', 'talk', 'joy', 'purr', 'lick', 'sleep', 'stretch', 'look'];
  var rtl = document.documentElement.dir === 'rtl';
  var tabs = [].slice.call(document.querySelectorAll('[role=tab]'));
  var img = document.querySelector('.steps img, img[src*="step"]');
  function pick(n, focus) {
    tabs.forEach(function (t, i) {
      var on = i === n;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (img) { img.src = tabs[n].getAttribute('data-src'); img.alt = tabs[n].getAttribute('data-alt'); }
    if (focus) tabs[n].focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { pick(i); });
    t.addEventListener('keydown', function (e) {
      var d = rtl ? -1 : 1, n = i;
      if (e.key === 'ArrowRight') n = i + d;
      else if (e.key === 'ArrowLeft') n = i - d;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = tabs.length - 1;
      else return;
      e.preventDefault();
      pick((n + tabs.length) % tabs.length, true);
    });
  });
  if (tabs.length) pick(0);

  var cats = [].slice.call(document.querySelectorAll('.kat'));
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function mood(k, m, hold) {
    k.className = m ? 'kat ' + m : 'kat';
    k.holdUntil = Date.now() + (hold || 0);
  }
  cats.forEach(function (k) {
    var bubble = k.parentNode.querySelector('.bubble'), n = 0, down = false, held = false, moved = false, x0 = 0, timer = 0;
    // move/up/cancel are heard on the document while pressed, so a release or stroke outside the cat still counts.
    function move(e) {
      if (!down || moved || Math.abs(e.clientX - x0) < 12) return;
      moved = true; clearTimeout(timer); mood(k, 'purr', 3000);
    }
    function end(e) {
      if (!down) return;
      down = false; clearTimeout(timer);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      if (e.type !== 'pointerup' || held || moved) return;
      talk();
    }
    function talk() {
      n = (n + 1) % LINES.length;
      if (bubble) bubble.textContent = LINES[n];
      mood(k, 'talk', 3000);
    }
    k.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); talk(); } });
    k.addEventListener('pointerdown', function (e) {
      down = true; held = false; moved = false; x0 = e.clientX;
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', end);
      document.addEventListener('pointercancel', end);
      timer = setTimeout(function () { held = true; mood(k, 'sleep', 4000); }, 600);
    });
  });
  // The cat moves by itself, so there is a button that stops it.
  var still = false, halt = document.querySelector('.halt');
  if (halt) halt.addEventListener('click', function () { still = !still; document.body.classList.toggle('still', still); halt.setAttribute('aria-pressed', still); });
  if (!calm && cats.length) {
    var i = 0;
    setInterval(function () {
      if (still) return;
      i = (i + 1) % MOODS.length;
      cats.forEach(function (k) { if (!(k.holdUntil > Date.now())) mood(k, MOODS[i]); });
    }, 2600);
  }
})();
`;

const ico = (d, size = 22) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  pause: '<path d="M9 5v14M15 5v14"/>',
  taxi: '<path d="M5 17h14M6 17l1.5-6h9L18 17M9 11l1-3h4l1 3"/><circle cx="8" cy="17" r="1.6"/><circle cx="16" cy="17" r="1.6"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  say: '<path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.4A8 8 0 1 1 21 12z"/><path d="M9 11h6M9 14h4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};
const FEAT = [
  '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/>',
  '<rect x="5" y="4" width="14" height="13" rx="3"/><path d="M5 11h14M9 21l1.5-4M15 21l-1.5-4"/>',
  '<path d="M4 10h16l-1.5-5h-13L4 10zM5 10v9h14v-9M10 19v-5h4v5"/>',
  '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  '<path d="M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c0 3-3 7-6 8"/><path d="M13 20l4-9 4 9M14.5 17h5"/>',
];

// Light palette by default, dark one from the phone setting. Logical properties only, so the ar page mirrors by itself.
const CSS = `
:root{--bg:#F5F7F8;--surface:#FFFFFF;--ink:#10232A;--muted:#4F6268;--primary:#006F80;--on:#FFFFFF;--line:#DDE4E6;--soft:#E2F3F4;--warn:#FFF4E0;--warn-ink:#7A4A06;--sos:#C62828;--glow:0,111,128}
@media (prefers-color-scheme:dark){:root{--bg:#0E1215;--surface:#171C20;--ink:#EEF3F4;--muted:#A2B0B4;--primary:#4FD6C0;--on:#04211C;--line:#2A3238;--soft:#1D2A2E;--warn:#3A2A10;--warn-ink:#F5D29A;--sos:#FF6B6B;--glow:79,214,192}}
*{box-sizing:border-box}
@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 "Segoe UI",system-ui,-apple-system,Roboto,"Helvetica Neue",sans-serif;-webkit-text-size-adjust:100%;text-size-adjust:100%}
h1,h2,h3,p,ul,figure{margin:0}
h2,h3{line-height:1.2}
ul{list-style:none;padding:0}
a{color:var(--primary)}
:focus-visible{outline:3px solid var(--primary);outline-offset:2px}
.wrap{max-width:1120px;margin-inline:auto;padding-inline:20px}
.top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-block:14px}
.brand{display:inline-flex;align-items:center;gap:8px;padding-block:4px;padding-inline:4px 14px;background:var(--surface);border:1px solid var(--line);border-radius:999px;font-weight:700}
.brand img{border-radius:50%}
.tools{display:flex;align-items:center;gap:8px}
.pick{position:relative}
.pick summary{display:flex;align-items:center;gap:6px;min-height:44px;padding-inline:12px;background:var(--surface);border:1px solid var(--line);border-radius:999px;color:var(--primary);font-weight:700;cursor:pointer;list-style:none}
.pick summary::-webkit-details-marker{display:none}
.pick ul{position:absolute;z-index:20;top:calc(100% + 6px);inset-inline-end:0;min-width:180px;padding:6px;background:var(--surface);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.2)}
.pick li>*{display:block;padding:10px 12px;border-radius:10px;color:var(--ink);text-decoration:none}
.pick a:hover{background:var(--soft)}
.pick [aria-current]{color:var(--primary);font-weight:700}
.sos{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:var(--surface);border:1px solid var(--line);color:var(--sos);font-size:13px;font-weight:800;text-decoration:none}
.hero{display:grid;gap:20px;padding-block:8px 48px}
.art{position:relative;width:min(340px,100%);margin-inline:auto;padding-top:40px}
.glow{position:absolute;left:50%;top:58%;width:320px;height:320px;transform:translate(-50%,-50%);background:radial-gradient(closest-side,rgba(var(--glow),.22),rgba(var(--glow),0));pointer-events:none}
.kat{position:relative;inset:auto;z-index:1;width:190px;height:auto;margin-inline:auto 8px}
.kat svg{height:auto}
.kat,.kat .k-all{touch-action:pan-y}
.still .kat *{animation:none!important}
.halt{position:absolute;z-index:2;bottom:0;inset-inline-start:0;display:grid;place-items:center;width:44px;height:44px;border:1px solid var(--line);border-radius:50%;background:var(--surface);color:var(--muted);cursor:pointer}
.halt[aria-pressed=true]{color:var(--primary);border-color:var(--primary)}
@media (prefers-reduced-motion:reduce){.halt{display:none}}
.bubble{position:absolute;z-index:2;top:0;inset-inline-start:0;max-width:180px;padding:8px 12px;background:var(--surface);color:var(--ink);border:2px solid var(--primary);border-radius:16px;border-end-end-radius:4px;font-size:14px;font-weight:700;line-height:1.35;box-shadow:0 6px 18px rgba(0,0,0,.12)}
.bubble:empty{opacity:0}
h1{margin-bottom:14px;font-size:clamp(34px,9vw,56px);line-height:1.06;letter-spacing:-.02em}
h1 span{color:var(--primary)}
.lead{max-width:36em;margin-bottom:20px;color:var(--muted);font-size:17px}
.ctas{display:flex;flex-wrap:wrap;gap:10px}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 22px;border:1.5px solid var(--primary);border-radius:999px;background:var(--primary);color:var(--on);font-weight:800;text-decoration:none}
.btn.ghost{background:transparent;border-color:var(--line);color:var(--ink)}
.note{margin-top:12px;color:var(--muted);font-size:14px}
.badges{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}
.badges li{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;background:var(--surface);border:1px solid var(--line);border-radius:999px;font-size:14px;font-weight:700}
.badges svg{color:var(--primary)}
.qr{display:none}
.sec{padding-block:44px;border-top:1px solid var(--line)}
.kick{margin-bottom:6px;color:var(--primary);font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
h2{margin-bottom:18px;font-size:clamp(26px,6vw,38px);letter-spacing:-.01em}
:lang(ar) h1,:lang(ar) h2,:lang(ar) .kick{letter-spacing:0}
:lang(ar) .kick{font-size:14px}
.tabs{display:flex;gap:8px}
.tabs button{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:10px;background:var(--surface);color:var(--ink);border:1.5px solid var(--line);border-radius:14px;font:inherit;font-size:14px;font-weight:800;line-height:1.25;text-align:start;cursor:pointer}
.tabs .n{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--soft);color:var(--primary)}
.tabs [aria-selected="true"]{border-color:var(--primary);box-shadow:inset 0 0 0 1px var(--primary)}
.tabs [aria-selected="true"] .n{background:var(--primary);color:var(--on)}
.stage{display:grid;gap:16px;margin-top:16px}
.phone{width:210px;margin-inline:auto;border:6px solid #1B1F22;border-radius:30px;overflow:hidden;background:#0E1215;box-shadow:0 0 0 1px var(--line),0 14px 34px rgba(0,0,0,.25)}
.phone img{display:block;width:100%;height:auto}
.panels{display:grid;gap:8px;font-size:17px}
.inst{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px}
.inst p{padding:10px 12px;background:var(--surface);border:1px solid var(--line);border-radius:12px;color:var(--muted);font-size:14px}
.inst b{display:block;color:var(--ink)}
.cards{display:grid;gap:12px}
.card{display:flex;gap:14px;padding:16px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
.ico{flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:var(--soft);color:var(--primary)}
.ico.red{color:var(--sos)}
.card h3{margin-bottom:4px;font-size:17px}
.card p,.feats p{color:var(--muted);font-size:15px}
.card .warn{margin-top:10px;padding:8px 10px;border-radius:10px;background:var(--warn);color:var(--warn-ink);font-size:14px}
.feats{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.feats li{padding:14px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
.feats svg{display:block;margin-bottom:8px;color:var(--primary)}
.feats h3{margin-bottom:2px;font-size:15.5px}
.feats p{font-size:14px}
.meet{display:flex;align-items:center;gap:18px}
.art.mini{flex:none;width:140px;margin:0;padding-top:0}
.art.mini .kat{width:140px;margin:0}
.art.mini .bubble{top:auto;bottom:calc(100% - 8px);inset-inline-start:45%;width:max-content;max-width:210px}
.tips{display:grid;gap:8px}
.tips li{padding:10px 14px;background:var(--surface);border:1px solid var(--line);border-radius:12px;font-weight:700}
.langs{display:flex;flex-wrap:wrap;gap:8px}
.langs li>*{display:inline-flex;align-items:center;min-height:44px;padding-inline:16px;background:var(--surface);border:1px solid var(--line);border-radius:999px;color:var(--ink);font-weight:700;text-decoration:none}
.langs [aria-current]{border-color:var(--primary);color:var(--primary)}
.priv{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}
.priv li{padding:12px;background:var(--surface);border:1px solid var(--line);border-radius:12px;font-weight:800}
.muted{color:var(--muted)}
.faq{display:grid;gap:8px}
.faq details{background:var(--surface);border:1px solid var(--line);border-radius:16px}
.faq summary{padding:14px 16px;font-weight:700;cursor:pointer}
.faq details p{padding:0 16px 16px;color:var(--muted)}
.foot{padding-block:48px 32px;background:var(--soft);border-top:1px solid var(--line)}
.links{display:flex;flex-wrap:wrap;gap:4px 20px;margin-top:20px}
.links a{display:inline-block;padding-block:10px;font-weight:700}
.small{margin-top:12px;color:var(--muted);font-size:14px}
@media (min-width:900px){
.hero{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);align-items:center;column-gap:48px;padding-block:24px 64px}
.intro{grid-column:1;grid-row:1}
.art{grid-column:2;grid-row:1/span 2;width:min(420px,100%);padding-top:56px}
.art .kat{width:290px}
.art .bubble{max-width:230px;font-size:16px}
.qr{display:flex;grid-column:1;grid-row:2;align-items:center;gap:16px;width:fit-content;padding:14px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
.qr img{display:block;border-radius:8px}
.qr figcaption{max-width:12em;font-weight:700}
.sec{padding-block:72px}
.grid2{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:56px;align-items:start}
.stage{grid-template-columns:240px minmax(0,1fr);align-items:center;gap:28px}
.phone{width:240px}
.cards{grid-template-columns:1fr 1fr}
}
`;

export function renderPage(lang, { texts, cat, facts: f }) {
  const t = texts[lang];
  const vals = { mapMb: fmtNum(f.mapMb, lang), date: fmtDate(f.checked, lang), start: fmtNum(f.start, lang), perKm: fmtNum(f.perKm, lang), min: fmtNum(f.min, lang), roadPct: fmtNum(f.roadPct, lang) };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (m, k) => { if (!(k in vals)) throw new Error(`${lang}: unknown placeholder ${m}`); return vals[k]; });
  const x = (s) => esc(fill(s));
  const app = lang === 'tr' ? '../' : '../?lang=' + lang;
  const url = BASE + 'tanitim/' + pageFile(lang);
  const script = SCRIPT.replace(/\r/g, '').replace('__LINES__', () => JSON.stringify(t.cat.lines.map(fill)).replace(/</g, '\\u003c'));
  const hash = crypto.createHash('sha256').update(script, 'utf8').digest('base64');
  const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
  const langItems = LANGS.map((o) => {
    const attrs = `lang="${o}"${o === 'ar' ? ' dir="rtl"' : ''}`;
    return `<li>${o === lang ? `<span aria-current="page" ${attrs}>${NATIVE[o]}</span>` : `<a href="${pageFile(o)}" hreflang="${o}" ${attrs}>${NATIVE[o]}</a>`}</li>`;
  }).join('');
  const head = (s) => `<div class="head"><p class="kick">${x(s.kicker)}</p><h2>${x(s.title)}</h2></div>`;
  const steps = t.steps.items;
  const safeIco = [I.taxi, I.phone, I.pin, I.say];

  const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'">
<meta name="color-scheme" content="light dark">
<title>${x(t.meta.title)}</title>
<meta name="description" content="${x(t.meta.description)}">
<link rel="canonical" href="${url}">
${LANGS.map((o) => `<link rel="alternate" hreflang="${o}" href="${BASE}tanitim/${pageFile(o)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${BASE}tanitim/${pageFile('en')}">
<meta property="og:type" content="website">
<meta property="og:title" content="${x(t.meta.title)}">
<meta property="og:description" content="${x(t.meta.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${BASE}icons/icon-512.png">
<link rel="icon" href="../icons/icon-192.png">
${ld({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Aigato', url: BASE, description: fill(t.meta.description), applicationCategory: 'TravelApplication', operatingSystem: 'Web', inLanguage: lang, offers: { '@type': 'Offer', price: '0', priceCurrency: 'TRY' } })}
${ld({ '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: lang, mainEntity: t.faq.items.map((q) => ({ '@type': 'Question', name: fill(q.q), acceptedAnswer: { '@type': 'Answer', text: fill(q.a) } })) })}
<style>${cat.css}${CSS}</style>
</head>
<body>
<header class="wrap top">
<span class="brand"><img src="../icons/icon-192.png" alt="" width="32" height="32">Aigato</span>
<div class="tools">
<details class="pick"><summary aria-label="${x(t.foot.languages)}: ${lang.toUpperCase()}">${ico(I.globe, 18)}<span>${lang.toUpperCase()}</span></summary><ul>${langItems}</ul></details>
<a class="sos" href="${app}#yardim">${x(t.nav.sos)}</a>
</div>
</header>
<main>
<section class="wrap hero">
<div class="art"><div class="glow"></div><p class="bubble" aria-live="polite">${x(t.hero.bubble)}</p><div class="kat" role="button" tabindex="0" aria-label="Aigato">${cat.svg}</div><button type="button" class="halt" aria-pressed="false" aria-label="${x(t.cat.stop)}" title="${x(t.cat.stop)}">${ico(I.pause, 20)}</button></div>
<div class="intro">
<h1>${emph(fill(t.hero.title))}</h1>
<p class="lead">${x(t.hero.lead)}</p>
<p class="ctas"><a class="btn" href="${app}">${x(t.hero.cta)}</a><a class="btn ghost" href="#steps">${x(t.hero.how)}</a></p>
<p class="note">${x(t.hero.note)}</p>
<ul class="badges">${t.hero.badges.map((b, i) => `<li>${ico([I.taxi, I.phone, I.pin][i], 16)}${x(b)}</li>`).join('')}</ul>
</div>
<figure class="qr"><img src="img/qr.svg" alt="${x(t.hero.qr)}" width="148" height="148"><figcaption>${x(t.hero.qr)}</figcaption></figure>
</section>
<section class="sec" id="steps"><div class="wrap grid2">
${head(t.steps)}
<div>
<div class="tabs" role="tablist">${steps.map((s, i) => `<button type="button" role="tab" id="tab-${i + 1}" aria-controls="step-${i + 1}" aria-selected="${i === 0}" data-src="img/step${i + 1}.webp" data-alt="${x(s.alt)}"><span class="n">${i + 1}</span>${x(s.title)}</button>`).join('')}</div>
<div class="stage">
<div class="phone"><img src="img/step1.webp" alt="${x(steps[0].alt)}" width="390" height="844"></div>
<div class="panels">${steps.map((s, i) => `<p role="tabpanel" id="step-${i + 1}" aria-labelledby="tab-${i + 1}">${x(s.text)}</p>`).join('')}</div>
</div>
<div class="inst"><p><b>${x(t.steps.iphone)}</b>${x(t.steps.iphoneHow)}</p><p><b>${x(t.steps.android)}</b>${x(t.steps.androidHow)}</p></div>
</div>
</div></section>
<section class="sec"><div class="wrap grid2">
${head(t.safety)}
<ul class="cards">${t.safety.cards.map((c, i) => `<li class="card"><span class="ico${i === 1 ? ' red' : ''}">${ico(safeIco[i])}</span><div><h3>${x(c.title)}</h3><p>${x(c.text)}</p>${i === 0 ? `<p class="warn">${x(t.safety.taxiNote)}</p>` : ''}</div></li>`).join('')}</ul>
</div></section>
<section class="sec"><div class="wrap grid2">
${head(t.features)}
<ul class="feats">${t.features.items.map((it, i) => `<li>${ico(FEAT[i])}<h3>${x(it.title)}</h3><p>${x(it.text)}</p></li>`).join('')}</ul>
</div></section>
<section class="sec"><div class="wrap grid2">
${head(t.cat)}
<div class="meet"><div class="art mini"><p class="bubble" aria-live="polite"></p><div class="kat" role="button" tabindex="0" aria-label="Aigato">${cat.svg}</div></div><ul class="tips">${t.cat.tips.map((s) => `<li>${x(s)}</li>`).join('')}</ul></div>
</div></section>
<section class="sec" id="langs"><div class="wrap grid2">
${head(t.langs)}
<ul class="langs">${langItems}</ul>
</div></section>
<section class="sec"><div class="wrap grid2">
${head(t.privacy)}
<div><ul class="priv">${t.privacy.items.map((s) => `<li>${x(s)}</li>`).join('')}</ul><p class="muted">${x(t.privacy.text)}</p></div>
</div></section>
<section class="sec"><div class="wrap grid2">
${head(t.faq)}
<div class="faq">${t.faq.items.map((q, i) => `<details${i === 0 ? ' open' : ''}><summary>${x(q.q)}</summary><p>${x(q.a)}</p></details>`).join('')}</div>
</div></section>
</main>
<footer class="foot"><div class="wrap">
<h2>${x(t.foot.title)}</h2>
<p><a class="btn" href="${app}">${x(t.foot.cta)}</a></p>
<p class="links"><a href="${app}#ayarlar">${x(t.foot.report)}</a><a href="../gizlilik.html">${x(t.foot.privacy)}</a><a href="#langs">${x(t.foot.languages)}</a></p>
<p class="small">${x(t.foot.note)}</p>
</div></footer>
<script>${script}</script>
</body>
</html>
`;
  return html.replace(/\r\n?/g, '\n');   // the source may be checked out with CRLF; output is always LF
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL('..', import.meta.url);
  const ctx = { texts: readTexts(), cat: readCat(fs.readFileSync(new URL('cat.js', root), 'utf8')), facts: facts(root) };
  fs.mkdirSync(new URL('tanitim/', root), { recursive: true });
  for (const l of LANGS) fs.writeFileSync(new URL('tanitim/' + pageFile(l), root), renderPage(l, ctx));
  console.log('ok ' + LANGS.length + ' pages');
}
