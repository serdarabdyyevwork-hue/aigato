// Docs must not name a secret, setting or binding the code never reads (README once told people to set ANTHROPIC_API_KEY,
// which nothing reads). Every ALL_CAPS_NAME in a Markdown file must be read somewhere:
//   server/src/*.js        env.NAME
//   server/wrangler.toml   NAME = ... ([vars]), binding = "NAME", name = "NAME" (comments ignored)
//   .github/workflows      secrets.NAME, env.NAME, $NAME, NAME: (comments ignored)
//   other .js / .mjs       process.env.NAME, or NAME declared (NAME = ...) outside // comments
// Prints only names, never values. Exit code 1 when a doc names something unknown.
// Run: node tools/check-docs.mjs            (all *.md files)
//      node tools/check-docs.mjs --self-test (shows a fake secret in a doc is caught)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', '.git', '.wrangler', 'dist']);
const NAME = /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/g;

function files(dir, ext, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, ext, out);
    else if (ext.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}
const read = (p) => fs.readFileSync(p, 'utf8');
const grab = (text, re, set) => { for (const m of text.matchAll(re)) set.add(m[1]); };
const noHash = (t) => t.replace(/(^|\s)#.*$/gm, '$1');
// shortcut: drops "//" not after : or a quote (keeps URLs); a "//" mid-string can hide a declaration on that line.
const noSlash = (t) => t.replace(/(^|[^:'"])\/\/.*$/gm, '$1');

function known() {
  const set = new Set();
  for (const f of files(path.join(root, 'server', 'src'), ['.js'])) grab(read(f), /\benv\.([A-Z][A-Z0-9_]*)/g, set);
  const toml = noHash(read(path.join(root, 'server', 'wrangler.toml')));
  grab(toml, /^\s*([A-Z][A-Z0-9_]*)\s*=/gm, set);
  grab(toml, /^\s*(?:binding|name)\s*=\s*"([A-Z][A-Z0-9_]*)"/gm, set);
  for (const f of files(path.join(root, '.github', 'workflows'), ['.yml', '.yaml'])) {
    const y = noHash(read(f));
    grab(y, /\b(?:secrets|env)\.([A-Z][A-Z0-9_]*)/g, set);
    grab(y, /\$\{?([A-Z][A-Z0-9_]*)/g, set);
    grab(y, /^\s*([A-Z][A-Z0-9_]*):/gm, set);
  }
  for (const f of files(root, ['.js', '.mjs'])) {
    if (f.startsWith(path.join(root, 'server', 'src'))) continue;
    const js = noSlash(read(f));
    grab(js, /process\.env\.([A-Z][A-Z0-9_]*)/g, set);
    grab(js, /\b([A-Z][A-Z0-9]*_[A-Z0-9_]+)\s*=(?!=)/g, set);
  }
  return set;
}

// Returns [{ file, line, name }] for names a doc mentions and no code reads.
function drift(docs, names = known()) {
  const out = [];
  for (const [file, text] of docs) {
    text.split('\n').forEach((l, i) => {
      for (const m of l.matchAll(NAME)) if (!names.has(m[0])) out.push({ file, line: i + 1, name: m[0] });
    });
  }
  return out;
}

if (process.argv.includes('--self-test')) {
  const names = known();
  for (const n of ['GEMINI_API_KEY', 'IP_HASH_SECRET', 'ADMIN_TOKEN', 'VAPID_PRIVATE', 'ADMIN_LIMITER', 'CLOUDFLARE_API_TOKEN', 'HEAVY_BASE']) assert(names.has(n), n + ' should be known');
  const bad = drift([['fake.md', 'Run `npx wrangler secret put ANTHROPIC_API_KEY`.\nAlso set GEMINI_API_KEY.']], names);
  assert.deepStrictEqual(bad, [{ file: 'fake.md', line: 1, name: 'ANTHROPIC_API_KEY' }]);
  console.log('self-test ok: fake ANTHROPIC_API_KEY caught, GEMINI_API_KEY passed (' + names.size + ' names read by code)');
} else {
  const docs = files(root, ['.md']).map((f) => [path.relative(root, f).replace(/\\/g, '/'), read(f)]);
  const bad = drift(docs);
  for (const b of bad) console.log(`${b.file}:${b.line}: ${b.name} is named in the docs but no code reads it`);
  console.log(bad.length ? `${bad.length} unknown name(s) in ${docs.length} doc(s)` : `ok: every name in ${docs.length} doc(s) is read by the code`);
  process.exitCode = bad.length ? 1 : 0;
}
