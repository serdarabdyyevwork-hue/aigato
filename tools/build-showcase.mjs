// Builds the 7-language showcase page (tanitim/). Text lives in tools/showcase/<lang>.json, source en.json.
// Run: node tools/build-showcase.mjs
import fs from 'node:fs';
import path from 'node:path';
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

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Page generation comes in later tasks.
}
