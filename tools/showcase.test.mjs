// Run: node tools/showcase.test.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, readTexts, emph } from './build-showcase.mjs';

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
