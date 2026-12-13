// Copies the site into dist/ for Cloudflare Pages: no server code, tools or CI files, and no file over Pages' 25 MiB
// limit (those are fetched from GitHub Pages, see HEAVY_BASE in app.js). Run: node tools/cf-dist.mjs
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(ROOT, 'dist'), SKIP = new Set(['.git', '.github', 'server', 'tools', 'node_modules', 'dist', 'screenshots']);
const MAX = 25 * 1024 * 1024;
fs.rmSync(OUT, { recursive: true, force: true });
let n = 0, left = [];
const keep = (src) => {
  const st = fs.statSync(src); if (st.isDirectory()) return true;
  if (st.size > MAX) { left.push(path.relative(ROOT, src)); return false; }
  n++; return true;
};
for (const e of fs.readdirSync(ROOT)) if (!SKIP.has(e)) fs.cpSync(path.join(ROOT, e), path.join(OUT, e), { recursive: true, filter: keep });
console.log(`dist/: ${n} files; left on GitHub Pages: ${left.join(', ')}`);
