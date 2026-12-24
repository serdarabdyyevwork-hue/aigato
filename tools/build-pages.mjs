// Builds one plain web page per place and language so search engines can find the app:
// someone who searches "Topkapı Sarayı salı açık mı" lands on yer/topkapi.html, which opens the app at that place.
//   yer/<id>.html (tr), yer/<id>.<lang>.html (en ru de ar fr es), yer/index[.<lang>].html (a landing page per language),
//   hub pages (closed on a weekday, one per category, free entry), sitemap.xml (send it once in Google Search Console;
//   robots.txt would not help: crawlers read it only at the root of github.io, which this site does not own)
// Other languages come from tools/i18n/<lang>.json (see tools/i18n.mjs); a place gets a page in one only when
// the language passes the alignment check below and the place's note is really translated.
// The showcase pages (tanitim/) are also listed in sitemap.xml and linked from yer/index*.html, so they must exist first.
// Run after data/istanbul.json or the translations change:  node tools/build-showcase.mjs && node tools/build-pages.mjs
import fs from 'node:fs';
import assert from 'node:assert';
import { BASE, LANGS, pageFile, readTexts } from './build-showcase.mjs';

const root = new URL('..', import.meta.url);
const data = JSON.parse(fs.readFileSync(new URL('data/istanbul.json', root), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const EXTRA = ['ru', 'de', 'ar', 'fr', 'es'];
const NATIVE = { tr: 'Türkçe', en: 'English', ru: 'Русский', de: 'Deutsch', ar: 'العربية', fr: 'Français', es: 'Español' };
const DAYS = {
  tr: ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ru: ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'],
  de: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
};
const DAY_SLUG = { tr: ['pazar', 'pazartesi', 'sali', 'carsamba', 'persembe', 'cuma', 'cumartesi'], en: DAYS.en.map((d) => d.toLowerCase()) };
const T = {
  tr: { title: (n) => n + ', İstanbul: saatler, giriş ücreti', titleAir: (n) => n + ', İstanbul: ulaşım, nasıl gidilir', titleStay: (n) => n + ', İstanbul: konum, nasıl gidilir', city: 'İstanbul', shut: 'Kapalı:', closed: 'Kapalı günler', fees: 'Giriş', check: 'doğrulanacak', checked: 'son kontrol', visit: 'Gezme süresi', min: 'dk', open: 'Uygulamada aç: harita, yol tarifi, internetsiz rota', near: 'Yakındaki yerler', all: 'Tüm yerler', map: 'Haritada gör', src: 'kaynak', lead: 'Ücretsiz İstanbul gezi rehberi: internetsiz harita, rota, ulaşım.',
    idxTitle: "İstanbul'da gezilecek yerler: saat ve ücretler", idxH1: "İstanbul'da gezilecek yerler", idxDesc: (n) => `İstanbul'da ${n} yer: açılış saatleri, giriş ücretleri, kapalı günler ve nasıl gidilir.`,
    hubs: 'Listeler', byDay: 'Kapalı günlere göre', byCat: 'Kategorilere göre',
    dayTitle: (d) => `İstanbul'da ${d} günü kapalı yerler`, dayDesc: (d, n) => `İstanbul'da ${d} günü kapalı ${n} yer: açılış saatleri ve giriş ücretleri. Gezinizi buna göre planlayın.`,
    catTitle: (c, n) => `${c}, İstanbul: ${n} yer`, catDesc: (c, n) => `İstanbul'da ${n} yer, kategori: ${c}. Açılış saatleri, giriş ücretleri, kapalı günler ve haritada konum.`,
    freeTitle: "İstanbul'da ücretsiz gezilecek yerler", freeDesc: (n) => `İstanbul'da girişi ücretsiz ${n} yer: açılış saatleri, kapalı günler ve haritada konum.` },
  en: { title: (n) => n + ', Istanbul: hours, tickets', titleAir: (n) => n + ', Istanbul: transport, getting there', titleStay: (n) => n + ', Istanbul: location, getting there', city: 'Istanbul', shut: 'Closed on', closed: 'Closed on', fees: 'Tickets', check: 'to be verified', checked: 'last checked', visit: 'Time to visit', min: 'min', open: 'Open in the app: map, directions, offline route', near: 'Nearby places', all: 'All places', map: 'See on the map', src: 'source', lead: 'Free Istanbul travel guide: offline map, routes, transport.',
    idxTitle: 'Places to visit in Istanbul: hours and tickets', idxH1: 'Places to visit in Istanbul', idxDesc: (n) => `${n} places in Istanbul: opening hours, tickets, closed days and how to get there.`,
    hubs: 'Lists', byDay: 'By closed day', byCat: 'By category',
    dayTitle: (d) => `Places closed on ${d} in Istanbul`, dayDesc: (d, n) => `${n} Istanbul places closed on ${d}s: opening hours and tickets, so you can plan your days around them.`,
    catTitle: (c, n) => `${c} in Istanbul: ${n} places`, catDesc: (c, n) => `${n} places in Istanbul in the category ${c}: opening hours, tickets, closed days and map location.`,
    freeTitle: 'Free places to visit in Istanbul', freeDesc: (n) => `${n} places in Istanbul with free entry: opening hours, closed days and map location.` },
  ru: { title: (n) => n + ', Стамбул: часы работы, билеты', titleAir: (n) => n + ', Стамбул: транспорт, как добраться', titleStay: (n) => n + ', Стамбул: расположение, как добраться', city: 'Стамбул', shut: 'Выходной:', closed: 'Выходные дни', fees: 'Билеты', check: 'требует проверки', checked: 'проверено', visit: 'Время на осмотр', min: 'мин', open: 'Открыть в приложении: карта, маршрут, офлайн-навигация', near: 'Рядом', all: 'Все места', map: 'Показать на карте', src: 'источник', lead: 'Бесплатный путеводитель по Стамбулу: офлайн-карта, маршруты, транспорт.',
    idxTitle: 'Что посмотреть в Стамбуле: часы работы и билеты', idxH1: 'Что посмотреть в Стамбуле', idxDesc: (n) => `${n} мест в Стамбуле: часы работы, цены билетов, выходные дни и как добраться.`, hubs: 'Списки', byDay: 'По выходным дням', byCat: 'По категориям' },
  de: { title: (n) => n + ', Istanbul: Öffnungszeiten, Tickets', titleAir: (n) => n + ', Istanbul: Verkehr, Anreise', titleStay: (n) => n + ', Istanbul: Lage, Anreise', city: 'Istanbul', shut: 'Geschlossen:', closed: 'Ruhetage', fees: 'Eintritt', check: 'noch zu prüfen', checked: 'zuletzt geprüft', visit: 'Besuchsdauer', min: 'Min.', open: 'In der App öffnen: Karte, Wegbeschreibung, Offline-Route', near: 'In der Nähe', all: 'Alle Orte', map: 'Auf der Karte ansehen', src: 'Quelle', lead: 'Kostenloser Istanbul-Reiseführer: Offline-Karte, Routen, Verkehr.',
    idxTitle: 'Sehenswürdigkeiten in Istanbul: Öffnungszeiten, Tickets', idxH1: 'Sehenswürdigkeiten in Istanbul', idxDesc: (n) => `${n} Orte in Istanbul: Öffnungszeiten, Eintrittspreise, Ruhetage und Anfahrt.`, hubs: 'Listen', byDay: 'Nach Ruhetag', byCat: 'Nach Kategorie' },
  ar: { title: (n) => n + '، إسطنبول: ساعات العمل والتذاكر', titleAir: (n) => n + '، إسطنبول: المواصلات وكيفية الوصول', titleStay: (n) => n + '، إسطنبول: الموقع وكيفية الوصول', city: 'إسطنبول', shut: 'مغلق:', closed: 'أيام الإغلاق', fees: 'التذاكر', check: 'يحتاج إلى تحقق', checked: 'آخر تحقق', visit: 'مدة الزيارة', min: 'دقيقة', open: 'افتح في التطبيق: خريطة، اتجاهات، مسار بدون إنترنت', near: 'أماكن قريبة', all: 'كل الأماكن', map: 'اعرض على الخريطة', src: 'المصدر', lead: 'دليل سفر مجاني لإسطنبول: خريطة بدون إنترنت، مسارات، مواصلات.',
    idxTitle: 'أماكن للزيارة في إسطنبول: الساعات والتذاكر', idxH1: 'أماكن للزيارة في إسطنبول', idxDesc: (n) => `${n} مكانًا في إسطنبول: ساعات العمل، أسعار التذاكر، أيام الإغلاق وكيفية الوصول.`, hubs: 'قوائم', byDay: 'حسب يوم الإغلاق', byCat: 'حسب الفئة' },
  fr: { title: (n) => n + ', Istanbul : horaires, billets', titleAir: (n) => n + ', Istanbul : transports, accès', titleStay: (n) => n + ', Istanbul : situation, accès', city: 'Istanbul', shut: 'Fermé :', closed: 'Jours de fermeture', fees: 'Billets', check: 'à vérifier', checked: 'vérifié le', visit: 'Durée de visite', min: 'min', open: "Ouvrir dans l'app : carte, itinéraire, trajet hors ligne", near: 'À proximité', all: 'Tous les lieux', map: 'Voir sur la carte', src: 'source', lead: "Guide de voyage gratuit d'Istanbul : carte hors ligne, itinéraires, transports.",
    idxTitle: 'Que voir à Istanbul : horaires et billets', idxH1: 'Que voir à Istanbul', idxDesc: (n) => `${n} lieux à Istanbul : horaires, prix des billets, jours de fermeture et accès.`, hubs: 'Listes', byDay: 'Par jour de fermeture', byCat: 'Par catégorie' },
  es: { title: (n) => n + ', Estambul: horarios, entradas', titleAir: (n) => n + ', Estambul: transporte, cómo llegar', titleStay: (n) => n + ', Estambul: ubicación, cómo llegar', city: 'Estambul', shut: 'Cerrado:', closed: 'Días de cierre', fees: 'Entradas', check: 'por verificar', checked: 'verificado', visit: 'Tiempo de visita', min: 'min', open: 'Abrir en la app: mapa, cómo llegar, ruta sin conexión', near: 'Cerca', all: 'Todos los lugares', map: 'Ver en el mapa', src: 'fuente', lead: 'Guía de viaje gratuita de Estambul: mapa sin conexión, rutas, transporte.',
    idxTitle: 'Qué ver en Estambul: horarios y entradas', idxH1: 'Qué ver en Estambul', idxDesc: (n) => `${n} lugares en Estambul: horarios, precios de entradas, días de cierre y cómo llegar.`, hubs: 'Listas', byDay: 'Por día de cierre', byCat: 'Por categoría' }
};
// Hub page texts (closed on a weekday, category, free entry) for the other languages.
Object.assign(T.ru, { dayTitle: (d) => `Выходной день — ${d}: что закрыто в Стамбуле`, dayDesc: (d, n) => `Выходной день — ${d}. Места в Стамбуле, закрытые в этот день (${n}): часы работы и билеты для планирования поездки.`,
  catTitle: (c, n) => `${c} в Стамбуле (${n})`, catDesc: (c, n) => `Категория «${c}» в Стамбуле (${n}): часы работы, билеты, выходные дни и место на карте.`,
  freeTitle: 'Бесплатные места в Стамбуле', freeDesc: (n) => `Места в Стамбуле с бесплатным входом (${n}): часы работы, выходные дни и место на карте.` });
Object.assign(T.de, { dayTitle: (d) => `Am ${d} geschlossen: Orte in Istanbul`, dayDesc: (d, n) => `${n} Orte in Istanbul sind am ${d} geschlossen: Öffnungszeiten und Tickets für die Planung Ihrer Reise.`,
  catTitle: (c, n) => `${c} in Istanbul: ${n} Orte`, catDesc: (c, n) => `${n} Orte in Istanbul, Kategorie ${c}: Öffnungszeiten, Tickets, Ruhetage und Lage auf der Karte.`,
  freeTitle: 'Kostenlose Sehenswürdigkeiten in Istanbul', freeDesc: (n) => `${n} Orte in Istanbul mit freiem Eintritt: Öffnungszeiten, Ruhetage und Lage auf der Karte.` });
Object.assign(T.ar, { dayTitle: (d) => `أماكن مغلقة يوم ${d} في إسطنبول`, dayDesc: (d, n) => `${n} من الأماكن في إسطنبول مغلقة يوم ${d}: ساعات العمل والتذاكر لتخطيط رحلتك.`,
  catTitle: (c, n) => `${c} في إسطنبول: ${n} من الأماكن`, catDesc: (c, n) => `${n} من الأماكن في إسطنبول ضمن فئة ${c}: ساعات العمل، التذاكر، أيام الإغلاق والموقع على الخريطة.`,
  freeTitle: 'أماكن مجانية للزيارة في إسطنبول', freeDesc: (n) => `${n} من الأماكن في إسطنبول بدخول مجاني: ساعات العمل، أيام الإغلاق والموقع على الخريطة.` });
Object.assign(T.fr, { dayTitle: (d) => `Lieux fermés le ${d} à Istanbul`, dayDesc: (d, n) => `${n} lieux d'Istanbul fermés le ${d} : horaires et billets pour organiser vos journées.`,
  catTitle: (c, n) => `${c} à Istanbul : ${n} lieux`, catDesc: (c, n) => `${n} lieux à Istanbul, catégorie ${c} : horaires, billets, jours de fermeture et position sur la carte.`,
  freeTitle: 'Lieux gratuits à visiter à Istanbul', freeDesc: (n) => `${n} lieux à Istanbul en entrée libre : horaires, jours de fermeture et position sur la carte.` });
Object.assign(T.es, { dayTitle: (d) => `Lugares cerrados el ${d} en Estambul`, dayDesc: (d, n) => `${n} lugares de Estambul cierran el ${d}: horarios y entradas para planificar tus días.`,
  catTitle: (c, n) => `${c} en Estambul: ${n} lugares`, catDesc: (c, n) => `${n} lugares en Estambul, categoría ${c}: horarios, entradas, días de cierre y ubicación en el mapa.`,
  freeTitle: 'Lugares gratis para visitar en Estambul', freeDesc: (n) => `${n} lugares en Estambul con entrada gratuita: horarios, días de cierre y ubicación en el mapa.` });
const file = (id, l) => id + (l === 'tr' ? '' : '.' + l) + '.html';

// Same mapping as tools/i18n.mjs build: content[i] translates tools/i18n/source.json content[i] (an English text).
const source = JSON.parse(fs.readFileSync(new URL('tools/i18n/source.json', root), 'utf8'));
const TR = {}, RAW = {};
for (const l of EXTRA) {
  TR[l] = {};
  const f = new URL('tools/i18n/' + l + '.json', root);
  RAW[l] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).content || [] : [];
  RAW[l].forEach((v, i) => { if (source.content[i] !== undefined && v) TR[l][source.content[i]] = v; });
}
// The list is matched by position, so one missing line shifts everything after it. A language is trusted only when
// it has every line and nearly all lines with numbers keep them; the few that do not write "19th" or "2" as words.
const digits = (s) => (String(s).match(/\d/g) || []).join('');
const ALIGNED = {};
for (const l of EXTRA) {
  const num = source.content.map((s, i) => [s, RAW[l][i]]).filter(([s]) => digits(s));
  const ok = num.filter(([s, v]) => v && digits(v) === digits(s)).length;
  ALIGNED[l] = RAW[l].length === source.content.length && source.content.every((s, i) => RAW[l][i]) && ok >= num.length * 0.9;
  if (!ALIGNED[l]) console.warn(l + ': translations not aligned, no pages (' + ok + '/' + num.length + ' number lines match)');
}
const fits = (en, v) => !!v && v.length <= en.length * 3 + 20;
const tx = (o, l) => {
  if (!o) return '';
  if (l === 'tr' || l === 'en') return o[l] || o.en || o.tr || '';
  const v = ALIGNED[l] && TR[l][o.en];
  return fits(o.en, v) ? v : (o.en || o.tr || '');
};
const realTr = (o, l) => { const v = TR[l][o.en]; return fits(o.en, v) && v !== o.en; };

const km = (a, b) => { const r = (x) => x * Math.PI / 180, h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const ID = /^[a-z0-9-]+$/;
const places = data.places.filter((p) => ID.test(p.id));
const langsOf = (p) => LANGS.filter((l) => l === 'tr' || l === 'en' || (ALIGNED[l] && p.name && p.note && fits(p.name.en, TR[l][p.name.en]) && realTr(p.note, l)));
const LANGS_OF = new Map(places.map((p) => [p.id, langsOf(p)]));
const OG_IMG = BASE + (fs.existsSync(new URL('icons/icon-512.png', root)) ? 'icons/icon-512.png' : 'icons/icon-192.png');
const SUFFIX = ' | Aigato';
const withSuffix = (t) => (t.length + SUFFIX.length <= 60 ? t + SUFFIX : t);
// Cut at a word boundary to <= max chars, with "…" only when cut; the assert keeps it from ending mid-word.
function clip(s, max = 155) {
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,.;:–-]+$/, '');
  assert(head.length < max && s.startsWith(head) && /[\s,.;:–-]/.test(s[head.length]), 'mid-word cut: ' + head);
  return head + '…';
}
// Free only when every fee line says just "Free" / "Free entry" (no "to be verified", no prices); empty fees prove nothing.
const FREE = /^Free( entry)?( \(open area\))?\.?$/;
const isFree = (p) => (p.fees || []).length > 0 && p.fees.every((f) => FREE.test((f.en || '').trim()));
const isPaid = (p) => !isFree(p) && (p.fees || []).some((f) => /\d.*(TL|€|\$|£)|(TL|€|\$|£)\s*\d/.test(f.en || ''));

const CSS = 'body{font:16px/1.5 system-ui,sans-serif;max-width:680px;margin:0 auto;padding:16px;color:#1d1d1f}a{color:#0b57d0}.cat{display:inline-block;color:#fff;border-radius:6px;padding:2px 8px;font-size:14px}.btn{display:inline-block;background:#0b57d0;color:#fff;padding:12px 16px;border-radius:10px;text-decoration:none;margin:12px 0}li{margin:4px 0}small{color:#666}';
const ldTag = (ld) => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
// alts: [[lang, file], ...] of the same page in every language that exists; x-default is the English one.
function head(l, title, desc, f, alts, extra = '') {
  const url = BASE + 'yer/' + f, xd = (alts.find((a) => a[0] === 'en') || alts[0])[1];
  return `<!DOCTYPE html>
<html lang="${l}"${l === 'ar' ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${url}"><meta property="og:image" content="${OG_IMG}">
${alts.map(([al, af]) => `<link rel="alternate" hreflang="${al}" href="${BASE}yer/${af}">`).join('')}<link rel="alternate" hreflang="x-default" href="${BASE}yer/${xd}">
<link rel="icon" href="../icons/icon-192.png"><style>${CSS}</style>
${extra}</head><body>`;
}
const switcher = (l, alts) => alts.filter((a) => a[0] !== l).map(([al, af]) => `<a href="${af}" hreflang="${al}" lang="${al}">${NATIVE[al]}</a>`).join(' · ');
const altsFor = (ls, f) => ls.map((l) => [l, f(l)]);
const INDEX_LANGS = LANGS.filter((l) => l === 'tr' || l === 'en' || places.some((p) => LANGS_OF.get(p.id).includes(l)));
const indexFile = (l) => file('index', l);
const INDEX_ALTS = altsFor(INDEX_LANGS, indexFile);

function page(p, l) {
  const t = T[l], name = tx(p.name, l), cat = data.categories[p.cat] || {}, ls = LANGS_OF.get(p.id), alts = altsFor(ls, (x) => file(p.id, x));
  const fees = (p.fees || []).map((f) => `<li>${esc(tx(f, l))}${f.verified ? '' : ` <small>(${t.check})</small>`}${f.checked ? ` <small>(${t.checked} ${esc(f.checked)}${f.source ? `, <a href="${esc(f.source)}" rel="nofollow noopener">${t.src}</a>` : ''})</small>` : ''}</li>`).join('');
  // Nearby links stay in this language when the other place has a page in it, otherwise English.
  const near = places.filter((q) => q.id !== p.id).map((q) => [km(p, q), q]).sort((a, b) => a[0] - b[0]).slice(0, 6)
    .map(([d, q]) => { const ql = LANGS_OF.get(q.id).includes(l) ? l : 'en'; return `<li><a href="${file(q.id, ql)}">${esc(tx(q.name, ql))}</a> <small>${d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1) + ' km'}</small></li>`; }).join('');
  const closed = p.closedDays && p.closedDays.length ? `${t.shut} ${p.closedDays.map((d) => DAYS[l][d]).join(', ')}.` : '';
  // Tourists search the foreign-visitor price, so that fee goes first; the opening hours come from the note.
  const pf = p.fees || [], fee = pf.find((f) => /yabancı|foreign/i.test((f.tr || '') + (f.en || ''))) || pf[0];
  const hours = (tx(p.note, l).match(/\d{1,2}[:.]\d{2}\s*[–-]\s*\d{1,2}[:.]\d{2}/) || [''])[0];
  const first = fee ? [hours, tx(fee, l)].filter(Boolean).join('. ') : tx(p.note, l);
  const desc = clip([`${name}, ${p.district}, ${t.city}.`, closed, first].filter(Boolean).join(' '));
  // airports and hotels have no opening hours or tickets
  const title = withSuffix((p.cat === 'havalimani' ? t.titleAir : p.cat === 'otel' ? t.titleStay : t.title)(name));
  const url = BASE + 'yer/' + file(p.id, l);
  const place = { '@type': p.cat === 'otel' ? 'Hotel' : 'TouristAttraction', '@id': url + '#place', name, description: tx(p.note, l),
    address: { '@type': 'PostalAddress', addressLocality: p.district, addressRegion: 'İstanbul', addressCountry: 'TR' },
    geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lng },
    ...(isFree(p) ? { isAccessibleForFree: true } : isPaid(p) ? { isAccessibleForFree: false } : {}),
    ...(p.image ? { image: p.image } : {}), ...(p.web ? { url: p.web } : {}) };
  const crumbs = { '@type': 'BreadcrumbList', itemListElement: [['Aigato', BASE], [t.all, BASE + 'yer/' + indexFile(INDEX_LANGS.includes(l) ? l : 'en')], [name, url]]
    .map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: u })) };
  return head(l, title, desc, file(p.id, l), alts, ldTag({ '@context': 'https://schema.org', '@graph': [place, crumbs] }) + '\n') + `
<p><a href="../">Aigato</a> · <a href="${indexFile(INDEX_LANGS.includes(l) ? l : 'en')}">${t.all}</a> · ${switcher(l, alts)}</p>
<span class="cat" style="background:${esc(cat.color || '#555')}">${esc(tx(cat, l))} · ${esc(p.district)}</span>
<h1>${esc(name)}</h1>
<p>${esc(tx(p.note, l))}</p>
${p.closedDays && p.closedDays.length ? `<p><b>${t.closed}:</b> ${p.closedDays.map((d) => DAYS[l][d]).join(', ')}</p>` : ''}
${fees ? `<h2>${t.fees}</h2><ul>${fees}</ul>` : ''}
${p.visitMin ? `<p><b>${t.visit}:</b> ~${p.visitMin} ${t.min}</p>` : ''}
<a class="btn" href="../?yer=${p.id}${l === 'tr' ? '' : '&amp;lang=' + l}">${t.open}</a>
<p><a href="https://www.openstreetmap.org/?mlat=${p.lat}&amp;mlon=${p.lng}#map=17/${p.lat}/${p.lng}" rel="noopener">${t.map}</a></p>
<h2>${t.near}</h2><ul>${near}</ul>
<p><small>${t.lead}</small></p>
</body></html>
`;
}

// Hub pages (every language with place pages): one per weekday with closed places, one per category, one for free places.
const HUB_LANGS = INDEX_LANGS;
const hubFile = (tr, base) => (l) => (l === 'tr' ? tr : base + '.' + l + '.html');
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const hubs = [];
for (let d = 0; d < 7; d++) {
  const ps = places.filter((p) => (p.closedDays || []).includes(d));
  if (ps.length) hubs.push({ ps, file: hubFile(`kapali-${DAY_SLUG.tr[d]}.html`, `closed-${DAY_SLUG.en[d]}`), title: (l) => T[l].dayTitle(DAYS[l][d]), desc: (l) => T[l].dayDesc(DAYS[l][d], ps.length), group: 'byDay', label: (l) => DAYS[l][d] });
}
for (const [k, c] of Object.entries(data.categories)) {
  const ps = places.filter((p) => p.cat === k);
  if (ps.length) hubs.push({ ps, file: hubFile(`kategori-${slug(k)}.html`, `category-${slug(c.en)}`), title: (l) => T[l].catTitle(tx(c, l), ps.length), desc: (l) => T[l].catDesc(tx(c, l), ps.length), group: 'byCat', label: (l) => tx(c, l) });
}
const freePs = places.filter(isFree);
if (freePs.length) hubs.push({ ps: freePs, file: hubFile('ucretsiz.html', 'free'), title: (l) => T[l].freeTitle, desc: (l) => T[l].freeDesc(freePs.length), group: null, label: (l) => T[l].freeTitle });

const list = (ps, l) => ps.slice().sort((a, b) => tx(a.name, l).localeCompare(tx(b.name, l), l))
  .map((p) => `<li><a href="${file(p.id, LANGS_OF.get(p.id).includes(l) ? l : 'en')}">${esc(tx(p.name, l))}</a> <small>${esc(tx(data.categories[p.cat], l))} · ${esc(p.district)}</small></li>`).join('');
function hubPage(h, l) {
  const alts = altsFor(HUB_LANGS, h.file), title = h.title(l);
  return head(l, withSuffix(title), clip(h.desc(l)), h.file(l), alts) + `
<p><a href="../">Aigato</a> · <a href="${indexFile(l)}">${T[l].all}</a> · ${switcher(l, alts)}</p>
<h1>${esc(title)}</h1><ul>${list(h.ps, l)}</ul>
<p><small>${T[l].lead}</small></p>
</body></html>
`;
}
// Footer link to the showcase page: the showcase page title, in the page's language, English when that language has no showcase.
const SHOW = readTexts(), SHOW_LANGS = LANGS.filter((l) => SHOW[l]);
function indexPage(l) {
  const t = T[l], ps = places.filter((p) => LANGS_OF.get(p.id).includes(l)), hl = HUB_LANGS.includes(l) ? l : 'en', sl = SHOW_LANGS.includes(l) ? l : 'en';
  const hubLinks = (g) => hubs.filter((h) => h.group === g).map((h) => `<a href="${h.file(hl)}">${esc(h.label(hl))}</a>`).join(' · ');
  const free = hubs.find((h) => h.group === null);
  return head(l, withSuffix(t.idxTitle), clip(t.idxDesc(ps.length)), indexFile(l), INDEX_ALTS) + `
<p><a href="../">Aigato</a> · ${switcher(l, INDEX_ALTS)}</p>
<h1>${esc(t.idxH1)}</h1>
<h2>${t.hubs}</h2>
<p><b>${t.byDay}:</b> ${hubLinks('byDay')}</p>
<p><b>${t.byCat}:</b> ${hubLinks('byCat')}</p>
<p><b>${t.routes}:</b> ${routes.map((r) => { const rl = ROUTE_LANGS.includes(l) ? l : 'en'; return `<a href="${routeFile(r, rl)}">${esc(tx(r.name, rl))}</a>`; }).join(' · ')}</p>
${free ? `<p><a href="${free.file(hl)}">${esc(free.label(hl))}</a></p>` : ''}
<ul>${list(ps, l)}</ul>
<p><a href="../tanitim/${pageFile(sl)}">${esc(SHOW[sl].meta.title)}</a></p>
</body></html>
`;
}

// Ready routes: yer/rota-<id>[.<lang>].html, the page a shared link opens. Chat apps read its og: tags for the preview card;
// the button opens the app at ?rota=<id>. Route names, intros and legs are in the translated content; the meta chips are not, so they are left out.
Object.assign(T.tr, { rTitle: (n) => `${n}: İstanbul gezi rotası`, rOpen: 'Bu rotayı uygulamada aç: harita, durak durak yol tarifi', rStops: 'Duraklar', routes: 'Hazır rotalar' });
Object.assign(T.en, { rTitle: (n) => `${n}: a ready route in Istanbul`, rOpen: 'Open this route in the app: map, stop-by-stop directions', rStops: 'Stops', routes: 'Ready routes' });
Object.assign(T.ru, { rTitle: (n) => `${n}: готовый маршрут по Стамбулу`, rOpen: 'Открыть маршрут в приложении: карта, путь от остановки к остановке', rStops: 'Остановки', routes: 'Готовые маршруты' });
Object.assign(T.de, { rTitle: (n) => `${n}: fertige Route durch Istanbul`, rOpen: 'Route in der App öffnen: Karte, Weg von Halt zu Halt', rStops: 'Stationen', routes: 'Fertige Routen' });
Object.assign(T.ar, { rTitle: (n) => `${n}: مسار جاهز في إسطنبول`, rOpen: 'افتح هذا المسار في التطبيق: خريطة واتجاهات من محطة إلى أخرى', rStops: 'المحطات', routes: 'مسارات جاهزة' });
Object.assign(T.fr, { rTitle: (n) => `${n} : itinéraire prêt à Istanbul`, rOpen: "Ouvrir l'itinéraire dans l'app : carte, trajet d'étape en étape", rStops: 'Étapes', routes: 'Itinéraires prêts' });
Object.assign(T.es, { rTitle: (n) => `${n}: ruta lista por Estambul`, rOpen: 'Abrir la ruta en la app: mapa, indicaciones de parada en parada', rStops: 'Paradas', routes: 'Rutas listas' });
const routes = data.routes.filter((r) => ID.test(r.id));
const ROUTE_LANGS = LANGS.filter((l) => l === 'tr' || l === 'en' || ALIGNED[l]);
const routeFile = (r, l) => file('rota-' + r.id, l);
function routePage(r, l) {
  const t = T[l], name = tx(r.name, l), alts = altsFor(ROUTE_LANGS, (x) => routeFile(r, x)), url = BASE + 'yer/' + routeFile(r, l);
  const stops = r.stops.filter((s) => s.place && places.some((p) => p.id === s.place)).map((s) => places.find((p) => p.id === s.place));
  const items = r.stops.map((s) => {
    if (s.leg) return `<li><small>${esc(tx(s.leg, l))}</small></li>`;
    const p = places.find((q) => q.id === s.place);
    if (!p) return '';
    const pl = LANGS_OF.get(p.id).includes(l) ? l : 'en';
    return `<li><b>${esc(s.time || '')}</b> <a href="${file(p.id, pl)}">${esc(tx(p.name, pl))}</a> <small>${esc(p.district)}</small></li>`;
  }).join('');
  const desc = clip(`${tx(r.intro, l)} ${stops.map((p) => tx(p.name, l)).join(', ')}.`);
  const trip = { '@context': 'https://schema.org', '@type': 'TouristTrip', '@id': url + '#trip', name, description: tx(r.intro, l),
    itinerary: { '@type': 'ItemList', itemListElement: stops.map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'TouristAttraction', name: tx(p.name, l) } })) } };
  const card = `<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(t.rTitle(name))}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${OG_IMG}">\n`;
  return head(l, withSuffix(t.rTitle(name)), desc, routeFile(r, l), alts, card + ldTag(trip) + '\n') + `
<p><a href="../">Aigato</a> · <a href="${indexFile(INDEX_LANGS.includes(l) ? l : 'en')}">${t.all}</a> · ${switcher(l, alts)}</p>
<h1>${esc(name)}</h1>
<p>${esc(tx(r.intro, l))}</p>
<a class="btn" href="../?rota=${r.id}${l === 'tr' ? '' : '&amp;lang=' + l}">${t.rOpen}</a>
<h2>${t.rStops}</h2><ul>${items}</ul>
<p><small>${t.lead}</small></p>
</body></html>
`;
}

const yer = new URL('yer/', root);
fs.mkdirSync(yer, { recursive: true });
for (const f of fs.readdirSync(yer)) if (f.endsWith('.html')) fs.unlinkSync(new URL(f, yer));   // places that were removed
const entries = [[BASE, null]];   // [url, alts, folder of the alts' files, default yer/]
const write = (f, html, alts) => { fs.writeFileSync(new URL(f, yer), html); entries.push([BASE + 'yer/' + f, alts]); };
const count = Object.fromEntries(LANGS.map((l) => [l, 0]));
for (const p of places) {
  const ls = LANGS_OF.get(p.id), alts = altsFor(ls, (x) => file(p.id, x));
  for (const l of ls) { write(file(p.id, l), page(p, l), alts); count[l]++; }
}
for (const l of INDEX_LANGS) write(indexFile(l), indexPage(l), INDEX_ALTS);
for (const h of hubs) for (const l of HUB_LANGS) write(h.file(l), hubPage(h, l), altsFor(HUB_LANGS, h.file));
for (const r of routes) for (const l of ROUTE_LANGS) write(routeFile(r, l), routePage(r, l), altsFor(ROUTE_LANGS, (x) => routeFile(r, x)));
for (const l of SHOW_LANGS) entries.push([BASE + 'tanitim/' + pageFile(l), altsFor(SHOW_LANGS, pageFile), 'tanitim/']);
entries.push([BASE + 'sss.html', null]);

const day = (data.updated || new Date().toISOString()).slice(0, 10);
const xd = (alts) => (alts.find((a) => a[0] === 'en') || alts[0])[1];
fs.writeFileSync(new URL('sitemap.xml', root), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
  + entries.map(([u, alts, dir = 'yer/']) => `<url><loc>${u}</loc><lastmod>${day}</lastmod>${alts ? alts.map(([al, af]) => `<xhtml:link rel="alternate" hreflang="${al}" href="${BASE}${dir}${af}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${BASE}${dir}${xd(alts)}"/>` : ''}</url>`).join('\n') + '\n</urlset>\n');

// Self-check of what was just written.
const onDisk = (u) => { assert(u.startsWith(BASE), 'foreign url ' + u); const rel = u.slice(BASE.length); return rel === '' || fs.existsSync(new URL(rel, root)); };
for (const f of fs.readdirSync(yer).filter((x) => x.endsWith('.html'))) {
  const html = fs.readFileSync(new URL(f, yer), 'utf8');
  const canon = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
  assert.strictEqual(canon.length, 1, f + ': canonical count');
  assert.strictEqual(canon[0][1], BASE + 'yer/' + f, f + ': canonical is not itself');
  for (const [, u] of html.matchAll(/hreflang="[^"]+" href="([^"]+)"/g)) assert(onDisk(u), f + ': hreflang target missing ' + u);
  for (const [, j] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(j);
  const desc = html.match(/<meta name="description" content="([^"]*)">/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  assert(desc.length <= 155, f + ': description ' + desc.length + ' chars');
  // A route page needs the preview card and a button that opens that same route in the app.
  const rid = (f.match(/^rota-([a-z0-9-]+?)(\.[a-z]{2})?\.html$/) || [])[1];
  if (rid) {
    for (const tag of ['og:title', 'og:description', 'og:image']) assert(html.includes(`<meta property="${tag}" content="`), f + ': no ' + tag);
    assert(html.includes('<meta name="twitter:card" content="summary">'), f + ': no twitter:card');
    assert(html.includes(`href="../?rota=${rid}`) && routes.some((r) => r.id === rid), f + ': button does not open route ' + rid);
  }
}
const sm = fs.readFileSync(new URL('sitemap.xml', root), 'utf8');
for (const [, u] of sm.matchAll(/(?:<loc>|href=")([^<"]+)/g)) assert(onDisk(u), 'sitemap url missing on disk: ' + u);
const skipped = EXTRA.map((l) => l + ' skipped ' + places.filter((p) => !LANGS_OF.get(p.id).includes(l)).length).join(', ');
console.log(places.length + ' places; pages ' + LANGS.map((l) => l + ' ' + count[l]).join(', ') + ' (' + skipped + '); index ' + INDEX_LANGS.join('/')
  + '; hubs ' + hubs.length + ' x ' + HUB_LANGS.length + '; routes ' + routes.length + ' x ' + ROUTE_LANGS.length + '; ' + entries.length + ' urls; self-check OK');
