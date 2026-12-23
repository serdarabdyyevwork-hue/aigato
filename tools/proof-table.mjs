#!/usr/bin/env node
// Prints the data-backed proof-point rows of company/playbooks/content.md.
// usage: node tools/proof-table.mjs <product-repo> [content.md]   (2nd arg: also report stale rows)
//        node tools/proof-table.mjs --selftest
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
import { pathToFileURL } from 'node:url';

// shortcut: short labels are hand-picked for the first 4 routes, update when route order changes
const LABEL = { yarimada: 'Historic Peninsula', galata: 'Galata', kadikoy: 'Kadıköy', yesil: 'Green Istanbul' };

export function rows(d) {
  const t = d.fares.taxi, tr = d.fares.transit;
  const head = d.routes.slice(0, 4).map((r, i) => `${LABEL[r.id] ?? r.id} ${r.stops.length}${i ? '' : ' stops'}`);
  return [
    [`${d.routes.length} routes (${head.join(', ')}, others)`, `\`routes[]\` ids ${d.routes.map(r => r.id).join(', ')}`, `file \`updated\` ${d.updated}`],
    [`${d.places.length} places, ${d.markets.length} markets`, '`places[]`, `markets[]`', d.updated],
    [`Taxi: start ${t.start} TL, ${t.perKm} TL/km, minimum ${t.min} TL, official İBB tariff`, '`fares.taxi` (start, perKm, min, source)', `checked ${t.checked}`],
    ['Transit fares: Istanbulkart, single ticket, Karaköy–Kadıköy ferry', `\`fares.transit\` (verified:${tr.verified})`, `checked ${tr.checked}`],
    ['Airport lines', '`airportLines`', `checked ${d.airportLines.checked}`],
  ];
}
const md = r => `| ${r.join(' | ')} |`;
const key = c => c.replace(/ ids .*| \(.*/, ''); // source cell minus the volatile part

// match doc rows by source cell; report doc row + true row
export function stale(gen, doc) {
  const have = doc.split('\n').filter(l => l.startsWith('|')).map(l => l.split('|').slice(1, -1).map(s => s.trim()));
  return gen.flatMap(g => {
    const h = have.find(r => key(r[1]) === key(g[1]));
    return !h ? [`MISSING in doc: ${md(g)}`] : h.every((c, i) => c === g[i]) ? [] : [`STALE: ${md(h)}\n  TRUE: ${md(g)}`];
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--selftest') {
    const d = { updated: 'D', routes: [{ id: 'yarimada', stops: [1, 2] }, { id: 'x', stops: [] }], places: [1], markets: [],
      fares: { taxi: { start: 1, perKm: 2, min: 3, checked: 'T' }, transit: { verified: true, checked: 'R' } }, airportLines: { checked: 'A' } };
    const g = rows(d);
    assert.equal(g[0][0], '2 routes (Historic Peninsula 2 stops, x 0, others)');
    assert.deepEqual(stale(g, g.map(md).join('\n')), []);
    assert.equal(stale(g, md(g[1]).replace('1 places', '9 places')).length, 5); // 1 stale + 4 missing
    console.log('ok');
  } else {
    assert(process.argv[2], 'usage: proof-table.mjs <product-repo> [content.md]');
    const g = rows(JSON.parse(readFileSync(`${process.argv[2]}/data/istanbul.json`, 'utf8')));
    console.log('| Claim | Source in data | Date |\n|---|---|---|\n' + g.map(md).join('\n'));
    if (process.argv[3]) {
      const s = stale(g, readFileSync(process.argv[3], 'utf8'));
      console.log(s.length ? '\n' + s.join('\n') : '\nNo stale rows.');
    }
  }
}
