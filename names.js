// Finds Istanbul place names in what was said or typed, in any of the app's languages: Cyrillic and Arabic letters, missing
// Turkish letters, case endings ("Taksim'e", "в Таксим") and small mishearings. Works on the phone, nothing is sent.
// RotaNames.find(text, {own: [{id, name, lng, lat, also: [...]}], near: {lng, lat}})
//   -> {best, sure, list, rest, mode}: best and list hold {id?, name, kind, lng, lat, q}; rest is the text without the name;
//      mode is true when only a word like "taxi" looked like the name (Taksim).
(function (root) {
  'use strict';
  var CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'o', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'c', ш: 's', щ: 's', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'u', я: 'a' };
  var ARA = { 'ا': 'a', 'أ': 'a', 'إ': 'i', 'آ': 'a', 'ب': 'b', 'ت': 't', 'ث': 's', 'ج': 'c', 'ح': 'h', 'خ': 'h', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 's', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'g', 'ف': 'f', 'ق': 'k', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'ة': 'a', 'و': 'u', 'ؤ': 'u', 'ي': 'i', 'ى': 'a', 'ئ': 'i', 'ء': '', 'پ': 'p', 'چ': 'c', 'ژ': 'j', 'گ': 'g' };
  // Letters and sounds the languages write differently become the same.
  function key(s) {
    s = String(s).toLocaleLowerCase('tr').replace(/['’`]/g, ' ').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/[ıİ]/g, 'i');
    s = s.replace(/[а-яё]/g, function (c) { return CYR[c]; }).replace(/[ء-يپچژگ]/g, function (c) { return c in ARA ? ARA[c] : ''; });
    s = s.normalize('NFD').replace(/[̀-ًͯ-ْ]/g, '').replace(/ß/g, 's').replace(/[^a-z0-9]+/g, ' ').trim();
    return s.replace(/tsch|tch|ch/g, 'c').replace(/sch|sh/g, 's').replace(/dsch|dzh|dj|zh|j/g, 'c').replace(/kh/g, 'h').replace(/gh/g, 'g').replace(/ph/g, 'f').replace(/th/g, 't')
      .replace(/x/g, 'ks').replace(/w/g, 'v').replace(/q|ck/g, 'k').replace(/oe/g, 'o').replace(/ue|ou|oo/g, 'u').replace(/ee/g, 'i').replace(/y/g, 'i').replace(/([a-z])\1+/g, '$1');
  }
  // The Arabic article ("the") is left out of names and questions alike: "المسجد الأزرق" and "مسجد أزرق" are the same place.
  function noAl(s) { return String(s).replace(/(^|\s)(?:ال|لل)(?=[ء-ي]{3})/g, '$1'); }
  // What may follow a short name: a case ending ("Moda'ya", "в Моде"), never the rest of another word ("голубой" is not Göllü).
  var ENDS = /^(?:[aeiou]|i[aeiu]|n[aeiu]|[dt][ae](?:n|ki)?|nd[ae]n?|n?[iu]n|[ie]?m|om|oi|ei|ov|l[aei]|il[ae]|l[ai]r\S*|e?s|e?n)$/;
  function bones(k) { return k.replace(/[aeiou ]/g, ''); }
  function set(s) { var o = {}; s.split(' ').forEach(function (w) { if (w) o[w] = 1; }); return o; }
  // Words that are part of a question, not of a name; and words that name a way of travelling.
  var FILL = set(key('beni bana biz bizi lütfen hadi haydi kedi canım nasıl nereden nerede gidebilirim giderim gideriz gidilir gitmek gidelim götür götürür götürsene götürebilir misin mısın istiyorum isterim yol yolu tarif tarifi et rota rotayı çiz göster en kısa kestirme rahat kolay güvenli düz yokuşsuz bir bu şu için ile ve ya da olan olsun oraya buraya yakın take me us to the a please cat how do can i we get go going want would like show way route directions from in at by with and my lead guide bring navigate там туда меня нас в на до к пожалуйста как мне нам доехать добраться пройти отвези проведи веди покажи маршрут хочу поехать пойти и по с bitte bring führ mich uns nach zu zum zur wie komme kommen ich wir zeig weg den die das der möchte will gehen fahren emmène moi nous à au aux la le les du de des comment aller je veux va svp montre itinéraire chemin llévame llevame a al la el los las cómo como llego ir voy quiero por favor muéstrame camino ruta هل كيف أصل اصل إلى الى خذني أوصلني من في على أريد اريد الذهاب من فضلك'));
  var MODE = set(key('taksi taksiyle taksiye taksiden taksici taxi cab такси taxis تاكسي metro metroyla метро مترو tramvay tramvayla tram трамвай otobüs otobüsle bus автобус autobus minibüs dolmuş araba arabayla arabam car auto voiture coche машина машине سيارة motor motosiklet motorla yürü yürüyerek yaya walk walking пешком marmaray tren train поезд zug vapur ferry'));
  var PLAIN = set(key('merkez park parkı restoran restaurant restoranı otel hotel cafe kafe cami camii camisi müze müzesi hastane hastanesi üniversite üniversitesi university okulu mahalle deniz sahil plaj balık çay kahve market eczane avm havalimanı havaalanı airport hospital istasyon liman kule köprü ada meydan çarşı pazar yeni eski güzel istanbul turkey türkiye medya moda değil bahçe ev okul hava su gün akşam sabah tarihi mosque museum palace tower beach bazaar ресторан отель кафе парк музей мечеть'));
  delete PLAIN.moda;
  var rows = null, wait = null;
  function load() {
    if (!wait) wait = fetch('data/names.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      rows = d.n.filter(function (r) { return r[0] !== 'İstanbul'; }).map(function (r) { return prep({ name: r[0], kind: r[1], lng: r[2] / 1e4, lat: r[3] / 1e4 }, [r[0]].concat(r[4] || [])); });
    }).catch(function () { wait = null; });
    return wait;
  }
  function prep(o, names) {
    var ks = {}; names.forEach(function (n) {
      var b = /^(.{3,}?)\s*\([^)]+\)\s*$/.exec(n);      // "Leanderturm (Kız Kulesi)": the name without its bracket is enough
      (b && !o.kind ? [n, b[1]] : [n]).forEach(function (z) {
        var k = key(noAl(String(z).replace(/\s+(Mahallesi|Mah\.|İstasyonu)$/, ''))), w = k.split(' '), i = 0;
        if (k.length > 2) ks[k] = 1;
        // Little words at the start are taken out of the question, so also out of the name: "The Marmara Taksim".
        while (FILL[w[i]]) i++;
        if (i && w.length - i > 1) ks[w.slice(i).join(' ')] = 1;
      });
    });
    o.keys = Object.keys(ks).map(function (k) { var j = k.replace(/ /g, ''); return { j: j, n: k.split(' ').length, t: k.split(' '), b: bones(j) }; });
    return o;
  }
  // Edit distance of k to the beginning of w; up to 5 letters may follow (case endings).
  function dist(k, w, max) {
    var n = Math.min(w.length, k.length + max), prev = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= k.length; i++) {
      var cur = [i], low = i;
      for (j = 1; j <= n; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (k.charAt(i - 1) === w.charAt(j - 1) ? 0 : 1)); if (cur[j] < low) low = cur[j]; }
      if (low > max) return null;
      prev = cur;
    }
    var best = null;
    for (j = 0; j <= n; j++) { var left = w.length - j; if (left <= 5 && prev[j] <= max && (!best || prev[j] + left * 0.12 < best.d + best.left * 0.12)) best = { d: prev[j], left: left }; }
    return best;
  }
  function room(L, kind) { if (kind >= 4) return 0; if (kind === 3) return L >= 9 ? 1 : 0; return L <= 4 ? 0 : L <= 6 ? 1 : L <= 9 ? 2 : 3; }
  var BONUS = [0.14, 0.1, 0.05, 0, -0.04];
  function search(tokens, pool, arabic) {
    var hits = [], wins = [], i, w, j;
    for (i = 0; i < tokens.length; i++) { j = ''; for (w = 1; w <= 6 && i + w <= tokens.length; w++) { j += tokens[i + w - 1]; wins.push({ i: i, w: w, j: j, b: arabic ? bones(j) : '' }); } }
    var heads = {}; tokens.forEach(function (z) { heads[z.charAt(0)] = 1; });
    pool.forEach(function (c) {
      var top = null;
      c.keys.forEach(function (k) {
        if ((PLAIN[k.j] && c.kind !== 0) || (c.kind >= 2 && k.j.length < (c.kind === 4 ? 7 : 5))) return;
        var max = room(k.j.length, c.kind);
        wins.forEach(function (x) {
          if (x.w > k.n + 1 || x.w < k.n - 1 || x.j.length < k.j.length - max) return;
          if (x.w > 1 && k.n === 1 && x.j.length > k.j.length + 2) return;
          var r = null;
          if (x.j.charAt(0) === k.j.charAt(0) || (max > 1 && x.j.charAt(1) === k.j.charAt(1))) r = dist(k.j, x.j, max);
          // Arabic leaves the short vowels out: compare the consonants.
          if (!r && arabic && k.b.length >= 3 && c.kind < 3 && x.b.indexOf(k.b) === 0 && x.b.length - k.b.length <= 1) r = { d: 1, left: x.b.length - k.b.length };
          if (!r || (k.j.length <= 4 && r.left > 4) || (k.j.length <= 5 && r.left && !ENDS.test(x.j.slice(-r.left)))) return;
          var q = 1 - 1.7 * r.d / k.j.length - 0.012 * r.left + 0.013 * Math.min(k.j.length, 16) + BONUS[c.kind] - (c.part && k.j !== c.full ? 0.02 : 0);
          q += 0.06 * (Math.min(x.w, k.n) - 1);
          if (!top || q > top.q) top = { c: c, q: q, d: r.d, L: k.j.length, i: x.i, w: x.w };
        });
      });
      // A long name of which only some words were said: "Medipol Mega" for "Medipol Mega Hastaneler Kompleksi".
      if (c.kind < 4) c.keys.forEach(function (k) {
        if (k.n < 2 || !heads[k.t[0].charAt(0)]) return;
        var at = -1, got = 0, own0 = 0, L = 0, d = 0, a, b;
        for (a = 0; a < k.t.length; a++) for (b = at < 0 ? 0 : at; b < tokens.length; b++) {
          if (at >= 0 && b > at + 4) break;
          var r = tokens[b].charAt(0) === k.t[a].charAt(0) && k.t[a].length > 2 ? dist(k.t[a], tokens[b], room(k.t[a].length, 1)) : null;
          if (r) { if (at < 0) { if (a) break; at = b; } var gen = PLAIN[k.t[a]] || PLAIN[tokens[b]] || /^(hastane|universite|havalimani|cami|muze|otel|park|okul)/.test(k.t[a]); got++; if (!gen) own0++; L += k.t[a].length * (gen ? 0.4 : 1); d += gen ? 0 : r.d; break; }
        }
        // Words like "hospital" alone do not name a place.
        if (got < 2 || (got < k.n && own0 < 1)) return;
        var q = 0.95 - 0.12 * (k.n - got) / k.n - 1.7 * d / L + 0.013 * Math.min(L, 16) + BONUS[c.kind] + 0.06 * (own0 ? own0 - 1 : 0) + (got === k.n ? 0.06 : 0);
        if (!top || q > top.q) top = { c: c, q: q, d: d, L: L, i: at, w: got };
      });
      if (top) hits.push(top);
    });
    return hits.sort(function (a, b) { return b.q - a.q; });
  }
  function km(a, b) { return Math.hypot((a.lng - b.lng) * 84, (a.lat - b.lat) * 111); }
  function find(text, o) {
    o = o || {};
    var arabic = /[ء-ي]/.test(text), words = String(text).split(/\s+/).filter(Boolean), tok = [];
    words.forEach(function (w, n) { key(noAl(w)).split(' ').forEach(function (k) { if (k) tok.push({ k: k, n: n }); }); });
    var own = (o.own || []).map(function (p) { return prep({ id: p.id, name: p.name, kind: p.kind || 0, lng: p.lng, lat: p.lat, part: true, full: key(p.name).replace(/ /g, '') }, [p.name].concat(p.also || [])); });
    var pool = own.concat(rows || []), none = { best: null, sure: false, list: [], rest: text, mode: false };
    function go(list) {
      var hits = search(list.map(function (t) { return t.k; }), pool, arabic);
      if (!hits.length || hits[0].q < 0.8) return null;
      var b = hits[0], same = [], far = [];
      hits.forEach(function (h) {
        if (h.q < b.q - 0.3) return;
        // The same spot under several entries: the app's own place wins.
        if (km(h.c, b.c) < 1.3) { if (h.c.kind < b.c.kind && h.q > b.q - 0.13 && h.i === b.i) b = h; return; }
        if (h.q > b.q - 0.07 && far.every(function (f) { return km(f.c, h.c) > 1.3; })) far.push(h);
      });
      // A quarter found by a spelling the app's place does not have (Arabic, Russian): still the app's place.
      if (b.c.kind) own.forEach(function (c) { if (km(c, b.c) < 1.3 && c.keys.some(function (k) { return b.c.keys.some(function (z) { return z.j === k.j; }); })) b = { c: c, q: b.q, d: b.d, L: b.L, i: b.i, w: b.w }; });
      if (o.near) far.sort(function (x, y) { return km(x.c, o.near) - km(y.c, o.near); });
      var used = {}; list.slice(b.i, b.i + b.w).forEach(function (t) { used[t.n] = 1; });
      var out = function (h) { return { id: h.c.id, name: h.c.name, kind: h.c.kind, lng: h.c.lng, lat: h.c.lat, q: h.q }; };
      // The app's own place with the exact name is meant before a quarter of the same name elsewhere.
      var clear = !far.length || (b.c.kind === 0 && b.d === 0);
      return { best: out(b), sure: clear && (b.d === 0 || (b.d === 1 && b.L >= 6) || b.d / b.L <= 0.17), list: [out(b)].concat(far.slice(0, 3).map(out)), rest: words.filter(function (x, n) { return !used[n]; }).join(' '), mode: false };
    }
    var left = tok.filter(function (t) { return !FILL[t.k]; }), r = go(left.filter(function (t) { return !MODE[t.k]; }));
    if (r) return r;
    // Nothing but "taxi": perhaps Taksim was meant.
    if (left.some(function (t) { return MODE[t.k]; })) { r = go(left); if (r && r.best.q > 0.75) { r.mode = true; r.sure = false; r.rest = text; return r; } }
    return none;
  }
  // Names written out in an answer, in order: the app's own places and the quarters, exact spelling only.
  // A button must not come from a common word, so a name starts with a capital letter and a short lone word that
  // opens a sentence ("Bebek", "Emek") needs its apostrophe ending.
  var VAGUE = set(key('doğu batı kuzey güney orta yeni eski büyük küçük'));
  function mentions(text, o) {
    var dict = {}, out = [], words = String(text).split(/\s+/).filter(Boolean);
    function put(c) { c.keys.forEach(function (k) {
      if (k.j.length < 4 || PLAIN[k.j] || VAGUE[k.j]) return;
      var d = dict[k.j]; if (!d) dict[k.j] = { c: c }; else if (d.c.kind && c.kind && km(d.c, c) > 1.3) d.two = true;   // two quarters of one name: nobody knows which
    }); }
    ((o && o.own) || []).forEach(function (p) { put(prep({ id: p.id, name: p.name, kind: p.kind || 0, lng: p.lng, lat: p.lat }, [p.name].concat(p.also || []))); });
    (rows || []).forEach(function (r) { if (r.kind === 1) put(r); });
    for (var i = 0; i < words.length; i++) for (var w = Math.min(5, words.length - i); w > 0; w--) {
      var part = words.slice(i, i + w), first = part[0].replace(/^[^\p{L}\p{N}]+/u, '');
      if (!/^[\p{Lu}\p{Lo}\p{N}]/u.test(first) || part.slice(0, -1).some(function (x) { return /[.,;:!?؟،]$/.test(x); })) continue;
      var last = part[w - 1].replace(/[^\p{L}\p{N}]+$/u, ''), bare = last.replace(/['’]\p{L}+$/u, '');
      if (w === 1 && bare === last && key(bare).length < 7 && (!i || /[.!?؟:][^\p{L}\p{N}]*$/u.test(words[i - 1]))) continue;
      var hit = dict[key(noAl(part.slice(0, -1).concat(bare).join(' '))).replace(/ /g, '')];
      if (!hit || hit.two) continue;
      if (out.every(function (x) { return km(x, hit.c) > 0.5; })) out.push({ id: hit.c.id, name: hit.c.name, kind: hit.c.kind, lng: hit.c.lng, lat: hit.c.lat });
      i += w - 1; break;
    }
    return out;
  }
  var api = { load: load, find: find, mentions: mentions, key: key, ready: function () { return !!rows; }, _set: function (n) { rows = n.filter(function (r) { return r[0] !== 'İstanbul'; }).map(function (r) { return prep({ name: r[0], kind: r[1], lng: r[2] / 1e4, lat: r[3] / 1e4 }, [r[0]].concat(r[4] || [])); }); }, fill: function (w) { return !!FILL[key(w)]; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RotaNames = api;
})(typeof self !== 'undefined' ? self : this);
