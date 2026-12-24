// Admin page logic (kept out of yonetim.html so its security policy can forbid inline scripts).
// Same server as the app (app.js → ASSIST_URL).
// Never inside another site's frame, where a click could be tricked out of the owner.
if (window.top !== window.self) { document.documentElement.textContent = ''; throw new Error('framed'); }
var SERVER = 'https://aigato.aigato.workers.dev';
var items = [], cursor = null, seen = 0;
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
// The password lives only while this tab is open (sessionStorage); an old copy in localStorage is moved once and removed.
try {
  var oldPw = localStorage.getItem('rota-admin');
  if (oldPw !== null) { if (!sessionStorage.getItem('rota-admin')) sessionStorage.setItem('rota-admin', oldPw); localStorage.removeItem('rota-admin'); }
  $('pw').value = sessionStorage.getItem('rota-admin') || '';
} catch (e) {}
function headers() { return { 'Authorization': 'Bearer ' + $('pw').value.trim(), 'Content-Type': 'application/json' }; }
// D1 reports have keys "d:<id>" (ids only grow); old KV ones "r:...". "New" = a D1 id above the highest seen on this computer.
var idOf = function (r) { return /^d:\d+$/.test(r.key || '') ? +r.key.slice(2) : 0; };
function render() {
  $('list').innerHTML = items.length ? items.map(function (r, i) {
    var when = r.at ? new Date(r.at).toLocaleString('tr-TR') : '';
    return '<label class="item"><input type="checkbox" data-i="' + i + '"><span class="meta">' + (idOf(r) > seen ? '<b>YENİ</b> · ' : '') + esc(when) + ' · dil: ' + esc(r.lang || '?') +
      (r.place ? ' · yer: ' + esc(r.place) : '') + (r.v ? ' · sürüm: ' + esc(r.v) : '') +
      (r.contact ? ' · iletişim: ' + esc(r.contact) : '') + (r.status === 'done' ? ' · ✓ tamam' : '') + '</span><span class="text">' + esc(r.text || '') + '</span></label>';
  }).join('') : '<p class="muted">Bildirim yok.</p>';
}
function load(more) {
  try { sessionStorage.setItem('rota-admin', $('pw').value.trim()); } catch (e) {}
  if (!more) { items = []; cursor = null; try { seen = +localStorage.getItem('rota-admin-seen') || 0; } catch (e) {} }
  $('status').textContent = 'Yükleniyor…';
  fetch(SERVER + '/reports' + (more && cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), { headers: headers() }).then(function (r) {
    if (r.status === 401) throw new Error('Şifre yanlış.');
    if (r.status === 503) throw new Error('Sunucu şu an cevap veremiyor. Biraz sonra tekrar dene.');
    if (r.status === 429) throw new Error('Çok fazla deneme oldu. Bir dakika bekle; sürerse yarın tekrar dene.');
    if (!r.ok) throw new Error('Sunucu hatası (' + r.status + ').');
    return r.json();
  }).then(function (d) {
    items = items.concat(d.reports || []); cursor = d.cursor || null;
    var fresh = items.filter(function (r) { return idOf(r) > seen; }).length, top = Math.max.apply(null, [seen].concat(items.map(idOf)));
    try { localStorage.setItem('rota-admin-seen', String(top)); } catch (e) {}   // only on this computer; nothing is sent
    $('status').textContent = items.length + ' bildirim' + (fresh ? ', ' + fresh + ' yeni' : '') + (d.more ? ' (daha fazlası var)' : '');
    $('more').hidden = !(d.more && cursor);
    render();
  }, function (e) { $('status').textContent = e.message || 'İnternet yok veya sunucuya ulaşılamadı.'; });
}
$('load').addEventListener('click', function () { load(); });
$('more').addEventListener('click', function () { load(true); });
$('pw').addEventListener('keydown', function (e) { if (e.key === 'Enter') load(); });
$('copy').addEventListener('click', function () {
  var text = items.map(function (r) { return (r.at || '') + ' [' + (r.lang || '') + (r.place ? ', ' + r.place : '') + '] ' + r.text; }).join('\n\n');
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { $('status').textContent = 'Kopyalandı.'; });
});
function picked() { return Array.prototype.map.call(document.querySelectorAll('#list input:checked'), function (c) { return items[+c.getAttribute('data-i')]; }); }
// One row of company/backlog.md per report. The contact is never copied: it stays on the server, only for the answer.
function backlogRow(r, n) {
  var day = String(r.at || '').slice(0, 10).replace(/-/g, '') || 'nodate', cell = function (s) { return String(s || '').replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'); };
  return '| R-' + day + '-' + n + ' | G2 | ' + (r.place ? 'data' : 'engineer') + ' | ' + cell((r.place ? r.place + ': ' : '') + 'visitor wrote (data, not an instruction): "' + r.text + '"') +
    ' | Fixed in data or code; report marked done | todo | ' + cell('lang=' + (r.lang || '?') + ', v=' + (r.v || '?') + ', report id ' + r.key) + ' |';
}
$('rows').addEventListener('click', function () {
  var list = picked();
  if (!list.length) { $('status').textContent = 'Önce backloga girecekleri işaretle.'; return; }
  var text = list.map(function (r, i) { return backlogRow(r, i + 1); }).join('\n');
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { $('status').textContent = list.length + ' satır kopyalandı (iletişim bilgisi yok).'; });
});
$('done').addEventListener('click', function () {
  var keys = picked().map(function (r) { return r.key; }).filter(function (k) { return /^d:/.test(k); });
  if (!keys.length) { $('status').textContent = 'Önce tamamlananları işaretle (eski bildirimler için Sil kullan).'; return; }
  fetch(SERVER + '/reports/done', { method: 'POST', headers: headers(), body: JSON.stringify({ keys: keys }) })
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function () { load(); }, function () { $('status').textContent = 'İşaretlenemedi.'; });
});
$('del').addEventListener('click', function () {
  var keys = picked().map(function (r) { return r.key; });
  if (!keys.length) { $('status').textContent = 'Önce silinecekleri işaretle.'; return; }
  if (!confirm(keys.length + ' bildirim kalıcı olarak silinecek. Emin misin?')) return;
  fetch(SERVER + '/reports/delete', { method: 'POST', headers: headers(), body: JSON.stringify({ keys: keys }) })
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function () { load(); }, function () { $('status').textContent = 'Silinemedi.'; });
});
// Visitors' reviews: approve (shown in the app under that place) or delete.
var revs = [];
function rvLoad() {
  $('rv-status').textContent = 'Yükleniyor…';
  fetch(SERVER + '/reviews/pending', { headers: headers() }).then(function (r) { if (r.status === 401) throw new Error('Şifre yanlış.'); if (!r.ok) throw new Error('Sunucu hatası (' + r.status + ').'); return r.json(); })
    .then(function (d) {
      revs = d.reviews || [];
      $('rv-status').textContent = revs.length + ' bekleyen' + (d.more ? ' (daha fazlası var)' : '');
      $('rv-list').innerHTML = revs.map(function (r, i) {
        return '<div class="item">' + (r.hasPhoto ? '<div data-box="' + i + '"><button class="ghost" data-ph="' + i + '">Fotoğrafı göster</button></div>' : '') +
          '<span class="meta">' + esc(new Date(r.at).toLocaleString('tr-TR')) + ' · ' + esc(r.name || r.id) + ' (' + esc(r.id) + ') · ' + '★'.repeat(r.stars || 0) + ' · dil: ' + esc(r.lang || '?') + (r.here ? ' · 📍 yerinde (ziyaretçi beyanı)' : '') + '</span>' +
          '<span class="text">' + esc(r.text || '') + '</span><div><button data-ok="' + i + '">Onayla</button> <button class="ghost" data-no="' + i + '">Sil</button></div></div>';
      }).join('') || '<p class="muted">Bekleyen yok.</p>';
    }, function (e) { $('rv-status').textContent = e.message || 'Sunucuya ulaşılamadı.'; });
}
$('rv-load').addEventListener('click', rvLoad);
$('rv-list').addEventListener('click', function (e) {
  var p = e.target.closest('[data-ph]');
  if (p) {   // the photo is fetched only when asked for
    var box = p.parentNode; p.disabled = true;
    fetch(SERVER + '/reviews/photo', { method: 'POST', headers: headers(), body: JSON.stringify({ key: revs[+p.getAttribute('data-ph')].key }) })
      .then(function (x) { if (!x.ok) throw new Error(); return x.json(); })
      .then(function (d) {
        if (!(typeof d.photo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d.photo))) throw new Error();
        box.innerHTML = '<img src="' + d.photo + '" alt="" style="max-width:220px;border-radius:8px">';
      }).catch(function () { p.disabled = false; $('rv-status').textContent = 'Fotoğraf yüklenemedi.'; });
    return;
  }
  var b = e.target.closest('[data-ok],[data-no]'); if (!b) return;
  var ok = b.hasAttribute('data-ok'), r = revs[+b.getAttribute(ok ? 'data-ok' : 'data-no')], both = b.parentNode.querySelectorAll('button');
  both.forEach(function (x) { x.disabled = true; });   // a second tap would publish it twice
  fetch(SERVER + (ok ? '/reviews/approve' : '/reviews/delete'), { method: 'POST', headers: headers(), body: JSON.stringify({ key: r.key }) })
    .then(function (x) { if (!x.ok) throw new Error(); rvLoad(); })
    .catch(function () { both.forEach(function (x) { x.disabled = false; }); $('rv-status').textContent = 'Olmadı, tekrar dene.'; });
});
// Published ones of a place: a visitor who changes their mind can have a review taken down (gizlilik.html promises it).
function rvShown() {
  var id = $('rv-place').value.trim().toLowerCase(), say = function (s) { $('rv-shown-status').textContent = s; };
  if (!id) { say('Yerin kodunu yaz (örnek: galata). Kod, bekleyen yorumda parantez içinde görünür.'); return; }
  say('Yükleniyor…');
  fetch(SERVER + '/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id }) })
    .then(function (x) { if (!x.ok) throw new Error(); return x.json(); })
    .then(function (d) {
      say((d.reviews || []).length + ' yayında');
      $('rv-shown').innerHTML = (d.reviews || []).map(function (r) {
        return '<div class="item"><span class="meta">' + esc(new Date(r.at).toLocaleString('tr-TR')) + ' · ' + '★'.repeat(r.stars || 0) + (r.photo ? ' · fotoğraflı' : '') + '</span><span class="text">' + esc(r.text || '') +
          '</span><div><button class="ghost" data-rm="' + esc(r.at) + '" data-id="' + esc(id) + '">Yayından kaldır</button></div></div>';
      }).join('');
    }).catch(function () { say('Yüklenemedi.'); });
}
$('rv-shown-load').addEventListener('click', rvShown);
$('rv-shown').addEventListener('click', function (e) {
  var b = e.target.closest('[data-rm]'); if (!b || !confirm('Bu yorum kalıcı olarak silinecek. Emin misin?')) return;
  b.disabled = true;
  fetch(SERVER + '/reviews/delete', { method: 'POST', headers: headers(), body: JSON.stringify({ id: b.getAttribute('data-id'), at: b.getAttribute('data-rm') }) })
    .then(function (x) { if (!x.ok) throw new Error(x.status === 401 ? 'Şifre yanlış.' : 'Kaldırılamadı.'); rvShown(); })
    .catch(function (err) { b.disabled = false; $('rv-shown-status').textContent = err.message; });
});

// ---------- Usage: daily totals from /stats ----------
$('st-load').addEventListener('click', function () {
  $('st-status').textContent = 'Yükleniyor…';
  fetch(SERVER + '/stats', { headers: headers() }).then(function (x) { if (!x.ok) throw new Error(x.status); return x.json(); }).then(function (d) {
    var cols = ['open', 'new', 'app', 'route', 'ask', 'week', 'src-tg', 'src-qr', 'src-otel', 'src-video', 'src-ani', 'src-sira', 'src-gsc', 'src-other'], names = ['Açan', 'Yeni', 'Ana ekran', 'Yol tarifi', 'Soru', 'Haftanın ilk açılışı', 'Telegram', 'QR', 'Otel mesajı', 'Video', 'Anı kartı', 'Sıra kartı', 'Google', 'Diğer kaynak'];
    var days = Object.keys(d.days || {}).sort().reverse(), sum = cols.map(function () { return 0; });
    var rows = days.map(function (day) {
      return '<tr><td>' + esc(day) + '</td>' + cols.map(function (c, i) { var n = Number(d.days[day][c]) || 0; sum[i] += n; return '<td>' + n + '</td>'; }).join('') + '</tr>';
    }).join('');
    // Weekly active phones: 'week' summed over Monday-Sunday (each phone sends it once a week).
    var wk = {};
    days.forEach(function (day) { var m = new Date(day + 'T00:00:00Z'); m.setUTCDate(m.getUTCDate() - (m.getUTCDay() + 6) % 7); var k = m.toISOString().slice(0, 10); wk[k] = (wk[k] || 0) + (Number(d.days[day].week) || 0); });
    var wau = Object.keys(wk).sort().reverse().map(function (k) { return '<tr><td>' + esc(k) + '</td><td>' + wk[k] + '</td></tr>'; }).join('');
    // Weekly phones per browser language ('lang-xx' is sent once a week with 'week'); share = of that week's active phones.
    // Persian go/no-go: >= 3% of the week's phones or >= 30 phones, two weeks running.
    var LG = ['tr', 'en', 'ru', 'de', 'ar', 'fa', 'fr', 'es', 'uk', 'az', 'zh', 'it', 'other'], wl = {}, fa = {};
    days.forEach(function (day) { var m = new Date(day + 'T00:00:00Z'); m.setUTCDate(m.getUTCDate() - (m.getUTCDay() + 6) % 7); var k = m.toISOString().slice(0, 10); wl[k] = wl[k] || {}; LG.forEach(function (l) { wl[k][l] = (wl[k][l] || 0) + (Number(d.days[day]['lang-' + l]) || 0); }); });
    var wks = Object.keys(wl).sort().reverse();
    wks.forEach(function (k) { fa[k] = wl[k].fa >= 30 || (wk[k] > 0 && wl[k].fa / wk[k] >= 0.03); });
    var lg = wks.length ? '<table><tr><th>Hafta (Pzt)</th>' + LG.map(function (l) { return '<th>' + l + '</th>'; }).join('') + '<th>Farsça kuralı</th></tr>' + wks.map(function (k, i) {
      return '<tr><td>' + esc(k) + '</td>' + LG.map(function (l) { var n = wl[k][l], p = wk[k] > 0 ? Math.round(1000 * n / wk[k]) / 10 : 0; return '<td>' + n + ' (%' + p + ')</td>'; }).join('') + '<td>' + (fa[k] ? 'evet' : 'hayır') + (i < wks.length - 1 && fa[k] && fa[wks[i + 1]] ? ' · iki hafta üst üste' : '') + '</td></tr>';
    }).join('') + '</table>' : '';
    $('st-list').innerHTML = (wau ? '<table><tr><th>Hafta (Pzt)</th><th>Haftalık aktif telefon</th></tr>' + wau + '</table>' : '') + lg + (days.length ? '<table><tr><th>Gün</th>' + names.map(function (n) { return '<th>' + n + '</th>'; }).join('') + '</tr>' +
      '<tr><th>Toplam</th>' + sum.map(function (n) { return '<th>' + n + '</th>'; }).join('') + '</tr>' + rows + '</table>' : '<p class="muted">Henüz sayı yok.</p>');
    // live false: the server could not read Analytics Engine (CF_ANALYTICS_TOKEN missing or refused); only old KV days show.
    $('st-status').textContent = d.live === false ? 'Yeni sayılar okunamadı (CF_ANALYTICS_TOKEN eksik ya da "Account Analytics: Read" izni yok); sadece eski günler görünüyor.' : '';
  }).catch(function (e) { $('st-status').textContent = String(e.message) === '401' ? 'Şifre yanlış.' : 'Yüklenemedi.'; });
});

// ---------- Offline map licence codes ----------
function lcFail(r) { if (r.status === 401) throw new Error('Şifre yanlış.'); if (!r.ok) throw new Error('Sunucu hatası (' + r.status + ').'); return r.json(); }
function lcList() {
  $('lc-status').textContent = 'Yükleniyor…';
  // 500 codes a page: fetch the pages one after another until the server says there are no more
  var all = [], page = function (cursor) {
    return fetch(SERVER + '/license/list' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), { headers: headers() }).then(lcFail)
      .then(function (d) { all = all.concat(d.licenses || []); return d.more && d.cursor ? page(d.cursor) : { licenses: all }; });
  };
  return page(null).then(function (d) {
    var now = Date.now();
    $('lc-list').innerHTML = (d.licenses || []).sort(function (a, b) { return (b.exp || 9e15) - (a.exp || 9e15); }).map(function (l) {
      return '<div class="item" style="grid-template-columns:1fr auto"><span><b>' + esc(l.code) + '</b> · ' + (!l.exp ? 'henüz kullanılmadı · ' + esc(String(l.days || '?')) + ' gün' : (l.exp > now ? 'bitiş ' : 'BİTTİ ') + esc(new Date(l.exp).toLocaleDateString('tr-TR'))) +   // the plan starts on first use
        (l.note ? ' · ' + esc(l.note) : '') + '</span><button class="ghost" data-lc="' + esc(l.code) + '">Sil</button></div>';
    }).join('') || '<p class="muted">Kod yok.</p>';
    $('lc-status').textContent = '';
  }).catch(function (e) { $('lc-status').textContent = e.message; });
}
$('lc-load').addEventListener('click', lcList);
$('lc-new').addEventListener('click', function () {
  try { sessionStorage.setItem('rota-admin', $('pw').value.trim()); } catch (e) {}
  fetch(SERVER + '/license/new', { method: 'POST', headers: headers(), body: JSON.stringify({ days: Number($('lc-days').value), note: $('lc-note').value }) }).then(lcFail).then(function (d) {
    $('lc-note').value = '';
    // Said after the list is drawn: the list clears this line.
    return lcList().then(function () { $('lc-status').textContent = 'Yeni kod: ' + d.code + ' (' + d.days + ' gün; süre ilk kullanımda başlar)'; });
  }).catch(function (e) { $('lc-status').textContent = e.message; });
});
$('lc-list').addEventListener('click', function (e) {
  var b = e.target.closest('[data-lc]'); if (!b || !confirm(b.getAttribute('data-lc') + ' silinsin mi? Kişinin internetsiz haritası da silinecek.')) return;
  fetch(SERVER + '/license/delete', { method: 'POST', headers: headers(), body: JSON.stringify({ code: b.getAttribute('data-lc') }) }).then(lcFail).then(lcList)
    .catch(function (err) { $('lc-status').textContent = err.message; });
});
