// Run: node tools/showcase.test.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, readTexts, emph, readCat, facts, fmtNum, fmtDate } from './build-showcase.mjs';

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
