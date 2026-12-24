// Run: node tools/showcase.test.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { LANGS, readTexts, emph, readCat, facts, fmtNum, fmtDate, BASE, pageFile } from './build-showcase.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'showcase');

function copyDir() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'showcase-'));
  for (const f of fs.readdirSync(dir)) fs.copyFileSync(path.join(dir, f), path.join(tmp, f));
  return tmp;
}
function withEdit(file, edit, fn) {
  const tmp = copyDir();
  try {
    const p = path.join(tmp, file);
    fs.writeFileSync(p, edit(fs.readFileSync(p, 'utf8')));
    fn(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
const ok = (name) => console.log('ok - ' + name);

const all = readTexts(dir);
assert.deepStrictEqual(Object.keys(all).sort(), [...LANGS].sort());
assert.strictEqual(LANGS.length, 7);
ok('readTexts reads the real folder, 7 languages');

withEdit('de.json', (s) => {
  const j = JSON.parse(s);
  delete j.safety.cards[1].text;
  return JSON.stringify(j);
}, (tmp) => {
  assert.throws(() => readTexts(tmp), (e) => e.message.includes('de') && e.message.includes('safety.cards.1.text'));
});
ok('missing key names language and key path');

withEdit('ru.json', (s) => s.replace('{date}', '{datum}'), (tmp) => {
  assert.throws(() => readTexts(tmp), (e) => e.message.includes('ru') && e.message.includes('{date}'));
});
ok('changed placeholder is caught');

withEdit('fr.json', (s) => s.replace('Aigato', 'Aigato \u2014'), (tmp) => {
  assert.throws(() => readTexts(tmp), /fr/);
});
ok('em dash is caught');

withEdit('es.json', (s) => s.replace('Aigato', 'Aigato \u2013'), (tmp) => {
  assert.throws(() => readTexts(tmp), /es/);
});
ok('en dash is caught');

withEdit('tr.json', (s) => {
  const j = JSON.parse(s);
  j.faq.items.pop();
  return JSON.stringify(j);
}, (tmp) => {
  assert.throws(() => readTexts(tmp), (e) => e.message.includes('tr') && e.message.includes('faq.items'));
});
ok('array length difference is caught');

for (const l of LANGS) {
  assert.strictEqual(all[l].cat.lines[0], all[l].hero.bubble, l);
  assert.ok(all[l].meta.description.length <= 150, l + ' description too long');
}
ok('cat.lines[0] equals hero.bubble; every description <= 150 chars');

assert.strictEqual(emph('Your *safe guide* to Istanbul.'), 'Your <span>safe guide</span> to Istanbul.');
assert.strictEqual(emph('A & B <i>'), 'A &amp; B &lt;i&gt;');
ok('emph');

const root = new URL('..', import.meta.url);
const catSrc = fs.readFileSync(new URL('cat.js', root), 'utf8');
const cat = readCat(catSrc);
assert.ok(cat.svg.startsWith('<svg') && cat.svg.includes('k-tail'));
assert.ok(cat.css.includes('.kat .k-tail') && !cat.css.includes('#cat '));
assert.ok(cat.css.includes('width:' + catSrc.match(/var SIZE = (\d+);/)[1] + 'px'));
ok('readCat: svg, scoped css, SIZE from cat.js');

assert.throws(() => readCat('var X = 1;'), /cat\.js: SVG not found/);
assert.throws(() => readCat('var SIZE = 1;\nvar SVG = \'a\';\n'), /cat\.js: CSS not found/);
ok('readCat throws when SVG or CSS is missing');

const fares = JSON.parse(fs.readFileSync(new URL('data/istanbul.json', root), 'utf8')).fares;
const mb = Number(fs.readFileSync(new URL('app.js', root), 'utf8').match(/var MAP_MB = (\d+);/)[1]);
assert.deepStrictEqual(facts(root), {
  start: fares.taxi.start, perKm: fares.taxi.perKm, min: fares.taxi.min, checked: fares.taxi.checked,
  roadPct: Math.round((fares.roadFactor - 1) * 100), mapMb: mb,
});
assert.deepStrictEqual(facts(root), { start: 71.94, perKm: 47.92, min: 230, checked: '2026-12-13', roadPct: 35, mapMb: 50 });
ok('facts read from istanbul.json and app.js');

assert.strictEqual(fmtNum(71.94, 'tr'), '71,94');
assert.strictEqual(fmtNum(71.94, 'en'), '71.94');
assert.strictEqual(fmtNum(71.94, 'ar'), '71.94');
ok('fmtNum: tr comma, en point, ar Latin digits');

assert.strictEqual(fmtDate('2026-12-13', 'en'), '13 Dec 2026');
ok('fmtDate en');

for (const n of ['step1', 'step2', 'step3']) {
  const f = new URL('tanitim/img/' + n + '.webp', root);
  assert.ok(fs.existsSync(f), n + '.webp missing');
  assert.ok(fs.statSync(f).size <= 80 * 1024, n + '.webp over 80 KB');
}
const qr = new URL('tanitim/img/qr.svg', root);
assert.ok(fs.existsSync(qr) && !fs.readFileSync(qr, 'utf8').includes('<script'), 'qr.svg missing or has a script');
ok('step images <= 80 KB, qr.svg has no script');

// Pages: run the build as CI does, then read what it wrote.
assert.strictEqual(BASE, 'https://serdarabdyyevwork-hue.github.io/aigato/');
assert.strictEqual(pageFile('tr'), 'index.html');
assert.strictEqual(pageFile('de'), 'index.de.html');
const built = execFileSync(process.execPath, [fileURLToPath(new URL('tools/build-showcase.mjs', root))], { encoding: 'utf8' });
assert.strictEqual(built.trim(), 'ok 7 pages');
const pages = {};
for (const l of LANGS) {
  const f = new URL('tanitim/' + pageFile(l), root);
  assert.ok(fs.existsSync(f), pageFile(l) + ' missing');
  pages[l] = fs.readFileSync(f, 'utf8');
}
ok('build writes 7 pages');

for (const l of LANGS) {
  const h = pages[l], m = h.match(/<html lang="([^"]+)" dir="([^"]+)">/);
  assert.ok(m, l + ': no <html lang dir>');
  assert.strictEqual(m[1], l);
  assert.strictEqual(m[2], l === 'ar' ? 'rtl' : 'ltr', l + ': dir');
  assert.ok(!h.includes('\r'), l + ': CR in output');
}
ok('lang is the page language, dir rtl only for ar, LF only');

for (const l of LANGS) {
  const h = pages[l];
  const alts = [...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)];
  assert.deepStrictEqual(alts.filter((a) => a[1] !== 'x-default').map((a) => a[1]).sort(), [...LANGS].sort(), l + ': hreflang set');
  for (const a of alts) if (a[1] !== 'x-default') assert.strictEqual(a[2], BASE + 'tanitim/' + pageFile(a[1]), l + ': hreflang ' + a[1]);
  const xd = alts.filter((a) => a[1] === 'x-default');
  assert.strictEqual(xd.length, 1, l + ': x-default count');
  assert.strictEqual(xd[0][2], BASE + 'tanitim/index.en.html');
  const canon = [...h.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
  assert.strictEqual(canon.length, 1, l + ': canonical count');
  assert.strictEqual(canon[0][1], BASE + 'tanitim/' + pageFile(l), l + ': canonical is not itself');
}
ok('7 hreflang links plus x-default, canonical is the page itself');

const linksTo = (h, text) => [...h.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].filter((m) => m[2] === text).map((m) => m[1]);
for (const l of LANGS) {
  const want = l === 'tr' ? '../' : '../?lang=' + l, h = pages[l];
  const open = [...linksTo(h, all[l].hero.cta), ...linksTo(h, all[l].foot.cta)];
  assert.ok(open.length >= 2, l + ': Open Aigato links missing');
  for (const u of open) assert.strictEqual(u, want, l + ': Open Aigato href');
  assert.deepStrictEqual(linksTo(h, all[l].foot.report), [want + '#ayarlar'], l + ': report link');
  assert.deepStrictEqual(linksTo(h, all[l].nav.sos), [want + '#yardim'], l + ': SOS link');
  assert.deepStrictEqual(linksTo(h, all[l].foot.privacy), ['../gizlilik.html'], l + ': privacy link');
  for (const o of LANGS) if (o !== l) assert.ok(h.includes(`href="${pageFile(o)}"`), l + ': no link to ' + o);
}
assert.deepStrictEqual([...new Set(linksTo(pages.de, all.de.hero.cta))], ['../?lang=de']);
assert.deepStrictEqual([...new Set(linksTo(pages.tr, all.tr.hero.cta))], ['../']);
ok('Open Aigato, SOS, report, privacy and language links');

for (const l of LANGS) {
  const h = pages[l];
  for (const [tag, name] of h.matchAll(/<(\w+)\b[^>]*>/g)) {
    if (name.toLowerCase() === 'a') continue;
    for (const [, u] of tag.matchAll(/\b(?:src|href)="(http[^"]*)"/g)) assert.ok(u.startsWith(BASE), l + ': foreign url ' + u);
  }
  assert.ok(!/<script[^>]*\ssrc=/.test(h), l + ': script src');
  assert.ok(!/<link rel="stylesheet"/.test(h), l + ': stylesheet link');
  assert.ok(!h.includes('@import'), l + ': @import');
}
ok('no foreign resources, no external script or stylesheet');

for (const l of LANGS) {
  const h = pages[l];
  const csp = h.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(csp, l + ': no CSP');
  const inline = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.strictEqual(inline.length, 1, l + ': inline script count');
  const hash = crypto.createHash('sha256').update(inline[0][1], 'utf8').digest('base64');
  assert.strictEqual(csp[1], `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'`, l + ': CSP');
}
ok('CSP hash matches the inline script');

for (const l of LANGS) {
  const ld = [...pages[l].matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const app = ld.find((x) => x['@type'] === 'SoftwareApplication'), faq = ld.find((x) => x['@type'] === 'FAQPage');
  assert.ok(app && faq && ld.length === 2, l + ': JSON-LD blocks');
  assert.strictEqual(app.name, 'Aigato');
  assert.strictEqual(app.applicationCategory, 'TravelApplication');
  assert.strictEqual(app.operatingSystem, 'Web');
  assert.strictEqual(app.inLanguage, l);
  assert.strictEqual(String(app.offers.price), '0');
  assert.strictEqual(app.offers.priceCurrency, 'TRY');
  assert.ok(!('aggregateRating' in app), l + ': rating');
  assert.strictEqual(faq.mainEntity.length, 5, l + ': FAQ count');
  assert.ok(!/\{\w+\}/.test(JSON.stringify(faq)), l + ': FAQ placeholder left');
}
ok('JSON-LD SoftwareApplication and FAQPage with 5 questions');

for (const s of ['71.94', '47.92', '230', '35%', '50 MB', '13 Dec 2026']) assert.ok(pages.en.includes(s), 'en page has no ' + s);
assert.ok(pages.tr.includes('71,94'), 'tr page has no 71,94');
for (const l of LANGS) {
  assert.ok(!/[\u2013\u2014]/.test(pages[l]), l + ': long dash');
  assert.ok(!/\{(mapMb|date|start|perKm|min|roadPct)\}/.test(pages[l]), l + ': placeholder left');
  assert.strictEqual((pages[l].match(/<details(?: open)?>/g) || []).length, 5, l + ': FAQ details');
  assert.ok(/<details open>/.test(pages[l]), l + ': first FAQ not open');
}
ok('numbers and date in place, no long dash, no placeholder, FAQ details');

for (const l of LANGS) {
  const css = pages[l].match(/<style>([\s\S]*?)<\/style>/)[1];
  const pan = css.lastIndexOf('.kat,.kat .k-all{touch-action:pan-y}');
  assert.ok(pan > css.lastIndexOf('touch-action:none'), l + ': page cats must let a vertical swipe scroll the page');
}
ok('cats keep touch-action pan-y after the copied cat css');

for (const l of LANGS) {
  assert.ok(pages[l].includes('class="halt" aria-pressed="false" aria-label="' + all[l].cat.stop + '"'), l + ': the moving cat needs a stop button in the page language');
  assert.strictEqual((pages[l].match(/class="kat" role="button" tabindex="0"/g) || []).length, 2, l + ': cats must work with the keyboard');
}
ok('moving cat: stop button and keyboard');

for (const l of LANGS) {
  const h = pages[l];
  const sum = h.match(/<summary aria-label="([^"]*)"[^>]*>[\s\S]*?<span>([^<]*)<\/span>/);
  assert.ok(sum, l + ': language summary');
  assert.ok(sum[1].toLowerCase().includes(sum[2].toLowerCase()), l + ': summary name "' + sum[1] + '" lacks visible text "' + sum[2] + '"');
  assert.ok(sum[1].includes(all[l].foot.languages), l + ': summary name not in page language');
  assert.ok(h.includes('<img src="img/qr.svg" alt="' + all[l].hero.qr + '"'), l + ': QR alt not in page language');
}
ok('language picker name contains its visible code, QR alt in page language');

// Wired into the site: sitemap and the place pages' landing page.
const siteRoot = path.join(dir, '..', '..');
const sitemap = fs.readFileSync(path.join(siteRoot, 'sitemap.xml'), 'utf8');
for (const l of LANGS) assert.ok(sitemap.includes(`<loc>${BASE}tanitim/${pageFile(l)}</loc>`), 'sitemap has no tanitim/' + pageFile(l));
assert.ok(sitemap.includes(`<loc>${BASE}sss.html</loc>`), 'sitemap has no sss.html');
ok('sitemap.xml lists all 7 tanitim pages and the FAQ page');
for (const l of LANGS) {
  const idx = fs.readFileSync(path.join(siteRoot, 'yer', l === 'tr' ? 'index.html' : `index.${l}.html`), 'utf8');
  assert.ok(idx.includes(`href="../tanitim/${pageFile(l)}"`), l + ': yer index has no link to its showcase page');
}
ok('every yer/index links to its own showcase page');

// Link purpose (WCAG 2.4.4): the yer/ footer link must be named for the showcase page it opens, not for the app.
const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
for (const l of ['en', 'tr']) {
  const idx = fs.readFileSync(path.join(siteRoot, 'yer', l === 'tr' ? 'index.html' : `index.${l}.html`), 'utf8');
  assert.deepStrictEqual(linksTo(idx, escHtml(all[l].meta.title)), ['../tanitim/' + pageFile(l)], l + ': yer footer link text is not the showcase meta.title');
}
ok('yer footer link text names the showcase page (meta.title)');
