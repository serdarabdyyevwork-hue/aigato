// Keeps the İBB transit data up to date without a person in the loop (run nightly by tools/nightly-data.ps1).
//
//   node tools/auto-data.mjs           -> checks İBB Açık Veri; rebuilds only what changed; exit 0 = fine, 1 = stopped
//   node tools/auto-data.mjs --force   -> rebuilds everything once (to test the whole chain)
//
// For each dataset it asks the İBB open data portal (CKAN API) when its files last changed and compares that with
// tools/data-state.json. Only on a change: download, run the existing builder, and check the result against the old
// file (gate() below). If every check passes, the new files stay and sw.js gets a new CACHE so phones refresh.
// If a check fails, the old files are put back and the script exits 1 (the workflow then opens an issue).
// Rail (rail.json) is not here: it changes about once a year and its builder also rewrites istanbul.json.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://data.ibb.gov.tr/api/3/action/package_show?id=';
const STATE = path.join(root, 'tools', 'data-state.json');
const force = process.argv.includes('--force');

// File name the builder expects <- [dataset, resource id]. A .zip is unpacked into the same folder.
const JOBS = [
  {
    name: 'Vapur (ferry.json)', builder: 'tools/build-ferry.mjs', outputs: ['data/ferry.json'],
    files: {
      'routes.csv': ['public-transport-gtfs-data', '36b554c7-cae0-4b7e-978f-fc6a43664e88'],
      'trips.csv': ['public-transport-gtfs-data', 'dcee1700-e59f-4a5f-8009-f602045a4507'],
      'stops.csv': ['public-transport-gtfs-data', 'd1f7c258-bbc1-406f-9ab2-7a7c1797c673'],
      'stop_times.csv': ['public-transport-gtfs-data', 'ac646b83-3b6f-4ca2-afb4-9071ab44d9af'],
    },
  },
  {
    name: 'Otobüs, minibüs, dolmuş (transit.json)', builder: 'tools/build-transit.mjs', outputs: ['data/transit.json', 'data/transit-geo.json'],
    files: {
      'routes.csv': ['iett-gtfs-verisi', '46dbe388-c8c2-45c4-ac72-c06953de56a2'],
      'trips.csv': ['iett-gtfs-verisi', '7ff49bdd-b0d2-4a6e-9392-b598f77f5070'],
      'stops.csv': ['iett-gtfs-verisi', '2299bc82-983b-4bdf-8520-5cef8c555e29'],
      'stop_times.zip': ['iett-gtfs-verisi', '80401c1c-c240-4a32-8f40-ef697100a681'],
      'iett_lines.geojson': ['iett-hat-guzergahlari', '4ccb4d29-c2b6-414a-b324-d2c9962b18e2'],
      'minibus_lines.geojson': ['minibus-hatlari-verisi', '9083216b-7afd-4eae-a242-cf5b09f748f4'],
      'minibus_stops.geojson': ['minibus-duraklari-verisi', '0d4fbb9f-cd5f-4005-aa57-6bb76db3fc58'],
      'dolmus_lines.geojson': ['taksi-dolmus-hatlari-verisi', '1a1fdf1e-60c9-46a4-b169-ca51adcd9d6c'],
      'dolmus_stops.geojson': ['taksi-dolmus-duraklari-verisi', 'ac77adc1-11ed-4f3e-a05d-136c9185e510'],
    },
    // The app shows these as "data as of"; they follow the source files.
    env: (r) => ({ BUS_DATE: r['iett-gtfs-verisi/80401c1c-c240-4a32-8f40-ef697100a681'].date, MINI_DATE: r['minibus-hatlari-verisi/9083216b-7afd-4eae-a242-cf5b09f748f4'].date }),
  },
];

// A new file is kept only if it looks like the old one. Real network changes are small;
// a half-downloaded or reshaped source shows up as a big jump.
export function gate(oldJson, newJson, oldBytes, newBytes) {
  const why = [];
  if (newBytes < oldBytes * 0.7 || newBytes > oldBytes * 1.4) why.push('boyut ' + oldBytes + ' -> ' + newBytes);
  // A file that is one list (transit-geo.json) is checked as a whole; otherwise each list inside it.
  const lists = Array.isArray(oldJson) ? { liste: [oldJson, newJson] } : Object.fromEntries(Object.keys(oldJson).map((k) => [k, [oldJson[k], newJson[k]]]));
  for (const [k, [o, n]] of Object.entries(lists)) {
    if (!Array.isArray(o)) continue;
    const a = o.length, b = Array.isArray(n) ? n.length : -1;
    if (b <= 0) why.push(k + ' boş ya da yok');
    else if (b < a * 0.85 || b > a * 1.2) why.push(k + ' sayısı ' + a + ' -> ' + b);
  }
  return why;
}

async function meta(dataset) {
  const r = await fetch(API + dataset, { signal: AbortSignal.timeout(60000) });
  const j = await r.json();
  if (!j.success) throw new Error('İBB API: ' + dataset);
  return j.result.resources;
}
// curl, not fetch: the İETT route file is about 250 MB and the connection to İBB drops now and then.
function download(url, file) {
  // The address comes from the city's data service and the result is published by itself: only that site, only https.
  if (!/^https:\/\/data\.ibb\.gov\.tr\//.test(url)) throw new Error('beklenmeyen indirme adresi: ' + url);
  execFileSync('curl', ['-fsSL', '--proto', '=https', '--proto-redir', '=https', '--retry', '4', '--retry-all-errors', '--retry-delay', '20', '-m', '1800', '-o', file, url]);
}
function bumpCache() {
  const f = path.join(root, 'sw.js'), s = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, s.replace(/const CACHE = 'rota-v(\d+)';/, (m, n) => "const CACHE = 'rota-v" + (+n + 1) + "';"));
}

async function main() {
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
  const firstRun = !Object.keys(state).length;
  const res = {}, cache = {};
  for (const job of JOBS) for (const [ds, id] of Object.values(job.files)) {
    if (!cache[ds]) cache[ds] = await meta(ds);
    const r = cache[ds].find((x) => x.id === id);
    if (!r) throw new Error('İBB kaynağı bulunamadı: ' + ds + ' ' + id);
    const lm = r.last_modified || r.created;
    res[ds + '/' + id] = { url: r.url, lm, date: lm.slice(0, 10) };
  }
  let changed = 0;
  const failed = [];
  for (const job of JOBS) {
    const keys = Object.values(job.files).map(([ds, id]) => ds + '/' + id);
    // First run only records what is online now: the files in the repo were built from it by hand.
    if (firstRun && !force) { keys.forEach((k) => { state[k] = res[k].lm; }); continue; }
    if (!force && keys.every((k) => state[k] === res[k].lm)) { console.log(job.name + ': değişiklik yok'); continue; }
    console.log(job.name + ': yeni kaynak, yeniden üretiliyor');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ibb-'));
    const backup = job.outputs.map((o) => [o, fs.readFileSync(path.join(root, o))]);
    try {
      for (const [file, [ds, id]] of Object.entries(job.files)) {
        const to = path.join(dir, file);
        download(res[ds + '/' + id].url, to);
        if (file.endsWith('.zip')) execFileSync('unzip', ['-o', '-q', to, '-d', dir]);
      }
      execFileSync(process.execPath, [path.join(root, job.builder), dir], { cwd: root, stdio: 'inherit', env: { ...process.env, ...(job.env ? job.env(res) : {}) } });
      const why = [];
      for (const [o, oldBuf] of backup) {
        const nb = fs.readFileSync(path.join(root, o));
        why.push(...gate(JSON.parse(oldBuf), JSON.parse(nb), oldBuf.length, nb.length).map((w) => o + ': ' + w));
      }
      if (why.length) throw new Error('güvenlik kontrolü geçmedi:\n  ' + why.join('\n  '));
      keys.forEach((k) => { state[k] = res[k].lm; });
      changed++;
    } catch (e) {
      backup.forEach(([o, buf]) => fs.writeFileSync(path.join(root, o), buf));   // keep the old, working data
      failed.push(job.name + ': ' + e.message);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  if (changed) bumpCache();
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
  if (failed.length) { console.log('# Otomatik veri güncellemesi durdu\n\nEski veri yerinde kaldı.\n\n- ' + failed.join('\n- ')); process.exit(1); }
  console.log(firstRun && !force ? 'İlk çalışma: kaynak tarihleri kaydedildi.' : changed + ' veri seti güncellendi.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => { console.log('# Otomatik veri güncellemesi durdu\n\n' + e.message); process.exit(1); });
}
