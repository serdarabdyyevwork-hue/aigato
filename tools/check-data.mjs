// Weekly data check: finds what may have gone stale, so the owner checks it before tourists notice.
// 1. Fees checked more than STALE_DAYS ago or before this new year (most fees change on 1 January), and places with no checked fee at all (count only).
// 2. closedDates of a holiday that has passed: the next year's date is missing.
// 3. Links (place web site, fee source) that answer 404/410/5xx or do not answer: the page moved, the facts may have too.
// Prints a Markdown report; exit code 1 when something needs a look (the GitHub workflow then opens an issue).
// Run: node tools/check-data.mjs [--no-links]
import fs from 'node:fs';

const STALE_DAYS = 120;
const data = JSON.parse(fs.readFileSync(new URL('../data/istanbul.json', import.meta.url), 'utf8'));
const today = new Date();
const name = (p) => (p.name && (p.name.tr || p.name.en)) || p.id;

const stale = [], never = [], iso = today.toISOString().slice(0, 10);
const past = data.places.filter((p) => (p.closedDates || []).some((d) => d.length === 10 && d < iso)).map((p) => `- ${name(p)} (\`${p.id}\`)`);
for (const p of data.places) {
  const dates = (p.fees || []).map((f) => f.checked).filter(Boolean).sort();
  if (!dates.length) { never.push(p); continue; }
  const days = Math.floor((today - new Date(dates[0] + 'T12:00:00Z')) / 864e5);
  if (days > STALE_DAYS || dates[0].slice(0, 4) < iso.slice(0, 4)) stale.push(`- ${name(p)} (\`${p.id}\`): en eski kontrol ${dates[0]}, ${days} gün önce`);
}

const links = new Map();   // url -> place names
for (const p of data.places) {
  for (const u of [p.web, ...(p.fees || []).map((f) => f.source)]) {
    if (typeof u === 'string' && /^https?:\/\//.test(u)) links.set(u, [...(links.get(u) || []), name(p)]);
  }
}

async function status(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (data check)' } });
      if (method === 'GET' || ![403, 405, 501].includes(r.status)) return r.status;   // some sites refuse HEAD only
    } catch { if (method === 'GET') return 'no answer'; }
  }
}
const broken = [];
if (!process.argv.includes('--no-links')) {
  const list = [...links.keys()];
  for (let i = 0; i < list.length; i += 8) {
    await Promise.all(list.slice(i, i + 8).map(async (u) => {
      const s = await status(u);
      // 403/429 are bot blocks, not proof the page is gone: not reported. Turkish state sites (İBB, *.gov.tr) drop
      // connections from abroad, where this check runs, so silence from them is not reported either.
      const abroadBlocked = /(^|\.)(ibb\.istanbul|gov\.tr)$/.test(new URL(u).hostname);
      if (s === 404 || s === 410 || (s === 'no answer' && !abroadBlocked) || s >= 500) broken.push(`- ${s}: ${u} (${[...new Set(links.get(u))].join(', ')})`);
    }));
  }
}

const out = [`# Veri kontrolü ${today.toISOString().slice(0, 10)}`, ''];
out.push(`## Bozuk link (${broken.length})`, ...(broken.length ? broken.sort() : ['Yok.']), '');
out.push(`## Bayram tarihi geçmiş, yenisi yazılmamış yer (${past.length})`, ...(past.length ? past : ['Yok.']), '');
out.push(`## ${STALE_DAYS} günden eski ya da geçen yıldan kalma fiyat kontrolü (${stale.length})`, ...(stale.length ? stale : ['Yok.']), '');
out.push(`## Fiyatı hiç kaynaktan kontrol edilmemiş yer: ${never.length} / ${data.places.length}`, '');
console.log(out.join('\n'));
process.exitCode = broken.length || stale.length || past.length ? 1 : 0;
