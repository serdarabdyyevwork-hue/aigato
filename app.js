'use strict';
// Aigato: all city content lives in data/istanbul.json. This file only draws it.
// Layout: full-screen map + bottom sheet. Palettes and theme are user settings.

var TABS = ['rotalar', 'plan', 'anilar', 'ulasim', 'pazarlar', 'ayarlar'];
var DATA = null;
var lang = 'tr';
var routeId = null;
var currentTab = 'rotalar';
var map = null;
var myPos = null;
var installEvent = null;
var prefs = { palette: 'bogaz', theme: 'auto' };
// Turkish and English are built in; the other languages are loaded from data/i18n/<code>.json (see tools/i18n.mjs).
var APP_LANGS = ['tr', 'en', 'ru', 'de', 'ar', 'fr', 'es'];
var LANG_LABEL = { tr: 'Türkçe', en: 'English', ru: 'Русский', de: 'Deutsch', ar: 'العربية', fr: 'Français', es: 'Español' };
var LOCALE = { tr: 'tr-TR', en: 'en-GB', ru: 'ru-RU', de: 'de-DE', ar: 'ar-u-nu-latn', fr: 'fr-FR', es: 'es-ES' };
var I18N = {};   // code -> { ui: {key: text}, content: {english text: text} }
function loadLang(code) {
  if (code === 'tr' || code === 'en' || I18N[code]) return Promise.resolve();
  return fetch('data/i18n/' + code + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { I18N[code] = d; });
}
function locale() { return LOCALE[lang] || 'tr-TR'; }
// English text of the content, in the chosen extra language when a translation exists.
function fromEn(en) { var d = I18N[lang]; return (d && d.content[en]) || en; }

try {
  var savedPrefs = JSON.parse(localStorage.getItem('rota-prefs') || '{}');
  if (savedPrefs.palette) prefs.palette = savedPrefs.palette;
  if (savedPrefs.theme) prefs.theme = savedPrefs.theme;
  if (savedPrefs.walk === 'easy' || savedPrefs.walk === 'short') prefs.walk = savedPrefs.walk;
  var sh = savedPrefs.hotel;
  if (sh && isFinite(sh.lat) && isFinite(sh.lng) && typeof sh.name === 'string') prefs.hotel = { id: typeof sh.id === 'string' ? sh.id : undefined, name: sh.name.slice(0, 80), lat: +sh.lat, lng: +sh.lng };
  var savedLang = localStorage.getItem('rota-lang');
  if (APP_LANGS.indexOf(savedLang) >= 0) lang = savedLang;
  // Opened from a web page in another language (yer/<id>.<lang>.html): start in that language and keep it.
  var urlLang = new URLSearchParams(location.search).get('lang');
  if (APP_LANGS.indexOf(urlLang) >= 0) { lang = urlLang; localStorage.setItem('rota-lang', urlLang); }
} catch (e) {}

// ---------- Palettes (light and dark variant of each) ----------
var WARN_L = { 'warn-bg': '#FFF4E0', 'warn-ink': '#7A4A06' };
var WARN_D = { 'warn-bg': '#3A2A10', 'warn-ink': '#F5D29A' };
function pal(o, w) { var r = {}; Object.keys(o).forEach(function (k) { r[k] = o[k]; }); Object.keys(w).forEach(function (k) { r[k] = w[k]; }); return r; }
var PALETTES = {
  bogaz: { name: { tr: 'Boğaz', en: 'Bosphorus' },
    light: pal({ bg: '#F5F7F8', surface: '#FFFFFF', ink: '#10232A', muted: '#4F6268', primary: '#006F80', 'on-primary': '#FFFFFF', accent: '#E16342', line: '#DDE4E6', soft: '#E2F3F4' }, WARN_L),
    dark: pal({ bg: '#0E1215', surface: '#171C20', ink: '#EEF3F4', muted: '#A2B0B4', primary: '#4FD6C0', 'on-primary': '#04211C', accent: '#FF9475', line: '#2A3238', soft: '#1D2A2E' }, WARN_D) },
  iznik: { name: { tr: 'İznik', en: 'Iznik' },
    light: pal({ bg: '#F3F6FB', surface: '#FFFFFF', ink: '#12233D', muted: '#5A6779', primary: '#1F48A8', 'on-primary': '#FFFFFF', accent: '#28988A', line: '#DCE3EC', soft: '#E7EEF8' }, WARN_L),
    dark: pal({ bg: '#0C1424', surface: '#142036', ink: '#EAF0F8', muted: '#9DAABD', primary: '#6E95F0', 'on-primary': '#0C1424', accent: '#5DCAA5', line: '#24324C', soft: '#1B2A46' }, WARN_D) },
  lale: { name: { tr: 'Lale', en: 'Tulip' },
    light: pal({ bg: '#FFF8F3', surface: '#FFFFFF', ink: '#2B1215', muted: '#7A5C58', primary: '#B3132F', 'on-primary': '#FFFFFF', accent: '#B7791F', line: '#EEDBD0', soft: '#F8E8DE' }, WARN_L),
    dark: pal({ bg: '#1A0B0D', surface: '#2A1316', ink: '#F7E9E6', muted: '#C2A29D', primary: '#F07A8A', 'on-primary': '#2A0A0F', accent: '#E9B86A', line: '#43242A', soft: '#341A1E' }, WARN_D) },
  galata: { name: { tr: 'Gece Galata', en: 'Galata Night' },
    light: pal({ bg: '#F5F3EE', surface: '#FFFFFF', ink: '#16213A', muted: '#5D6578', primary: '#16213A', 'on-primary': '#FFFFFF', accent: '#BA761D', line: '#E2DED4', soft: '#ECE8DE' }, WARN_L),
    dark: pal({ bg: '#0E1628', surface: '#16213A', ink: '#F2EEE6', muted: '#9AA3B5', primary: '#E9A54A', 'on-primary': '#1A1306', accent: '#6E95F0', line: '#26324C', soft: '#1B2A46' }, WARN_D) },
  simit: { name: { tr: 'Simit ve çay', en: 'Simit and tea' },
    light: pal({ bg: '#FBF5EC', surface: '#FFFDF8', ink: '#2E1D0E', muted: '#7C6450', primary: '#7A4A1E', 'on-primary': '#FFFFFF', accent: '#B23A2E', line: '#EADCC6', soft: '#F3E8D6' }, WARN_L),
    dark: pal({ bg: '#1A120A', surface: '#271B10', ink: '#F5EADB', muted: '#BFA88C', primary: '#E0A458', 'on-primary': '#241606', accent: '#E8857A', line: '#3D2C1C', soft: '#30231A' }, WARN_D) }
};
var HELP_RED = ['#C62828', '#F0625D'];   // the help button, light and dark
var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function isDark() { return prefs.theme === 'dark' || (prefs.theme === 'auto' && !!(mq && mq.matches)); }
function tokens() { var p = PALETTES[prefs.palette] || PALETTES.bogaz; return isDark() ? p.dark : p.light; }
function applyTheme() {
  var t = tokens(), root = document.documentElement;
  Object.keys(t).forEach(function (k) { root.style.setProperty('--' + k, t[k]); });
  root.style.setProperty('--help', HELP_RED[isDark() ? 1 : 0]);
  root.style.setProperty('--map-icon', isDark() ? 'invert(1)' : 'none');   // the map library draws its icons in black
  root.style.setProperty('--sky', isDark() ? '#22374D' : '#D3EAF3');   // the sky of the tour's picture is clear; the picture itself is made for daylight
  root.style.setProperty('--dim', isDark() ? 'brightness(.8)' : 'none');
  root.style.setProperty('--grey', isDark() ? 'grayscale(1) contrast(.6) opacity(.8)' : 'grayscale(1) opacity(.45)');   // a badge that is not won yet
  // "only light": browsers with a forced dark mode for websites (Samsung Internet, Chrome's auto dark) must not
  // darken the page over the visitor's choice; a forced dark filter also washes out the colours.
  var scheme = isDark() ? 'dark' : 'only light';
  root.style.colorScheme = scheme;
  var cs = document.querySelector('meta[name="color-scheme"]');
  if (cs) cs.setAttribute('content', scheme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark() ? t.surface : t.primary);
}
function savePrefs() { try { localStorage.setItem('rota-prefs', JSON.stringify(prefs)); } catch (e) {} }
applyTheme();

// ---------- Text ----------
var UI = {
  tabRotalar: { tr: 'Rotalar', en: 'Routes' },
  tabPlan: { tr: 'Planım', en: 'My plan' },
  tabAnilar: { tr: 'Anılarım', en: 'Memories' },
  tripH: { tr: 'Gezi modu', en: 'Trip mode' },
  tripIntro: { tr: 'Konumunu canlı takip eder, sıradaki durağa yolu gösterir, yürüdüğün mesafeyi ve adımlarını tahmin eder. Bir yere yaklaşınca ziyaretini işaretlemeni önerir. Konum sadece bu telefonda kullanılır; uygulama açıkken çalışır.', en: 'Follows your location live, shows the way to your next stop, and estimates distance and steps. When you reach a place it offers to mark it visited. Your location stays on this phone; it works while the app is open.' },
  tripStart: { tr: 'Gezi modunu başlat', en: 'Start trip mode' },
  tripStop: { tr: 'Geziyi bitir', en: 'End trip' },
  pushH: { tr: "Sabah önerisi", en: "Morning tip", ru: "Утренний совет", de: "Morgentipp", ar: "نصيحة الصباح", fr: "Conseil du matin", es: "Consejo de la mañana" },
  pushNote: { tr: "Her sabah 09:00 ile 11:00 arasında bir bildirim: planın varsa hatırlatma, yoksa görülecek bir yer. Sadece izin verirsen; istediğin an kapatırsın.", en: "One notification every morning between 09:00 and 11:00: a reminder of your plan, or a place worth seeing. Only if you allow it; turn it off any time.", ru: "Одно уведомление каждое утро с 09:00 до 11:00: напоминание о плане или место, которое стоит увидеть. Только с вашего разрешения; можно выключить в любой момент.", de: "Jeden Morgen zwischen 09:00 und 11:00 eine Mitteilung: eine Erinnerung an deinen Plan oder ein sehenswerter Ort. Nur wenn du es erlaubst; jederzeit abschaltbar.", ar: "إشعار واحد كل صباح بين 09:00 و11:00: تذكير بخطتك أو مكان يستحق الزيارة. فقط إذا سمحت بذلك، ويمكنك إيقافه في أي وقت.", fr: "Une notification chaque matin entre 9 h et 11 h : un rappel de ton plan ou un lieu à voir. Seulement si tu l'autorises ; désactivable à tout moment.", es: "Una notificación cada mañana entre las 09:00 y las 11:00: un recordatorio de tu plan o un lugar que vale la pena. Solo si lo permites; puedes apagarla cuando quieras." },
  pushTurnOn: { tr: "Bildirimleri aç", en: "Turn on notifications", ru: "Включить уведомления", de: "Mitteilungen einschalten", ar: "تشغيل الإشعارات", fr: "Activer les notifications", es: "Activar notificaciones" },
  pushTurnOff: { tr: "Bildirimleri kapat", en: "Turn off notifications", ru: "Выключить уведомления", de: "Mitteilungen ausschalten", ar: "إيقاف الإشعارات", fr: "Désactiver les notifications", es: "Desactivar notificaciones" },
  pushIsOn: { tr: "Açık: her sabah 09:00 ile 11:00 arasında.", en: "On: every morning between 09:00 and 11:00.", ru: "Включено: каждое утро с 09:00 до 11:00.", de: "An: jeden Morgen zwischen 09:00 und 11:00.", ar: "مفعّل: كل صباح بين 09:00 و11:00.", fr: "Activé : chaque matin entre 9 h et 11 h.", es: "Activado: cada mañana entre las 09:00 y las 11:00." },
  pushDenied: { tr: "Bildirim izni kapalı. Telefonun ayarlarından bu site için açabilirsin.", en: "Notifications are blocked. You can allow them for this site in your phone settings.", ru: "Уведомления запрещены. Их можно разрешить для этого сайта в настройках телефона.", de: "Mitteilungen sind blockiert. Du kannst sie in den Telefoneinstellungen für diese Seite erlauben.", ar: "الإشعارات محظورة. يمكنك السماح بها لهذا الموقع من إعدادات الهاتف.", fr: "Les notifications sont bloquées. Tu peux les autoriser pour ce site dans les réglages du téléphone.", es: "Las notificaciones están bloqueadas. Puedes permitirlas para este sitio en los ajustes del teléfono." },
  pushNo: { tr: "Bu tarayıcı bildirim göndermiyor. iPhone'da önce uygulamayı ana ekrana ekle.", en: "This browser cannot show notifications. On iPhone, add the app to your home screen first.", ru: "Этот браузер не показывает уведомления. На iPhone сначала добавьте приложение на экран «Домой».", de: "Dieser Browser kann keine Mitteilungen zeigen. Auf dem iPhone die App zuerst zum Home-Bildschirm hinzufügen.", ar: "هذا المتصفح لا يعرض الإشعارات. على iPhone أضف التطبيق إلى الشاشة الرئيسية أولاً.", fr: "Ce navigateur ne peut pas afficher de notifications. Sur iPhone, ajoute d'abord l'app à l'écran d'accueil.", es: "Este navegador no puede mostrar notificaciones. En iPhone, añade primero la app a la pantalla de inicio." },
  pushFail: { tr: "Bildirimler açılamadı. İnternet bağlantını kontrol edip tekrar dene.", en: "Could not turn on notifications. Check your connection and try again.", ru: "Не удалось включить уведомления. Проверьте подключение и попробуйте снова.", de: "Mitteilungen konnten nicht eingeschaltet werden. Prüfe die Verbindung und versuche es erneut.", ar: "تعذّر تشغيل الإشعارات. تحقق من الاتصال وحاول مرة أخرى.", fr: "Impossible d'activer les notifications. Vérifie ta connexion et réessaie.", es: "No se pudieron activar las notificaciones. Revisa tu conexión e inténtalo de nuevo." },
  pushPlanT: { tr: "Bugünkü planın hazır", en: "Your plan for today is ready", ru: "Ваш план на сегодня готов", de: "Dein Plan für heute steht", ar: "خطتك لليوم جاهزة", fr: "Ton plan du jour est prêt", es: "Tu plan de hoy está listo" },
  pushPlanB: { tr: "{p} seni bekliyor. Kedi yolu gösterir 🐱", en: "{p} are waiting for you. The cat shows the way 🐱", ru: "{p} ждут вас. Кот покажет дорогу 🐱", de: "{p} warten auf dich. Die Katze zeigt den Weg 🐱", ar: "{p} بانتظارك. القطة ترشدك إلى الطريق 🐱", fr: "{p} t'attendent. Le chat montre le chemin 🐱", es: "{p} te esperan. El gato te muestra el camino 🐱" },
  pushTipB: { tr: 'Dokun, kedi anlatsın 🐱', en: 'Tap and the cat tells you about it 🐱', ru: 'Нажмите, и кот расскажет 🐱', de: 'Tippe, und die Katze erzählt 🐱', ar: 'اضغط وستحكي لك القطة 🐱', fr: 'Touche, et le chat te raconte 🐱', es: 'Toca y el gato te lo cuenta 🐱' },
  pushTipT: { tr: "Günün önerisi: {p}", en: "Today's tip: {p}", ru: "Совет дня: {p}", de: "Tipp des Tages: {p}", ar: "اقتراح اليوم: {p}", fr: "Idée du jour : {p}", es: "Sugerencia del día: {p}" },
  tripResumeQ: { tr: 'Yarım kalan gezine devam edelim mi?', en: 'Shall we go on with your trip?', ru: 'Продолжим вашу прогулку?', de: 'Sollen wir deine Tour fortsetzen?', ar: 'هل نكمل جولتك؟', fr: 'On reprend ta balade ?', es: '¿Seguimos con tu paseo?' },
  tripGoOn: { tr: 'Devam et', en: 'Go on', ru: 'Продолжить', de: 'Weiter', ar: 'متابعة', fr: 'Continuer', es: 'Seguir' },
  tripLive: { tr: 'Gezi sürüyor', en: 'Trip in progress' },
  tripWaiting: { tr: 'Konum bekleniyor…', en: 'Waiting for location…' },
  tripTime: { tr: 'süre', en: 'time' },
  tripKm: { tr: 'yürüyüş', en: 'walked' },
  tripSteps: { tr: 'adım (tahmini)', en: 'steps (est.)' },
  tripNext: { tr: 'Sıradaki durak', en: 'Next stop' },
  tripNextLine: { tr: '{d} · yürüyerek ~{m} dk', en: '{d} · ~{m} min on foot' },
  tripDone: { tr: 'Planındaki bütün durakları gezdin!', en: 'You visited every stop in your plan!' },
  follow: { tr: 'Haritada beni takip et', en: 'Keep the map on me' },
  following: { tr: 'Harita seni takip ediyor', en: 'The map follows you' },
  noGeo: { tr: 'Bu telefonda konum kullanılamıyor. Konum iznini aç.', en: 'Location is not available on this phone. Allow location access.' },
  nearbyQ: { tr: 'Buradasın: {name}', en: 'You are at: {name}' },
  nearbyVisit: { tr: 'Ziyaret ettim (+10)', en: 'I visited (+10)' },
  later: { tr: 'Sonra', en: 'Later' },
  metroBtn: { tr: 'Metrodayım / tramvaydayım', en: 'I am on the metro / tram' },
  metroLine: { tr: 'Hat', en: 'Line' },
  metroFrom: { tr: 'Bindiğin durak', en: 'Boarded at' },
  metroTo: { tr: 'İneceğin durak', en: 'Getting off at' },
  metroGo: { tr: 'Tahmini başlat', en: 'Start estimate' },
  metroCancel: { tr: 'Metrodan çıktım', en: 'I left the metro' },
  metroEst: { tr: 'Şu an muhtemelen: {st}', en: 'Probably now at: {st}' },
  metroLeft: { tr: '{n} durak kaldı · ~{m} dk', en: '{n} stops left · ~{m} min' },
  metroArrive: { tr: 'İneceğin durak geldi sayılır (tahmini): {st}', en: 'Your stop should be now (estimate): {st}' },
  metroNote: { tr: 'Yer altında GPS çalışmaz; tahmin durak başına ~2 dakikaya göre yapılır. Durak listeleri doğrulanacak.', en: 'GPS does not work underground; the estimate assumes ~2 minutes per stop. Station lists are to be verified.' },
  metroExit: { tr: 'Konum geri geldi, metro tahmini kapatıldı.', en: 'Location is back; metro estimate turned off.' },
  visitBtn: { tr: 'Ziyaret ettim (+10)', en: 'I visited (+10)' },
  visitedBtn: { tr: '✓ Ziyaret edildi (geri al)', en: '✓ Visited (undo)' },
  visitedOn: { tr: 'Ziyaret: {d}', en: 'Visited: {d}' },
  markVisit: { tr: 'Ziyaret ettim', en: 'Mark visited' },
  points: { tr: 'puan', en: 'points' },
  levelOf: { tr: 'Seviye {n}: {name}', en: 'Level {n}: {name}' },
  toNext: { tr: 'Sonraki seviyeye {p} puan', en: '{p} points to the next level' },
  maxLevel: { tr: 'En yüksek seviyedesin!', en: 'You reached the top level!' },
  badgesH: { tr: 'Rozetler', en: 'Badges' },
  routesH: { tr: 'Rotalar', en: 'Routes' },
  stampHint: { tr: 'Gezdiğin duraklar dolar, biten rotanın çizgisi renklenir.', en: 'Visited stops fill in, and a finished route gets its colour.' },
  historyH: { tr: 'Gezdiğin yerler', en: 'Places you visited' },
  noVisits: { tr: 'Henüz bir yer işaretlemedin. Bir yeri gezince kartındaki "Ziyaret ettim" düğmesine bas; puan kazan, rozetleri aç. Gezdiğin yerler haritada yeşil görünür.', en: 'You haven\'t marked any place yet. After a visit, tap "I visited" on its card to earn points and badges. Visited places turn green on the map.' },
  undo: { tr: 'Geri al', en: 'Undo' },
  toastVisit: { tr: '+10 puan: {name}', en: '+10 points: {name}' },
  toastRoute: { tr: '+50 puan! "{name}" rotasını tamamladın', en: '+50 points! You finished "{name}"' },
  toastBadge: { tr: 'Yeni rozet: {name}', en: 'New badge: {name}' },
  memNote: { tr: 'Anıların sadece bu telefonda saklanır.', en: 'Your memories are stored only on this phone.' },
  sosTitle: { tr: 'Acil durumda 112', en: 'Emergency: 112' },
  sosText: { tr: 'Polis, ambulans, itfaiye: hepsi tek numara.', en: 'Police, ambulance, fire: one number for all.' },
  sosCall: { tr: 'Ara', en: 'Call' },
  call: { tr: 'Ara', en: 'Call' },
  open: { tr: 'Aç', en: 'Open' },
  source: { tr: 'Kaynak', en: 'Source' },
  tagOk: { tr: 'resmî kaynak', en: 'official source' },
  tagNo: { tr: 'doğrulanmadı', en: 'not confirmed' },
  tagTip: { tr: 'ipucu', en: 'tip' },
  phrasebook: { tr: 'Cep sözlüğü (Türkçe)', en: 'Pocket phrasebook (Turkish)' },
  phraseHint: { tr: 'Dinle düğmesi cümleyi Türkçe okur. Göster düğmesi büyük yazıyla ekrana getirir; karşındakine göster.', en: 'Listen reads the phrase aloud in Turkish. Show puts it on screen in big letters so you can show it to someone.' },
  listen: { tr: 'Dinle', en: 'Listen' },
  showBig: { tr: 'Göster', en: 'Show' },
  aiVoice: { tr: 'Türkçe cümlelerin sesi yapay zekâ ile üretildi.', en: 'The Turkish phrases are spoken by a machine-generated voice.' },
  noVoiceLang: { tr: '{l} sesli okuma şu an açılamadı. Biraz sonra tekrar dene; metni ekranda gösterebilirsin.', en: 'Reading aloud in {l} is not available right now. Try again shortly, or show the text on screen.' },
  pickPlace: { tr: 'Burada {n} yer var, birini seç', en: '{n} places here, pick one' },
  planFar: { tr: 'Bu plandaki yerler birbirinden çok uzak: yaklaşık {km} km yol, gün {t} saatinde bitiyor. "{opt}" düğmesiyle sırayı kısalt veya uzak yerleri ayrı bir güne bırak.', en: 'These stops are far apart: about {km} km on the road, and the day ends at {t}. Use "{opt}" to shorten the order, or keep the far places for another day.' },
  micLabel: { tr: 'Konuşarak yaz', en: 'Speak instead of typing' },
  micHint: { tr: 'Mikrofona basıp konuş; yazı kendisi dolar. Ses, telefonun ses tanıma hizmetine (Google veya Apple) gider.', en: 'Tap the microphone and speak; the text fills in. Your voice goes to the phone\'s speech service (Google or Apple).' },
  micDenied: { tr: 'Mikrofon izni yok. Tarayıcı ayarlarından mikrofona izin ver.', en: 'No microphone permission. Allow the microphone in your browser settings.' },
  micNoSpeech: { tr: 'Ses duyulmadı. Mikrofona tekrar basıp konuş.', en: 'No speech heard. Tap the microphone and try again.' },
  micFail: { tr: 'Ses tanıma şu an çalışmadı (internet gerekir). Yazarak devam edebilirsin.', en: 'Speech recognition did not work (it needs internet). You can type instead.' },
  streetView: { tr: '360° sokak görünümü', en: '360° street view' },
  sv360: { tr: '360° sokak görünümü (burada)', en: '360° street view (here)' },
  svOpen: { tr: 'Google Haritalar’da tam ekran aç', en: 'Open full screen in Google Maps' },
  svNote: { tr: 'Görüntü Google’dan gelir; internet gerekir.', en: 'The view comes from Google; needs internet.' },
  rateBtn: { tr: 'Puanla, fotoğraf ekle', en: 'Rate, add a photo' },
  rateText: { tr: 'Kısa bir yorum (isteğe bağlı)', en: 'A short comment (optional)' },
  ratePhoto: { tr: 'Fotoğraf çek veya seç', en: 'Take or pick a photo' },
  rateShare: { tr: 'Diğer turistlerle paylaş', en: 'Share with other visitors' },
  rateShareNote: { tr: 'Paylaşırsan puanın, yorumun ve fotoğrafın sunucumuza gider; kontrol edildikten sonra herkes görür. Yüz, plaka, kişisel bilgi koyma. İsmin ve cihaz bilgin saklanmaz.', en: 'If you share, your stars, words and photo go to our server and everyone sees them after a check. No faces, number plates or personal details. Your name and device are not kept.' },
  rateSave: { tr: 'Kaydet', en: 'Save' },
  rateNeedStar: { tr: 'Önce yıldız seç.', en: 'Pick the stars first.' },
  rateStars: { tr: 'Yıldız puanı', en: 'Star rating' },
  rateSaved: { tr: 'Anılarına kaydedildi.', en: 'Saved to your memories.' },
  rateSent: { tr: 'Teşekkürler! Kontrol edildikten sonra herkes görecek.', en: 'Thank you! Everyone will see it after a check.' },
  rateFail: { tr: 'Anılarına kaydedildi ama paylaşılamadı. Yazdıkların duruyor; internet gelince yeniden Kaydet’e bas.', en: 'Saved to your memories, but not shared. Your words are still here; press Save again when you have internet.' },
  revHere: { tr: 'Yerinde yazıldı (telefonun konumuna göre)', en: 'Written on the spot (by the phone’s location)' },
  revsH: { tr: 'Turistlerin puan ve fotoğrafları', en: 'Visitors’ stars and photos' },
  searchPh: { tr: 'Yer, semt veya tür ara', en: 'Search a place, district or type' },
  fOpenToday: { tr: 'Bugün açık', en: 'Open today' },
  fShort: { tr: 'Kısa ziyaret (≤1 saat)', en: 'Short visit (≤1 hour)' },
  fNear: { tr: 'Yakınımda', en: 'Near me' },
  askTitle: { tr: 'Asistana sor · Çevirmen', en: 'Ask the assistant · Translator' },
  askSub: { tr: 'Gezinle ilgili soru sor ya da istediğin dilden Türkçeye çevir.', en: 'Ask about your trip or translate any language to and from Turkish.' },
  railTitle: { tr: 'Metro, tramvay, Marmaray: hangi hat, hangi yön?', en: 'Metro, tram, Marmaray: which line, which direction?' },
  railIntro: { tr: 'Nereden nereye gideceğini yaz. Hangi hatta binip peronda hangi yazıyı arayacağını, kaç durak sonra ineceğini gösterelim.', en: 'Type where you start and where you are going. We show which line to take, which sign to look for on the platform and after how many stops to get off.' },
  railLoading: { tr: 'Metro bilgileri yükleniyor…', en: 'Loading rail information…' },
  railFrom: { tr: 'Nereden', en: 'From' },
  railTo: { tr: 'Nereye', en: 'To' },
  railPh: { tr: 'İstasyon veya yer', en: 'Station or place' },
  railMe: { tr: 'Konumum', en: 'My location' },
  railUseMe: { tr: 'Konumum', en: 'My location' },
  railSwap: { tr: 'Nereden ve nereyeyi değiştir', en: 'Swap from and to' },
  railGo: { tr: 'Nasıl giderim?', en: 'How do I get there?' },
  railPlace: { tr: 'yer', en: 'place' },
  railNewAirport: { tr: 'İstanbul Havalimanı', en: 'Istanbul Airport' },
  railOldAirport: { tr: 'eski havalimanı, yolcu uçuşu yok', en: 'old airport, no passenger flights' },
  railPick: { tr: 'Listeden bir istasyon veya yer seç (yazmaya başlayınca liste açılır).', en: 'Pick a station or place from the list (it opens as you type).' },
  railSame: { tr: 'İkisi de aynı istasyona yakın; yürüyerek gidebilirsin.', en: 'Both are near the same station; you can walk.' },
  railNone: { tr: 'Raylı sistemle bağlantı bulunamadı. Otobüs, vapur veya taksi gerekebilir.', en: 'No rail connection found. You may need a bus, ferry or taxi.' },
  railNoPos: { tr: 'Konumun alınamadı. Konum iznini aç ya da bir istasyon yaz.', en: 'Could not get your location. Allow location or type a station.' },
  railLocating: { tr: 'Konumun bulunuyor…', en: 'Finding your location…' },
  railSummary: { tr: 'Yaklaşık {m} dk · {n} aktarma', en: 'About {m} min · {n} change(s)' },
  railFar: { tr: 'Uzak: taksi veya otobüs daha iyi olabilir.', en: 'Far: a taxi or bus may be better.' },
  railChange: { tr: '↔ Aktarma: {a} istasyonunda in, {line} hattına geç ({b}, yaklaşık {m} m yürüme). Tabelalarda {line} işaretini takip et.', en: '↔ Change: get off at {a} and walk to the {line} line ({b}, about {m} m). Follow the {line} signs.' },
  railSignLabel: { tr: 'Peronda bu yazıyı ara', en: 'Look for this sign on the platform' },
  railOr: { tr: 'veya', en: 'or' },
  railLoop: { tr: 'Bu hat tek yönde tur atar; her araç doğru yöne gider.', en: 'This line runs one way in a loop; every tram goes the right way.' },
  railStopsN: { tr: '{n} durak ({min} dk)', en: '{n} stops ({min} min)' },
  railBoard: { tr: 'bin', en: 'board' },
  railOff: { tr: 'in', en: 'get off' },
  railArrive: { tr: 'Varış {t}', en: 'Arrive {t}' },
  railWalkSeg: { tr: 'Yürü · {min} dk ({m} m)', en: 'Walk · {min} min ({m} m)' },
  railChangeSeg: { tr: 'Aktarma: {line} hattına geç · {min} dk ({m} m)', en: 'Change to {line} · {min} min ({m} m)' },
  railHours: { tr: 'İlk sefer {f} · son sefer {l} (Metro İstanbul)', en: 'First train {f} · last train {l} (Metro İstanbul)' },
  railNotNow: { tr: 'Şu an bu hatta sefer olmayabilir (çalışma saatleri dışında).', en: 'There may be no service now (outside operating hours).' },
  railComputed: { tr: 'Bu hattın durak sırası istasyon konumlarından hesaplandı; resmî haritayla da kontrol et.', en: 'This line\'s stop order was worked out from station positions; check the official map too.' },
  railTip: { tr: 'İpucu: aracın önünde yazan son durak, ineceğin durağın ilerisinde olmalı. Bazı seferler hattın sonuna kadar gitmez. Süreler tahminidir.', en: 'Tip: the destination shown on the front of the train must be beyond your stop. Some trains end early. Times are estimates.' },
  railSource: { tr: 'Kaynak: Metro İstanbul ve İBB Açık Veri ({d}). Hat renkleri Metro İstanbul\'dan; Marmaray, M11, F2 ve Sirkeci–Kazlıçeşme renkleri resmî değil.', en: 'Source: Metro İstanbul and İBB Open Data ({d}). Line colors from Metro İstanbul; Marmaray, M11, F2 and Sirkeci–Kazlıçeşme colors are not official.' },
  phraseSearch: { tr: 'Sözlükte ara (Türkçe veya İngilizce)', en: 'Search the phrasebook (English or Turkish)' },
  phraseNone: { tr: 'Bu kelimeyle cümle yok. Başka bir kelime dene.', en: 'No phrase with that word. Try another word.' },
  phraseFound: { tr: '{n} cümle bulundu', en: '{n} phrases found' },
  // Assistant and translator (need internet and the app's own server)
  asstTitle: { tr: 'Asistan ve çevirmen', en: 'Assistant and translator' },
  asstNoBackendShort: { tr: 'Soru sor, çeviri yap. İnternet ve sunucu gerekir; henüz hazır değil.', en: 'Ask questions, translate. Needs internet and the server; not ready yet.' },
  asstReadyShort: { tr: 'Gezinle ilgili soru sor, istediğin dilden Türkçeye çevir.', en: 'Ask about your trip, translate any language to and from Turkish.' },
  asstChat: { tr: 'Sohbet', en: 'Chat' },
  asstTranslate: { tr: 'Çeviri', en: 'Translate' },
  asstNoBackend: { tr: 'Bu bölüm henüz hazır değil. Asistan ve çeviri için internet ve uygulamanın kendi sunucusu gerekir; sunucu henüz kurulmadı. Şimdilik cep sözlüğü internetsiz çalışır.', en: 'This part is not ready yet. The assistant and translator need internet and the app\'s own server, which is not set up yet. The pocket phrasebook works offline in the meantime.' },
  asstOffline: { tr: 'İnternet yok. Asistan ve çeviri internetle çalışır. Cep sözlüğü internetsiz çalışır.', en: 'No internet. The assistant and translator need internet. The pocket phrasebook works offline.' },
  asstToPhrasebook: { tr: 'Cep sözlüğünü aç', en: 'Open the phrasebook' },
  asstHello: { tr: 'Merhaba, ben yapay zekâ gezi asistanıyım. İstanbul gezinle ilgili sorabilirsin: nereye gidilir, nasıl gidilir, ne kadar tutar, hangi gün kapalı. Uygulamadaki bilgilere göre cevap veririm; emin olmadığım şeyi söylerim.', en: 'Hello, I am an AI travel assistant. Ask me about your Istanbul trip: where to go, how to get there, what it costs, which day a place is closed. I answer from the app’s own information and say so when I am not sure.' },
  asstSug1: { tr: 'Bugün hangi müzeler açık?', en: 'Which museums are open today?' },
  asstSug2: { tr: 'Sultanahmet\'e en ucuz nasıl giderim?', en: 'What is the cheapest way to Sultanahmet?' },
  asstSug3: { tr: 'Planıma göre öğle yemeğini nerede yerim?', en: 'Where should I have lunch on my plan?' },
  asstPlaceholder: { tr: 'Sorunu yaz…', en: 'Type your question…' },
  asstSend: { tr: 'Gönder', en: 'Send' },
  asstSharePlan: { tr: 'Planımı paylaş', en: 'Share my plan' },
  asstShareLoc: { tr: 'Yaklaşık konumumu paylaş', en: 'Share my rough location' },
  asstShareNote: { tr: 'İşaretlemezsen planın ve konumun gönderilmez. Konum yaklaşık 100 metreye yuvarlanır.', en: 'Unless you tick these, your plan and location are not sent. Location is rounded to about 100 metres.' },
  asstPrivacy: { tr: 'Yazdıkların cevap için uygulamanın sunucusuna, oradan da seçtiğin yapay zekâ hizmetine gönderilir. İsim, pasaport no gibi kişisel bilgi yazma. Yapay zekâ yanılabilir; fiyat ve saatleri resmî kaynaktan kontrol et.', en: 'What you type is sent to the app’s server and from there to the AI service you chose. Do not type personal details such as your name or passport number. AI can be wrong; check prices and hours with the official source.' },
  aiWhoH: { tr: 'Cevapları kim yazsın?', en: 'Who should write the answers?' },
  aiWhoG: { tr: 'ücretsiz sürümünü kullanıyoruz. Google yazdıklarını ürünlerini geliştirmek için kullanabilir, insanlar da okuyabilir. Yalnızca 18 yaşından büyükler için. Google doluysa cevabı Cloudflare yazar.', en: 'we use its free version. Google may use what you write to improve its products, and people may read it. Only for people over 18. When Google is full, Cloudflare writes the answer.' },
  aiWhoC: { tr: 'yazdıklarınla yapay zekâ eğitmediğini belirtiyor.', en: 'it states that it does not train AI with what you write.' },
  aiYesG: { tr: '18 yaşından büyüğüm, Google yazsın', en: 'I am over 18, use Google' },
  aiYesC: { tr: 'Cloudflare yazsın', en: 'Use Cloudflare' },
  aiWhoNote: { tr: 'Seçimini “Asistan ve çevirmen” sayfasından değiştirebilirsin. Yol tarifi ve acil yardım bu seçim olmadan da çalışır.', en: 'You can change this on the “Assistant and translator” page. Directions and emergency help work without this choice.' },
  aiNow: { tr: 'Cevapları {a} yazıyor. Değiştir', en: 'Answers by {a}. Change' },
  asstThinking: { tr: 'Cevap hazırlanıyor…', en: 'Working on an answer…' },
  asstWait: { tr: 'Biraz bekle, sonra tekrar gönder.', en: 'Please wait a moment, then send again.' },
  asstError: { tr: 'Cevap alınamadı. İnternetini kontrol edip tekrar dene.', en: 'Could not get an answer. Check your internet and try again.' },
  asstLimit: { tr: 'Çok sık gönderdin. Bir dakika bekleyip tekrar dene.', en: 'Too many in a row. Wait a minute and try again.' },
  asstDay: { tr: 'Bu internet bağlantısının bugünkü soru hakkı bitti. Yarın yeniden sorabilirsin. Yol tarifi ve taksi çalışmaya devam ediyor.', en: 'Today\'s questions for this internet connection are used up. You can ask again tomorrow. Directions and taxis still work.' },
  asstBusy: { tr: 'Asistan şu an çok yoğun. Biraz sonra, olmazsa yarın yeniden dene. Yol tarifi ve taksi çalışmaya devam ediyor.', en: 'The assistant is very busy. Try again later, or tomorrow if it is still busy. Directions and taxis still work.' },
  asstClear: { tr: 'Sohbeti temizle', en: 'Clear chat' },
  trToTr: { tr: 'Türkçeye çevir', en: 'Into Turkish' },
  trFromTr: { tr: 'Türkçeden çevir', en: 'From Turkish' },
  trLang: { tr: 'Dil', en: 'Language' },
  trAuto: { tr: 'Dili kendisi tanısın', en: 'Detect the language' },
  trInput: { tr: 'Çevrilecek metin', en: 'Text to translate' },
  trInputPh: { tr: 'Buraya yaz…', en: 'Type here…' },
  trGo: { tr: 'Çevir', en: 'Translate' },
  trResult: { tr: 'Çeviri', en: 'Translation' },
  trMatches: { tr: 'İnternetsiz: cep sözlüğünde benzer cümleler', en: 'Offline: similar phrases in the pocket phrasebook' },
  trNoMatch: { tr: 'Cep sözlüğünde benzer cümle yok.', en: 'No similar phrase in the pocket phrasebook.' },
  trEmpty: { tr: 'Önce çevrilecek metni yaz.', en: 'Type the text to translate first.' },
  trSay: { tr: 'Sesli oku', en: 'Read aloud' },
  modePackages: { tr: 'Hazır rotalar', en: 'Ready routes' },
  modeExplore: { tr: 'Yerleri keşfet', en: 'Explore places' },
  onlyFree: { tr: 'Sadece ücretsiz', en: 'Free only' },
  free: { tr: 'ücretsiz', en: 'free' },
  noResults: { tr: 'Bu filtrelere uyan yer yok.', en: 'No places match these filters.' },
  addToPlan: { tr: '+ Plana ekle', en: '+ Add to plan' },
  inPlanRemove: { tr: '✓ Planımda (çıkar)', en: '✓ In my plan (remove)' },
  routeToPlan: { tr: 'Bu rotayı planıma ekle', en: 'Add this route to my plan' },
  routeShare: { tr: 'Rotayı paylaş', en: 'Share this route' },
  linkCopied: { tr: 'Bağlantı kopyalandı.', en: 'Link copied.' },
  planStart: { tr: 'Ne zaman başlıyorsun?', en: 'When do you start?' },
  startNow: { tr: 'Şimdi', en: 'Now' },
  startTomorrow: { tr: 'Yarın 09:00', en: 'Tomorrow 09:00' },
  planEmptyH: { tr: 'Planın henüz boş', en: 'Your plan is empty' },
  planEmpty: { tr: 'Bir hazır rotayı planına ekle ya da "Yerleri keşfet"ten istediğin yerleri + ile seç. Saatleri, yürüme sürelerini ve ulaşımı ben hesaplarım.', en: 'Add a ready route, or pick places with + in "Explore places". The app works out times, walking and transport.' },
  planExplore: { tr: 'Yerleri keşfet', en: 'Explore places' },
  sumStops: { tr: 'durak', en: 'stops' },
  sumWalk: { tr: 'yürüyüş', en: 'walking' },
  sumRoad: { tr: 'gidilecek yol', en: 'to travel' },
  cgHowAll: { tr: 'Bugün nasıl gezelim? Seçimine göre bütün planı hazırlayıp haritaya çizeceğim.', en: "How shall we get around today? I'll shape the whole plan to your choice and draw it on the map." },
  byPt: { tr: 'Toplu taşıma', en: 'Public transport' },
  tipFerry: { tr: 'Vapurdayız, ne güzel! Üst güverteye çık, rüzgârı yüzünde hisset. Bir çay al, iki yanda saraylar ve camiler akıp gidecek; martılara el sallamayı unutma!', en: "We're on the ferry, how lovely! Go up to the top deck and feel the breeze. Get a tea; palaces and mosques will slide past on both sides. Wave to the seagulls!" },
  tipRail: { tr: 'Raydayız, biraz dinlenme zamanı! Bir yudum su iç, ineceğimiz durak adım listesinde yazıyor. Bu arada sıradaki yeri anlatayım mı? Çok seveceksin!', en: "We're on the rails, time for a little rest! Have a sip of water; our stop is in the step list. Shall I tell you about the next place meanwhile? You'll love it!" },
  tipBus: { tr: 'Otobüsteyiz! Cam kenarı boşsa hemen kap, İstanbul pencereden bambaşka görünür. İneceğimiz duraktan bir önce düğmeye basmayı unutma, tamam mı?', en: "We're on the bus! Grab a window seat if you can; Istanbul looks different from there. Press the stop button one stop before ours, okay?" },
  tipTaxi: { tr: 'Taksideyiz. Taksimetre açık mı, bir bakıver. Trafikte beklersek pencereden sokak kedilerini sayalım mı? Ben şimdiden üç tane gördüm!', en: "We're in a taxi. Just check the meter is on. If we wait in traffic, shall we count street cats from the window? I've already spotted three!" },
  byAuto: { tr: 'Karışık, sen seç', en: 'Mix, you choose' },
  cgByOk: { tr: 'Aaa, çok güzel, sevindim! Plan hazır: {w}. Yolda bir kedi görürsen uzaktan selam ver! 🐾', en: "Ooh, lovely, I'm so glad! The plan is ready: {w}. If you see a cat on the way, say hello from a distance! 🐾" },
  waysH: { tr: 'Nasıl gidebilirim?', en: 'How can I get there?' },
  wWalk: { tr: 'Yürüyerek', en: 'On foot' },
  wRail: { tr: 'Metro / tramvay', en: 'Metro / tram' },
  wTaxi: { tr: 'Taksi', en: 'Taxi' },
  wCar: { tr: 'Kiralık araba', en: 'Rental car' },
  wMoto: { tr: 'Motosiklet', en: 'Motorcycle' },
  wFerry: { tr: 'Vapur', en: 'Ferry' },
  wBus: { tr: 'Google Haritalar’da bak', en: 'See in Google Maps' },
  wSum: { tr: '{m} dk · {km} km', en: '{m} min · {km} km' },
  wMix: { tr: 'Otobüs + metro', en: 'Bus + metro' },
  vMetro: { tr: 'Metro', en: 'Metro' },
  inSt: { tr: 'İstasyon içinden aktarma', en: 'Change inside the station' },
  askYes: { tr: 'Evet', en: 'Yes' },
  reroute: { tr: 'Yol değişti, yeni rotayı çizdim 🐾', en: 'The way changed, I drew a new route 🐾' },
  taxiNote: { tr: 'Taksimetre tahmini (İBB tarifesi): açılış {s} TL + km başı {k} TL. Trafikte bekleme saatte {w} TL eklenir. Kesin fiyatı taksi uygulaması gösterir.', en: 'Taximeter estimate (İBB tariff): {s} TL start + {k} TL per km. Waiting in traffic adds {w} TL an hour. The taxi app shows the exact price.' },
  askNo: { tr: 'Hayır', en: 'No' },
  onbH1: { tr: 'Merhaba, ben Aigato!', en: "Hi, I'm Aigato!" },
  onbIntro: { tr: 'İstanbul\'da seni adım adım gezdiren kedi rehberinim. Rota çizerim, toplu taşımayı anlatırım, acil durumda 112\'yi ve en yakın yardımı gösteririm. Önce birkaç hazırlık yapalım; istediğin adımı atlayabilirsin.', en: 'I\'m the cat guide who takes you around Istanbul step by step. I draw routes, explain public transport and show you 112 and the nearest help in an emergency. Let\'s get ready first; you can skip any step.' },
  onbC1: { tr: 'Miyav, hoş geldin! Haritaya geçmeden önce sana birkaç şey göstereyim.', en: 'Meow, welcome! Let me show you a few things before we go to the map.' },
  onbH2: { tr: 'İnternet: SIM ve eSIM', en: 'Internet: SIM and eSIM' },
  onbC2: { tr: 'İnternetsiz kalma! Havalimanında turist hattı alabilir ya da eSIM’ini evden kurabilirsin.', en: "Don't get stuck offline! Buy a tourist line at the airport, or set up your eSIM at home." },
  onbH3: { tr: 'Otelin', en: 'Your hotel' },
  onbC3: { tr: 'Otelini seç, seni her zaman oraya geri götürürüm.', en: "Pick your hotel and I'll always take you back there." },
  onbH4: { tr: 'İstanbulkart ve para', en: 'İstanbulkart and money' },
  onbC4: { tr: 'Metro, tramvay, vapur ve otobüs için tek kart yeter: İstanbulkart.', en: 'One card is enough for metro, tram, ferry and bus: the İstanbulkart.' },
  onbH5: { tr: 'Aigato planın', en: 'Your Aigato plan' },
  onbFree: { tr: 'Şu an tüm özellikler ücretsiz. Hesap açman gerekmiyor.', en: 'Right now every feature is free. You do not need an account.' },
  onbC5: { tr: 'Son adım! Beni ana ekrana ekle, haritayı da indir; internet olmasa da yolu bulalım.', en: "Last step! Add me to your home screen and download the map, so we find the way even without internet." },
  onbC6: { tr: 'Hazırız! Bir yer sor ya da bana dokun, birlikte gezelim.', en: "We're ready! Ask me about a place or tap me, and let's explore together." },
  onbNext: { tr: 'İleri', en: 'Next' },
  onbBack: { tr: 'Geri', en: 'Back' },
  onbSkip: { tr: 'Atla', en: 'Skip' },
  onbGo: { tr: 'Haritaya geç', en: 'Go to the map' },
  askPlan: { tr: 'Sana bir rota hazırlayayım mı? 🐾', en: 'Shall I make you a route? 🐾' },
  askPhoto: { tr: 'Burası çok güzel! Fotoğraf çekelim mi? 📷', en: 'It is so pretty here! Shall we take a photo? 📷' },
  askFeed: { tr: 'Acıktım… Bana mama verir misin? 🥺', en: 'I am hungry… Will you give me some food? 🥺' },
  askMeal: { tr: 'Sen de acıktın mı? Yakında {p} var, göstereyim mi?', en: 'Are you hungry too? {p} is close by. Shall I show you?' },
  askRest: { tr: 'Çok yürüdük! Biraz dinlenelim mi? Yakında {p} var.', en: 'We walked a lot! Shall we rest a little? {p} is close by.' },
  vTram: { tr: 'Tramvay', en: 'Tram' },
  vFuni: { tr: 'Füniküler', en: 'Funicular' },
  vCable: { tr: 'Teleferik', en: 'Cable car' },
  vTrain: { tr: 'Tren', en: 'Train' },
  vBus: { tr: 'Otobüs', en: 'Bus' },
  vMetrobus: { tr: 'Metrobüs', en: 'Metrobus' },
  vMini: { tr: 'Minibüs', en: 'Minibus' },
  vDolmus: { tr: 'Dolmuş', en: 'Shared taxi' },
  gbRide: { tr: '{s} durağından {d} yönüne bin ({t}), {e} durağında in.', en: 'Board at {s} towards {d} ({t}), get off at {e}.' },
  dMin: { tr: '{m} dk', en: '{m} min' },
  dH: { tr: '{h} sa', en: '{h} h' },
  wXfer: { tr: '{n} aktarma (indirimli)', en: '{n} change(s) (reduced fare)' },
  wcFrom: { tr: '{t} · {s}', en: '{t} · {s}' },
  wcNext: { tr: 'sonraki: {t}', en: 'next: {t}' },
  wcBusSign: { tr: 'Otobüsün önünde bu yazıyı ara', en: 'Look for this on the front of the bus' },
  wAll: { tr: 'Tüm seçenekler', en: 'All options' },
  wSteps: { tr: 'Adım adım tarif', en: 'Turn by turn' },
  wFuel: { tr: 'yakıt ≈ {p}; kira, köprü ve otopark hariç', en: 'fuel ≈ {p}; rental, tolls and parking not included' },
  wMotoNote: { tr: 'uygun ehliyet ve kask gerekir', en: 'a suitable licence and a helmet are required' },
  wDirect: { tr: 'aktarmasız', en: 'no change' },
  wChanges: { tr: '{n} aktarma', en: '{n} change(s)' },
  wBusNote: { tr: 'Canlı saatler ve başka hatlar (internet gerekir)', en: 'Live times and other lines (needs internet)' },
  fRide: { tr: 'Vapura bin: {s} → {e} ({l})', en: 'Take the ferry: {s} → {e} ({l})' },
  fTimes: { tr: 'İlk kalkış {f}, son {l} (İBB açık verisi; değişebilir)', en: 'First departure {f}, last {l} (İBB open data; may change)' },
  wFerryNote: { tr: 'süre tahminidir, saatler için iskeleye bak', en: 'the time is an estimate, check departures at the pier' },
  wFromMe: { tr: 'Konumumdan ilk durağa', en: 'From my location to the first stop' },
  mineOff: { tr: 'Gizlilik için konumun dış servise gönderilmez; bu yüzden konumundan başlayan sokak yolu çizilmez.', en: 'For privacy your location is not sent to an outside service, so the street route from your location is not drawn.' },
  wBusM: { tr: 'Otobüs', en: 'Bus' },
  wMini: { tr: 'Minibüs / dolmuş', en: 'Minibus / shared taxi' },
  wBoard: { tr: '{s} → {e}', en: '{s} → {e}' },
  wEvery: { tr: '≈ {m} dk’da bir · {f}–{l}', en: 'about every {m} min · {f}–{l}' },
  wNoTimes: { tr: 'sefer saati bilinmiyor', en: 'timetable not known' },
  wRoadside: { tr: 'yol üzerinde', en: 'along the road' },
  wLate: { tr: 'Bu saatte bu hat çalışmıyor olabilir.', en: 'This line may not run at this time.' },
  wData: { tr: 'Saatler ilk duraktan kalkıştır. Otobüs: İETT {b}, minibüs ve dolmuş: İBB {m}. Hatlar değişmiş olabilir, süreler tahminidir.', en: 'Hours are departures from the first stop. Buses: İETT {b}, minibuses and shared taxis: İBB {m}. Lines may have changed; times are estimates.' },
  wLicence: { tr: 'Atıf 4.0 Uluslararası (CC BY 4.0) kapsamında lisanslanan kamu sektörü bilgilerini içerir.', en: 'Contains public sector information licensed under Attribution 4.0 International (CC BY 4.0).' },
  streetOff: { tr: 'Sokak yolu şu an alınamadı. Numaralar durak sırasını gösterir.', en: 'Street directions are not available right now. The numbers show the order of the stops.' },
  leave: { tr: 'çıkış {t}', en: 'leave {t}' },
  stayMin: { tr: '~{m} dk', en: '~{m} min' },
  closedToday: { tr: 'Bugün kapalı', en: 'Closed today' },
  closedWarn: { tr: 'Bu yer {d} günü kapalı. Başka bir güne al ya da plandan çıkar.', en: 'This place is closed on {d}. Move it to another day or remove it.' },
  lateWarn: { tr: 'Bu saatte kapalı olabilir (açık {o}–{c})', en: 'May be closed at this time (open {o}–{c})' },
  catAsk: { tr: 'Kediye sor', en: 'Ask the cat' },
  catListening: { tr: 'Seni dinliyorum… Susunca gönderirim.', en: 'I am listening… I send it when you stop speaking.' },
  catAuto: { tr: 'Acele etme. Susunca gönderirim; durdurmak için Konuş’a dokun.', en: 'Take your time. I send it when you stop speaking; tap Talk to stop me.' },
  catNotice: { tr: 'Ben yapay zekâyım; gerçek bir kedi ya da insan değilim ve yanılabilirim. “Konuş”a dokunursan tarayıcının ses hizmeti (çoğunlukla Google veya Apple) sesini yazıya çevirir. Yol tarifini telefonunda bulurum; öteki sorular sunucumuza, oradan da seçtiğin yapay zekâ hizmetine gider. İsim, pasaport numarası veya sağlık bilgisi söyleme. Acil durumda 112’yi ara.', en: 'I am an AI, not a real cat or a person, and I can be wrong. If you tap “Talk”, your browser’s speech service (usually Google or Apple) turns your voice into text. I work out directions on your phone; other questions go to our server and from there to the AI service you choose. Do not say your name, passport number or health details. In an emergency, call 112.' },
  catAi: { tr: 'Yapay zekâ kedisi, yanılabilir.', en: 'AI cat, can be wrong.' },
  catAiLink: { tr: 'Gizlilik', en: 'Privacy' },
  cgFromTo: { tr: '{a} ile {b} arasındaki yolu gösteriyorum.', en: 'Here is the way from {a} to {b}.' },
  catThinking: { tr: 'Bir bakayım…', en: 'Let me see…' },
  catSosQ: { tr: 'Acil bir durum mu? Gerçekten yardım gerekiyorsa 112’yi ara; arama ücretsiz.', en: 'Is this an emergency? If you really need help, call 112; the call is free.' },
  catSosCall: { tr: 'Evet, 112’yi ara', en: 'Yes, call 112' },
  catSosNear: { tr: 'En yakın yardımı göster', en: 'Show the nearest help' },
  catSosNo: { tr: 'Hayır, acil değil', en: 'No, not an emergency' },
  catSosOk: { tr: 'Tamam, iyi ki acil değil. Başka nasıl yardım edeyim?', en: 'Good, I’m glad it’s not urgent. How else can I help?' },
  catMic: { tr: 'Konuş', en: 'Talk' },
  catType: { tr: 'Konuş veya yaz', en: 'Speak or type' },
  catClose: { tr: 'Kapat', en: 'Close' },
  catShare: { tr: 'Resim olarak paylaş', en: 'Share as a picture' },
  catShareDef: { tr: 'İstanbul’u bir kediyle geziyorum!', en: 'I am exploring Istanbul with a cat!' },
  catHint: { tr: 'Duyamadım. "Konuş"a bas veya kediye dokun.', en: 'I did not hear you. Press "Talk" or tap the cat.' },
  catNoMic: { tr: 'Bu tarayıcıda ses tanıma yok; yazabilirsin.', en: 'This browser has no speech recognition; you can type.' },
  catShort: { tr: 'sesli okunacak, en fazla 2 kısa cümle', en: 'will be read aloud, at most 2 short sentences' },
  catSetH: { tr: 'Gezi kedisi', en: 'Guide cat' },
  catShow: { tr: 'Haritada görünsün', en: 'Show on the map' },
  catSound: { tr: 'Sesli konuşsun', en: 'Speak aloud' },
  catNoVoice: { tr: 'Bu cihazda bu dilin sesi yok. Ses paketini indirirsen her cevabı sesli söylerim.', en: 'This device has no voice for this language. With the voice pack I can speak every answer.' },
  catSend: { tr: 'Acele etme. Bitirince Gönder’e bas.', en: 'Take your time. Press Send when you are done.' },
  catSendBtn: { tr: 'Gönder', en: 'Send' },
  catPackAsk: { tr: 'Kendi kedi sesimle konuşmam için ses paketini indir: 123 MB, bir kez. Wi-Fi önerilir. Ücretsizdir.', en: 'To hear my own cat voice, download the voice pack: 123 MB, once. Wi-Fi recommended. Free.' },
  catPackGet: { tr: 'İndir', en: 'Download' },
  catPackLoad: { tr: 'Ses paketi iniyor: %{p}. Uygulamayı kapatma.', en: 'Downloading the voice pack: {p}%. Keep the app open.' },
  catPackFail: { tr: 'İndirme yarıda kaldı. Kaldığı yerden devam edebilirsin.', en: 'The download stopped. You can continue where it left off.' },
  catPackRetry: { tr: 'Tekrar dene', en: 'Try again' },
  catPackOk: { tr: 'Ses paketi hazır: cevaplar bu cihazda seslendirilir.', en: 'Voice pack ready: answers are spoken on this device.' },
  catPackDel: { tr: 'Sil', en: 'Delete' },
  catPackBroken: { tr: 'Ses paketi bu cihazda açılamadı (hafıza yetmemiş olabilir). Telefonun sesi kullanılıyor.', en: 'The voice pack could not start on this device (maybe too little memory). The device voice is used.' },
  cgGo: { tr: '{p} için yolu haritada çizdim, planına da ekledim.', en: 'I drew the way to {p} on the map and added it to your plan.' },
  cgWalk: { tr: 'Yürüyerek yaklaşık {m} dakika, {k}.', en: 'About {m} minutes on foot, {k}.' },
  cgFirst: { tr: 'Önce {s} boyunca yürüyoruz.', en: 'First we follow {s}.' },
  cgTotal: { tr: 'Toplam yaklaşık {m} dakika.', en: 'About {m} minutes in all.' },
  cgOther: { tr: '{w} ile yaklaşık {m} dakika, {k}.', en: '{w}: about {m} minutes, {k}.' },
  cgM: { tr: '{n} metre', en: '{n} metres' },
  cgK: { tr: '{n} kilometre', en: '{n} kilometres' },
  cgMin: { tr: '{m} dk', en: '{m} min' },
  cgAsk: { tr: 'Yolculuğu başlatayım mı?', en: 'Shall I start the trip?' },
  cgStart: { tr: 'Yolculuğu başlat', en: 'Start the trip' },
  cgSteps: { tr: 'Adım adım', en: 'Step by step' },
  cgWays: { tr: 'Başka yol', en: 'Other ways' },
  cgTake: { tr: 'Götür: {p}', en: 'Take me: {p}' },
  cgAdded: { tr: 'Planına eklendi: {p}', en: 'Added to your plan: {p}' },
  cgNoPos: { tr: 'Konumunu göremiyorum. Konum iznini açarsan yolu hemen çizerim. Şimdilik planına ekledim.', en: 'I cannot see where you are. Allow location and I will draw the way. For now it is in your plan.' },
  cgFar: { tr: 'Şu an İstanbul haritamızın dışındasın. Planına ekledim, yaklaşınca yolu çizerim.', en: 'You are outside our Istanbul map now. It is in your plan; I will draw the way when you are closer.' },
  cgRetry: { tr: 'Tekrar dene', en: 'Try again' },
  cgPass: { tr: 'Bak, şu yakınımızdaki {p}.', en: 'Look, {p} is close by.' },
  cgLookGo: { tr: 'Buraya uğramaya ne dersin? Bence çok hoşuna gider!', en: 'How about a visit here? I think you would love it!' },
  cgLookPhoto: { tr: 'Burada güzel bir fotoğraf çekelim mi? 📸', en: 'Shall we take a nice photo here? 📸' },
  cgLookNear: { tr: 'Bak, hemen yakınında {p} da var ({d}).', en: 'Look, {p} is right nearby too ({d}).' },
  cgLookPlan: { tr: 'İstersen plana ekleyelim, seni oraya götüreyim.', en: 'Shall we add it to the plan? I can take you there.' },
  wt_left: { tr: 'Sola dön', en: 'Turn left' },
  wt_right: { tr: 'Sağa dön', en: 'Turn right' },
  wt_straight: { tr: 'Düz devam et', en: 'Go straight on' },
  wtNote: { tr: 'Yürüyüş telefonunda, OpenStreetMap sokaklarından hesaplandı; konumun gönderilmedi. Merdiven ve kapalı geçitleri yerinde kontrol et.', en: 'Worked out on your phone from OpenStreetMap streets; your position was not sent. Check stairs and closed passages on the spot.' },
  cgAskHow: { tr: '{p} için nasıl gitmek istersin? Bence en rahatı: {w}.', en: 'How would you like to get to {p}? The easiest, I think: {w}.' },
  cgNear: { tr: 'En yakını yaklaşık {d} uzakta: {p}. Götüreyim mi?', en: 'The nearest is about {d} away: {p}. Shall I take you there?' },
  cgTaxi0: { tr: 'Nereye gidiyoruz? Yeri söylersen yolu ve tahmini ücreti gösteririm. Hemen çağırmak istersen aşağıdan Uber ya da BiTaksi seç.', en: 'Where are we going? Name the place and I will show the way and an estimated fare. To call one now, choose Uber or BiTaksi below.' },
  cgOpt: { tr: '{w} {m} dakika', en: '{w} {m} minutes' },
  cgOk: { tr: 'Tamam: {w}', en: 'OK: {w}' },
  cgFlat: { tr: 'Yol neredeyse düz.', en: 'The way is almost flat.' },
  cgHill1: { tr: 'Biraz yokuş var, yaklaşık {u} metre çıkıyoruz.', en: 'There is a little climb, about {u} metres.' },
  cgHill2: { tr: 'Burada yokuş var, yaklaşık {u} metre çıkıyoruz. İstersen araçla gidebiliriz.', en: 'There is a climb of about {u} metres. We could ride instead if you like.' },
  cgHillNo: { tr: 'Yokuş bilgisi bu cihazda yok.', en: 'No hill data on this device.' },
  cgStairs: { tr: 'Yolda merdiven var.', en: 'There are stairs on the way.' },
  cgPrice: { tr: 'Ücreti yaklaşık {p}.', en: 'It costs about {p}.' },
  wp_easy: { tr: 'Düz ve rahat', en: 'Flat and easy' },
  wp_short: { tr: 'En kısa', en: 'Shortest' },
  wt_round: { tr: 'Kavşaktan geç', en: 'Through the roundabout' },
  wt_uturn: { tr: 'U dönüşü yap', en: 'Make a U-turn' },
  sl_up: { tr: 'hafif yokuş', en: 'slight climb' },
  sl_steep: { tr: 'dik yokuş', en: 'steep climb' },
  sl_down: { tr: 'iniş', en: 'downhill' },
  tsStart: { tr: 'Başla:', en: 'Start:' },
  tsStairs: { tr: 'merdiven', en: 'stairs' },
  tsEnter: { tr: '{s} istasyonuna gir.', en: 'Enter {s} station.' },
  tsEsc: { tr: 'Burada {n} yürüyen merdiven ve {k} asansör var.', en: 'It has {n} escalators and {k} lifts.' },
  tsExit: { tr: '{s} istasyonundan çık.', en: 'Leave {s} station.' },
  tsRide: { tr: '{l}: {a} durağından {d} yönüne bin, {n} durak sonra {b} durağında in.', en: '{l}: board at {a} towards {d}, get off after {n} stops at {b}.' },
  tsRide0: { tr: '{l}: {a} durağından bin, {n} durak sonra {b} durağında in.', en: '{l}: board at {a}, get off after {n} stops at {b}.' },
  tsTaxi: { tr: 'Taksiciye şunu göster: {p}', en: 'Show the driver: {p}' },
  tsFrom: { tr: 'Çizgi, sana en yakın bilinen noktadan başlar (tam konumun gönderilmedi).', en: 'The line starts at the closest known point (your exact position was not sent).' },
  tsEnd: { tr: 'Vardın: {p}', en: 'You have arrived: {p}' },
  hotelH: { tr: 'Otelim', en: 'My hotel' },
  hotelIs: { tr: 'Kayıtlı otelin: {p}', en: 'Your saved hotel: {p}' },
  hotelNone: { tr: 'Henüz otel kaydetmedin. Otelindeyken "Buradayım" düğmesine bas ya da listeden seç.', en: 'No hotel saved yet. Tap "I am here" while at your hotel, or pick it from the list.' },
  hotelHere: { tr: 'Buradayım, burası otelim', en: 'I am here, this is my hotel' },
  hotelPick: { tr: 'Ya da listeden seç', en: 'Or pick it from the list' },
  hotelGo: { tr: 'Otelime dön', en: 'Back to my hotel' },
  hotelDel: { tr: 'Sil', en: 'Remove' },
  hotelMine: { tr: 'Otelim', en: 'My hotel' },
  hotelSaved: { tr: 'Otelin kaydedildi.', en: 'Your hotel is saved.' },
  hotelAsk: { tr: 'Otelini henüz bilmiyorum. Ayarlar\'dan kaydeder misin? Otelindeyken "Buradayım" demen yeter.', en: 'I do not know your hotel yet. Can you save it in Settings? Tapping "I am here" at the hotel is enough.' },
  hotelAir: { tr: 'Havalimanından otelime', en: 'From the airport to my hotel' },
  hotelAirQ: { tr: 'Hangi havalimanına ineceksin? Otelinize giden tüm yollar, fiyat ve süreyle:', en: 'Which airport do you land at? Every way to your hotel, with price and time:' },
  hotelBest: { tr: 'Önerimiz: {w}. Süre, aktarma ve yürüyüşe göre seçildi; diğer yollar aşağıda.', en: 'We suggest: {w}. Picked by time, changes and walking; the other ways are below.' },
  licNeed: { tr: 'İnternetsiz harita aboneliklidir. Abonelik kodunu gir; harita internet varken her zaman ücretsiz.', en: 'The offline map is a subscription. Enter your code; the map is always free while you are online.' },
  licPh: { tr: 'Abonelik kodu (12 harf/rakam)', en: 'Subscription code (12 letters/digits)' },
  licUse: { tr: 'Kodu kullan', en: 'Use code' },
  licUntil: { tr: 'Aboneliğin {d} tarihine kadar geçerli.', en: 'Your subscription is valid until {d}.' },
  licBad: { tr: 'Bu kod geçerli değil ya da süresi bitmiş.', en: 'This code is not valid or has ended.' },
  licMoved: { tr: 'Bu kod başka bir telefonda açıldı. Burada kullanmak için kodu yeniden gir.', en: 'This code was opened on another phone. To use it here, enter it again.' },
  licEnded: { tr: 'Aboneliğin bitti; internetsiz harita telefondan silindi. İnternet varken harita çalışmaya devam eder.', en: 'Your subscription has ended, so the offline map was removed. The map still works while you are online.' },
  licNoNet: { tr: 'Kod şu an kontrol edilemedi. İnternetini kontrol edip tekrar dene.', en: 'The code could not be checked now. Check your internet and try again.' },
  pwTitle: { tr: 'Aigato aboneliği', en: 'Aigato subscription' },
  pwText: { tr: 'Rehber kedi, yapay zekâ asistanı ve çevirmen, hazır rotalar ve turlar, önemli yerler ve internetsiz harita abonelikle açılır. Acil durum yardımı her zaman ücretsiz; kediyi de okşayabilirsin.', en: 'The guide cat, AI assistant and translator, ready routes and tours, key places and the offline map open with a subscription. Emergency help is always free, and you can pet the cat.' },
  pwPlans: { tr: 'Planlar: 3 gün 9,99 € · 7 gün 18,99 € · 14 gün 24,99 €', en: 'Plans: 3 days €9.99 · 7 days €18.99 · 14 days €24.99' },
  pwBuy: { tr: 'Uygulama içinden satın alma çok yakında. Kodun varsa buraya gir:', en: 'Buying in the app is coming soon. If you have a code, enter it here:' },
  pwSos: { tr: 'Acil durum ve yardım', en: 'Emergency and help' },
  catLocked: { tr: 'Sana yardım etmeyi çok isterim, ama bunun için abonelik gerekiyor. Acil bir durumdaysan söyle; ya da beni okşayabilirsin, o hep bedava!', en: 'I would love to help, but that needs a subscription. If it is an emergency, tell me; or you can pet me, that is always free!' },
  hotelSet: { tr: 'Otelimi kaydet', en: 'Save my hotel' },
  hotelNote: { tr: 'Otele dönüşte az aktarma ve kısa yürüyüş seçilir; gece 22:00\'den sonra uzun yürüyüş yerine taksi önerilir. Konumu yalnız bu telefonda saklanır.', en: 'The way back to your hotel has few changes and short walks; after 22:00 a taxi is suggested instead of a long walk. It is kept only on this phone.' },
  tsGetOff: { tr: 'Hazırlan: {s} durağında ineceksin.', en: 'Get ready: you get off at {s}.' },
  wtSafe: { tr: '"Düz ve rahat" yol az yokuşlu, merdivensiz, adı olan canlı sokakları ve gece ana caddeleri öne alır. Sokak suç verisi yoktur; gece dikkatli ol. Metro derinliği yürüyen merdiven sayısından tahmin edilir.', en: 'The "flat and easy" way prefers gentle, named, lively streets without stairs, and main streets at night. There is no street crime data; take care at night. How deep a metro is, is estimated from its escalators.' },
  cgGoX: { tr: '{p} için yolu haritada çizdim.', en: 'I drew the way to {p} on the map.' },
  cgWhich: { tr: 'Hangisini demek istedin?', en: 'Which one do you mean?' },
  cgDid: { tr: 'Şunu mu demek istedin: {p}?', en: 'Did you mean {p}?' },
  cgTaxiQ: { tr: 'Şuraya mı gidelim: {p}? Yoksa taksiyle mi gitmek istiyorsun?', en: 'Did you mean {p}, or would you like to go by taxi?' },
  cgOther0: { tr: 'Başka bir yer', en: 'Another place' },
  cgSay: { tr: 'Gitmek istediğin yeri söyle veya yaz.', en: 'Say or type where you want to go.' },
  cgNoPlace: { tr: 'Bu yeri İstanbul haritamda bulamadım. Adını yavaşça söyler misin ya da yazar mısın?', en: 'I could not find this place on my Istanbul map. Could you say it slowly or type it?' },
  wAir: { tr: 'Havaist / Havabüs', en: 'Airport bus' },
  aiTitle: { tr: 'Havalimanları: metro, Havaist, Havabüs', en: 'Airports: metro, Havaist, Havabüs' },
  aiShow: { tr: 'Haritada göster', en: 'Show on map' },
  aiMetro: { tr: 'Metro:', en: 'Metro:' },
  aiM11: { tr: 'M11, 15 dakikada bir (resmî saatler). Gayrettepe’den (M2 aktarma) ilk 05:58, son 23:58. Havalimanından Gayrettepe’ye ilk 06:10, son 00:21; Halkalı’ya (Marmaray) ilk 06:14, son 00:29. Gayrettepe–havalimanı 31 dk, Halkalı–havalimanı 33 dk. İstanbulkart geçer; ücreti resmî sayfada yazmıyor, turnikede kontrol et.', en: 'M11, every 15 minutes (official times). From Gayrettepe (change to M2) first 05:58, last 23:58. From the airport to Gayrettepe first 06:10, last 00:21; to Halkalı (Marmaray) first 06:14, last 00:29. Gayrettepe–airport 31 min, Halkalı–airport 33 min. İstanbulkart is used; the fare is not on the official page, check at the gate.' },
  aiM4: { tr: 'M4 Kadıköy – Sabiha Gökçen Havalimanı, 06:00–23:59, normal İstanbulkart ücreti.', en: 'M4 Kadıköy – Sabiha Gökçen Airport, 06:00–23:59, normal İstanbulkart fare.' },
  aiTaxi: { tr: 'Taksim’den yaklaşık {p} (tahmin, köprü ve otoyol ücreti hariç).', en: 'About {p} from Taksim (estimate, without tolls).' },
  aiCity: { tr: 'şehir içi İstanbulkart ücreti', en: 'normal city fare' },
  aiMin: { tr: 'yaklaşık {m} dk', en: 'about {m} min' },
  aiTimes: { tr: 'Saatler ve duraklar', en: 'Times and stops' },
  aiStops: { tr: 'Duraklar: {s}', en: 'Stops: {s}' },
  aiTo: { tr: 'Havalimanına:', en: 'To the airport:' },
  aiFrom: { tr: 'Havalimanından:', en: 'From the airport:' },
  aiNext: { tr: 'Sonraki seferler: {t}', en: 'Next departures: {t}' },
  aiPlat: { tr: 'Peron {n}', en: 'Platform {n}' },
  aiFirst: { tr: 'saatler hattın ilk durağından kalkıştır, ara durağa sonra gelir', en: 'times are from the first stop of the line; it reaches later stops after that' },
  aiPay: { tr: 'Ödeme: kredi kartı (İETT’de İstanbulkart), nakit geçmeyebilir. Ücret {p}.', en: 'Pay by bank card (İstanbulkart on İETT); cash may not be accepted. Fare {p}.' },
  aiRide: { tr: '{s} durağından {l} otobüsüne bin, {a} durağında in.', en: 'Take {l} at {s} and get off at {a}.' },
  aiRideBack: { tr: '{a} içinde {l} otobüsüne bin (peron {n}), {s} durağında in.', en: 'At {a} take {l} (platform {n}) and get off at {s}.' },
  aiSay: { tr: '{s} durağından {l} ile yaklaşık {m} dakika.', en: 'From {s} with {l}, about {m} minutes.' },
  aiSayBack: { tr: 'Havalimanından {l} ile, {n} numaralı perondan, {s} durağına yaklaşık {m} dakika.', en: 'From the airport with {l}, platform {n}, to {s}, about {m} minutes.' },
  aiNote: { tr: 'Saat ve ücretler firmaların kendi sitelerinden alındı ({d}) ve değişebilir. Bazı seferler her ara durağa uğramaz; otobüsün önündeki yazıya bak. Uçuştan önce trafik için pay bırak. Havabüs duraklarının yeri yaklaşıktır.', en: 'Times and fares are from the companies’ own sites ({d}) and may change. Some buses skip some stops; check the sign. Leave extra time for traffic. Havabüs stop positions are approximate.' },
  aiByMetro: { tr: 'Metro ile git', en: 'Go by metro' },
  aiStations: { tr: 'Tüm duraklar', en: 'All stations' },
  aiInside: { tr: 'İstasyon terminale kapalı geçitle bağlı: tabelaları izle.', en: 'The station is joined to the terminal by an indoor passage: follow the signs.' },
  gmBasket: { tr: 'Mama sepeti', en: 'Food basket' },
  gmCoins: { tr: '{n} jeton', en: '{n} jetons' },
  gmTest: { tr: '+10 / +100: şimdilik ücretsiz deneme jetonu, gerçek ödeme yok.', en: '+10 / +100: free test jetons for now, no real payment.' },
  gmPhoto: { tr: 'Fotoğraf çek', en: 'Take a photo' },
  gmSaved: { tr: 'Fotoğraf ve puan yalnızca bu telefonda saklandı (Anılarım).', en: 'Photo and stars are kept only on this phone (Memories).' },
  stopLines: { tr: 'Buradan geçen hatlar', en: 'Lines stopping here' },
  stRail: { tr: 'Raylı sistem istasyonu', en: 'Rail station' },
  poiNoInfo: { tr: 'Bu yer için kısa bilgi bulunamadı.', en: 'No short information found for this place.' },
  kAttraction: { tr: 'Görülecek yer', en: 'Sight' },
  kMuseum: { tr: 'Müze', en: 'Museum' },
  kPark: { tr: 'Park', en: 'Park' },
  kLibrary: { tr: 'Kütüphane / kitapçı', en: 'Library / bookshop' },
  kUniversity: { tr: 'Üniversite', en: 'University' },
  kHospital: { tr: 'Hastane', en: 'Hospital' },
  kTheatre: { tr: 'Tiyatro', en: 'Theatre' },
  catPick: { tr: 'Kedini seç', en: 'Choose your cat' },
  catN_sarman: { tr: 'Sarman', en: 'Ginger tabby' },
  catD_sarman: { tr: 'İstanbul sokaklarının neşesi. Oyuncu, cana yakın ve mamaya bayılır.', en: 'The joy of Istanbul’s streets. Playful, friendly and crazy about food.' },
  catN_smokin: { tr: 'Smokin', en: 'Tuxedo' },
  catD_smokin: { tr: 'Siyah beyaz bir beyefendi. Meraklıdır, her köşeye bakmak ister.', en: 'A black and white gentleman. Curious, wants to look around every corner.' },
  catN_van: { tr: 'Van kedisi', en: 'Van cat' },
  catD_van: { tr: 'Bir gözü mavi, bir gözü kehribar. Gururlu ve enerjiktir, denizi sever.', en: 'One blue eye, one amber eye. Proud, full of energy and fond of the sea.' },
  catN_siyam: { tr: 'Siyam', en: 'Siamese' },
  catD_siyam: { tr: 'Konuşkan ve sevecen. İlgini hep üstünde ister.', en: 'Talkative and loving. Always wants your attention.' },
  catN_iran: { tr: 'İran kedisi', en: 'Persian' },
  catD_iran: { tr: 'Uzun tüylü, sakin ve nazik. Acele etmez, uykuyu sever.', en: 'Long-haired, calm and gentle. Never in a hurry, loves to sleep.' },
  catN_british: { tr: 'British Shorthair', en: 'British Shorthair' },
  catD_british: { tr: 'Yuvarlak yüzlü ve ağırbaşlı. Az hareket eder, yanında olmak yeter.', en: 'Round-faced and dignified. Moves little; being near you is enough.' },
  catSfx: { tr: 'Kedi sesleri gerçek kayıtlardır (Wikimedia Commons):', en: 'The cat sounds are real recordings (Wikimedia Commons):' },
  catTip: { tr: 'Dokun: konuş. Basılı tut: uyur. Okşa: mırlar. Sesi yapay zekâ ile üretildi. Konuşman telefonunun ses tanıma hizmetine, sorun yapay zekâ sunucumuza gider. Ses paketi yoksa kedinin cevabı seslendirilmek için Google’a gidebilir.', en: 'Tap: talk. Hold: it sleeps. Stroke: it purrs. Its voice is machine generated. Your speech goes to your phone’s speech service, your question to our AI server. Without the voice pack the cat’s answer may go to Google to be spoken.' },
  sfTitle: { tr: 'En yakın yardım', en: 'Nearest help' },
  sfMe: { tr: 'Konumumu kullan', en: 'Use my location' },
  sfFrom: { tr: 'Nerenin yakınında?', en: 'Near which place?' },
  sf_tourist: { tr: 'Turizm polisi', en: 'Tourist police' },
  sf_police: { tr: 'Polis', en: 'Police' },
  sf_gendarme: { tr: 'Jandarma', en: 'Gendarmerie' },
  sf_hospital: { tr: 'Hastane', en: 'Hospital' },
  sf_pharmacy: { tr: 'Eczane', en: 'Pharmacy' },
  sf_toilet: { tr: 'Tuvalet', en: 'Toilet' },
  sfGo: { tr: 'Yol tarifi', en: 'Directions' },
  sfMap: { tr: 'Haritada göster', en: 'Show on map' },
  sfNote: { tr: 'Yerler haritadan alındı ({d}). Açık olduğunu veya acil servisi olduğunu garanti etmez. Acil durumda 112’yi ara.', en: 'Places come from the map ({d}). It does not guarantee they are open or have an emergency room. In an emergency call 112.' },
  sfSay: { tr: 'Türkçe söylet', en: 'Say it in Turkish' },
  sfHere: { tr: 'Konumumu paylaş', en: 'Share my location' },
  sfCopied: { tr: 'Konum kopyalandı.', en: 'Location copied.' },
  sfDuty: { tr: 'Nöbetçi eczaneler', en: 'Pharmacies on duty' },
  sfNone: { tr: 'Bu çevrede haritada kayıt yok.', en: 'Nothing on the map around here.' },
  inMore: { tr: 'Daha fazla bilgi', en: 'More information' },
  inSite: { tr: 'Web sitesi', en: 'Website' },
  inWiki: { tr: 'Vikipedi’de oku', en: 'Read on Wikipedia' },
  inAsk: { tr: 'Kediye sor', en: 'Ask the cat' },
  inAskQ: { tr: '{p} hakkında neler bilmeliyim?', en: 'What should I know about {p}?' },
  inSearch: { tr: 'İnternette ara', en: 'Search the web' },
  inCredit: { tr: 'Metin: Vikipedi, CC BY-SA 4.0', en: 'Text: Wikipedia, CC BY-SA 4.0' },
  inNet: { tr: 'Daha uzun bilgi için internet gerekir.', en: 'More text needs internet.' },
  sortH: { tr: 'Sırayı değiştir', en: 'Change the order' },
  sortHint: { tr: '≡ işaretinden tutup yukarı ya da aşağı sürükle.', en: 'Hold ≡ and drag up or down.' },
  sortGrip: { tr: '{p}: sırasını değiştir', en: '{p}: change its place in the order' },
  moveUp: { tr: 'Yukarı taşı', en: 'Move up' },
  moveDown: { tr: 'Aşağı taşı', en: 'Move down' },
  remove: { tr: 'Plandan çıkar', en: 'Remove' },
  planMap: { tr: 'Haritada göster', en: 'Show on map' },
  planOptimize: { tr: 'En kısa sıraya diz', en: 'Shortest order' },
  planCalendar: { tr: 'Takvime ekle', en: 'Add to calendar' },
  planClear: { tr: 'Planı temizle', en: 'Clear plan' },
  planClearConfirm: { tr: 'Emin misin? Tekrar dokun', en: 'Sure? Tap again' },
  planNote: { tr: 'Süreler tahminidir: yürüyüş 4,5 km/sa, şehir içi araç ~18 km/sa. Kapalı günler ve saatler yer kartlarında yazar.', en: 'Times are estimates: walking 4.5 km/h, city traffic ~18 km/h. Closing days and hours are on each place card.' },
  tabUlasim: { tr: 'Ulaşım', en: 'Transport' },
  tabPazarlar: { tr: 'Pazarlar', en: 'Markets' },
  tabAyarlar: { tr: 'Ayarlar', en: 'Settings' },
  offline: { tr: 'İnternet yok', en: 'Offline' },
  allPlaces: { tr: 'Tüm yerler', en: 'All places' },
  a11yHelp: { tr: 'Yardım ve acil durum', en: 'Help and emergency' },
  a11yLocate: { tr: 'Konumumu göster', en: 'Show my location' },
  a11yHandle: { tr: 'Paneli büyüt veya küçült', en: 'Make the panel bigger or smaller' },
  a11ySheet: { tr: 'Bilgi paneli', en: 'Information panel' },
  a11yMap: { tr: 'Harita', en: 'Map' },
  a11yStart: { tr: 'Başlangıç zamanı', en: 'Start time' },
  a11yTabs: { tr: 'Bölümler', en: 'Sections' },
  a11yTitle: { tr: 'Aigato: ücretsiz İstanbul gezi rehberi, internetsiz harita ve rotalar', en: 'Aigato: free Istanbul travel guide, offline map and routes' },
  allPlacesIntro: { tr: 'Haritada bir yere dokunursan bilgileri burada açılır.', en: 'Tap a place on the map to see it here.' },
  locating: { tr: 'Konum alınıyor…', en: 'Getting your location…' },
  locateFail: { tr: 'Konum alınamadı. Telefon ayarlarından konum iznini aç.', en: 'Could not get your location. Allow location access in your phone settings.' },
  back: { tr: '← Geri', en: '← Back' },
  directions: { tr: 'Yol tarifi', en: 'Directions' },
  photoBy: { tr: 'Fotoğraf: {a} · {l}', en: 'Photo: {a} · {l}' },
  photoBig: { tr: 'Fotoğrafı büyüt', en: 'Show photo larger' },
  photoClose: { tr: 'Kapat', en: 'Close' },
  dirTitle: { tr: '{p}: nasıl giderim?', en: 'How to get to {p}' },
  dirHonest: { tr: 'Süreler ve ücretler tahminidir. Yürüme ve araç yolları gerçek sokaklardan çizilir; internet yoksa çizgi görünmez.', en: 'Times and prices are estimates. Walking and driving lines follow real streets; without internet no line is drawn.' },
  dirGmaps: { tr: 'Google Haritalar’da aç', en: 'Open in Google Maps' },
  dirNoPos: { tr: 'Konumun alınamadı. Konum iznini aç ya da "Nereden" listesinden bir yer seç.', en: 'Could not get your location. Allow location or pick a start place in "From".' },
  dirWalkSum: { tr: 'Yürüyerek yaklaşık {m} dk', en: 'About {m} min on foot' },
  dirWalk: { tr: '🚶 {to} yerine yürü (yaklaşık {m} m, {min} dk)', en: '🚶 Walk to {to} (about {m} m, {min} min)' },
  dirFarNote: { tr: 'İstasyona yürüme uzun: o kısım için taksi veya otobüs daha iyi olabilir.', en: 'The walk to or from the station is long: a taxi or bus may be better for that part.' },
  fareHere: { tr: 'Buraya taksi ücreti', en: 'Taxi fare to here' },
  reportPlace: { tr: 'Bilgi yanlış mı?', en: 'Wrong info?' },
  inRoutes: { tr: 'Bu yer şu rotalarda:', en: 'Part of these routes:' },
  from: { tr: 'Nereden?', en: 'From?' },
  to: { tr: 'Nereye?', en: 'To?' },
  myLocation: { tr: 'Bulunduğum yer', en: 'My location' },
  km: { tr: 'Yol mesafesi (tahmini)', en: 'Road distance (estimate)' },
  wait: { tr: 'Trafikte bekleme', en: 'Waiting in traffic' },
  min: { tr: 'dk', en: 'min' },
  fuel: { tr: 'Benzin fiyatı (araba için)', en: 'Fuel price (for car)' },
  fuelNote: { tr: 'örnek değer, güncel fiyatı yaz', en: 'example value, enter today\'s price' },
  taxi: { tr: 'Taksi', en: 'Taxi' },
  taxiHow: { tr: 'Açılış {s} TL + km başı {k} TL + bekleme saati {w} TL, en az {m} TL', en: 'Start {s} TL + {k} TL per km + {w} TL per hour waiting, minimum {m} TL' },
  car: { tr: 'Kendi araban / kiralık', en: 'Own or rental car' },
  carHow: { tr: '100 km\'de {l} litre varsayımıyla yakıt. Otopark, köprü ve otoyol hariç.', en: 'Fuel only, assuming {l} L per 100 km. Parking, bridge and motorway tolls not included.' },
  transit: { tr: 'Metro, tramvay, otobüs, vapur', en: 'Metro, tram, bus, ferry' },
  transitHow: { tr: 'İstanbulkart tek biniş (tam). Öğrenci {st} TL. Kartın yoksa: tek kullanımlık bilet {single} TL ya da İstanbulkart {card} TL (kart bedeli). Karaköy/Eminönü–Kadıköy vapuru {ferry} TL. Aktarmada daha az ödenir. Kaynak: metro.istanbul, sehirhatlari.istanbul ({d}).', en: 'One full-fare ride with an Istanbulkart. Students {st} TL. Without a card: single-use ticket {single} TL, or an Istanbulkart for {card} TL (card price). Ferry Karaköy/Eminönü–Kadıköy {ferry} TL. Transfers cost less. Source: metro.istanbul, sehirhatlari.istanbul ({d}).' },
  transitAmt: { tr: 'eklenecek', en: 'coming' },
  perRide: { tr: '/ biniş', en: '/ ride' },
  fareSrc: { tr: 'Taksi tarifesi kaynağı: İBB UKOME ({d} tarihinde kontrol edildi). Mesafe kuş uçuşundan tahmin edilir; trafik ve güzergâha göre değişir.', en: 'Taxi fare source: IMM UKOME (checked {d}). Distance is estimated from the straight line and varies with traffic and route.' },
  district: { tr: 'İlçe', en: 'District' },
  allDistricts: { tr: 'Tüm ilçeler', en: 'All districts' },
  today: { tr: 'Bugün', en: 'Today' },
  unknownDay: { tr: 'Gün?', en: 'Day?' },
  noMarkets: { tr: 'Bu ilçe için henüz pazar bilgisi yok.', en: 'No market info for this district yet.' },
  checkedOn: { tr: 'Son kontrol:', en: 'Last checked:' },
  toVerify: { tr: 'doğrulanacak', en: 'to be verified' },
  approx: { tr: 'Konum yaklaşık', en: 'Approximate location' },
  look: { tr: 'Görünüm', en: 'Appearance' },
  palette: { tr: 'Renk paleti', en: 'Colour palette' },
  theme: { tr: 'Tema', en: 'Theme' },
  themeAuto: { tr: 'Otomatik', en: 'Automatic' },
  themeLight: { tr: 'Açık', en: 'Light' },
  themeDark: { tr: 'Koyu', en: 'Dark' },
  offlineMap: { tr: 'İnternetsiz harita', en: 'Offline map' },
  mapDownload: { tr: 'Haritayı indir ({s} MB)', en: 'Download map ({s} MB)' },
  mapDownloading: { tr: 'İndiriliyor: {p}', en: 'Downloading: {p}' },
  mapWasBroken: { tr: 'Telefondaki harita eksik inmişti, silindi. Aşağıdan tekrar indirebilirsin.', en: 'The saved map was incomplete and has been removed. You can download it again below.' },
  mapDownloadFail: { tr:'İndirme yarıda kaldı. İnternetini kontrol edip tekrar dene.', en: 'The download stopped. Check your connection and try again.' },
  mapSaved: { tr: 'İstanbul haritası telefonda kayıtlı. İnternetsiz çalışır.', en: 'The Istanbul map is saved on this phone. It works offline.' },
  mapOnline: { tr: 'Harita şu an internetten geliyor. İnternetsiz kullanmak için bir kez indir (Wi-Fi önerilir).', en: 'The map is loading over the internet. Download it once to use it offline (Wi-Fi recommended).' },
  mapNeedDownload: { tr: 'İnternet yok ve harita indirilmemiş. İnternete bağlanınca haritayı indir.', en: 'No internet and the map is not downloaded. Download it when you are back online.' },
  mapRemove: { tr: 'Haritayı sil', en: 'Delete map' },
  package: { tr: 'İstanbul paketi', en: 'Istanbul pass' },
  packageNote: { tr: 'Şu an tüm özellikler ücretsiz. Ücretli bir paket gelirse fiyatını, süresini ve satıcısını satın almadan önce burada görürsün.', en: 'Everything is free right now. If a paid pass comes, you will see its price, length and seller here before you buy.' },
  installH: { tr: 'Telefona yükle', en: 'Install on your phone' },
  install: { tr: 'Telefona yükle', en: 'Install app' },
  installIos: { tr: 'iPhone\'da: Safari\'de Paylaş düğmesine, sonra "Ana Ekrana Ekle"ye dokun.', en: 'On iPhone: tap Share in Safari, then "Add to Home Screen".' },
  installOther: { tr: 'Tarayıcı menüsünden "Ana ekrana ekle" ya da "Uygulamayı yükle"yi seç.', en: 'Choose "Add to Home screen" or "Install app" from the browser menu.' },
  installed: { tr: 'Uygulama telefonda yüklü.', en: 'The app is installed.' },
  reportH: { tr: 'Hata bildir ya da fikrini yaz', en: 'Report a mistake or send feedback' },
  privacyLink: { tr: 'Gizlilik: hangi bilgi nereye gider', en: 'Privacy: what data goes where' },
  faqLink: { tr: 'Sık sorulan sorular', en: 'FAQ' },
  reportLabel: { tr: 'Ne eksik ya da yanlış? Fikrini de yazabilirsin. (örnek: "Kirazlı pazarı perşembe kuruluyor")', en: 'What is missing or wrong? Ideas are welcome too. (e.g. "This market is on Thursdays")' },
  reportSend: { tr: 'Kaydet', en: 'Save' },
  reportCopy: { tr: 'Kopyala', en: 'Copy' },
  reportSaved: { tr: 'Kaydedildi. Bu telefonda bekleyen bildirim: {n}. İnternet gelince kendiliğinden gönderilecek.', en: 'Saved. Reports waiting on this phone: {n}. They will be sent automatically when you are online.' },
  reportSent: { tr: 'Teşekkürler! Bildirimin gönderildi.', en: 'Thank you! Your report has been sent.' },
  reportSending: { tr: 'Gönderiliyor…', en: 'Sending…' },
  reportCopied: { tr: 'Kopyalandı. WhatsApp veya e-postayla gönderebilirsin.', en: 'Copied. You can send it by WhatsApp or email.' },
  reportEmpty: { tr: 'Önce ne eksik olduğunu yaz.', en: 'Write what is missing first.' },
  reportHint: { tr: 'Cevap istemiyorsan adını veya telefonunu yazma.', en: 'Do not write your name or phone number unless you want an answer.' },
  reportWant: { tr: 'Cevap istiyorum', en: 'I would like an answer' },
  reportKvkk: { tr: 'Bu, kişisel verilerimle ilgili bir istek (KVKK)', en: 'This is a request about my personal data' },
  reportKvkkHint: { tr: 'Ne istediğini, kaydın yerini, tarihini ve metnini yaz; cevap için iletişim adresi ekle. En geç 30 gün içinde ücretsiz cevap verilir. Pasaport veya kimlik numarası yazma.', en: 'Say what you want and name the place, date and text of the record; add a contact address for the answer. You get a free answer within 30 days. Do not write your passport or ID number.' },
  reportContact: { tr: 'E-posta, WhatsApp veya Telegram. Yalnızca sana cevap vermek için kullanılır, en fazla 90 gün saklanır.', en: 'Email, WhatsApp or Telegram. Used only to answer you, kept for 90 days at most.' },
  reportDropped: { tr: 'Bu telefonda en fazla 20 bildirim bekleyebilir. En eskisi silindi.', en: 'At most 20 reports can wait on this phone. The oldest one was removed.' },
  about: { tr: 'Bilgiler en son {d} tarihinde güncellendi. Harita verisi: © OpenStreetMap katkıcıları, Protomaps.', en: 'Info last updated on {d}. Map data: © OpenStreetMap contributors, Protomaps.' },
  loadError: { tr: 'Şehir bilgileri yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.', en: 'Could not load the city info. Check your connection and reload.' }
};
// Weekday names: built in for Turkish and English, from the phone's own calendar for the other languages.
function dayName(i) { return DAYS[lang] ? DAYS[lang][i] : new Date(2024, 0, 7 + i).toLocaleDateString(locale(), { weekday: 'long' }); }
var DAYS = {
  tr: ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
};

function $(id) { return document.getElementById(id); }
function tx(o) {
  if (!o) return '';
  if (o[lang] !== undefined) return o[lang];
  if (lang !== 'tr' && o.en) return Array.isArray(o.en) ? o.en.map(fromEn) : fromEn(o.en);
  return o.tr;
}
function t(k, vars) {
  var s = UI[k][lang] !== undefined ? UI[k][lang] : ((I18N[lang] && I18N[lang].ui[k]) || UI[k].en);
  // Each inserted value is wrapped in Unicode isolates so Latin names and numbers keep their place in Arabic text.
  if (vars) Object.keys(vars).forEach(function (v) { s = s.split('{' + v + '}').join('⁨' + vars[v] + '⁩'); });
  return s;
}
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function num(n, d) { return Number(n).toLocaleString(locale(), { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
function money(n) { return num(Math.round(n)) + ' TL'; }
function fmtDate(iso) { var p = iso.split('-'); return lang === 'en' ? iso : p[2] + '.' + p[1] + '.' + p[0]; }
// Goals outside the app's own list (a quarter, a hospital, a restaurant ...) live only while the app is open.
var EXTRA = {};
function extraPlace(h, mine) {      // mine: the visitor's own spot ("I am here" as hotel), see isPublic
  var id = 'x-' + Math.round(h.lng * 1e4) + '-' + Math.round(h.lat * 1e4);
  EXTRA[id] = { id: id, extra: true, mine: !!mine, cat: 'semt', district: onIsland({ lat: h.lat, lng: h.lng }) ? 'Adalar' : '', lng: h.lng, lat: h.lat, name: { tr: h.name, en: h.name }, note: { tr: '', en: '' }, fees: [] };
  return id;
}
// A place to visit: everything except ordinary hotels. Historic ones (Pera Palas, Çırağan…) carry heritage: true.
// Ordinary hotels stay in the data for "where to stay" questions, but are not offered as sights.
function sight(p) { return !!p && (p.cat !== 'otel' || !!p.heritage); }
function place(id) { return DATA.places.filter(function (p) { return p.id === id; })[0] || EXTRA[id]; }
function market(id) { return DATA.markets.filter(function (m) { return m.id === id; })[0]; }
function haversineKm(a, b) {
  var R = 6371, r = function (x) { return x * Math.PI / 180; };
  var dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  var h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.pow(Math.sin(dLng / 2), 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Is the place closed on that day: 'day' for a weekday of closedDays, 'date' for one of closedDates ("01-01" every year, "2027-03-09" once), else ''.
function closedOn(p, d) {
  if ((p.closedDays || []).indexOf(d.getDay()) >= 0) return 'day';
  var iso = wallIso(d).slice(0, 10);
  return (p.closedDates || []).some(function (x) { return x === iso || x === iso.slice(5); }) ? 'date' : '';
}
function factsHtml(p) {
  var out = (p.fees || []).map(function (f) {
    var s = tx(f), q = t('toVerify');
    return '<span class="fact' + (f.verified ? '' : ' check') + '">' + esc(s + (f.verified || s.indexOf(q) >= 0 ? '' : ' (' + q + ')')) + '</span>';
  });
  if (p.approx) out.push('<span class="fact check">' + esc(t('approx')) + '</span>');
  var last = (p.fees || []).map(function (f) { return f.checked || ''; }).sort().pop();   // newest date a fee was checked at its source
  if (closedOn(p, istNow())) out.unshift('<span class="fact shut">' + esc(t('closedToday')) + '</span>');
  if (last) out.push('<span class="fact">' + esc(t('checkedOn') + ' ' + new Date(last + 'T12:00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })) + '</span>');
  return '<div class="facts">' + out.join('') + '</div>';
}

// ---------- Keyboard and screen readers ----------
// Screen readers only speak a change inside a region that was already on the page, so every short message goes through this one.
// How the page moves to something: at once on a phone that asks for less motion.
var GLIDE = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
function srSay(s) { var el = $('sr-say'); el.textContent = ''; setTimeout(function () { el.textContent = s; }, 60); }
function focusHead(box) { var h = box.querySelector('h2, h3'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
function focusKey(box) {
  var f = document.activeElement; if (!f || f === box || !box.contains(f)) return '';
  return f.id ? '#' + CSS.escape(f.id) : Array.prototype.filter.call(f.attributes, function (a) { return a.name.indexOf('data-') === 0; }).map(function (a) { return '[' + a.name + '="' + CSS.escape(a.value) + '"]'; }).join('');
}
function focusBack(box, key) { var n = key && (box.querySelector(key) || box.querySelector('button, select')); if (n && n !== document.activeElement) n.focus({ preventScroll: true }); }

// ---------- Touch ----------
// A button gives way the moment a finger lands on it (.press in index.html). On a touch screen the browser's own :active comes late (in Chrome's test mode only after the finger is up).
var pressed = null;
function press(el) { if (pressed) pressed.classList.remove('press'); if (el) el.classList.add('press'); pressed = el; }
document.addEventListener('pointerdown', function (e) { press(e.target.closest && e.target.closest('.btn:not(:disabled), button.card, .rcard, .tabs a')); }, true);
['pointerup', 'pointercancel'].forEach(function (ev) { document.addEventListener(ev, function () { press(null); }, true); });   // cancel: the finger scrolls the list

// ---------- Bottom sheet ----------
function setSheet(size) { $('sheet').dataset.size = size; $('handle').setAttribute('aria-expanded', size !== 'peek'); }
function sheetPx() { return $('sheet').getBoundingClientRect().height; }
// bottom leaves room for the cat, which sits just above the sheet: it must not cover a place or a route end. At least
// 100 px stay for the map: with less (a phone on its side, the panel fully up) MapLibre shows a wrong part of the city.
function mapPadding() { return { top: 80, bottom: Math.min(Math.round(sheetPx()) + 96, innerHeight - 180), left: 30, right: 30 }; }
// Drag the panel up or down with a finger, from the handle or from anywhere on it (like a maps app); on release it snaps to small, half or full.
var sheetDragged = false;
function bindSheetDrag() {
  var h = $('handle'), sheet = $('sheet'), body = $('sheet-body'), startY = 0, startH = 0, dragging = false;
  function begin(y) { dragging = true; sheetDragged = false; startY = y; startH = sheet.getBoundingClientRect().height; }
  function move(y) {
    var dy = startY - y;
    if (Math.abs(dy) > 6) sheetDragged = true;
    if (!sheetDragged) return;
    sheet.style.transition = 'none';
    sheet.style.height = Math.max(120, Math.min(window.innerHeight - 70, startH + dy)) + 'px';
  }
  function end() {
    if (!dragging) return;
    dragging = false;
    if (!sheetDragged) return;
    var f = sheet.getBoundingClientRect().height / window.innerHeight;
    sheet.style.transition = ''; sheet.style.height = '';
    setSheet(f < 0.32 ? 'peek' : f < 0.72 ? 'half' : 'full');
    setTimeout(function () { sheetDragged = false; }, 50);
  }
  h.addEventListener('pointerdown', function (e) { begin(e.clientY); try { h.setPointerCapture(e.pointerId); } catch (x) {} });
  h.addEventListener('pointermove', function (e) { if (dragging) move(e.clientY); });
  h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  // Rest of the panel, touch only: the list keeps scrolling, but a pull down at its top or a push up while the panel is not full moves the panel.
  var tx = 0, ty = 0, own = null;
  sheet.addEventListener('touchstart', function (e) {
    own = null;
    if (e.touches.length !== 1 || h.contains(e.target) || e.target.closest('input[type=range], [data-grip], #sorter')) { own = 'no'; return; }
    tx = e.touches[0].clientX; ty = e.touches[0].clientY;
  }, { passive: true });
  sheet.addEventListener('touchmove', function (e) {
    if (own === 'no' || e.touches.length !== 1) return;
    var t = e.touches[0], dy = ty - t.clientY;
    if (own === null) {
      if (Math.abs(dy) < 8) return;
      var inBody = body.contains(e.target), up = dy > 0;
      own = Math.abs(t.clientX - tx) > Math.abs(dy) ? 'no'
        : !inBody || (up ? sheet.dataset.size !== 'full' : body.scrollTop <= 0) ? 'sheet' : 'no';
      if (own === 'sheet') { begin(ty); sheetDragged = true; press(null); }
    }
    if (own === 'sheet') { e.preventDefault(); move(t.clientY); }
  }, { passive: false });
  function tend() { if (own === 'sheet') end(); own = null; }
  sheet.addEventListener('touchend', tend); sheet.addEventListener('touchcancel', tend);
}
function cycleSheet() {
  var s = $('sheet').dataset.size;
  setSheet(s === 'peek' ? 'half' : s === 'half' ? 'full' : 'peek');
}

// Screens that lie over a tab: leaving them brings the tab back where it was left.
var OVER = { yer: 1, yardim: 1, asistan: 1 }, shown = '', under = '', underTop = 0, underKey = '', sizeBefore = '';
// The page changes at once, so no tap and no focus waits; only the picture follows softly (.soft and .over in index.html).
var soft = false;      // true once the app has started: the first screen does not wait for a fade
function showView(id) {
  var body = $('sheet-body'), v = $('view-' + id), was = shown, back = OVER[was] && id === under, top = body.scrollTop;
  if (OVER[id] && !OVER[was]) { under = was; underTop = top; underKey = focusKey(body); }
  shown = id;
  body.classList.toggle('soft', soft && !back);      // a tab that was only covered stands still, its card fades away over it
  if (id === 'yer' && was === id) v.replaceWith(v);      // another place in the open card: put in anew, it comes in like the first one
  ['rotalar', 'plan', 'anilar', 'ulasim', 'pazarlar', 'yer', 'yardim', 'asistan', 'ayarlar'].forEach(function (k) { var x = $('view-' + k); x.hidden = x.inert = k !== id; });      // inert: a card that fades away takes no taps, no focus and no screen reader
  TABS.forEach(function (k) {
    var a = $('tab-' + k);
    if (k === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  body.scrollTop = back ? underTop : 0;
  if (OVER[was]) $('view-' + was).style.top = body.scrollTop - top + 'px';      // it fades where it stood, however far the tab under it is scrolled
  if (back && underKey) { focusBack(v, underKey); underKey = ''; }
}
var shownAt;      // the address that show() handled last
function show() {
  shownAt = location.hash;
  var v = (shownAt || '#rotalar').slice(1);
  var full = v === 'yardim' || v === 'asistan';   // full-height screens opened from the top bar
  if (TABS.indexOf(v) < 0 && !full) v = 'rotalar';
  currentTab = v;
  showView(v);
  syncTransit();
  var size = $('sheet').dataset.size;
  if (full) { if (size !== 'full') sizeBefore = size; setSheet('full'); focusHead($('view-' + v)); return; }
  if (sizeBefore) { setSheet(sizeBefore); size = sizeBefore; sizeBefore = ''; }
  if (size === 'peek') setSheet('half');
  // The map shows what the open tab is about: your plan, or the chosen ready route.
  if (v === 'plan') drawPlan();
  if (v === 'ulasim') renderAir();   // the next departures move on
  else if (v === 'rotalar') {
    var r = routeId ? DATA.routes.filter(function (x) { return x.id === routeId; })[0] : null;
    if (r) drawRoute(r); else clearRoute();
  }
}

// ---------- Going back ----------
// The phone's back key closes what lies on top, one thing at a time, before it changes the tab or leaves the app.
// Each open thing has its own entry in the history; closing it with its button takes that entry away again.
function layers() {      // the buttons that close them, from bottom to top
  var one = function (s) { var b = document.querySelector(s); if (b) out.push(b); }, out = [];
  if (!$('view-yer').hidden) { if ($('view-yer').querySelector('#dir-back[data-up]')) out.push(null); one('#view-yer > .back'); one('#view-yer [data-dirback]'); }
  one('#cat-panel:not([hidden]) .cp-x:not(.cp-share)');
  one('.lightbox > .btn');
  return out;
}
var backMoves = false;
function syncBack() {
  if (backMoves) return;
  if (!history.state) history.replaceState({ d: 0 }, '');     // a tab or link was followed: a new start
  var n = layers().length, d = history.state.d;
  for (; d < n; d++) history.pushState({ d: d + 1 }, '');
  if (d > n) { backMoves = true; history.go(n - d); }
}
function startBack() {
  if (!history.state) history.replaceState({ d: 0, first: true }, '');
  window.addEventListener('popstate', function () {
    var s = history.state, own = backMoves, top;      // own: syncBack went back, nobody pressed the key
    backMoves = false;
    for (var i = 0; s && !own && i < 6 && (top = layers()).length > s.d; i++) top.pop().click();
    syncBack();
  });
  new MutationObserver(syncBack).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.tabs a, [data-leave]'); if (!a) return;
    if (a.hasAttribute('data-leave')) { if (history.state && history.state.first) location.replace('#rotalar'); else history.back(); }
    else if (a.getAttribute('href') === (location.hash || '#rotalar')) { e.preventDefault(); show(); }     // the open tab again: no new entry
  });
  syncBack();
}
function leaveBtn() { return '<button type="button" class="back" data-leave>' + esc(t('back')) + '</button>'; }

// ---------- Routes ----------
// The assistant is the visitor's own cat, so its card shows that cat's face.
function askFace() {
  if (!window.RotaCat) return;
  $('ask-ico').innerHTML = RotaCat.still(RotaCat.breed()); $('ask-ico').querySelector('svg').setAttribute('viewBox', '16 4 84 84');
}
// Drawings of the ready routes over the real coast: data/sketch.json, made by tools/build-sketch.mjs.
var SKETCH = null;   // false = it did not come
function loadSketch() {
  return fetch('data/sketch.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { SKETCH = d; if (routeId === null) renderRoutes(); renderMemories(); drawHero(); }).catch(function () { SKETCH = SKETCH || false; drawHero(); });
}
function sketch(r) {
  var s = SKETCH && SKETCH.routes[r.id], ids = routeStopIds(r);
  if (!s || s.s.length !== ids.length) return '<span class="sk"></span>';     // not loaded yet, or the route has changed since it was drawn
  return '<svg class="sk" viewBox="0 0 ' + SKETCH.w + ' ' + SKETCH.h + '" aria-hidden="true"><path class="sk-w" d="' + s.w + '"/><path class="sk-l" d="' + s.l + '"/>' +
    s.s.map(function (p, i) { return '<circle' + (isVisited(ids[i]) ? ' class="on"' : '') + ' cx="' + p[0] + '" cy="' + p[1] + '" r="3.3"/>'; }).join('') + '</svg>';
}
function openRoute(id) {
  var r = DATA.routes.filter(function (x) { return x.id === id; })[0]; if (!r) return;
  routeId = id; renderRoutes(); drawRoute(r);
  focusHead($('route')); $('sheet-body').scrollTop = 0;
}
function renderRoutes() {
  var chips = $('route-chips');
  chips.hidden = routeId === null;      // the list below already shows every route
  chips.innerHTML = '';
  var all = document.createElement('button');
  all.type = 'button'; all.className = 'chip'; all.textContent = t('allPlaces');
  all.setAttribute('aria-pressed', routeId === null ? 'true' : 'false');
  all.addEventListener('click', function () { routeId = null; renderRoutes(); clearRoute(); fitAll(); });
  chips.appendChild(all);
  DATA.routes.forEach(function (r) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = tx(r.name);
    b.setAttribute('aria-pressed', r.id === routeId ? 'true' : 'false');
    b.addEventListener('click', function () { openRoute(r.id); });
    chips.appendChild(b);
  });
  if (routeId === null) {
    $('route').innerHTML = '<div class="rlist">' + DATA.routes.map(function (r) {
      return '<button type="button" class="rcard" data-r="' + esc(r.id) + '">' + sketch(r) + '<span class="rtxt"><b>' + esc(tx(r.name)) + '</b><small>' + esc(tx(r.meta).join(lang === 'ar' ? '، ' : ', ')) + '</small><span>' + esc(tx(r.intro)) + '</span></span></button>';
    }).join('') + '</div><p class="where">' + esc(t('allPlacesIntro')) + '</p>';
    Array.prototype.forEach.call($('route').querySelectorAll('.rcard'), function (el) { el.addEventListener('click', function () { openRoute(el.getAttribute('data-r')); }); });
    return;
  }
  var r = DATA.routes.filter(function (x) { return x.id === routeId; })[0];
  var html = '<div class="head"><h2>' + esc(tx(r.name)) + '</h2><p>' + esc(tx(r.intro)) + '</p></div><div class="meta">' +
    tx(r.meta).map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('') + '</div>' +
    '<div class="row" style="margin-bottom:14px"><button type="button" class="btn" id="route-to-plan">' + esc(t('routeToPlan')) + '</button>' +
    '<button type="button" class="btn ghost" id="route-share">' + esc(t('routeShare')) + '</button></div><ol class="stops">';
  var n = 0;
  r.stops.forEach(function (s) {
    if (s.leg) { html += '<li class="leg">' + esc(tx(s.leg)) + '</li>'; return; }
    var p = place(s.place);
    n++;
    html += '<li class="stop"><span class="dot">' + n + '</span><button type="button" class="card" data-place="' + esc(p.id) + '"><span class="when mono">' + esc(s.time) + ' · ' + esc(p.district) +
      '</span><h3>' + esc(tx(p.name)) + '</h3><p>' + esc(tx(p.note)) + '</p>' + factsHtml(p) + '</button></li>';
  });
  html += '</ol>';
  $('route').innerHTML = html;
  $('route-to-plan').addEventListener('click', function () { addRouteToPlan(r); });
  $('route-share').addEventListener('click', function () { shareRoute(r); });
  Array.prototype.forEach.call($('route').querySelectorAll('[data-place]'), function (el) {
    el.addEventListener('click', function () { openPlace(el.getAttribute('data-place')); });
  });
}

// The link goes to the route's web page (yer/rota-<id>.html), which has the preview card for chat apps and opens the app at ?rota=.
function shareRoute(r) {
  var url = new URL('yer/rota-' + r.id + (lang === 'tr' ? '' : '.' + lang) + '.html', location.href).href;
  if (navigator.share) navigator.share({ title: tx(r.name), text: tx(r.intro), url: url }).catch(function () {});
  else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast(t('linkCopied')); }, function () { toast(url); });
  else toast(url);
}

// ---------- Place card ----------
function openPlace(id) {
  var p = place(id);
  if (!p) return;
  if (window.RotaCat) RotaCat.on('look', id);   // not cat(): the local var cat below hides it
  var cat = DATA.categories[p.cat];
  var inRoutes = DATA.routes.filter(function (r) { return r.stops.some(function (s) { return s.place === id; }); });
  var html = '<button type="button" class="back" id="place-back">' + esc(t('back')) + '</button>' +
    '<span class="cat" style="background:' + cat.color + '">' + esc(tx(cat)) + ' · ' + esc(p.district) + '</span>' +
    '<div class="head"><h2>' + esc(tx(p.name)) + '</h2></div><div id="place-photos"></div><div class="head"><p>' + esc(tx(p.note)) + '</p></div>' + factsHtml(p) +
    (isVisited(id) ? '<p class="where" style="margin-top:8px">' + esc(t('visitedOn', { d: new Date(visits[id].date).toLocaleDateString(locale(), { day: 'numeric', month: 'long', timeZone: 'Europe/Istanbul' }) })) + '</p>' : '') +
    '<div class="acts"><button type="button" class="btn" id="plan-toggle">' + esc(inPlan(id) ? t('inPlanRemove') : t('addToPlan')) + '</button>' +
    '<button type="button" class="btn" id="dir-here">' + esc(t('directions')) + '</button>' +
    '<button type="button" class="btn ghost" id="visit-toggle">' + esc(isVisited(id) ? t('visitedBtn') : t('visitBtn')) + '</button>' +
    extrasHtml(id, p.lat, p.lng, tx(p.name)) +
    '<button type="button" class="btn ghost" id="fare-here">' + esc(t('fareHere')) + '</button>' +
    '<button type="button" class="btn ghost" id="ask-guide">' + esc(t('inAsk')) + '</button>' +
    '<button type="button" class="btn ghost" id="report-place">' + esc(t('reportPlace')) + '</button></div>' + extrasBoxes(id);
  html += infoHtml(p);
  if (inRoutes.length) {
    html += '<p class="label" style="margin-top:16px">' + esc(t('inRoutes')) + '</p><div class="chips" style="margin-top:8px">' +
      inRoutes.map(function (r) { return '<button type="button" class="chip" data-route="' + esc(r.id) + '">' + esc(tx(r.name)) + '</button>'; }).join('') + '</div>';
  }
  $('view-yer').innerHTML = html;
  showView('yer'); focusHead($('view-yer'));
  if ($('sheet').dataset.size === 'peek') setSheet('half');
  $('place-back').addEventListener('click', function () { showView(currentTab); });
  fillPhotos(p);
  bindInfo(p);
  $('plan-toggle').addEventListener('click', function () {
    togglePlan(id);
    $('plan-toggle').textContent = inPlan(id) ? t('inPlanRemove') : t('addToPlan');
  });
  $('visit-toggle').addEventListener('click', function () {
    toggleVisit(id);
    $('visit-toggle').textContent = isVisited(id) ? t('visitedBtn') : t('visitBtn');
  });
  $('dir-here').addEventListener('click', function () { openDirections(id, 'me'); });
  $('fare-here').addEventListener('click', function () { $('to').value = id; setDistanceFromSelection(); location.hash = '#ulasim'; show(); });
  $('report-place').addEventListener('click', function () {
    location.hash = '#ayarlar'; show();
    $('report-text').value = tx(p.name) + ': ';
    reportPlaceId = p.id;   // sent with the report so the owner knows which place it is about
    $('report-section').scrollIntoView({ behavior: GLIDE });
    $('report-text').focus({ preventScroll: true });   // a plain focus() would break off the scroll above on its way
  });
  Array.prototype.forEach.call($('view-yer').querySelectorAll('[data-route]'), function (el) {
    el.addEventListener('click', function () {
      routeId = el.getAttribute('data-route');
      location.hash = '#rotalar'; show(); renderRoutes();
      drawRoute(DATA.routes.filter(function (r) { return r.id === routeId; })[0]);
    });
  });
  if (map) setTimeout(function () { map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 15), padding: mapPadding() }); }, 260);
}

// Several markers under one tap: a short list in the sheet, each line opens its place (or the markets tab).
function showPlaceChooser(feats) {
  var items = feats.slice(0, 12).map(function (f) {
    var id = f.properties.id;
    if (f.properties.kind === 'market') { var m = market(id); return m ? { id: id, kind: 'market', name: tx(m.name), where: t('tabPazarlar') + ' · ' + m.district } : null; }
    var p = place(id); return p ? { id: id, kind: 'place', name: tx(p.name), where: tx(DATA.categories[p.cat]) + ' · ' + p.district } : null;
  }).filter(Boolean);
  $('view-yer').innerHTML = '<button type="button" class="back" id="place-back">' + esc(t('back')) + '</button>' +
    '<p class="label" style="margin:6px 0 10px">' + esc(t('pickPlace', { n: items.length })) + '</p><div class="plist">' +
    items.map(function (it) {
      return '<div class="pitem"><button type="button" class="open" data-pick="' + esc(it.id) + '" data-kind="' + it.kind + '"><h3>' + esc(it.name) + '</h3><span class="where">' + esc(it.where) + '</span></button></div>';
    }).join('') + '</div>';
  showView('yer');
  if ($('sheet').dataset.size === 'peek') setSheet('half');
  $('place-back').addEventListener('click', function () { showView(currentTab); });
  Array.prototype.forEach.call(document.querySelectorAll('#view-yer [data-pick]'), function (b) {
    b.addEventListener('click', function () {
      if (b.getAttribute('data-kind') === 'market') { location.hash = '#pazarlar'; show(); }
      else openPlace(b.getAttribute('data-pick'));
    });
  });
}

// ---------- Photos: free photos from Wikimedia Commons (data/photos.json, built by tools/build-photos.mjs) ----------
// Shown only online; each photo names its author and licence and links to its Commons page.
var PHOTOS = null, photosLoading = null;
function loadPhotos() {
  if (PHOTOS) return Promise.resolve(PHOTOS);
  if (!photosLoading) photosLoading = fetch('data/photos.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { PHOTOS = d.places || {}; return PHOTOS; }, function () { photosLoading = null; return {}; });
  return photosLoading;
}
// A photo full size, as a modal dialog: focus on Close, Escape closes, Tab stays inside, focus goes back to the photo button.
function lightbox(html, opener) {
  var lb = document.createElement('div');
  lb.className = 'lightbox'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', t('photoBig'));
  lb.innerHTML = html + '<button type="button" class="btn">' + esc(t('photoClose')) + '</button>';
  var shut = function () { lb.remove(); if (opener && document.body.contains(opener)) opener.focus(); };
  lb.addEventListener('click', function (ev) { if (ev.target.tagName !== 'A') shut(); });
  lb.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); shut(); return; }
    if (ev.key !== 'Tab') return;
    var f = lb.querySelectorAll('a,button'), a = f[0], z = f[f.length - 1];
    if (ev.shiftKey ? document.activeElement === a : document.activeElement === z) { ev.preventDefault(); (ev.shiftKey ? z : a).focus(); }
  });
  document.body.appendChild(lb);
  lb.querySelector('button').focus();
}
// A photo that fails to load takes its frame with it (no inline onerror: the page's security policy blocks inline code).
document.addEventListener('error', function (e) { var f = e.target.tagName === 'IMG' && e.target.closest('.ph') && e.target.closest('figure'); if (f) f.remove(); }, true);
function fillPhotos(p) {
  var box = $('place-photos'); if (!navigator.onLine) return;
  loadPhotos().then(function (all) {
    var list = (all[p.id] || {}).photos || [];
    if (!box || box !== $('place-photos') || !list.length) return;   // another card is open by now
    box.className = 'photos' + (list.length === 1 ? ' one' : '');
    box.innerHTML = list.map(function (ph, i) {
      return '<figure><button type="button" class="ph" data-ph="' + i + '" aria-label="' + esc(t('photoBig')) + '"><img loading="lazy" decoding="async" src="' + esc(ph.t) + '" alt="' + esc(tx(p.name)) + '"></button>' +
        '<figcaption><a target="_blank" rel="noopener" href="' + esc(ph.page) + '">' + esc(t('photoBy', { a: ph.author, l: ph.license })) + '</a></figcaption></figure>';
    }).join('');
    box.onclick = function (e) {
      var b = e.target.closest('[data-ph]'); if (!b) return;
      var ph = list[+b.getAttribute('data-ph')];
      lightbox('<img src="' + esc(ph.u) + '" alt="' + esc(tx(p.name)) + '"><p><a target="_blank" rel="noopener" href="' + esc(ph.page) + '">' + esc(t('photoBy', { a: ph.author, l: ph.license })) + ' · Wikimedia Commons</a></p>', b);
    };
  });
}

// ---------- In-app directions to a place: walk + metro/tram/Marmaray, drawn on our own map ----------
var dirFrom = 'me', dirOpen = false, dirId = '';   // dirOpen: one trip shown in full, not the list; dirId: whose directions are open
function openDirections(id, from) {
  dirId = id;
  // Each file that is still on its way fills in the open list when it arrives.
  [AIR || loadAir(), RAIL || loadRail(), TRANSIT || loadTransit()].forEach(function (x) { if (x.then) x.then(function () { if (dirId === id && place(id) && $('dir-result')) computeDirections(place(id)); }); });
  var p = place(id); if (!p) return;
  dirFrom = from || dirFrom; dirOpen = false;
  var opts = '<option value="me">' + esc(t('railMe')) + '</option>' + DATA.places.slice()
    .sort(function (a, b) { return tx(a.name).localeCompare(tx(b.name), lang); })
    .filter(function (x) { return x.id !== id; })
    .map(function (x) { return '<option value="' + esc(x.id) + '"' + (dirFrom === x.id ? ' selected' : '') + '>' + esc(tx(x.name)) + '</option>'; }).join('');
  var start = dirFrom !== 'me' && place(dirFrom); if (start && start.extra) opts = '<option value="' + esc(dirFrom) + '">' + esc(tx(start.name)) + '</option>' + opts;
  $('view-yer').innerHTML = '<button type="button" class="back" id="dir-back"' + (p.extra ? '' : ' data-up') + '>' + esc(t('back')) + '</button>' +
    '<div class="head"><h2>' + esc(t('dirTitle', { p: tx(p.name) })) + '</h2></div>' +
    '<div class="field"><label for="dir-from">' + esc(t('railFrom')) + '</label><select id="dir-from">' + opts + '</select></div>' +
    '<div id="dir-result" aria-live="polite"><p class="where">' + esc(t('railLocating')) + '</p></div>' +
    '<p class="where" style="margin-top:12px">' + esc(t('dirHonest')) + '</p>' +
    '<p class="src"><a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + p.lat + ',' + p.lng + '">' + esc(t('dirGmaps')) + '</a></p>';
  showView('yer');
  if ($('sheet').dataset.size === 'peek') setSheet('half');
  $('dir-from').value = dirFrom;
  $('dir-back').addEventListener('click', function () { clearRailRoute(); if (p.extra) showView(currentTab); else openPlace(id); });
  $('dir-from').addEventListener('change', function () { dirFrom = $('dir-from').value; computeDirections(p); });
  computeDirections(p);
}
function computeDirections(p) { forNow(function () { directionsNow(p); }); }
function directionsNow(p) {
  var box = $('dir-result'); if (!box) return;
  var msg = function (k) { box.innerHTML = '<p class="msg note">' + esc(t(k)) + '</p>'; };
  if (dirFrom === 'me' && !myPos) {
    if (!navigator.geolocation) { msg('dirNoPos'); return; }
    box.innerHTML = '<p class="where">' + esc(t('railLocating')) + '</p>';
    navigator.geolocation.getCurrentPosition(function (pos) {
      myPos = { lat: pos.coords.latitude, lng: pos.coords.longitude }; if (map) setMe(); computeDirections(p);
    }, function () { if (dirFrom === 'me' && box === $('dir-result')) msg('dirNoPos'); }, { enableHighAccuracy: true, timeout: 10000 });
    return;
  }
  if (!RAIL || !railIdx) { msg('railLoading'); return; }
  var a = dirFrom === 'me' ? myPos : place(dirFrom), way = chosenWay(a, p), ride = way.rail || way.legs;
  if (!dirOpen) box.innerHTML = '<p class="label">' + esc(t('waysH')) + '</p>' + waysHtml(a, p, way.mode);
  else box.innerHTML = '<button type="button" class="btn ghost small" data-dirback>← ' + esc(t('wAll')) + '</button>' +
    (ride ? wayPlanHtml(way, a, p, minOf(istNow()), dirFrom === 'me' ? t('railMe') : tx(a.name), tx(p.name)) : '<p class="label">' + esc(t(WAY_NAMES[way.mode]) + ' · ' + waySum(way)) + '</p>' + (way.mode === 'taxi' ? taxiApps(p) : '')) +
    (ride ? '<details class="wayd"><summary>' + esc(t('wSteps')) + '</summary><div id="dir-steps"></div></details>' : '<div id="dir-steps"></div>');
  var mine = computeDirections.turn = (computeDirections.turn || 0) + 1;
  if (dirOpen) tripSteps(a, p, way).then(function (steps) {
    if (mine !== computeDirections.turn || !$('dir-steps')) return;
    $('dir-steps').innerHTML = '<div class="chips">' + ['easy', 'short'].map(function (k) { return '<button type="button" class="chip small" data-pref="' + k + '" aria-pressed="' + (walkPref() === k) + '">' + esc(t('wp_' + k)) + '</button>'; }).join('') + '</div>' + tripStepsHtml(steps) + '<p class="where">' + esc(t('wtNote')) + ' ' + esc(t('wtSafe')) + '</p>';
    bindSteps($('dir-steps').querySelector('.ts'), steps);
    Array.prototype.forEach.call($('dir-steps').querySelectorAll('[data-pref]'), function (b) { b.addEventListener('click', function () { prefs.walk = b.getAttribute('data-pref'); savePrefs(); computeDirections(p); }); });
  });
  box.onclick = function (e) {
    if (e.target.closest('[data-dirback]')) { dirOpen = false; computeDirections(p); return; }
    var b = e.target.closest('[data-way]'); if (!b || b.tagName === 'A') return;
    plan.modes[b.getAttribute('data-leg')] = b.getAttribute('data-way'); savePlan(); renderPlan(); dirOpen = true; computeDirections(p);
    box.scrollIntoView({ block: 'start' });
  };
  drawWay(a, p, way);
}
function walkStepText(s) {
  var d = s.m < 1000 ? t('cgM', { n: num(s.m) }) : t('cgK', { n: num(s.m / 1000, 1) });
  return (s.turn ? t('wt_' + s.turn) + ': ' : t('tsStart') + ' ') + (s.stairs ? t('tsStairs') + ', ' : '') + (s.name ? s.name + ', ' : '') + d + (s.slope ? ' (' + t('sl_' + s.slope) + ')' : '');
}
// ---------- Led by the cat: position, best way, plan, route on the map ----------
var guide = null;   // { id, way, line, at }: where the traveller is being led now
function exactPos() {
  return new Promise(function (ok, no) {
    if (!navigator.geolocation) { no(new Error('nopos')); return; }
    if (trip.on && trip.fix && myPos && myPos.acc < 60) { ok(myPos); return; }
    navigator.geolocation.getCurrentPosition(function (g) { myPos = { lat: g.coords.latitude, lng: g.coords.longitude, acc: g.coords.accuracy || 999 }; setMe(); ok(myPos); },
      function () { no(new Error('nopos')); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
  });
}
function inMapArea(p) { return p.lat > 40.8 && p.lat < 41.3 && p.lng > 28.5 && p.lng < 29.45; }
function guideTo(id, mode, pref) {
  startCompass();
  var p = place(id);
  if (!p) return Promise.reject(new Error('noplace'));
  if (pref) { prefs.walk = pref; savePrefs(); }
  return exactPos().then(function (a) {
    if (!inMapArea(a)) throw new Error('far');
    var stops = !RAIL || !railIdx ? [] : stopsAround(a, 4).map(function (s) { return [a, ptOf(s.stop.c)]; }).concat(stopsAround(p, 2).map(function (s) { return [ptOf(s.stop.c), p]; }));
    return loadElev().then(function () { return Promise.all([localWalk(a, p, 'easy'), localWalk(a, p, 'short'), TRANSIT ? null : loadTransit(), loadAir()]); }).then(function (w) {
      if (haversineKm(a, p) < 0.7) stops = [];
      return stops.reduce(function (q, s) { return q.then(function () { return localWalk(s[0], s[1]); }); }, Promise.resolve()).then(function () {
        var key = legKey(a, p), opts = forNow(function () { return wayOptions(a, p); }), was = plan.stops.length;
        if (mode && opts.some(function (o) { return o.mode === mode; })) plan.modes[key] = mode; else delete plan.modes[key];
        var way = forNow(function () { return chosenWay(a, p); }), rail = forNow(function () { return opts.filter(function (o) { return o.mode === 'rail' && runsNow(o, a, p); })[0]; });
        // Comfort first: a steep walk or stairs is not suggested when a train does nearly the same.
        if (!mode && way.mode === 'walk' && walkPref() === 'easy' && w[0] && (w[0].up > 25 || w[0].stairs > 10) && rail && rail.min <= way.min + 10) { plan.modes[key] = 'rail'; way = rail; }
        if (!p.extra) {
          plan.stops = [id].concat(plan.stops.filter(function (x) { return x !== id; }));
          if (!was) plan.start = 'now';
          planChanged();
        }
        guide = { id: id, way: way, line: null, at: Date.now(), steps: [], told: 0 };
        var g = guide;
        return drawGuide(a).then(function () { return tripSteps(a, p, way); }).then(function (steps) {
          g.steps = steps; guideBar();
          return { p: p, a: a, way: way, opts: opts, easy: w[0], short: w[1], walk: walkPref() === 'easy' ? w[0] : w[1], steps: steps };
        });
      });
    });
  });
}
// The whole trip in small steps: [{kind, txt, at}], kind: walk | ride | change | car | note | end.
function walkSteps(a, b) {
  return localWalk(a, b).then(function (w) { return w ? w.steps.map(function (s) { return { kind: 'walk', txt: walkStepText(s), at: s.at, turn: s.turn }; }) : [{ kind: 'walk', txt: dist2(haversineKm(a, b) * 1.3), at: [a.lng, a.lat] }]; });
}
function dist2(km) { return km < 1 ? t('cgM', { n: num(Math.max(10, Math.round(km * 100) * 10)) }) : t('cgK', { n: num(km, 1) }); }
function carTurn(x) { return [0, 2, 4, 12].indexOf(x) >= 0 ? 'left' : [1, 3, 5, 13].indexOf(x) >= 0 ? 'right' : x === 7 || x === 8 ? 'round' : x === 9 ? 'uturn' : 'straight'; }
function busStep(g, way) {
  var names = []; for (var k = g.k1 + 1; k < g.k2; k++) names.push(stopName(g.l.st[k]));
  return { kind: 'ride', color: LEG_COLORS[g.l.kind], txt: t('tsRide0', { l: g.l.no || t(WAY_NAMES[way.mode]), a: stopName(g.l.st[g.k1]), b: stopName(g.l.st[g.k2]), n: g.k2 - g.k1 }), more: names.join(' · '), at: TRANSIT.stops[g.l.st[g.k1]].slice(0, 2) };
}
function tripSteps(a, p, way) {
  var end = { kind: 'end', txt: t('tsEnd', { p: tx(p.name) }), at: [p.lng, p.lat] };
  if (way.mode === 'walk') return walkSteps(a, p).then(function (s) { return s.concat([end]); });
  if (way.mode === 'rail') {
    var r = way.rail, rides = r.steps.filter(function (x) { return x.ride; }), first = rides[0], last = rides[rides.length - 1];
    var s0 = railLine(first.line).stations[first.from], s1 = railLine(last.line).stations[last.to];
    // The airport metro stations are joined to the terminal: no street walk there.
    var inside = function (q) { return [{ kind: 'note', txt: t('aiInside'), at: [q.lng, q.lat] }]; };
    return Promise.all([airportOf(a) ? inside(a) : walkSteps(a, stationExit(s0.c, a)), airportOf(p) ? inside(p) : walkSteps(stationExit(s1.c, p), p)]).then(function (w) {
      var mid = [];
      r.steps.forEach(function (x) {
        if (x.walk) { var u = nodeStation(x.from), v = nodeStation(x.to); mid.push({ kind: 'change', txt: t('railChange', { a: u.n, b: v.n, line: lineLabel(railLine(x.to.split(':')[0])), m: Math.max(10, Math.round(x.m / 10) * 10) }), at: u.c }); return; }
        var l = railLine(x.line), d = rideDirection(l, x.from, x.to), n = l.loop ? (x.to - x.from + l.stations.length) % l.stations.length : Math.abs(x.to - x.from), between = [];
        if (!l.loop) for (var i = x.from + (x.from < x.to ? 1 : -1); i !== x.to; i += x.from < x.to ? 1 : -1) between.push(l.stations[i].n);
        mid.push({ kind: 'ride', color: l.color, txt: t(d ? 'tsRide' : 'tsRide0', { l: lineLabel(l), a: l.stations[x.from].n, b: l.stations[x.to].n, d: d, n: n }), more: between.join(' · '), at: l.stations[x.from].c });
      });
      var e = ACCESS && ACCESS[first.line + ':' + first.from];
      var enter = { kind: 'note', txt: t('tsEnter', { s: s0.n }) + (e && e[0] ? ' ' + t('tsEsc', { n: e[0], k: e[1] }) : ''), at: s0.c };
      return w[0].concat([enter], mid, [{ kind: 'note', txt: t('tsExit', { s: s1.n }), at: s1.c }], w[1], [end]);
    });
  }
  if (way.mode === 'mix') {
    return Promise.all(waySeq(way, a, p).map(function (x) {
      if (x.walk) return walkSteps(x.walk[0], x.walk[1]);
      if (x.bus) return [busStep(x.bus, way)];
      return x.rail.steps.map(function (s) {
        if (s.walk) { var u = nodeStation(s.from), v = nodeStation(s.to); return { kind: 'change', txt: t('railChange', { a: u.n, b: v.n, line: lineLabel(railLine(s.to.split(':')[0])), m: Math.max(10, Math.round(s.m / 10) * 10) }), at: u.c }; }
        var l = railLine(s.line), d = rideDirection(l, s.from, s.to);
        return { kind: 'ride', color: l.color, txt: t(d ? 'tsRide' : 'tsRide0', { l: lineLabel(l), a: l.stations[s.from].n, b: l.stations[s.to].n, d: d, n: l.loop ? (s.to - s.from + l.stations.length) % l.stations.length : Math.abs(s.to - s.from) }), at: l.stations[s.from].c };
      });
    })).then(function (w) { return [].concat.apply([], w).concat([end]); });
  }
  if (way.legs) {
    var jobs = [], at = a, parts = [];
    way.legs.forEach(function (g) { jobs.push(walkSteps(at, stopPt(g.l.st[g.k1]))); at = stopPt(g.l.st[g.k2]); });
    jobs.push(walkSteps(at, p));
    return Promise.all(jobs).then(function (w) {
      way.legs.forEach(function (g, i) {
        parts = parts.concat(w[i], [busStep(g, way)]);
      });
      return parts.concat(w[w.length - 1], [end]);
    });
  }
  if (way.mode === 'air') {
    var st = airStopPt(way), ap = AIR.airports[way.line.air], l = way.line;
    return walkSteps(way.toAir ? a : st, way.toAir ? st : p).then(function (w) {
      var ride = [{ kind: 'note', txt: t('aiPay', { p: way.price ? money(way.price) : '' }), at: way.toAir ? [st.lng, st.lat] : ap.c }, { kind: 'ride', color: WAY_COLORS.air, txt: t(way.toAir ? 'aiRide' : 'aiRideBack', { l: l.op + ' ' + l.code, s: way.stop[0], a: ap.name, n: l.peron || '' }), more: t('aiNext', { t: airNext(way).join(', ') }) + ' · ' + t('aiFirst'), at: way.toAir ? [st.lng, st.lat] : ap.c }];
      return (way.toAir ? w.concat(ride) : ride.concat(w)).concat([end]);
    });
  }
  if (way.mode === 'ferry' && way.fer) {
    var fq = ferryParts(way);
    return Promise.all([walkSteps(a, fq.s), walkSteps(fq.e, p)]).then(function (w) {
      return w[0].concat([{ kind: 'ride', color: WAY_COLORS.ferry, txt: t('fRide', { s: fq.s.name.tr, e: fq.e.name.tr, l: fq.l[0] + ' · ' + fq.l[1] }), more: t('fTimes', { f: clock(ferryHours(way)[0]), l: clock(ferryHours(way)[1]) }) + ' · ' + t('wFerryNote'), at: fq.path[0] }], w[1], [end]);
    });
  }
  if (way.mode === 'ferry') return Promise.resolve([{ kind: 'note', txt: way.note ? tx(way.note) : t('wFerryNote'), at: [a.lng, a.lat] }, end]);
  var pa = isPublic(a) ? a : nearPublic(a, p);
  return street('car', a, p).then(function (d) {
    var out = way.mode === 'taxi' ? [{ kind: 'note', txt: t('tsTaxi', { p: p.name.tr }), at: [a.lng, a.lat] }] : [];
    if (pa && pa !== a && d) out.push({ kind: 'note', txt: t('tsFrom'), at: [pa.lng, pa.lat] });
    return out.concat((d && d.steps || []).filter(function (s) { return s[0] !== 10; }).map(function (s) {
      return { kind: 'car', txt: t('wt_' + carTurn(s[0])) + ': ' + (s[1] ? s[1] + ', ' : '') + dist2(s[2] / 1000), at: d.line[Math.min(s[3], d.line.length - 1)] };
    }), [end]);
  });
}
function tripStepsHtml(steps) {
  return '<ol class="rail-steps ts">' + steps.map(function (s, i) {
    return '<li class="rstep ' + (s.kind === 'ride' ? 'ride' : 'walk') + '"' + (s.color ? ' style="border-inline-start-color:' + esc(s.color) + '"' : '') + ' data-ts="' + i + '"><button type="button" class="stepgo"><b>' + (i + 1) + '.</b> ' + esc(s.txt) + '</button>' + (s.more ? '<small>' + esc(s.more) + '</small>' : '') + '</li>';
  }).join('') + '</ol>';
}
// Tap a step: the map goes there.
function bindSteps(node, steps) {
  node.addEventListener('click', function (e) {
    var li = e.target.closest('[data-ts]'); if (!li) return;
    var s = steps[+li.getAttribute('data-ts')]; if (s && s.at) mapTo(s.at);
  });
}
function mapTo(at) {
  if (!map) return;
  var cp = $('cat-panel'), low = cp && !cp.hidden ? innerHeight - cp.getBoundingClientRect().top : sheetPx();
  map.easeTo({ center: at, zoom: 17, padding: { top: 80, bottom: Math.max(16, Math.min(Math.round(low) + 16, innerHeight - 220)), left: 20, right: 20 } });
}
function drawGuide(a, quiet) {
  if (!guide || !map || !overlaysReady || !map.getSource('rail-route')) return Promise.resolve();
  var p = place(guide.id), turn = ++railTurn, g = guide;
  clearRoute();
  return wayFeatures(a, p, guide.way).then(function (fs) {
    if (turn !== railTurn || !map || !map.getSource('rail-route')) return;
    g.line = [];
    fs.forEach(function (f) { if (f.geometry.type === 'LineString') g.line = g.line.concat(f.geometry.coordinates); });
    g.offs = offPoints(g.way);
    var offs = g.offs.map(function (o) { return { type: 'Feature', properties: { off: 1, color: '#1A73E8', n: o.n }, geometry: { type: 'Point', coordinates: o.c } }; });
    railDrawn = true; syncTransit();   // only this trip on the map: the city's other lines made it hard to follow
    map.getSource('rail-route').setData({ type: 'FeatureCollection', features: fs.concat(offs, [{ type: 'Feature', properties: { color: '#D93025' }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } }]) });
    if (!quiet) fitGuide(a, p, g.line);
  });
}
// Where each ride of a trip ends: the stops to get off at.
function offPoints(way) {
  if (!way) return [];
  if (way.mode === 'rail' && way.rail) return way.rail.steps.filter(function (x) { return x.ride; }).map(function (x) { var st = railLine(x.line).stations[x.to]; return { c: st.c, n: st.n }; });
  if (way.legs || way.mode === 'mix') return waySeq(way, way, way).reduce(function (out, x) {
    if (x.bus) { var c = TRANSIT.stops[x.bus.l.st[x.bus.k2]]; out.push({ c: [c[0], c[1]], n: stopName(x.bus.l.st[x.bus.k2]) }); }
    if (x.rail) x.rail.steps.forEach(function (s) { if (s.ride) { var st = railLine(s.line).stations[s.to]; out.push({ c: st.c, n: st.n }); } });
    return out;
  }, []);
  if (way.mode === 'ferry' && way.fer && FERRY) { var e = ferryParts(way).e; return [{ c: [e.lng, e.lat], n: e.name.tr }]; }
  return [];
}
// During a trip the ride is one blue dashed line, so it stands out from everything else on the map.
function fitGuide(a, p, line) {
  if (!map) return;
  var b = new maplibregl.LngLatBounds([a.lng, a.lat], [a.lng, a.lat]).extend([p.lng, p.lat]);
  (line || []).forEach(function (c) { b.extend(c); });
  // Keep the route above the cat's panel and the sheet.
  var low = sheetPx(), cp = $('cat-panel');
  if (cp && !cp.hidden) low = Math.max(low, innerHeight - cp.getBoundingClientRect().top);
  fitMap(b, { padding: { top: 96, bottom: Math.max(16, Math.min(Math.round(low) + 100, innerHeight - 240)), left: 40, right: 60 }, maxZoom: 16 });
}
var WAY_ICONS = { walk: '🚶', taxi: '🚕', car: '🚗', moto: '🏍️', ferry: '⛴️', air: '🚌' };
function guideBar() {
  var el = $('guide-bar');
  if (!guide || !place(guide.id)) { if (el) el.hidden = true; return; }
  if (!el) { el = document.createElement('div'); el.id = 'guide-bar'; el.setAttribute('role', 'status'); $('sheet').appendChild(el); }
  var p = place(guide.id), way = guide.way, pl = myPos ? forNow(function () { return wayPlan(way, myPos, p, minOf(istNow())); }) : null, html;
  if (pl && pl.rides.length) {
    // The next ride: as many rides as the steps already passed hold.
    var done = guide.steps.slice(0, guide.told).filter(function (s) { return s.kind === 'ride'; }).length, z = pl.rides[Math.min(done, pl.rides.length - 1)];
    var dir = z.rail ? rideDirection(railLine(z.rail.line), z.rail.from, z.rail.to) : stopName(z.bus.l.st[z.bus.l.st.length - 1]);
    html = '<div class="gb-chips">' + wayChips(pl) + '</div><p>' + vehChip(z) + ' <b>' + esc(t(vehicle(z)[1])) + '</b> · ' +
      esc(t('gbRide', { s: z.from, d: dir || z.to, e: z.to, t: clock(z.dep) })) + '</p>';
  } else html = '<p><b>' + (WAY_ICONS[way.mode] || '') + ' ' + esc(t(WAY_NAMES[way.mode])) + '</b> · ' + esc(waySum(way)) + '</p>';
  el.innerHTML = html + '<button type="button" class="gb-x" data-unguide aria-label="' + esc(t('photoClose')) + '">✕</button>'; el.hidden = false;
  el.querySelector('[data-unguide]').addEventListener('click', function () { endGuide(); cat('unguide'); });
}
function endGuide() { guide = null; guideBar(); clearRailRoute(); }
// While walking: leave the drawn line behind by more than 50 m and the rest is worked out again.
function guideMoved(p) {
  if (!guide) return;
  var d = place(guide.id);
  if (!d || haversineKm(p, d) < 0.06) { if (d) cat('arrive', d); guide = null; guideBar(); return; }
  // About a stop ahead (400 m) of where a ride ends: buzz and the cat says where to get off. Underground there is no GPS, so metro rides may stay silent.
  var o = guide.offs && guide.offs[guide.offTold || 0];
  if (o && p.acc <= 60 && haversineKm(p, { lng: o.c[0], lat: o.c[1] }) < 0.4) { guide.offTold = (guide.offTold || 0) + 1; if (navigator.vibrate) navigator.vibrate([200, 100, 200]); cat('turn', t('tsGetOff', { s: o.n })); }
  if (p.acc <= 35) for (var q = guide.told; q < Math.min(guide.steps.length, guide.told + 4); q++) {
    var st = guide.steps[q];
    if (q && st.at && st.kind !== 'car' && haversineKm(p, { lng: st.at[0], lat: st.at[1] }) < 0.03) { guide.told = q + 1; cat('turn', st.txt); guideBar(); break; }
  }
  var m = guide.way.mode, drive = m === 'taxi' || m === 'car' || m === 'moto', lim = m === 'walk' ? [50, 40, 15000] : drive ? [120, 60, 8000] : [400, 80, 30000];
  if (!guide.line || guide.line.length < 2 || p.acc > lim[1] || Date.now() - guide.at < lim[2]) return;
  var off = Infinity, k = Math.cos(p.lat * Math.PI / 180);
  for (var i = 1; i < guide.line.length; i++) {
    var ax = (guide.line[i - 1][0] - p.lng) * k, ay = guide.line[i - 1][1] - p.lat, bx = (guide.line[i][0] - p.lng) * k, by = guide.line[i][1] - p.lat, dx = bx - ax, dy = by - ay;
    var u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    off = Math.min(off, Math.hypot(ax + u * dx, ay + u * dy) * 111320);
  }
  if (off < lim[0]) { guide.offN = 0; return; }
  guide.offN = (guide.offN || 0) + 1;
  if (guide.offN < 2) return;
  guide.at = Date.now(); guide.offN = 0; guide.offTold = 0;
  var g = guide;
  if (m !== 'walk') {
    var nw = drive ? wayOptions(p, d).filter(function (o) { return o.mode === m; })[0] : forNow(function () { return chosenWay(p, d); });   // a drive keeps the taxi, with the new time and price
    if (nw) g.way = nw;
    drawGuide(p, true).then(function () {
      if (guide !== g) return;
      guideBar(); cat('turn', t('reroute'));
      return tripSteps(p, d, g.way).then(function (s) { g.steps = s; g.told = 0; });
    });
    return;
  }
  localWalk(p, d).then(function (w) { if (!w || guide !== g) return; drawGuide(p, true); return tripSteps(p, d, g.way).then(function (s) { g.steps = s; g.told = 0; }); });
}
// Four short spoken pieces about a place, the last one something to do there (server, made once per place and language), kept on the phone.
function storyOf(id) {
  if (place(id).extra) return Promise.resolve([]);
  var key = 'rota-story-2-' + lang + '-' + id, kept = null;
  try { kept = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
  if (kept) return Promise.resolve(kept);
  var note = String(tx(place(id).note)), plain = [(note.match(/^[^]*?\D[.!?](?=\s|$)/) || [note])[0]];   // \D: "17. yüzyıl" is not a sentence end
  if (!ASSIST_URL || !navigator.onLine) return Promise.resolve(plain);
  return askServer('/story', { id: id, l: lang }).then(function (r) {
    if (!r.bits || !r.bits.length) return plain;
    try { localStorage.setItem(key, JSON.stringify(r.bits)); } catch (e) {}
    return r.bits;
  }, function () { return plain; });
}
// One trip on the map: streets and tracks, plus its two ends in view.
function drawWay(a, b, way) {
  if (!map || !overlaysReady || !map.getSource('rail-route')) return;
  var turn = ++railTurn;
  clearRailFeatures();
  wayFeatures(a, b, way).then(function (fs) {
    if (turn !== railTurn || !map || !map.getSource('rail-route')) return;
    map.getSource('rail-route').setData({ type: 'FeatureCollection', features: fs });
    if (!fs.length && way.mode !== 'ferry') toast(t(isPublic(a) ? 'streetOff' : 'mineOff'));
  });
  fitMap(new maplibregl.LngLatBounds([a.lng, a.lat], [a.lng, a.lat]).extend([b.lng, b.lat]), { padding: mapPadding(), maxZoom: 15 });
}

function openMarketOnMap(id) {
  var m = market(id);
  if (!m || m.lat === undefined || !map) return;
  map.easeTo({ center: [m.lng, m.lat], zoom: 15, padding: mapPadding() });
}

// ---------- Map: offline vector map from maps/istanbul.pmtiles ----------
// Files over Cloudflare Pages' 25 MB limit (the map, the voice model) stay on GitHub Pages; other hosts fetch them from there.
var HEAVY_BASE = /(^|\.)github\.io$|^aigatoapp\.com$|^localhost$|^127\./.test(location.hostname) ? '' : 'https://aigatoapp.com/';
var MAP_URL = HEAVY_BASE + 'maps/istanbul.pmtiles';
var MAP_CACHE = 'rota-map-v1';   // kept separately from the app cache so app updates never delete it
var MAP_MB = 50;
var mapFile = null;
var pmProtocol = null;
var overlaysReady = false;
var pendingRoute = null;

function absUrl(p) { return new URL(p, location.href).href; }
function emptyFC() { return { type: 'FeatureCollection', features: [] }; }

// A map file cut off mid-download still opens, but shows only the first part of the city (the rest stays
// blank). The PMTiles header says where the last byte should be, so a short file can be caught.
function mapComplete(blob) {
  if (!blob || blob.size < 127) return Promise.resolve(false);
  return blob.slice(0, 127).arrayBuffer().then(function (buf) {
    var dv = new DataView(buf), b = new Uint8Array(buf);
    if (String.fromCharCode.apply(null, b.subarray(0, 7)) !== 'PMTiles') return false;
    var u64 = function (o) { return dv.getUint32(o, true) + dv.getUint32(o + 4, true) * 4294967296; };
    var end = Math.max(u64(8) + u64(16), u64(24) + u64(32), u64(40) + u64(48), u64(56) + u64(64));
    return blob.size >= end;
  }, function () { return false; });
}
var mapWasBroken = false;
// The site moved to /aigato/ on the same origin, so a map saved before the move sits under the old address.
function findOldMap(cache) {
  var here = absUrl(MAP_URL);
  return cache.keys().then(function (reqs) {
    for (var i = 0; i < reqs.length; i++) if (/\/maps\/istanbul\.pmtiles$/.test(reqs[i].url) && reqs[i].url !== here) return reqs[i];
    return null;
  });
}
// Moves a complete old copy to the current address (no second 50 MB download) and drops the old entry either way.
function moveOldMap(c) {
  return findOldMap(c).then(function (old) {
    if (!old) return null;
    return c.match(old).then(function (r) { return r.blob(); }).then(function (b) {
      return mapComplete(b).then(function (ok) {
        if (!ok) mapWasBroken = true;
        return ok ? c.put(absUrl(MAP_URL), new Response(b)) : null;
      });
    }).then(function () { return c.delete(old); }).then(function () { return c.match(absUrl(MAP_URL)); });
  });
}
function loadSavedMap() {
  if (!('caches' in window)) return Promise.resolve(null);
  return caches.open(MAP_CACHE)
    .then(function (c) {
      return c.match(absUrl(MAP_URL))
        .then(function (res) { return res || moveOldMap(c); })
        .then(function (res) { return res ? res.blob() : null; })
        .then(function (b) {
          if (!b) return null;
          return mapComplete(b).then(function (ok) {
            if (ok) return b;
            mapWasBroken = true;               // throw the broken copy away; the map then loads online
            return c.delete(absUrl(MAP_URL)).then(function () { return null; });
          });
        });
    })
    .then(function (b) { mapFile = b; renderMapStatus(); return b; })
    .catch(function () { renderMapStatus(); return null; });
}

function mapStyle() {
  var url;
  if (mapFile) {
    pmProtocol.add(new pmtiles.PMTiles(new pmtiles.FileSource(new File([mapFile], 'istanbul.pmtiles'))));
    url = 'pmtiles://istanbul.pmtiles';
  } else {
    url = 'pmtiles://' + absUrl(MAP_URL);
  }
  return {
    version: 8,
    // Fonts go through the "glyph" protocol below: a missing font range must never blank out a whole map tile.
    glyphs: 'glyph://{fontstack}/{range}.pbf',
    sprite: absUrl('maps/sprites/light'),
    sources: { protomaps: { type: 'vector', url: url, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://protomaps.com">Protomaps</a>' } },
    // The offline map fonts only cover Latin/Turkish letters, so Russian and Arabic users get Latin (English) labels,
    // which also match the street and station signs.
    layers: basemaps.layers('protomaps', mapFlavor(), { lang: lang === 'ru' || lang === 'ar' ? 'en' : lang })
  };
}
// The stock flavors are greyish (the dark one even has grey water), which read as washed out on a phone in the sun:
// clear blue water, green parks and woods, a clean light ground.
function mapFlavor() {
  var f = Object.assign({}, basemaps.namedFlavor(isDark() ? 'dark' : 'light'));
  Object.assign(f, isDark() ? {
    background: '#15181b', earth: '#1b1f23', water: '#123a57', buildings: '#262b31',
    park_a: '#173326', park_b: '#1c4630', wood_a: '#183325', wood_b: '#1d4a31', zoo: '#1a3a2e',
    beach: '#3a3424', sand: '#2e2b22', major: '#3c434c', highway: '#4d5560', minor_a: '#30363d', other: '#2b3036'
  } : {
    background: '#ece8e0', earth: '#f5f2eb', water: '#6cc3ee', buildings: '#dcd6cc',
    park_a: '#cde9cf', park_b: '#8ed39c', wood_a: '#cfe9cf', wood_b: '#8fd196', zoo: '#bfe3d0',
    beach: '#f3e6b8', sand: '#efe6c8', pedestrian: '#ece6d6'
  });
  return f;
}

// MapLibre, pmtiles and basemaps (226 KB gzip) load on demand, in order, not in index.html.
var mapLibsState = 0;
function loadMapLibs() {
  if (mapLibsState) return; mapLibsState = 1;
  var q = ['lib/maplibre-gl.js', 'lib/pmtiles.js', 'lib/basemaps.js'];
  (function next() {
    if (!q.length) { mapLibsState = 2; ensureMap(); return; }
    var sc = document.createElement('script'); sc.src = q.shift();
    sc.onload = next; sc.onerror = function () { mapLibsState = 0; };   // offline and not cached: the next map request tries again
    document.head.appendChild(sc);
  })();
}
function ensureMap() {
  if (!map && typeof window.maplibregl === 'undefined') { loadMapLibs(); return; }
  if (map || typeof window.maplibregl === 'undefined' || typeof window.pmtiles === 'undefined' || typeof window.basemaps === 'undefined') return;
  if (!pmProtocol) {
    pmProtocol = new pmtiles.Protocol(); maplibregl.addProtocol('pmtiles', pmProtocol.tile);
    // A street name in a script we do not ship (e.g. "ə", Armenian, Chinese) used to make MapLibre drop the
    // whole tile, leaving a grey square. Now a missing font range simply loads as an empty font:
    // those few letters are not drawn, but the streets and buildings are.
    maplibregl.addProtocol('glyph', function (params) {
      var url = absUrl('maps/fonts/') + params.url.slice('glyph://'.length);
      return fetch(url).then(function (r) { return r.ok ? r.arrayBuffer() : new ArrayBuffer(0); }, function () { return new ArrayBuffer(0); })
        .then(function (data) { return { data: data }; });
    });
  }
  overlaysReady = false;
  map = new maplibregl.Map({
    container: 'map', style: mapStyle(), center: [28.979, 41.012], zoom: 12.5,
    minZoom: 9, maxZoom: 18, maxBounds: mapLimits(9), attributionControl: false,
    // A finger moves a little while tapping; the default (3 px) turned many taps into tiny drags that opened nothing.
    clickTolerance: 10
  });
  var attrib = new maplibregl.AttributionControl({ compact: true });
  map.addControl(attrib, 'top-left');
  // MapLibre opens the credits box on load and it covers the top of the map; start it folded to the (i) button, one tap opens it.
  map.once('idle', function () { var c = attrib._container; if (c) { c.removeAttribute('open'); c.classList.remove('maplibregl-compact-show'); } });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.on('error', function (e) { console.warn('map error:', e && e.error ? (e.error.message || e.error) : e); if (e && e.sourceId === 'protomaps') mapFailed(); });
  map.on('dragstart', function () { if (trip.on && trip.follow) { trip.follow = false; renderTrip(); } });
  ['dragstart', 'zoomend'].forEach(function (e) { map.on(e, function () { map.setMaxBounds(mapLimits(map.getZoom())); }); });
  map.on('load', function () {
    addOverlays();
    if (guide && myPos) drawGuide(myPos, true);
    if (pendingRoute) { var r = pendingRoute; pendingRoute = null; drawRoute(r); }
    else if (!firstFitDone) { firstFitDone = true; fitAll(); }
  });
}
var firstFitDone = false;
// MapLibre never asks again for a map tile that failed once: one dropped connection left the whole map an empty
// beige sheet. Build the map again a little later (a few times), or as soon as the phone is back online.
// If the saved copy on the phone is what fails, use the online map instead.
var mapFails = 0, mapRetry = null;
function mapFailed() {
  if (mapRetry || mapFails >= 4) return;
  mapFails++;
  if (mapFile && mapFails >= 2) mapFile = null;
  mapRetry = setTimeout(function () { mapRetry = null; if (navigator.onLine || mapFile) resetMap(); }, 2000 * mapFails);
}

function resetMap() {
  if (map) {
    var view = { center: map.getCenter(), zoom: map.getZoom() };
    map.remove(); map = null; overlaysReady = false;
    ensureMap();
    if (map) map.jumpTo(view);
    if (drawnStops.length) pendingRoute = { stops: drawnStops.map(function (id) { return { place: id }; }) };
  } else {
    ensureMap();
  }
}

// One small white picture per kind of place (24 x 24), for the map pins and the lists.
var CAT_ICON = {
  muze: 'M12 3 3.5 7.6V10h17V7.6L12 3ZM5 11.5h2.4V17H5v-5.5ZM10.8 11.5h2.4V17h-2.4v-5.5ZM16.6 11.5H19V17h-2.4v-5.5ZM3.5 18.5h17V21h-17v-2.5Z',
  cami: 'M12 3.2c.5 1.6 5.6 3.6 5.6 7.8v10h-3.4v-3.4a2.2 2.2 0 0 0-4.4 0V21H6.4V11c0-4.2 5.1-6.2 5.6-7.8ZM3 8l1.1-3.6L5.2 8v13H3V8ZM18.8 8l1.1-3.6L21 8v13h-2.2V8Z',
  tarihi: 'M12 2.2 17 9H7l5-6.8ZM8 10h8v2.2h-1V18h1.6v3H7.4v-3H9v-5.8H8V10Zm3 3.4v2.8h2v-2.8h-2Z',
  carsi: 'M5 3.5h14l2 6a3 3 0 0 1-4.5 2 3 3 0 0 1-4.5 0 3 3 0 0 1-4.5 0 3 3 0 0 1-4.5-2l2-6ZM5 13.6c1 .2 2 0 2.6-.4a4.8 4.8 0 0 0 4.4.2 4.8 4.8 0 0 0 4.4-.2c.8.4 1.7.6 2.6.4V21h-4v-4.5H9V21H5v-7.4Z',
  doga: 'M12 2.5a5 5 0 0 1 4.8 6.4A4.8 4.8 0 0 1 15.4 18h-2.2v3.5h-2.4V18H8.6A4.8 4.8 0 0 1 7.2 8.9 5 5 0 0 1 12 2.5Z',
  tiyatro: 'M4 4.5c5 1.6 11 1.6 16 0V11c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V4.5Zm4 5a1.6 1.2 0 1 0 0 2.4 1.6 1.2 0 0 0 0-2.4Zm8 0a1.6 1.2 0 1 0 0 2.4 1.6 1.2 0 0 0 0-2.4ZM8 14.2c1 2.2 2.4 3 4 3s3-.8 4-3H8Z',
  semt: 'M8 5.5 14 11v10H9.6v-4.2H6.4V21H2V11l6-5.5ZM15.5 10.4 12.7 7.8 16.5 4.5 22 9.3V21h-6.5V10.4ZM18 12v2.2h2V12h-2Z',
  iskele: 'M9.5 3h3v3h4v3.5h2.7V13H4.8V9.5H8V6h1.5V3ZM2.5 14.5h19L19 19.6c-1.2.9-2.3.9-3.5 0-1.2-.9-2.3-.9-3.5 0-1.2.9-2.3.9-3.5 0-1.2-.9-2.3-.9-3.5 0l-2.5-5.1Z',
  plaj: 'M11 2.5h2v1.1A8.6 8.6 0 0 1 20.8 12H13v5h-2v-5H3.2A8.6 8.6 0 0 1 11 3.6V2.5ZM3 18.5c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1V21c-1.5 0-1.5 1-3 1s-1.5-1-3-1-1.5 1-3 1-1.5-1-3-1-1.5 1-3 1-1.5-1-3-1v-2.5Z',
  aktivite: 'M9.3 5 13 11.3 15.2 8 22 19.5H2L9.3 5Zm0 4.2L7.5 12.6l1.8 1.2 1.7-1.2-1.7-3.4Z',
  yemek: 'M5.5 2.5H7v6h1v-6h1.5v6h1v-6H12V10c0 1.5-.8 2.5-2.1 2.9V21.5H7.6V12.9C6.3 12.5 5.5 11.5 5.5 10V2.5ZM15 2.5c2.4.8 3.5 3.6 3.5 6.9 0 2.2-.6 3.7-1.6 4.3v7.8H15V2.5Z',
  kiralama: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Zm10.8 2v2h1.7V8h-1.7Zm0 3v2h1.7v-2h-1.7Zm0 3v2h1.7v-2h-1.7Z',
  sakin: 'M7.2 3h9.6c0 3.6-2.3 4.6-2.3 7 0 2.6 2.3 3.6 2.3 6.2 0 1.7-1.3 2.8-3 2.8h-3.6c-1.7 0-3-1.1-3-2.8 0-2.6 2.3-3.6 2.3-6.2 0-2.4-2.3-3.4-2.3-7ZM5 20h14v1.8H5V20Z',
  havalimani: 'M12 2c1 0 1.6 1.2 1.6 2.8v4l7.9 4.7v2.2l-7.9-2.4v4.5l2.3 1.7v1.7L12 20.2l-3.9 1v-1.7l2.3-1.7v-4.5l-7.9 2.4v-2.2l7.9-4.7v-4C10.4 3.2 11 2 12 2Z',
  otel: 'M2.5 5H5v8.5h14.5V21H17v-2.5H5V21H2.5V5ZM6.5 9.5A2 2 0 1 1 8.5 12a2 2 0 0 1-2-2.5ZM11.5 8H18a3.5 3.5 0 0 1 3.5 3.5V12h-10V8Z',
  viral: 'M8.5 4h7l1.3 2.5H21V20H3V6.5h4.2L8.5 4ZM12 9a4.2 4.2 0 1 0 0 8.4A4.2 4.2 0 0 0 12 9Zm0 2.2a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
  pazar: 'M5 3.5h14l2 6a3 3 0 0 1-4.5 2 3 3 0 0 1-4.5 0 3 3 0 0 1-4.5 0 3 3 0 0 1-4.5-2l2-6ZM5 13.6c1 .2 2 0 2.6-.4a4.8 4.8 0 0 0 4.4.2 4.8 4.8 0 0 0 4.4-.2c.8.4 1.7.6 2.6.4V21h-4v-4.5H9V21H5v-7.4Z',
  ok: 'M9.7 18.3 3.8 12.4l2-2 3.9 3.9 8.5-8.6 2 2L9.7 18.3Z'
};
function catIcon(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="' + (CAT_ICON[k] || CAT_ICON.semt) + '"/></svg>'; }
function pinImage(d, color) {
  var n = 48, c = document.createElement('canvas'); c.width = c.height = n;
  var x = c.getContext('2d'); x.scale(2, 2); x.fillStyle = color; x.fill(new Path2D(d), 'evenodd');
  return x.getImageData(0, 0, n, n);
}
function placesGeoJSON() {
  var feats = DATA.places.filter(function (p) { return sight(p) || inPlan(p.id); }).map(function (p) {
    return { type: 'Feature', properties: { id: p.id, kind: 'place', cat: CAT_ICON[p.cat] ? p.cat : 'semt', color: DATA.categories[p.cat].color, visited: isVisited(p.id) }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } };
  });
  DATA.markets.forEach(function (m) {
    if (m.lat === undefined) return;
    feats.push({ type: 'Feature', properties: { id: m.id, kind: 'market', color: '#C77D1E' }, geometry: { type: 'Point', coordinates: [m.lng, m.lat] } });
  });
  return { type: 'FeatureCollection', features: feats };
}

function addOverlays() {
  var tk = tokens();
  map.addSource('route', { type: 'geojson', data: emptyFC(), attribution: ORS_CREDIT });
  var rideF = ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['has', 'walk']]];
  map.addLayer({ id: 'route-ride-case', type: 'line', source: 'route', filter: rideF,
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': isDark() ? '#0E1215' : '#FFFFFF', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 15, 9] } });
  map.addLayer({ id: 'route-ride', type: 'line', source: 'route', filter: rideF,
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 15, 5.5] } });
  map.addLayer({ id: 'route-line', type: 'line', source: 'route', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['has', 'walk']],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': tk.primary, 'line-width': 4, 'line-dasharray': [0.6, 1.8] } });
  map.addSource('places', { type: 'geojson', data: placesGeoJSON() });
  // Each place is a coloured circle with the picture of its kind; far out only the colour is left. Tap it for the info card.
  Object.keys(CAT_ICON).forEach(function (k) { if (!map.hasImage('p-' + k)) map.addImage('p-' + k, pinImage(CAT_ICON[k], k === 'pazar' ? '#A66819' : '#FFFFFF'), { pixelRatio: 2 }); });
  map.addLayer({ id: 'places', type: 'circle', source: 'places', paint: {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 4, 11.5, 8, 15, 13],
    'circle-color': ['case', ['==', ['get', 'kind'], 'market'], '#FFFFFF', ['==', ['get', 'visited'], true], '#2C8738', ['get', 'color']],
    'circle-stroke-color': ['case', ['==', ['get', 'kind'], 'market'], '#C77D1E', '#FFFFFF'],
    'circle-stroke-width': 1.5 } });
  map.addLayer({ id: 'places-mark', type: 'symbol', source: 'places', layout: {
    // Visited places turn green and show a tick.
    'icon-image': ['case', ['==', ['get', 'visited'], true], 'p-ok', ['==', ['get', 'kind'], 'market'], 'p-pazar', ['concat', 'p-', ['get', 'cat']]],
    'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.42, 15, 0.7], 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    paint: { 'icon-opacity': ['step', ['zoom'], 0, 11.5, 1] } });
  map.addLayer({ id: 'route-stops', type: 'circle', source: 'route', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 12, 'circle-color': tk.primary, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'route-num', type: 'symbol', source: 'route', filter: ['==', ['geometry-type'], 'Point'],
    layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true },
    paint: { 'text-color': tk['on-primary'] } });
  map.addSource('me', { type: 'geojson', data: emptyFC() });
  map.addImage('cone', coneImage(), { pixelRatio: 2 });
  map.addLayer({ id: 'me-cone', type: 'symbol', source: 'me', filter: ['has', 'h'], layout: { 'icon-image': 'cone', 'icon-rotate': ['get', 'h'], 'icon-rotation-alignment': 'map', 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  map.addLayer({ id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 8, 'circle-color': '#E5484D', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 3 } });
  // One tap handler for everything we draw. A finger is wide, so look in a box around the tap and take the
  // nearest marker: numbered stops first, then places, then markets, then rail stations (only when nothing else is there).
  var TAP_LAYERS = ['route-stops', 'places', 'places-mark', 'rail-route-st', 'rail-st', 'tr-stop', 'pois'];
  map.on('click', function (e) {
    var r = 18, layers = TAP_LAYERS.filter(function (l) { return map.getLayer(l); });
    var feats = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: layers });
    if (!feats.length) return;
    var rank = function (f) {
      var l = f.layer.id;
      return l === 'route-stops' ? 0 : (l === 'places' || l === 'places-mark') ? (f.properties.kind === 'market' ? 2 : 1) : l === 'tr-stop' ? 4 : l === 'pois' ? 5 : 3;
    };
    var dist = function (f) { var p = map.project(f.geometry.coordinates); return Math.hypot(p.x - e.point.x, p.y - e.point.y); };
    feats.sort(function (a, b) { return rank(a) - rank(b) || dist(a) - dist(b); });
    var f = feats[0], l = f.layer.id;
    if (l === 'route-stops') { var stopId = drawnStops[f.properties.n - 1]; if (stopId) openPlace(stopId); return; }
    if (l === 'places' || l === 'places-mark') {
      // In the centre many markers lie on top of each other, so the one underneath could never be tapped.
      // When the finger covers several places and none is clearly the one meant, list them all.
      var seen = {}, near = feats.filter(function (x) {
        var k = x.properties.kind + ':' + x.properties.id;
        if ((x.layer.id !== 'places' && x.layer.id !== 'places-mark') || seen[k]) return false;
        seen[k] = 1; return true;
      });
      if (near.length > 1 && dist(near[1]) - dist(near[0]) < 10) { showPlaceChooser(near); return; }
      if (f.properties.kind === 'market') { location.hash = '#pazarlar'; show(); return; }
      openPlace(f.properties.id); return;
    }
    if (l === 'tr-stop') { showTransitStop(f); return; }
    if (l === 'pois') { if (f.properties.name) showPoi(f); return; }
    var n = f.properties.n || nearestStop({ lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }).stop.n;
    showStationPopup(n);
  });
  map.on('mousemove', function (e) {
    var layers = TAP_LAYERS.filter(function (l) { return map.getLayer(l); });
    var hit = map.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers: layers }).length;
    map.getCanvas().style.cursor = hit ? 'pointer' : '';
  });
  overlaysReady = true;
  if (myPos) setMe();
  addRailLayers();
}

function clearRoute() { drawnStops = []; pendingRoute = null; routeTurn++; if (map && overlaysReady) map.getSource('route').setData(emptyFC()); }
// easeTo/flyTo with padding leave that padding on the map, and fitBounds adds its own padding on top: with the
// sheet open the two together are taller than the screen and fitBounds silently does nothing. Clear it first.
function fitMap(b, opts) { map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); map.setMaxBounds(mapLimits(9)); map.fitBounds(b, opts); }
// The app covers only the area of the offline map file (lng 28.55–29.35, lat 40.85–41.31), with a small margin, so the
// map cannot be scrolled out into the empty dark area around it. MapLibre applies the limit to the whole map, also to the
// part under the panel, so the south one is lowered by the panel's height: without that a far-out view was pushed north
// until the old city lay under the panel, and the islands could not be moved above it.
function mapLimits(zoom) {
  var y = maplibregl.MercatorCoordinate.fromLngLat([29, 40.8]).y + sheetPx() / (512 * Math.pow(2, zoom));
  return [[28.45, new maplibregl.MercatorCoordinate(0, y).toLngLat().lat], [29.45, 41.3]];
}
function fitAll() {
  if (!map) return;
  // What most visitors look for first: the old city, Galata, Taksim, the Bosphorus up to Dolmabahçe, and Üsküdar.
  // Framing every place would zoom out so far that the map shows only suburbs and dots.
  fitMap(new maplibregl.LngLatBounds([28.95, 41.002], [29.02, 41.045]), { padding: mapPadding(), maxZoom: 14 });
}
// ---------- Ways to travel between two points ----------
// Street lines come from our server (openrouteservice, real streets); trips between places are kept on the phone.
var ORS_CREDIT = '© <a href="https://openrouteservice.org" target="_blank" rel="noopener">openrouteservice</a> by HeiGIT | Data from OpenStreetMap (<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>)';
var routeTurn = 0, streetNoted = false, streetDown = 0, streetWait = {}, STREETS = {};
try { STREETS = JSON.parse(localStorage.getItem('rota-streets') || '{}') || {}; } catch (e) { STREETS = {}; }
function streetKey(m, a, b) { return m + '|' + a.lng.toFixed(4) + ',' + a.lat.toFixed(4) + '|' + b.lng.toFixed(4) + ',' + b.lat.toFixed(4); }
function isPublic(p) { return !!(p && (p.id || p.station)) && !p.mine && !(isHotel(p) && !prefs.hotel.id); }   // a hotel saved with "I am here" is the visitor's own position
function isMine(p) { return !!myPos && p.lat === myPos.lat && p.lng === myPos.lng; }
function knownStreet(m, a, b) { return STREETS[streetKey(m, a, b)] || (m === 'foot' && walkMemo[walkKey(a, b)]) || null; }
// Walks from the streets in our own map file (walk.js): nothing leaves the phone.
var walkMemo = {}, walkTiles = null, walkTilesOf = null;
// Keeps a memo from growing forever: drops the oldest key when full.
function memoPut(m, k, v) { var ks = Object.keys(m); if (ks.length >= 200) delete m[ks[0]]; m[k] = v; return v; }
// Istanbul is UTC+3 all year (no DST). A Date whose local getters read Istanbul wall time, whatever the phone's zone.
function istNow() { return new Date(Date.now() + (180 + new Date().getTimezoneOffset()) * 60000); }
function walkTile(z, x, y) {
  if (!walkTiles || walkTilesOf !== mapFile) {
    walkTilesOf = mapFile;
    walkTiles = new pmtiles.PMTiles(mapFile ? new pmtiles.FileSource(new File([mapFile], 'istanbul.pmtiles')) : absUrl(MAP_URL));
  }
  return walkTiles.getZxy(z, x, y).then(function (r) { return r ? r.data : null; });
}
// Heights (data/elev.bin, tools/build-elev.mjs), so steep streets can be avoided.
var ELEV = null, elevWait = null, ACCESS = null;
function loadElev() {
  if (elevWait) return elevWait;
  elevWait = Promise.all([
    typeof DecompressionStream === 'undefined' ? null : fetch('data/elev.bin').then(function (r) { if (!r.ok) throw new Error(r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then(function (buf) {
      var v = new DataView(buf), w = v.getInt32(12, true), h = v.getInt32(16, true), o = 20, out = new Int16Array(w * h);
      for (var r = 0; r < h; r++) { var x = v.getInt16(o, true); o += 2; out[r * w] = x; for (var c = 1; c < w; c++) { x += v.getInt8(o++); out[r * w + c] = x; } }
      ELEV = { x0: v.getInt32(0, true), y0: v.getInt32(4, true), step: v.getInt32(8, true), w: w, h: h, d: out };
    }).catch(function (e) { console.warn('elev', e); elevWait = null; }),
    fetch('data/rail-access.json').then(function (r) { return r.json(); }).then(function (d) { ACCESS = d.st; }).catch(function () {})
  ]);
  return elevWait;
}
function elevAt(lng, lat) { return RotaWalk.elevAt(ELEV, lng, lat); }
// 'easy': flat, lively streets; 'short': the shortest way. After dark lonely paths count more.
function walkPref() { return prefs.walk === 'short' ? 'short' : 'easy'; }
function isNight() { var h = istNow().getHours(); return h >= 20 || h < 7; }
function walkKey(a, b, pref) { pref = pref || walkPref(); return streetKey('foot', a, b) + pref + (isNight() && pref === 'easy' ? 'n' : ''); }
function localWalk(a, b, pref) {
  pref = pref || walkPref();
  var key = walkKey(a, b, pref);
  if (walkMemo[key]) return Promise.resolve(walkMemo[key]);
  if (!window.RotaWalk || typeof window.pmtiles === 'undefined' || haversineKm(a, b) > RotaWalk.MAX_KM) return Promise.resolve(null);
  var here = function () { return RotaWalk.route(walkTile, a, b, { easy: pref === 'easy', night: isNight(), elev: ELEV ? elevAt : null }); };
  return loadElev().then(function () { var w = walkAway(a, b, pref); return w ? w.catch(here) : here(); })
    .then(function (r) { if (r) memoPut(walkMemo, key, r); return r; }).catch(function (e) { console.warn('walk', e); return null; });
}
// The same search in route-worker.js, so the screen does not freeze. null when there is no worker: then it runs here.
var walkWorker = null, walkJobs = {}, walkJobN = 0, elevSent = false;
function walkAway(a, b, pref) {
  if (typeof Worker === 'undefined') return null;
  if (!walkWorker) {
    try { walkWorker = new Worker('route-worker.js'); } catch (e) { return null; }
    walkWorker.onmessage = function (e) { var j = walkJobs[e.data.id]; delete walkJobs[e.data.id]; if (j) { if (e.data.err) j[1](new Error(e.data.err)); else j[0](e.data.r); } };
    walkWorker.onerror = function () { walkWorker = null; elevSent = false; Object.keys(walkJobs).forEach(function (k) { walkJobs[k][1](new Error('worker')); }); walkJobs = {}; };
  }
  var id = ++walkJobN, msg = { id: id, a: { lng: a.lng, lat: a.lat }, b: { lng: b.lng, lat: b.lat }, easy: pref === 'easy', night: isNight(), src: mapFile || absUrl(MAP_URL) };
  if (ELEV && !elevSent) { msg.elev = ELEV; elevSent = true; }
  return new Promise(function (ok, no) { walkJobs[id] = [ok, no]; walkWorker.postMessage(msg); });
}
// toward: where the trip goes; a point that takes us away from it counts as farther.
function nearPublic(p, toward) {
  var best = null, bd = 1.2;
  var cost = function (x) { var d = haversineKm(p, x); return toward ? d + Math.max(0, haversineKm(x, toward) - haversineKm(p, toward)) : d; };
  DATA.places.forEach(function (x) { var d = cost(x); if (d < bd) { bd = d; best = x; } });
  if (RAIL && railIdx) { var s = nearestStop(p); if (s.stop) { var sp = { lng: s.stop.c[0], lat: s.stop.c[1], station: true }; if (cost(sp) < bd) { bd = cost(sp); best = sp; } } }
  if (TRANSIT) stopsNear(p, 0.6, 12).forEach(function (o) { var sp = stopPt(o.i), q = { lng: sp.lng, lat: sp.lat, station: true }; if (cost(q) < bd) { bd = cost(q); best = q; } });
  return best;
}
function street(m, a, b) {
  // Only places of the app and stations are sent (the service forbids personal data): never the visitor's position.
  // From there the walk is worked out on this phone, and a drive is drawn from the closest station or place.
  if (!isPublic(a) || !isPublic(b)) {
    if (m === 'foot') return localWalk(a, b);
    var pa = isPublic(a) ? a : nearPublic(a, b), pb = isPublic(b) ? b : nearPublic(b, a);
    return pa && pb && haversineKm(pa, pb) > 0.3 ? street(m, pa, pb) : Promise.resolve(null);
  }
  var key = streetKey(m, a, b);
  if (STREETS[key] && (m !== 'car' || STREETS[key].steps || !navigator.onLine)) return Promise.resolve(STREETS[key]);
  if (streetWait[key]) return streetWait[key];
  if (!ASSIST_URL || !navigator.onLine || Date.now() < streetDown) return m === 'foot' ? localWalk(a, b) : Promise.resolve(null);
  streetWait[key] = serverPost('/route', { m: m, a: [a.lng, a.lat], b: [b.lng, b.lat], keep: true }).then(function (r) { return r.json(); }).then(function (d) {
    delete streetWait[key];
    if (!d || !d.line || d.line.length < 2) return null;
    STREETS[key] = d;
    saveStreets();
    return d;
  }).catch(function (e) {
    delete streetWait[key];
    if (e.status !== 404) streetDown = Date.now() + 60000;   // server busy, off or not set up: do not keep asking
    return m === 'foot' ? localWalk(a, b) : null;
  });
  return streetWait[key];
}
function saveStreets() {
  var keys = Object.keys(STREETS);
  while (keys.length > 120) delete STREETS[keys.shift()];
  try { localStorage.setItem('rota-streets', JSON.stringify(STREETS)); } catch (e) {}
}
// Real track geometry between two neighbouring stations, or just the two stations when it is not known.
// The track between two stations: the shortest way along the line's real track pieces (OSM ways), which are many
// short pieces, sometimes both tracks, sometimes depot spurs. Piece ends up to 40 m apart are joined (the data was
// simplified, so touching pieces do not always share a point).
function trackGraph(l) {
  if (l._tg) return l._tg;
  var key = function (c) { return Math.round(c[0] * 2e4) + ',' + Math.round(c[1] * 2e4); };   // about 5 m
  var pt = function (c) { return { lng: c[0], lat: c[1] }; }, nodes = {}, segs = [], ends = [], grid = {};
  var node = function (c) { var k = key(c); return nodes[k] || (nodes[k] = { k: k, c: c, e: [] }); };
  var link = function (a, b, w) { a.e.push({ to: b, w: w }); b.e.push({ to: a, w: w }); };
  (l.geom || []).forEach(function (part) {
    var first = null, last = null;
    for (var i = 1; i < part.length; i++) {
      var a = node(part[i - 1]), b = node(part[i]), w = haversineKm(pt(a.c), pt(b.c));
      if (a === b) continue;
      link(a, b, w); segs.push([a, b, w]); first = first || a; last = b;
    }
    if (first) ends.push(first, last);
  });
  var cell = function (c) { return Math.floor(c[0] / 0.001) + ':' + Math.floor(c[1] / 0.001); };
  Object.keys(nodes).forEach(function (k) { var n = nodes[k]; (grid[cell(n.c)] = grid[cell(n.c)] || []).push(n); });
  ends.forEach(function (n) {
    var gx = Math.floor(n.c[0] / 0.001), gy = Math.floor(n.c[1] / 0.001);
    for (var x = gx - 1; x <= gx + 1; x++) for (var y = gy - 1; y <= gy + 1; y++) (grid[x + ':' + y] || []).forEach(function (m) {
      if (m === n || n.e.some(function (e) { return e.to === m; })) return;
      var w = haversineKm(pt(n.c), pt(m.c)); if (w <= 0.04) link(n, m, w);
    });
  });
  return (l._tg = { nodes: nodes, segs: segs });
}
// Track segments close to p (both tracks, when the line has two): [{a, b, w, t (0..1 from a), c (the point), d (km away)}].
function onTrack(g, p, off) {
  var all = [], kx = Math.cos(p[1] * Math.PI / 180);
  g.segs.forEach(function (s) {
    var ax = (s[0].c[0] - p[0]) * kx, ay = s[0].c[1] - p[1], bx = (s[1].c[0] - p[0]) * kx, by = s[1].c[1] - p[1];
    var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    var x = ax + t * dx, y = ay + t * dy, d = Math.sqrt(x * x + y * y) * 111.2;
    if (d <= off) all.push({ a: s[0], b: s[1], w: s[2], t: t, d: d, c: [s[0].c[0] + t * (s[1].c[0] - s[0].c[0]), s[0].c[1] + t * (s[1].c[1] - s[0].c[1])] });
  });
  var min = Math.min.apply(null, all.map(function (x) { return x.d; }));
  return all.filter(function (x) { return x.d <= min + 0.04; });
}
function trackBetween(l, p, q, sibling) {
  var g = trackGraph(l), off = l.id === 'M11' ? 1.2 : 0.4;   // one M11 station lies beside the line in the data
  var A = onTrack(g, p, off), B = onTrack(g, q, off), straight = haversineKm({ lng: p[0], lat: p[1] }, { lng: q[0], lat: q[1] });
  if (!A.length || !B.length) return [p, q];
  var best = Infinity, out = null;
  // Both stations on one segment.
  A.forEach(function (x) { B.forEach(function (y) { if (x.a === y.a && x.b === y.b) { var c = Math.abs(x.t - y.t) * x.w + 2 * (x.d + y.d); if (c < best) { best = c; out = [x.c, y.c]; } } }); });
  // Dijkstra from every close segment near p to every close segment near q (a small heap: a line has a few thousand points).
  var dist = {}, prev = {}, root = {}, heap = [], goal = {};
  var push = function (n, d, from, r) {
    if (n.k in dist && dist[n.k] <= d) return;
    dist[n.k] = d; prev[n.k] = from; root[n.k] = r; heap.push([d, n]);
    for (var i = heap.length - 1; i > 0;) { var j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; var x = heap[i]; heap[i] = heap[j]; heap[j] = x; i = j; }
  };
  var pop = function () {
    var top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; for (var i = 0; ;) { var l2 = 2 * i + 1, r = l2 + 1, m = i; if (l2 < heap.length && heap[l2][0] < heap[m][0]) m = l2; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; var x = heap[i]; heap[i] = heap[m]; heap[m] = x; i = m; } }
    return top;
  };
  A.forEach(function (x) { push(x.a, x.t * x.w + 2 * x.d, null, x); push(x.b, (1 - x.t) * x.w + 2 * x.d, null, x); });
  B.forEach(function (y) { (goal[y.a.k] = goal[y.a.k] || []).push({ y: y, add: y.t * y.w + 2 * y.d }); (goal[y.b.k] = goal[y.b.k] || []).push({ y: y, add: (1 - y.t) * y.w + 2 * y.d }); });
  var limit = 2 * straight + 1, end = null, endY = null;
  while (heap.length) {
    var top = pop(), d = top[0], n = top[1];
    if (d >= best || d > limit) break;
    if (d > dist[n.k]) continue;
    (goal[n.k] || []).forEach(function (z) { if (d + z.add < best) { best = d + z.add; end = n; endY = z.y; out = null; } });
    n.e.forEach(function (e) { push(e.to, d + e.w, n, root[n.k]); });
  }
  if (end) {
    var path = [end.c], k = end; for (; prev[k.k]; k = prev[k.k]) path.unshift(prev[k.k].c);
    out = [root[k.k].c].concat(path, [endY.c]);
  }
  if (out) return [p].concat(out, [q]);
  // No track for this stretch in the line's own data (M1B lacks some): a line sharing both stations may have it.
  var near = function (o, c) { return o.stations.some(function (x) { return haversineKm({ lng: x.c[0], lat: x.c[1] }, { lng: c[0], lat: c[1] }) < 0.2; }); };
  for (var i = 0; !sibling && i < RAIL.lines.length; i++) {
    var o = RAIL.lines[i];
    if (o !== l && o.geom && near(o, p) && near(o, q)) { var r = trackBetween(o, p, q, true); if (r.length > 2) return r; }
  }
  return [p, q];
}
function rideStations(step) {
  var l = railLine(step.line), out = [], i;
  if (l.loop && step.to < step.from) { for (i = step.from; i < l.stations.length; i++) out.push(l.stations[i].c); for (i = 0; i <= step.to; i++) out.push(l.stations[i].c); return out; }
  var d = step.from <= step.to ? 1 : -1;
  for (i = step.from; i !== step.to + d; i += d) out.push(l.stations[i].c);
  return out;
}
function rideCoords(step) {
  var l = railLine(step.line), st = rideStations(step), out = [onLine(l, st[0])];
  for (var i = 1; i < st.length; i++) out = out.concat(trackBetween(l, st[i - 1], st[i]).slice(1, -1), [onLine(l, st[i])]);
  return out;
}
// The point of the line's track nearest station c (within 150 m), else c.
function onLine(l, c) {
  var memo = l._on || (l._on = {}), k = c[0] + ',' + c[1];
  if (!(k in memo)) { var t = onTrack(trackGraph(l), c, 0.15); memo[k] = t.length ? t.reduce(function (x, y) { return y.d < x.d ? y : x; }).c : c; }
  return memo[k];
}
function nodePt(k) { var c = onLine(railLine(k.split(':')[0]), nodeStation(k).c); return { lng: c[0], lat: c[1] }; }
function ptOf(c) { return { lng: c[0], lat: c[1], station: true }; }
function lineFeature(coords, props) { return { type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords } }; }
function footFeature(a, b) {
  if (haversineKm(a, b) < 0.03) return Promise.resolve([]);
  // While leading, the comfortable walk from our own map; elsewhere the street service.
  return (guide ? localWalk(a, b).then(function (d) { return d || street('foot', a, b); }) : street('foot', a, b)).then(function (d) { return d ? [lineFeature(d.line, { walk: true })] : []; });
}
// The walks around and between the rides of a rail trip.
// w[2]: a walk inside a station (true), or a change between lines inside it ('change', labelled on the map).
function walkFeature(w) { return w[2] ? Promise.resolve([lineFeature([[w[0].lng, w[0].lat], [w[1].lng, w[1].lat]], w[2] === 'change' ? { walk: true, inside: true, lab: t('inSt') } : { walk: true, inside: true })]) : footFeature(w[0], w[1]); }
// The station's street entrance nearest q (data/rail-exits.json, from OpenStreetMap); the station itself when none is known.
var EXITS = null;
function stationExit(c, q) {
  var best = null, bd = Infinity, st = ptOf(c);
  (EXITS || []).forEach(function (e) {
    if (Math.abs(e[1] - c[1]) > 0.003 || Math.abs(e[0] - c[0]) > 0.004) return;   // about 300 m
    var p = { lng: e[0], lat: e[1] };
    if (haversineKm(p, st) > 0.3) return;
    var d = haversineKm(p, q); if (d < bd) { bd = d; best = p; }
  });
  return best || st;
}
function railWalks(r, a, b) {
  var rides = r.steps.filter(function (x) { return x.ride; }), out = [];
  if (!rides.length) return [];
  var first = rides[0], last = rides[rides.length - 1], s0 = nodePt(first.line + ':' + first.from), s1 = nodePt(last.line + ':' + last.to);
  if (a) { var e0 = stationExit([s0.lng, s0.lat], a); out.push([a, e0], [e0, s0, true]); }
  r.steps.forEach(function (x) { if (x.walk) out.push([nodePt(x.from), nodePt(x.to), 'change']); });
  if (b) { var e1 = stationExit([s1.lng, s1.lat], b); out.push([s1, e1, true], [e1, b]); }
  return out.filter(function (w) { return haversineKm(w[0], w[1]) >= 0.01; });
}
var WAY_COLORS = { ferry: '#0E7C86', air: '#0091D5', taxi: '#E0A100', car: '#7A5AF8', moto: '#D9480F' };
function wayFeatures(a, b, way) {
  if (way && way.path) return Promise.resolve([lineFeature(way.path, { color: WAY_COLORS[way.mode] })]);
  if (way && way.mode === 'ferry' && way.fer) {
    var fz = ferryParts(way);
    return Promise.all([footFeature(a, fz.s), footFeature(fz.e, b)]).then(function (r) { return [lineFeature(fz.path, { color: WAY_COLORS.ferry })].concat(r[0], r[1]); });
  }
  if (!way || way.mode === 'ferry') return Promise.resolve([]);
  if (way.mode === 'walk') return footFeature(a, b);
  if (way.mode === 'air') {
    var s = airStopPt(way), ap = airPt(way);
    return Promise.all([way.toAir ? footFeature(a, s) : footFeature(s, b), street('car', way.toAir ? s : ap, way.toAir ? ap : s)]).then(function (r) {
      return r[0].concat(r[1] ? [lineFeature(r[1].line, { color: WAY_COLORS.air })] : []);
    });
  }
  if (way.legs || way.mode === 'mix') return transitFeatures(a, b, way);
  if (way.mode === 'rail') {
    var rides = [];
    way.rail.steps.forEach(function (x) { if (x.ride) rides = rides.concat([lineFeature(rideCoords(x), { color: railLine(x.line).color })], railDots(x)); });
    return Promise.all(railWalks(way.rail, a, b).map(walkFeature))
      .then(function (ws) { return rides.concat.apply(rides, ws); });
  }
  return street('car', a, b).then(function (d) {
    if (!d) return [];
    var c = WAY_COLORS[way.mode], s = d.line[0], e = d.line[d.line.length - 1], out = [lineFeature(d.line, { color: c })];
    if (haversineKm(a, { lng: s[0], lat: s[1] }) > 0.03) out.unshift(lineFeature([[a.lng, a.lat], s], { color: c }));
    if (haversineKm(b, { lng: e[0], lat: e[1] }) > 0.03) out.push(lineFeature([e, [b.lng, b.lat]], { color: c }));
    return out;
  });
}
// ---------- Ferries (data/ferry.json, made by tools/build-ferry.mjs from İBB open data) ----------
var FERRY = null, ferryWait = null;
function loadFerry() {
  if (!ferryWait) ferryWait = fetch('data/ferry.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    // Departures a day per pier pair over all lines: the open data splits one service into several lines.
    d.runs = {}; d.hours = {};   // hours: the day's first and last departure per pier pair, over all lines
    d.lines.forEach(function (l) { for (var i = 0; i < l[2].length; i++) for (var j = i + 1; j < l[2].length; j++) { var k = l[2][i] + '>' + l[2][j]; d.runs[k] = (d.runs[k] || 0) + l[6]; var h = d.hours[k] = d.hours[k] || [9999, 0]; h[0] = Math.min(h[0], l[4] + l[3][i]); h[1] = Math.max(h[1], l[5] + l[3][i]); } });
    FERRY = d;
  }).catch(function () { ferryWait = null; });
  return ferryWait;
}
function pierPt(i) { var p = FERRY.piers[i]; return { lat: p[2], lng: p[1], name: { tr: p[0], en: p[0] } }; }
// Best trip with one ferry: a pier within 1.5 km walk of each end, the line calls at both in that order.
// shortcut: waiting is taken as 15 minutes and pier pairs with fewer than 3 departures a day are left out, because the open data's counts are rough; use real timetables when the data has them.
function ferryWay(a, b) {
  if (!FERRY) return null;
  var near = function (x) { var o = {}; FERRY.piers.forEach(function (p, i) { var km = haversineKm(x, pierPt(i)) * 1.3; if (km <= 1.5) o[i] = km; }); return o; };
  var na = near(a), nb = near(b), best = null;
  FERRY.lines.forEach(function (l, li) {
    for (var i = 0; i < l[2].length; i++) {
      if (!(l[2][i] in na)) continue;
      for (var j = i + 1; j < l[2].length; j++) {
        var s = l[2][i], e = l[2][j];
        if (!(e in nb) || e === s || (FERRY.runs[s + '>' + e] || 0) < 3) continue;
        var min = Math.round((na[s] + nb[e]) / 4.5 * 60 + 15 + (l[3][j] - l[3][i]));
        if (!best || min < best.min) best = { mode: 'ferry', km: na[s] + nb[e] + haversineKm(pierPt(s), pierPt(e)), min: min, fer: { line: li, i: i, j: j } };
      }
    }
  });
  return best;
}
function ferryHours(way) { var s = FERRY.lines[way.fer.line][2]; return FERRY.hours[s[way.fer.i] + '>' + s[way.fer.j]]; }
function ferryParts(way) { var l = FERRY.lines[way.fer.line]; return { l: l, s: pierPt(l[2][way.fer.i]), e: pierPt(l[2][way.fer.j]), path: l[2].slice(way.fer.i, way.fer.j + 1).map(function (k) { var p = FERRY.piers[k]; return [p[1], p[2]]; }) }; }
// ---------- Airports: Havaist, Havabüs and İETT (data/airports.json, from the companies' own sites) ----------
var AIR = null, airWait = null;
function loadAir() {
  if (!airWait) airWait = fetch('data/airports.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { AIR = d; renderAir(); }).catch(function () { airWait = null; });
  return airWait;
}
function airportOf(p) {
  if (!AIR || !p) return null;
  if (p.airport) return p.airport;
  return Object.keys(AIR.airports).filter(function (k) { var c = AIR.airports[k].c; return haversineKm(p, { lng: c[0], lat: c[1] }) < 1.5; })[0] || null;
}
function airStopPt(w) { return { lng: w.stop[1], lat: w.stop[2], station: true }; }
function airPt(w) { var c = AIR.airports[w.line.air].c; return { lng: c[0], lat: c[1], station: true }; }
function mins(s) { return +s.slice(0, 2) * 60 + +s.slice(3); }
// Departures from the line's first stop (or from the airport) that can still be caught, in order.
function airNext(w, when) {
  var l = w.line, list = w.toAir ? l.out : l.back, at = when || istNow(), now = at.getHours() * 60 + at.getMinutes() + (when ? 0 : w.walk || 0);
  if (!list) return [l.first[w.toAir ? 0 : 1] + '–' + l.last[w.toAir ? 0 : 1]];
  var s = list.slice().sort(function (x, y) { return (mins(x) - now + 1440) % 1440 - (mins(y) - now + 1440) % 1440; });
  return s.slice(0, 3);
}
function airWay(a, b) {
  if (!AIR) return null;
  var ab = airportOf(b), aa = airportOf(a), best = null;
  if (aa && aa === ab) return null;
  [[ab, a, true], [aa, b, false]].forEach(function (x) {
    if (!x[0]) return;
    var c = AIR.airports[x[0]].c, ap = { lng: c[0], lat: c[1] };
    AIR.lines.forEach(function (l) {
      if (l.air !== x[0]) return;
      var whole = Math.max.apply(null, l.stops.map(function (s) { return haversineKm(ap, { lng: s[1], lat: s[2] }); }));
      l.stops.forEach(function (s) {
        var d = haversineKm(x[1], { lng: s[1], lat: s[2] }); if (d > 2.5) return;
        var n = l.out ? l.out.length : l.n, walk = d * 1.35 / 4.5 * 60, part = haversineKm(ap, { lng: s[1], lat: s[2] }) / whole;
        var min = Math.round(walk + Math.min(30, 1200 / n / 2) + l.min * Math.max(0.5, part));
        if (!best || min < best.min || (min < best.min + 8 && l.price && !best.price)) best = { mode: 'air', min: min, km: haversineKm(a, b) * 1.35, price: l.price || (DATA.fares.transit && DATA.fares.transit.fullFare), line: l, stop: s, toAir: x[2], walk: x[2] ? walk : 0 };
      });
    });
  });
  return best;
}
// All stations of an airport metro, with the minutes to the airport.
function airMetroHtml(id) {
  if (!RAIL || !railIdx) return '';
  var l = railLine(id), at = l.stations.map(function (s) { return /Havalimanı$/.test(s.n); }).indexOf(true);
  return '<details class="wayd"><summary>' + lineBadge(l) + ' <b>' + esc(tx(l.name)) + '</b><span>' + esc(t('aiStations')) + '</span></summary><ol class="rail-steps">' + l.stations.map(function (s, i) {
    var m = 0, a = Math.min(i, at), b = Math.max(i, at);
    for (var k = a; k < b; k++) m += railIdx.adj[id + ':' + k].filter(function (e) { return e.to === id + ':' + (k + 1); })[0].w;
    return '<li class="rstep ride" style="border-inline-start-color:' + esc(l.color) + '"><span>' + (i === at ? '<b>✈ ' + esc(s.n) + '</b>' : esc(s.n) + ' · ' + esc(t('aiMin', { m: Math.round(m) }))) + '</span></li>';
  }).join('') + '</ol></details>';
}
// The airport cards on the transport screen.
function renderAir() {
  var el = $('air-box'); if (!el || !AIR) return;
  // Keep what the visitor has opened.
  var opened = Array.prototype.map.call(el.querySelectorAll('details'), function (x) { return x.open; });
  el.innerHTML = '<h3>' + esc(t('aiTitle')) + '</h3>' + Object.keys(AIR.airports).map(function (k) {
    var ap = AIR.airports[k], pl = DATA.places.filter(function (p) { return p.airport === k; })[0], taxi = DATA.fares.taxi, tk = place('taksim');
    var price = tk ? taxi.start + roadKm(tk, pl) * taxi.perKm : 0;
    return '<details class="more"><summary>' + catIcon('havalimani') + ' ' + esc(tx(pl.name)) + '</summary>' +
      '<div class="actions"><button type="button" class="btn small" data-airgo="' + pl.id + '">' + esc(t('directions')) + '</button><button type="button" class="btn small" data-airmetro="' + pl.id + '">' + esc(t('aiByMetro')) + '</button><button type="button" class="btn ghost small" data-airopen="' + pl.id + '">' + esc(t('aiShow')) + '</button></div>' +
      '<p><b>' + esc(t('aiMetro')) + '</b> ' + esc(t(k === 'ist' ? 'aiM11' : 'aiM4')) + '</p>' + airMetroHtml(k === 'ist' ? 'M11' : 'M4') + '<p><b>' + esc(t('wTaxi')) + '</b> ' + esc(t('aiTaxi', { p: money(price) })) + '</p>' +
      AIR.lines.filter(function (l) { return l.air === k; }).map(function (l) {
        var next = function (toAir) { return airNext({ line: l, toAir: toAir }, istNow()).join(', '); };
        return '<details class="wayd"><summary><b>' + esc(l.op + ' ' + l.code) + '</b> · ' + esc(l.name) + '<br>' + esc((l.price ? money(l.price) : t('aiCity')) + ' · ' + t('aiMin', { m: l.min })) + '<span>' + esc(t('aiTimes')) + '</span></summary>' +
          '<p>' + esc(t('aiStops', { s: l.stops.map(function (s) { return s[0]; }).concat(ap.name).join(lang === 'ar' ? ' ← ' : ' → ') })) + '</p>' +
          '<p><b>' + esc(t('aiTo')) + '</b> ' + esc(t('aiNext', { t: next(true) })) + '</p>' + (l.out ? '<p class="where">' + esc(l.out.join(' · ')) + '</p>' : '') +
          '<p><b>' + esc(t('aiFrom')) + '</b> ' + (l.peron ? esc(t('aiPlat', { n: l.peron })) + ' · ' : '') + esc(t('aiNext', { t: next(false) })) + '</p>' + (l.back ? '<p class="where">' + esc(l.back.join(' · ')) + '</p>' : '') + '</details>';
      }).join('') + '</details>';
  }).join('') + '<p class="where">' + esc(t('aiNote', { d: fmtDate(AIR.checked) })) + ' ' + Object.keys(AIR.sources).map(function (s) { return '<a target="_blank" rel="noopener" href="' + AIR.sources[s] + '">' + esc(s) + '</a>'; }).join(' · ') + '</p>';
  Array.prototype.forEach.call(el.querySelectorAll('details'), function (x, i, all) { if (all.length === opened.length && opened[i]) x.open = true; });
  el.onclick = function (e) {
    var by = e.target.closest('[data-airmetro]');
    if (by) { plan.modes['me>' + by.getAttribute('data-airmetro')] = 'rail'; savePlan(); openDirections(by.getAttribute('data-airmetro'), 'me'); return; }
    var g = e.target.closest('[data-airgo]'), o = e.target.closest('[data-airopen]');
    if (g) openDirections(g.getAttribute('data-airgo'), 'me'); else if (o) openPlace(o.getAttribute('data-airopen'));
  };
}
var railMemo = {};
// Minutes from the street to the platform: trams are at street level; more escalators mean a deeper station.
function accessMin(line, i) {
  var l = railLine(line), kind = l.type ? l.type.tr : '', e = ACCESS && ACCESS[line + ':' + i];
  if (kind === 'Tramvay') return 1;
  if (kind !== 'Metro' || !e || !e[0]) return 3;
  return 2 + Math.min(7, e[0] / 3.5);
}
function stopsAround(p, n) {
  var out = [];
  Object.keys(railIdx.stops).forEach(function (k) { var s = railIdx.stops[k], d = haversineKm(p, { lat: s.c[1], lng: s.c[0] }); if (d <= 2) out.push({ stop: s, km: d }); });
  return out.sort(function (x, y) { return x.km - y.km; }).slice(0, n);
}
// Walk between a point and a station: the real one when it is known, else an estimate with the climb.
function stopWalk(p, s, back) {
  var q = ptOf(s.stop.c), w = back ? walkMemo[walkKey(q, p)] : walkMemo[walkKey(p, q)];
  if (w) return { km: w.km, min: w.min, up: w.up || 0, stairs: w.stairs || 0 };
  var h0 = elevAt(p.lng, p.lat), h1 = elevAt(q.lng, q.lat), up = h0 === null || h1 === null ? 0 : Math.max(0, back ? h0 - h1 : h1 - h0);
  return { km: s.km * 1.35, min: s.km * 1.35 / 4.5 * 60 + up / 10, up: up, stairs: 0 };
}
function railWay(a, b) {
  if (!RAIL || !railIdx) return null;
  var A = stopsAround(a, 5), B = stopsAround(b, 3), best = null;
  A.forEach(function (x) {
    var wx = stopWalk(a, x, false);
    B.forEach(function (y) {
      if (x.stop === y.stop) return;
      var key = x.stop.n + '>' + y.stop.n, base = key in railMemo ? railMemo[key] : memoPut(railMemo, key, railRoute(x.stop, y.stop));
      if (!base) return;
      var rides = base.steps.filter(function (s) { return s.ride; }); if (!rides.length) return;
      var wy = stopWalk(b, y, true), in1 = accessMin(rides[0].line, rides[0].from), out1 = accessMin(rides[rides.length - 1].line, rides[rides.length - 1].to);
      var total = wx.min + in1 + base.min + out1 + wy.min;
      // Walking, climbing, stairs and deep stations are more tiring than sitting in a train.
      var tired = total + 0.5 * (wx.min + wy.min) + (wx.up + wy.up) / 6 + (wx.stairs + wy.stairs) / 15 + 0.5 * (in1 + out1) + 4 * (rides.length - 1);
      if (!best || tired < best.tired) best = { tired: tired, x: x, y: y, wx: wx, wy: wy, base: base, total: total, acc: in1 + out1 };
    });
  });
  if (!best) return null;
  var r = { steps: best.base.steps, min: best.base.min, startWalk: walkInfo('', best.x.stop.n, best.wx.km / 1.3), endWalk: walkInfo(best.y.stop.n, '', best.wy.km / 1.3) };
  r.startWalk.min = Math.max(1, Math.round(best.wx.min)); r.endWalk.min = Math.max(1, Math.round(best.wy.min));
  r.startWalk.up = Math.round(best.wx.up); r.acc = Math.round(best.acc); r.total = Math.round(best.total);
  return r;
}
// Bus to the train, train to the bus: one bus line on either side of a rail trip, for stations too far to walk to.
var stopRailMemo = null;   // transit stop index -> rail stations within 350 m of it
var stopNear15 = [];   // transit stop index -> stops within 150 m (a change on foot); the same for every search
function stopRail(i) {
  if (!stopRailMemo) {
    stopRailMemo = {};
    Object.keys(railIdx.stops).forEach(function (k) {
      var st = railIdx.stops[k];
      stopsNear(ptOf(st.c), 0.35, 40).forEach(function (x) { (stopRailMemo[x.i] = stopRailMemo[x.i] || []).push({ stop: st, km: x.km }); });
    });
  }
  return stopRailMemo[i] || [];
}
// Stations near p (back: near the goal) with the minutes to get there: on foot (short walks only) or with one bus.
// c ranks them (walking is more tiring than sitting), t is the real time.
function feeders(p, back, day) {
  var best = {}, put = function (e) { if (!best[e.stop.n] || e.c < best[e.stop.n].c) best[e.stop.n] = e; };
  stopsAround(p, 6).forEach(function (x) { var w = stopWalk(p, x, back); if (w.min <= 10) put({ stop: x.stop, c: w.min * 1.5, t: w.min, bus: null }); });
  stopsNear(p, 0.6, 25).forEach(function (s) {
    TRANSIT.byStop[s.i].forEach(function (e) {
      var l = e[0], k = e[1], wait = lineWait(l, day);
      if (!lineRuns(l, day)) return;
      for (var j = back ? k - 1 : k + 1; j >= 0 && j < l.st.length; j += back ? -1 : 1) {
        var ride = Math.abs(l.pos[j] - l.pos[k]); if (ride < 0.8) continue; if (ride > 15) break;
        stopRail(l.st[j]).forEach(function (r) {
          var walk = footMin(s.km) + footMin(r.km), tm = walk + wait + rideMin(l, ride);
          put({ stop: r.stop, c: tm + 0.5 * walk + 4, t: tm, bus: back ? { l: l, k1: j, k2: k, km: ride } : { l: l, k1: k, k2: j, km: ride } });
        });
      }
    });
  });
  return Object.keys(best).map(function (k) { return best[k]; }).sort(function (x, y) { return x.c - y.c; }).slice(0, 12);
}
// The best rail trip that has a bus on at least one side (rail with walks only is railWay's).
function mixWay(a, b) {
  if (!RAIL || !railIdx || !TRANSIT || haversineKm(a, b) < 2) return null;
  var day = serviceDay(), key = 'mix' + a.lng.toFixed(4) + ',' + a.lat.toFixed(4) + '>' + b.lng.toFixed(4) + ',' + b.lat.toFixed(4) + day;
  if (key in transitMemo) return transitMemo[key];
  var A = feeders(a, false, day), B = feeders(b, true, day), r = null;
  if (A.some(function (x) { return x.bus; }) || B.some(function (x) { return x.bus; })) r = railRoute(A, B);
  var rides = r ? r.steps.filter(function (x) { return x.ride; }) : [];
  if (!rides.length || (!r.a.bus && !r.b.bus)) return memoPut(transitMemo, key, null);
  var last = rides[rides.length - 1], total = Math.round(r.a.t + r.min + r.b.t + accessMin(rides[0].line, rides[0].from) + accessMin(last.line, last.to));
  return memoPut(transitMemo, key, { mode: 'mix', min: total, km: haversineKm(a, b) * 1.2, pre: r.a.bus, post: r.b.bus, rail: { steps: r.steps, min: r.min, total: total } });
}
// The trip as a list of parts: {walk: [from, to]} | {bus: leg} | {rail: {steps}}, for rail, bus and mixed trips.
function waySeq(way, a, b) {
  var out = [], at = a, walkTo = function (q) { out.push({ walk: [at, q] }); };
  var busPart = function (g) { walkTo(stopPt(g.l.st[g.k1])); out.push({ bus: g }); at = stopPt(g.l.st[g.k2]); };
  if (way.legs) way.legs.forEach(busPart);
  else if (way.rail) {
    var rides = way.rail.steps.filter(function (x) { return x.ride; }), first = rides[0], last = rides[rides.length - 1];
    if (way.pre) busPart(way.pre);
    var c0 = railLine(first.line).stations[first.from].c, c1 = railLine(last.line).stations[last.to].c;
    var ein = stationExit(c0, at), eout = stationExit(c1, way.post ? stopPt(way.post.l.st[way.post.k1]) : b);
    walkTo(ein);
    out.push({ rail: way.rail, ein: ein, eout: eout });   // ein/eout: the street doors used; the walk inside is drawn straight
    at = eout;
    if (way.post) busPart(way.post);
  }
  walkTo(b);
  return out.filter(function (x) { return !x.walk || haversineKm(x.walk[0], x.walk[1]) >= 0.03; });
}
function rideCount(o) {
  return (o.rail ? o.rail.steps.filter(function (x) { return x.ride; }).length : 0) + (o.legs ? o.legs.length : 0) + (o.pre ? 1 : 0) + (o.post ? 1 : 0);
}
// ---------- Buses, minibuses and shared taxis (data/transit.json, made by tools/build-transit.mjs from İBB open data) ----------
// The data has lines, stops, paths and (buses only) first stop departures. Riding and waiting times are our estimates.
var TRANSIT = null, transitGeo = null, transitMemo = {};
var T_SPEED = { b: 15, m: 16, d: 18 }, METROBUS_KMH = 28;
var transitWait = null;
function loadTransit() {
  return transitWait = transitWait || fetch('data/transit.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    var lines = d.lines.map(function (x, i) {
      var pos = [], sum = 0; x[4].forEach(function (m) { sum += m; pos.push(sum / 100); });   // km along the path
      return { i: i, kind: x[0], no: x[1], name: x[2], st: x[3], pos: pos, times: x[5] || null };
    });
    var byStop = d.stops.map(function () { return []; }), grid = {};
    lines.forEach(function (l) { l.st.forEach(function (st, k) { byStop[st].push([l, k]); }); });
    d.stops.forEach(function (c, i) { var g = Math.floor(c[0] / 0.004) + ':' + Math.floor(c[1] / 0.004); (grid[g] = grid[g] || []).push(i); });
    TRANSIT = { stops: d.stops, lines: lines, byStop: byStop, grid: grid, busDate: d.busDate, miniDate: d.miniDate };
    transitMemo = {}; stopRailMemo = null; stopNear15 = []; wayMemo = {};
    (window.requestIdleCallback || setTimeout)(function () { if (railIdx && !stopRailMemo) stopRail(0); });   // build the bus-to-train index before the first tap needs it
    addTransitLayers();
    renderPlan(); if (currentTab === 'plan') drawPlan();
  }).catch(function () { TRANSIT = null; transitWait = null; });
}
function stopPt(i) { var c = TRANSIT.stops[i]; return { lng: c[0], lat: c[1], station: true }; }
function stopName(i) { return TRANSIT.stops[i][2] || t('wRoadside'); }
function stopsNear(p, maxKm, limit) {
  var gx = Math.floor(p.lng / 0.004), gy = Math.floor(p.lat / 0.004), n = Math.ceil(maxKm / 0.33), out = [];
  for (var x = gx - n; x <= gx + n; x++) for (var y = gy - n; y <= gy + n; y++) (TRANSIT.grid[x + ':' + y] || []).forEach(function (i) {
    var d = haversineKm(p, stopPt(i)); if (d <= maxKm) out.push({ i: i, km: d });
  });
  out.sort(function (a, b) { return a.km - b.km; });
  return out.slice(0, limit);
}
// Directions for right now use today's timetable; a plan uses the day it is for.
var goingNow = false;
function forNow(work) { var was = goingNow; goingNow = true; try { return work(); } finally { goingNow = was; } }
function serviceDay() { var d = (goingNow ? istNow() : planStartDate()).getDay(); return d === 0 ? 'u' : d === 6 ? 's' : 'w'; }
// Departures a day, or null when the line has no timetable in the data (minibus, shared taxi).
function lineTimes(l, day) { return l.kind === 'b' ? (l.times && l.times[day]) || [0, 0, 0] : null; }
function lineWait(l, day) {
  var x = lineTimes(l, day); if (!x) return 7;
  return Math.min(20, Math.max(3, (x[2] - x[1]) / Math.max(1, x[0] - 1) / 2));
}
function lineRuns(l, day) { var x = lineTimes(l, day); return !x || x[0] >= 8; }
function rideMin(l, km) { return km / (l.kind === 'b' && /^34([A-Z]|$)/.test(l.no) ? METROBUS_KMH : T_SPEED[l.kind]) * 60; }
function footMin(km) { return km * 1.3 / 4.5 * 60; }
// Best trip with one line or one change. bus: buses only; mini: at least one minibus or shared taxi.
function transitSearch(a, b) {
  if (!TRANSIT) return {};
  var day = serviceDay(), key = a.lng.toFixed(4) + ',' + a.lat.toFixed(4) + '>' + b.lng.toFixed(4) + ',' + b.lat.toFixed(4) + day;
  if (transitMemo[key]) return transitMemo[key];
  var best = {}, hav = haversineKm(a, b);
  var offer = function (cost, legs, walks) {
    var kind = legs.some(function (x) { return x.l.kind !== 'b'; }) ? 'mini' : 'bus';
    // Long detours are no help, even when they need no change.
    if (legs.reduce(function (x, g) { return x + g.km; }, 0) > hav * 2.5 + 3) return;
    if (!best[kind] || cost < best[kind].cost) best[kind] = { cost: cost, legs: legs, walks: walks };
  };
  if (hav > 0.6) {
    var A = stopsNear(a, 0.8, 50), B = stopsNear(b, 0.8, 50), toB = {}, lasts = {};
    B.forEach(function (s) { TRANSIT.byStop[s.i].forEach(function (e) { if (lineRuns(e[0], day)) (lasts[e[0].i] = lasts[e[0].i] || []).push({ l: e[0], k: e[1], km: s.km }); }); });
    // toB[stop] = cheapest ways from that stop to b with one more line, one for buses and one for the others.
    Object.keys(lasts).forEach(function (li) {
      lasts[li].forEach(function (e) {
        var wait = lineWait(e.l, day), c = e.l.kind === 'b' ? 0 : 1;
        for (var k = 0; k < e.k; k++) {
          var ride = e.l.pos[e.k] - e.l.pos[k]; if (ride < 0.3) continue;
          var cost = wait + rideMin(e.l, ride) + footMin(e.km), st = e.l.st[k], cur = (toB[st] = toB[st] || []);
          if (!cur[c] || cost < cur[c].cost) cur[c] = { cost: cost, l: e.l, k1: k, k2: e.k, km: e.km };
        }
      });
    });
    var first = {};
    A.forEach(function (s) { TRANSIT.byStop[s.i].forEach(function (e) {
      if (!lineRuns(e[0], day)) return;
      var start = footMin(s.km) + lineWait(e[0], day), l = e[0], k1 = e[1];
      (lasts[l.i] || []).forEach(function (z) {
        var ride = l.pos[z.k] - l.pos[k1]; if (z.k <= k1 || ride < 0.3) return;
        offer(start + rideMin(l, ride) + footMin(z.km), [{ l: l, k1: k1, k2: z.k, km: ride }], [s.km, 0, z.km]);
      });
      var old = first[l.i]; if (!old || start < old.start) first[l.i] = { l: l, k: k1, start: start, km: s.km };
    }); });
    var close = {};
    Object.keys(first).forEach(function (li) {
      var e = first[li], l = e.l;
      for (var k = e.k + 1; k < l.st.length; k++) {
        var ride = l.pos[k] - l.pos[e.k]; if (ride < 0.3) continue; if (ride > hav * 2.2 + 4) break;
        var st = l.st[k], base = e.start + rideMin(l, ride);
        if (!close[st]) close[st] = (stopNear15[st] = stopNear15[st] || stopsNear(stopPt(st), 0.15, 6)).filter(function (x) { return toB[x.i]; });
        close[st].forEach(function (x) {
          toB[x.i].forEach(function (z) {
            if (!z || z.l === l) return;
            var ride2 = z.l.pos[z.k2] - z.l.pos[z.k1];
            // 6 minutes extra: a change must be worth it.
            offer(base + footMin(x.km) + z.cost + 6, [{ l: l, k1: e.k, k2: k, km: ride }, { l: z.l, k1: z.k1, k2: z.k2, km: ride2 }], [e.km, x.km, z.km]);
          });
        });
      }
    });
  }
  ['bus', 'mini'].forEach(function (m) {
    var o = best[m]; if (!o) return;
    var walk = o.walks.reduce(function (x, y) { return x + y; }, 0) * 1.3;
    best[m] = { mode: m, min: Math.max(5, Math.round(o.cost)), km: walk + o.legs.reduce(function (x, g) { return x + g.km; }, 0), legs: o.legs };
  });
  return memoPut(transitMemo, key, best);
}
// The part of a line's real path between two of its stops.
function decodeLine(str) {
  var out = [], x = 0, y = 0, i = 0;
  var next = function () { var r = 0, sh = 0, c; do { c = str.charCodeAt(i++) - 63; r |= (c & 31) << sh; sh += 5; } while (c >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < str.length) { y += next(); x += next(); out.push([x / 1e5, y / 1e5]); }
  return out;
}
// The lines on the map: Metrobüs always, minibuses and shared taxis from closer in; their stops when zoomed in.
var STPH = null;     // station photos: data/station-photos.json (Wikimedia Commons)
function loadStationPhotos() {
  if (!STPH) STPH = fetch('data/station-photos.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function () { STPH = null; return { metrobus: [], rail: {} }; });   // offline now: ask again next time
  return STPH;
}
// A card in the bottom sheet for things on the map that are not our own places: stations, stops, the map's sights.
// o: { title, kind, color, body (html), at: [lng, lat], photos: Promise<[{ t, u, page, by }]> }
function showMapCard(o) {
  document.querySelectorAll('.maplibregl-popup').forEach(function (p) { p.remove(); });
  $('view-yer').innerHTML = '<button type="button" class="back" id="place-back">' + esc(t('back')) + '</button>' +
    (o.kind ? '<span class="cat" style="background:' + (o.color || '#5A6472') + '">' + esc(o.kind) + '</span>' : '') +
    '<div class="head"><h2>' + esc(o.title) + '</h2></div><div id="place-photos"></div>' + (o.body || '') +
    '<div class="acts">' + extrasHtml(o.id || mapCardId(o.at), o.at[1], o.at[0], o.title) + '</div>' + extrasBoxes(o.id || mapCardId(o.at));
  showView('yer');
  if ($('sheet').dataset.size === 'peek') setSheet('half');
  $('place-back').addEventListener('click', function () { showView(currentTab); });
  var mine = $('view-yer').firstChild;
  if (o.photos && navigator.onLine) o.photos.then(function (list) {
    var box = $('place-photos'); if (!box || !list || !list.length || $('view-yer').firstChild !== mine) return;
    box.className = 'photos' + (list.length === 1 ? ' one' : '');
    box.innerHTML = list.map(function (ph, i) {
      return '<figure><button type="button" class="ph" data-ph="' + i + '" aria-label="' + esc(t('photoBig')) + '"><img loading="lazy" decoding="async" src="' + esc(ph.t) + '" alt="' + esc(o.title) + '"></button>' +
        '<figcaption><a target="_blank" rel="noopener" href="' + esc(ph.page) + '">' + esc(ph.by) + '</a></figcaption></figure>';
    }).join('');
    box.onclick = function (e) {
      var b = e.target.closest('[data-ph]'); if (!b) return;
      var ph = list[+b.getAttribute('data-ph')];
      lightbox('<img src="' + esc(ph.u) + '" alt="' + esc(o.title) + '"><p><a target="_blank" rel="noopener" href="' + esc(ph.page) + '">' + esc(ph.by) + '</a></p>', b);
    };
  });
  if (map) setTimeout(function () { map.easeTo({ center: o.at, zoom: Math.max(map.getZoom(), 15), padding: mapPadding() }); }, 260);
}
// ---------- Every place: in-app 360° view, and stars / words / a photo, shared after the owner's check ----------
// A map sight or a station has no id of ours: its position makes one (about 10 m).
function mapCardId(at) { return 'o' + Math.round(at[0] * 1e4) + '-' + Math.round(at[1] * 1e4); }
function extrasHtml(id, lat, lng, name) {
  var d = ' data-id="' + esc(id) + '" data-lat="' + lat + '" data-lng="' + lng + '" data-name="' + esc(name) + '"';
  return '<button type="button" class="btn ghost" id="sv-here"' + d + '>' + esc(t('sv360')) + '</button><button type="button" class="btn ghost" id="rate-here"' + d + '>' + esc(t('rateBtn')) + '</button>';
}
function extrasBoxes(id) {
  setTimeout(function () { loadRevs(id); }, 0);   // after the card is on the page
  return '<div id="sv-box"></div><div id="rate-box"></div><div id="tour-revs" data-id="' + esc(id) + '"></div>';
}
function loadRevs(id) {
  if (!ASSIST_URL || !navigator.onLine) return;
  serverPost('/reviews', { id: id }, 8000).then(function (r) { return r.json(); }).then(function (d) {
    var box = $('tour-revs'); if (!box || box.getAttribute('data-id') !== id || !d.reviews || !d.reviews.length) return;
    box.innerHTML = '<p class="label" style="margin-top:16px">' + esc(t('revsH')) + '</p>' + d.reviews.map(function (r) {
      var ok = typeof r.photo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.photo);
      return '<div class="trev">' + (ok ? '<img src="' + r.photo + '" alt="" loading="lazy">' : '') + '<div><span class="st" role="img" aria-label="' + (+r.stars) + '/5">' + '★★★★★'.slice(0, +r.stars) + '<i>' + '★★★★★'.slice(+r.stars) + '</i></span>' + (r.here === true ? ' <span class="here">✓ ' + esc(t('revHere')) + '</span>' : '') +
        (r.text ? '<p>' + esc(r.text) + '</p>' : '') + '<small>' + esc(new Date(r.at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })) + '</small></div></div>';
    }).join('');
  }).catch(function () {});
}
var rateDraft = null;
function shrinkPhoto(img, max, q) {
  var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}
function onExtraClick(e) {
  var b = e.target.closest('#sv-here,#rate-here,[data-rstar],#rate-save'); if (!b) return;
  if (b.id === 'sv-here') {
    var box = $('sv-box'); if (box.firstChild) { box.innerHTML = ''; return; }
    var lat = b.getAttribute('data-lat'), lng = b.getAttribute('data-lng');
    // Google's official Maps Embed API (free, but needs a key). Without a key only the official link to Google Maps is shown:
    // the old keyless svembed frame is not allowed by Google's terms. Where Google has no photo there, it shows its own message.
    box.innerHTML = (SV_KEY ? '<iframe class="sv" title="360°" src="https://www.google.com/maps/embed/v1/streetview?key=' + encodeURIComponent(SV_KEY) + '&location=' + lat + ',' + lng + '&fov=90" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>' +
      '<p class="where">' + esc(t('svNote')) + ' ' : '<p class="where">') +
      '<a target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + lat + ',' + lng + '">' + esc(t('svOpen')) + '</a></p>';
    return;
  }
  if (b.id === 'rate-here') {
    var rb = $('rate-box'); if (rb.firstChild) { rb.innerHTML = ''; rateDraft = null; return; }
    var old = window.RotaCat && RotaCat.review(b.getAttribute('data-id'));
    rateDraft = { id: b.getAttribute('data-id'), name: b.getAttribute('data-name'), lat: +b.getAttribute('data-lat'), lng: +b.getAttribute('data-lng'), stars: old && old.stars || 0, small: null, big: null };
    rb.innerHTML = '<div class="rateform"><div class="rstars" role="group" aria-label="' + esc(t('rateStars')) + '">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-rstar="' + n + '" aria-label="' + n + ' / 5" aria-pressed="' + (n <= rateDraft.stars) + '"' + (n <= rateDraft.stars ? ' class="on"' : '') + '>★</button>'; }).join('') + '</div>' +
      '<textarea id="rate-text" maxlength="280" rows="2" aria-label="' + esc(t('rateText')) + '" placeholder="' + esc(t('rateText')) + '"></textarea>' +
      '<label class="btn ghost small" style="cursor:pointer">' + esc(t('ratePhoto')) + '<input id="rate-file" class="vh" type="file" accept="image/*" capture="environment"></label><img id="rate-prev" alt="" hidden>' +
      (ASSIST_URL ? '<label class="rshare"><input type="checkbox" id="rate-share"> ' + esc(t('rateShare')) + '</label><p class="where">' + esc(t('rateShareNote')) + '</p>' : '') +
      '<button type="button" class="btn" id="rate-save">' + esc(t('rateSave')) + '</button></div>';
    return;
  }
  if (!rateDraft) return;
  if (b.hasAttribute('data-rstar')) {
    rateDraft.stars = +b.getAttribute('data-rstar');
    document.querySelectorAll('[data-rstar]').forEach(function (x) { x.classList.toggle('on', +x.getAttribute('data-rstar') <= rateDraft.stars); x.setAttribute('aria-pressed', +x.getAttribute('data-rstar') <= rateDraft.stars); });
    return;
  }
  // Save: always on this phone (memories); to the server only when "share" is ticked.
  var d = rateDraft; if (!d.stars) { toast(t('rateNeedStar')); return; }
  var text = ($('rate-text').value || '').trim().slice(0, 280), share = $('rate-share') && $('rate-share').checked;
  if (window.RotaCat && RotaCat.saveReview) RotaCat.saveReview(d.id, { stars: d.stars, photo: d.small, text: text, name: d.name });
  var gone = function () { if (rateDraft === d) { rateDraft = null; if ($('rate-box')) $('rate-box').innerHTML = ''; } };
  if (!share) { gone(); toast(t('rateSaved')); return; }
  b.disabled = true;   // the words and the photo stay on the screen until the server has them
  // A fresh position decides the "written on the spot" mark; only yes/no is sent, never the position.
  var send = function (here) { serverPost('/review', { id: d.id, name: d.name, stars: d.stars, text: text, photo: d.big, lang: lang, here: here }, 25000).then(function () { gone(); toast(t('rateSent')); }, function () { b.disabled = false; toast(t('rateFail')); }); };
  if (!navigator.geolocation) { send(false); return; }
  navigator.geolocation.getCurrentPosition(function (g) { send(g.coords.accuracy < 200 && haversineKm({ lat: g.coords.latitude, lng: g.coords.longitude }, d) <= 0.3); }, function () { send(false); }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 120000 });
}
function onExtraChange(e) {
  if (e.target.id !== 'rate-file' || !rateDraft) return;
  var f = e.target.files && e.target.files[0]; if (!f) return;
  var img = new Image(), url = URL.createObjectURL(f), d = rateDraft;
  img.onload = function () {
    URL.revokeObjectURL(url);
    d.small = shrinkPhoto(img, 360, 0.7); d.big = [[720, 0.7], [600, 0.62], [480, 0.6], [360, 0.55]].reduce(function (b, s) { return b && b.length <= 60000 ? b : shrinkPhoto(img, s[0], s[1]); }, '');   // small for memories, bigger for others to see; the server takes at most 60000 characters
    var pv = $('rate-prev'); if (pv) { pv.src = d.small; pv.hidden = false; }
  };
  img.src = url;
}
document.addEventListener('click', onExtraClick);
document.addEventListener('change', onExtraChange);

function commonsPhotos(files) {
  return (files || []).map(function (f) {
    var p = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(f);
    return { t: p + '?width=480', u: p + '?width=1600', page: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(f), by: 'Wikimedia Commons' };
  });
}
// The map's own sights (museums, mosques, towers: the star icons) carry only a name. Their photo and two lines of text
// come from Wikipedia, in the visitor's language when it has the article, else Turkish, else English.
var WIKI = {};
function wikiOf(props) {
  var key = lang + '|' + props.name; if (WIKI[key]) return WIKI[key];
  var tries = [[lang, props['name:' + lang]], ['tr', props.name], ['en', props['name:en']]].filter(function (x) { return x[1]; }).filter(function (x, i, a) { return a.findIndex(function (y) { return y[0] === x[0]; }) === i; });
  WIKI[key] = tries.reduce(function (pr, x) {
    return pr.then(function (r) {
      if (r || !navigator.onLine) return r;
      return fetch('https://' + x[0] + '.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages%7Cextracts%7Cinfo&inprop=url&piprop=thumbnail%7Coriginal&pithumbsize=480&exintro=1&explaintext=1&exsentences=3&titles=' + encodeURIComponent(x[1]))
        .then(function (res) { return res.json(); })
        .then(function (d) {
          var pg = d.query && d.query.pages && d.query.pages[Object.keys(d.query.pages)[0]];
          if (!pg || 'missing' in pg || !pg.extract || /may refer to|anlamlara gelebilir|может означать/i.test(pg.extract)) return null;
          return { text: pg.extract, url: pg.fullurl, img: pg.thumbnail && pg.thumbnail.source, big: pg.original && pg.original.source };
        }).catch(function () { return null; });
    });
  }, Promise.resolve(null)).then(function (r) { if (!r) delete WIKI[key]; return r; });
  return WIKI[key];
}
function showPoi(f) {
  var p = f.properties, c = f.geometry.coordinates, at = { lng: c[0], lat: c[1] };
  // One of our own places right there, and the same one by name: open its full card instead.
  var names = [p.name, p['name:en']].filter(Boolean).map(fold);
  var same = function (x) { return [x.name.tr, x.name.en].filter(Boolean).map(fold).some(function (v) { return names.some(function (u) { return u.indexOf(v) >= 0 || v.indexOf(u) >= 0; }); }); };
  var own = DATA.places.filter(function (x) { return haversineKm(at, x) < 0.15 && same(x); }).sort(function (a, b) { return haversineKm(at, a) - haversineKm(at, b); })[0];
  if (own) { openPlace(own.id); return; }
  var name = p['name:' + lang] || p.name, w = wikiOf(p);
  showMapCard({ title: name, kind: (p.name !== name ? p.name + ' · ' : '') + (KIND_NAMES[p.kind] ? t(KIND_NAMES[p.kind]) : String(p.kind || '').replace(/_/g, ' ')), color: '#7C5CBF', at: c,
    body: '<div class="head"><p id="poi-text" class="where">…</p></div>',
    photos: w.then(function (r) { return r && r.img ? [{ t: r.img, u: r.big || r.img, page: r.url, by: 'Wikipedia' }] : []; }) });
  var mine = $('view-yer').firstChild;
  w.then(function (r) {
    var el = $('poi-text'); if (!el || $('view-yer').firstChild !== mine) return;
    if (r) { el.className = ''; el.innerHTML = esc(r.text) + ' <a target="_blank" rel="noopener" href="' + esc(r.url) + '">Wikipedia</a>'; }
    else el.textContent = t('poiNoInfo');
  });
}
var KIND_NAMES = { attraction: 'kAttraction', museum: 'kMuseum', park: 'kPark', library: 'kLibrary', university: 'kUniversity', hospital: 'kHospital', theatre: 'kTheatre' };
function addTransitLayers() {
  if (!map || !overlaysReady || !TRANSIT || map.getSource('tr-lines')) return;
  loadTransitGeo().then(function (geo) {
    if (!map || !overlaysReady || map.getSource('tr-lines')) return;
    var lines = [], stops = {}, mb = function (l) { return l.kind === 'b' && /^34[A-Z]*$/.test(l.no || ''); };
    TRANSIT.lines.forEach(function (l) {
      var kind = mb(l) ? 'mb' : l.kind === 'm' ? 'm' : l.kind === 'd' ? 'd' : null;
      if (!kind || !geo[l.i]) return;
      lines.push({ type: 'Feature', properties: { k: kind, no: l.no || '' }, geometry: { type: 'LineString', coordinates: decodeLine(geo[l.i]) } });
      l.st.forEach(function (si) { var s = stops[si] || (stops[si] = { k: kind, lines: [] }); if (kind === 'mb') s.k = 'mb'; if (s.lines.indexOf(l.no) < 0) s.lines.push(l.no); });
    });
    var pts = Object.keys(stops).map(function (si) { var c = TRANSIT.stops[si]; return { type: 'Feature', properties: { k: stops[si].k, n: c[2] || '', lines: stops[si].lines.slice(0, 12).join(' · ') }, geometry: { type: 'Point', coordinates: [c[0], c[1]] } }; });
    map.addSource('tr-lines', { type: 'geojson', data: { type: 'FeatureCollection', features: lines } });
    map.addSource('tr-stops', { type: 'geojson', data: { type: 'FeatureCollection', features: pts } });
    var below = map.getLayer('rail-lines') ? 'rail-lines' : 'route-line';
    if (!map.getLayer(below)) below = undefined;
    map.addLayer({ id: 'tr-mini', type: 'line', source: 'tr-lines', minzoom: 11.5, filter: ['!=', ['get', 'k'], 'mb'], layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['match', ['get', 'k'], 'm', '#1B7F5C', '#B7791F'], 'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 1, 15, 3], 'line-opacity': 0.55 } }, below);
    map.addLayer({ id: 'tr-mb-case', type: 'line', source: 'tr-lines', filter: ['==', ['get', 'k'], 'mb'], layout: { 'line-join': 'round' },
      paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.6, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.5, 14, 5] } }, below);
    map.addLayer({ id: 'tr-mb', type: 'line', source: 'tr-lines', filter: ['==', ['get', 'k'], 'mb'], layout: { 'line-join': 'round' },
      paint: { 'line-color': '#D7191C', 'line-opacity': 0.5, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 14, 3], 'line-dasharray': [2, 1.2] } }, below);
    var top = map.getLayer('places') ? 'places' : undefined;
    map.addLayer({ id: 'tr-stop', type: 'circle', source: 'tr-stops', filter: ['any', ['all', ['==', ['get', 'k'], 'mb'], ['>=', ['zoom'], 11.5]], ['>=', ['zoom'], 14.5]],
      paint: { 'circle-radius': ['match', ['get', 'k'], 'mb', 5, 3.5], 'circle-color': '#FFFFFF', 'circle-stroke-width': 2, 'circle-stroke-color': ['match', ['get', 'k'], 'mb', '#D7191C', 'm', '#1B7F5C', '#B7791F'] } }, top);
    map.addLayer({ id: 'tr-stop-label', type: 'symbol', source: 'tr-stops', minzoom: 13, filter: ['==', ['get', 'k'], 'mb'],
      layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-optional': true },
      paint: { 'text-color': '#B21016', 'text-halo-color': '#FFFFFF', 'text-halo-width': 2 } }, top);
    syncTransit();
  });
}
function showTransitStop(f) {
  var p = f.properties, c = f.geometry.coordinates, mb = p.k === 'mb';
  showMapCard({ title: p.n || t('wRoadside'), kind: mb ? 'Metrobüs' : t('wMini'), color: mb ? '#D7191C' : p.k === 'm' ? '#1B7F5C' : LEG_COLORS.d, at: c,
    body: '<p class="label" style="margin-top:12px">' + esc(t('stopLines')) + '</p><p>' + esc(p.lines) + '</p>',
    photos: mb ? loadStationPhotos().then(function (d) {
      var best = null, bd = 0.35;
      (d.metrobus || []).forEach(function (s) { var k = haversineKm({ lng: c[0], lat: c[1] }, { lng: s.c[0], lat: s.c[1] }); if (k < bd) { bd = k; best = s; } });
      return commonsPhotos(best && best.files);
    }) : null });
}
function loadTransitGeo() {
  if (!transitGeo) transitGeo = fetch('data/transit-geo.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function () { transitGeo = null; return []; });
  return transitGeo;
}
function legCoords(geo, g) {
  if (!geo[g.l.i]) return null;
  var pts = decodeLine(geo[g.l.i]), from = g.l.pos[g.k1], to = g.l.pos[g.k2], out = [], at = 0;
  for (var i = 1; i < pts.length; i++) {
    var d = haversineKm({ lng: pts[i - 1][0], lat: pts[i - 1][1] }, { lng: pts[i][0], lat: pts[i][1] }), end = at + d;
    if (end >= from && at <= to && d > 0) {
      var cut = function (m) { var u = Math.max(0, Math.min(1, (m - at) / d)); return [pts[i - 1][0] + u * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + u * (pts[i][1] - pts[i - 1][1])]; };
      if (!out.length) out.push(cut(from));
      out.push(cut(to));
    }
    at = end;
  }
  return out.length > 1 ? out : null;
}
var LEG_COLORS = { b: '#C8102E', m: '#1B7F5C', d: '#A16A1B' };
function stopDots(list, color) {
  return list.map(function (c, i) {
    var end = i === 0 || i === list.length - 1;
    return { type: 'Feature', properties: end ? { color: color, n: c[2] } : { color: color, mid: 1 }, geometry: { type: 'Point', coordinates: [c[0], c[1]] } };
  });
}
function railDots(r) {
  var l = railLine(r.line), out = [], st = r.from < r.to ? 1 : -1;
  if (l.loop) out = [l.stations[r.from], l.stations[r.to]];
  else for (var k = r.from; ; k += st) { out.push(l.stations[k]); if (k === r.to) break; }
  return stopDots(out.map(function (x) { var c = onLine(l, x.c); return [c[0], c[1], x.n]; }), l.color);
}
function busDots(g) {
  var out = []; for (var k = g.k1; k <= g.k2; k++) { var c = TRANSIT.stops[g.l.st[k]]; out.push([c[0], c[1], stopName(g.l.st[k])]); }
  return stopDots(out, LEG_COLORS[g.l.kind]);
}
function transitFeatures(a, b, way) {
  var seq = waySeq(way, a, b), walks = [];
  seq.forEach(function (x) { if (x.walk) walks.push(footFeature(x.walk[0], x.walk[1])); if (x.rail) {
    var rs = x.rail.steps.filter(function (y) { return y.ride; }), f0 = rs[0], f1 = rs[rs.length - 1];
    railWalks(x.rail).concat([[x.ein, nodePt(f0.line + ':' + f0.from), true], [nodePt(f1.line + ':' + f1.to), x.eout, true]])
      .forEach(function (w) { if (w[0] && w[1] && haversineKm(w[0], w[1]) >= 0.01) walks.push(walkFeature(w)); });
  } });
  return Promise.all([loadTransitGeo()].concat(walks)).then(function (r) {
    var out = [];
    seq.forEach(function (x) {
      if (x.bus) { var c = legCoords(r[0], x.bus); if (c) out.push(lineFeature(c, { color: LEG_COLORS[x.bus.l.kind] })); out = out.concat(busDots(x.bus)); }
      if (x.rail) x.rail.steps.forEach(function (s) { if (s.ride) out = out.concat([lineFeature(rideCoords(s), { color: railLine(s.line).color })], railDots(s)); });
    });
    return out.concat.apply(out, r.slice(1));
  });
}
function clock(m) { m = m % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
function transitNote(o, when) {
  var day = serviceDay(), late = false;
  var html = o.legs.map(function (g) {
    var x = lineTimes(g.l, day), txt = x ? t('wEvery', { m: Math.max(1, Math.round((x[2] - x[1]) / Math.max(1, x[0] - 1))), f: clock(x[1]), l: clock(x[2]) }) : t('wNoTimes');
    if (x && when) { var n = when.getHours() * 60 + when.getMinutes(); if (!((n >= x[1] - 10 && n <= x[2] + 10) || n + 1440 <= x[2] + 10)) late = true; }
    return '<span class="tleg"><span class="lbadge" style="background:' + LEG_COLORS[g.l.kind] + ';color:#fff">' + esc(g.l.no || '?') + '</span> ' +
      esc(t('wBoard', { s: stopName(g.l.st[g.k1]), e: stopName(g.l.st[g.k2]) })) + ' · ' + esc(txt) + '</span>';
  }).join('');
  return html + (o.legs.length > 1 ? esc(t('wChanges', { n: o.legs.length - 1 })) : esc(t('wDirect'))) + (late ? ' <b>' + esc(t('wLate')) + '</b>' : '');
}
// The visitor's own position has no district: within 3 km of an island's centre is on the islands (the mainland is 5 km away).
function onIsland(p) { return p.district ? p.district === 'Adalar' : ISLANDS.some(function (c) { return haversineKm(p, { lat: c[0], lng: c[1] }) < 3; }); }
// Princes' Islands: a place belongs to the nearest centre. No walking between islands, even close ones.
var ISLANDS = [[40.862, 29.123], [40.876, 29.095], [40.881, 29.065], [40.909, 29.051], [40.851, 29.15]];   // Büyükada, Heybeliada, Burgazada, Kınalıada, Sedef
function islandOf(p) {
  var best = 0, bd = Infinity;
  ISLANDS.forEach(function (c, i) { var d = haversineKm(p, { lat: c[0], lng: c[1] }); if (d < bd) { bd = d; best = i; } });
  return best;
}
// Asian side or European side: no walking across the Bosphorus (its bridges have no footpath).
// A place knows its district; any other point (the traveller) is checked against the middle of the strait.
var ASIA_DISTRICTS = /^(Kadıköy|Üsküdar|Beykoz|Ataşehir|Maltepe|Kartal|Pendik|Tuzla|Ümraniye|Çekmeköy|Sancaktepe|Sultanbeyli|Şile|Adalar)$/;
// shortcut: a rough line [lat, lng] down the middle of the strait, fine for its shores; south of 41.0 the Asian side is east of 29.0
var STRAIT = [[40.8, 29.0], [41.0, 29.0], [41.02, 28.997], [41.04, 29.018], [41.05, 29.038], [41.07, 29.05], [41.085, 29.06], [41.1, 29.063], [41.12, 29.075], [41.14, 29.085], [41.17, 29.075], [41.22, 29.13], [41.4, 29.13]];
function asiaSide(p) {
  if (p.district) return ASIA_DISTRICTS.test(p.district);
  for (var i = 1; i < STRAIT.length; i++) {
    var s = STRAIT[i - 1], e = STRAIT[i];
    if (p.lat <= e[0] || i === STRAIT.length - 1) return p.lng > s[1] + (e[1] - s[1]) * Math.max(0, Math.min(1, (p.lat - s[0]) / (e[0] - s[0])));
  }
}
// Cars cross the Bosphorus only here: the three bridges and the Eurasia Tunnel, [west end, east end] as [lat, lng].
var CROSSINGS = [[[41.051, 29.0286], [41.04, 29.0402]], [[41.0911, 29.0543], [41.0915, 29.0681]], [[41.2076, 29.1016], [41.1986, 29.122]], [[41.0025, 28.9693], [41.005, 29.0283]]];
function roadKm(a, b) {
  var asia = asiaSide(a), w = asia ? b : a, e = asia ? a : b, pt = function (c) { return { lat: c[0], lng: c[1] }; };
  var km = asia === asiaSide(b) ? haversineKm(a, b) : Math.min.apply(null, CROSSINGS.map(function (c) { return haversineKm(w, pt(c[0])) + haversineKm(pt(c[0]), pt(c[1])) + haversineKm(pt(c[1]), e); }));
  return km * DATA.fares.roadFactor;
}
// Every sensible way from a to b, with estimated time (and price where the app has the tariff).
function wayOptions(a, b) {
  var hav = haversineKm(a, b), f = knownStreet('foot', a, b), c = knownStreet('car', a, b);
  var wkm = f ? f.km : hav * 1.3, ckm = c ? c.km : roadKm(a, b);
  // The same leg is asked for many times while drawing a plan; on a phone each answer costs ~100 ms. Taxi prices follow the hour.
  var key = streetKey('', a, b) + serviceDay() + istNow().getHours() + wkm + ckm + walkPref() + !!TRANSIT + !!railIdx + !!FERRY + !!AIR;
  return wayMemo[key] || memoPut(wayMemo, key, wayOptionsNew(a, b, hav, f, wkm, ckm));
}
var wayMemo = {};
function wayOptionsNew(a, b, hav, f, wkm, ckm) {
  var out = [];
  var ia = onIsland(a), ib = onIsland(b), sea = ia !== ib || (ia && ib && islandOf(a) !== islandOf(b));
  if (!sea && wkm <= 6 && asiaSide(a) === asiaSide(b)) out.push({ mode: 'walk', km: wkm, min: f ? f.min : Math.max(3, Math.round(wkm / 4.5 * 60)) });
  var fw = ferryWay(a, b), guess = { mode: 'ferry', km: hav, min: Math.round(hav / 25 * 60) + 30 };   // guess: no line in the data
  if (sea) { out.push(fw || guess); return out; }
  if (ia) { if (!out.length) out.push(fw || guess); return out; }   // no taxis or cars on the islands
  var r = railWay(a, b);
  if (r) out.push({ mode: 'rail', km: hav * 1.2, min: r.total, rail: r });
  var mx = mixWay(a, b);
  if (mx && (!r || mx.min <= r.total + 20)) out.push(mx);
  var rw = routeWay(a, b);
  if (rw && rw.path) out.push({ mode: rw.mode, min: rw.min, path: rw.path, note: rw.note, km: rw.path.reduce(function (s, c, i, p) { return i ? s + haversineKm({ lng: p[i - 1][0], lat: p[i - 1][1] }, { lng: c[0], lat: c[1] }) : 0; }, 0) });
  else if (fw) out.push(fw);
  var tr = transitSearch(a, b);
  ['bus', 'mini'].forEach(function (m) { if (tr[m] && tr[m].min <= ckm / 18 * 60 * 3 + 45) out.push(tr[m]); });
  var tx0 = DATA.fares.taxi, fuel = DATA.fares.car, drive = Math.round((Math.min(ckm, 10) / 18 + Math.max(0, ckm - 10) / 42) * 60 + 8);   // long trips use fast roads
  var jam = rushJam(istNow()), lo = Math.max(tx0.min, tx0.start + ckm * tx0.perKm);
  // The taximeter charges time instead of distance below ~12 km/h (about half of the extra traffic time), plus a 5% longer road the driver may take.
  out.push({ mode: 'taxi', km: ckm, min: drive, minHi: Math.round(drive * (1 + jam)), price: lo, priceHi: Math.round((lo + drive * jam * 0.5 * tx0.perHourWait / 60 + ckm * 0.05 * tx0.perKm) / 10) * 10 });
  out.push({ mode: 'car', km: ckm, min: drive + 7, price: ckm * fuel.litersPer100km / 100 * fuel.fuelPriceExample });
  out.push({ mode: 'moto', km: ckm, min: Math.round((Math.min(ckm, 10) / 25 + Math.max(0, ckm - 10) / 45) * 60 + 5) });
  var ab = airWay(a, b);
  if (ab) out.splice(r ? 2 : 1, 0, ab);
  return out.filter(Boolean);
}
// How a ready route itself says a leg goes ("way" in data/istanbul.json): the ferry the route is about, or a boat tour the transport data does not know.
function routeWay(a, b) {
  for (var i = 0; a.id && b.id && i < DATA.routes.length; i++) for (var s = DATA.routes[i].stops, k = 1; k < s.length - 1; k++)
    if (s[k].way && s[k - 1].place === a.id && s[k + 1].place === b.id) return { mode: s[k].way.mode, min: s[k].way.min, path: s[k].way.path, note: s[k].leg };
  return null;
}
function legKey(a, b) { return (a.id || 'me') + '>' + (b.id || 'me'); }
// Can this way be used right now? Not when a line is closed, or when the wait makes the trip over an hour longer than it should take.
function runsNow(o, a, b) {
  var at = minOf(istNow()), pl = wayPlan(o, a, b, at);
  if (pl) return pl.end <= at + o.min + 60 && !pl.rides.some(function (z) { return z.late; });
  if (!o.fer) return true;
  var h = ferryHours(o); return at >= h[0] - 60 && at <= h[1] || at + 1440 <= h[1];
}
// What the traveller picked for this leg, or a sensible default: a short walk, else rail when it is not much slower.
function chosenWay(a, b) {
  var opts = wayOptions(a, b), pick = plan.modes[legKey(a, b)];
  var by = function (m) { return opts.filter(function (o) { return o.mode === m; })[0]; };
  if (pick && by(pick)) return by(pick);
  var open = goingNow ? opts.filter(function (o) { return runsNow(o, a, b); }) : opts;
  if (open.length) opts = open;
  if (isHotel(b)) return comfortWay(opts);
  var rw = routeWay(a, b);
  if (rw && by(rw.mode)) return by(rw.mode);
  var walk = by('walk'), rail = by('rail'), taxi = by('taxi'), bus = by('bus');
  if (walk && walk.km <= 2) return walk;
  var mx = by('mix');
  if (mx && (!rail || mx.min < rail.min + (walkPref() === 'easy' ? 10 : 0))) rail = mx;
  if (bus && (!rail || bus.min < rail.min)) rail = bus;
  var fe = by('ferry');
  if (fe && fe.fer && (!rail || fe.min < rail.min)) rail = fe;
  var bus2 = by('air');
  if (bus2 && (!rail || bus2.min + 10 < rail.min)) rail = bus2;
  if (rail && (!taxi || rail.min <= taxi.min * 1.8 + 10 || bus2)) return rail;
  return taxi || walk || opts[0];
}
// ---------- My hotel: kept only on this phone; the way back to it puts comfort first ----------
function hotelId() { var h = prefs.hotel; return h && h.lat ? (h.id && place(h.id) ? h.id : extraPlace(h, true)) : null; }
function isHotel(b) { var h = prefs.hotel; return !!(h && b && Math.abs(b.lat - h.lat) < 1e-4 && Math.abs(b.lng - h.lng) < 1e-4); }
// Few changes, little walking, and at night (22–06 İstanbul time) a taxi rather than a long walk on dark streets.
function comfortWay(opts) {
  var by = function (m) { return opts.filter(function (o) { return o.mode === m; })[0]; };
  var hr = istNow().getHours(), night = hr >= 22 || hr < 6, walk = by('walk'), taxi = by('taxi');
  if (walk && walk.km <= (night ? 0.6 : 1.2)) return walk;
  var pt = opts.filter(function (o) { return /^(rail|mix|bus|mini|ferry|air)$/.test(o.mode); }).map(function (o) {
    var changes = Math.max(0, rideCount(o) - 1);
    return { o: o, score: o.min + 10 * changes + (o.mode === 'bus' || o.mode === 'mini' ? 5 : 0) };   // a bus stands in traffic
  }).sort(function (x, y) { return x.score - y.score; })[0];
  if (pt && (!taxi || pt.score <= (night ? taxi.min * 1.2 + 5 : taxi.min * 2.5 + 10))) return pt.o;
  return taxi || (pt && pt.o) || walk || opts[0];
}
function goHotel() {
  var id = hotelId();
  if (!id) { toast(t('hotelNone')); location.hash = '#ayarlar'; return; }
  if (window.RotaCat && RotaCat.ask(null)) RotaCat._.go(id);
  else { location.hash = '#harita'; guideTo(id).catch(function () { toast(t('locateFail')); }); }
}
function hotels() { return DATA.places.filter(function (p) { return p.cat === 'otel'; }).sort(function (x, y) { return tx(x.name).localeCompare(tx(y.name)); }); }
function hotelSelect(id, name) {   // name: the select's accessible name when there is no visible label
  var h = prefs.hotel;
  return (name ? '' : '<label class="label" for="' + id + '">' + esc(t('hotelPick')) + '</label>') + '<select id="' + id + '"' + (name ? ' aria-label="' + esc(name) + '"' : '') + '><option value="">—</option>' +
    hotels().map(function (p) { return '<option value="' + esc(p.id) + '"' + (h && h.id === p.id ? ' selected' : '') + '>' + esc(tx(p.name)) + '</option>'; }).join('') + '</select>';
}
function renderHotel() {
  var el = $('hotel-set'); if (!el || !DATA) return;
  var h = prefs.hotel, list = hotels();
  el.innerHTML = '<h3>' + esc(t('hotelH')) + '</h3><p class="where">' + esc(h ? t('hotelIs', { p: h.name }) : t('hotelNone')) + '</p>' +
    '<div class="row"><button type="button" class="btn ghost small" data-hotel="here">' + esc(t('hotelHere')) + '</button>' +
    (h ? '<button type="button" class="btn small" data-hotel="go">' + esc(t('hotelGo')) + '</button><button type="button" class="btn ghost small" data-hotel="del">' + esc(t('hotelDel')) + '</button>' : '') + '</div>' +
    hotelSelect('hotel-pick') +
    '<p class="where">' + esc(t('hotelNote')) + '</p>' +
    (h ? '<p class="label">' + esc(t('hotelAir')) + '</p><p class="where">' + esc(t('hotelAirQ')) + '</p><div class="row">' +
      ['ist-havalimani', 'saw-havalimani'].map(function (id) { return '<button type="button" class="btn ghost small" data-hotel="air" data-air="' + id + '">' + esc(tx(place(id).name)) + '</button>'; }).join('') + '</div><div id="hotel-air"></div>' : '');
}
// Shown before arrival too: the traveller is not at the airport yet, so the way starts there, not from where they are.
function airToHotel(id) {
  var a = place(id), b = place(hotelId()), box = $('hotel-air'); if (!a || !b || !box) return;
  var best = comfortWay(wayOptions(a, b));
  box.innerHTML = '<p class="ok">' + esc(t('hotelBest', { w: t(WAY_NAMES[best.mode]) + ' · ' + waySum(best) })) + '</p>' + waysHtml(a, b, best.mode);
}
function setHotel(h) { if (h) prefs.hotel = h; else delete prefs.hotel; savePrefs(); renderHotel(); renderTrip(); if (h) toast(t('hotelSaved')); }
function onHotelClick(e) {
  var b = e.target.closest('[data-hotel]'); if (!b) return;
  var a = b.getAttribute('data-hotel');
  if (a === 'here') withPos(function () { setHotel({ name: t('hotelMine'), lat: myPos.lat, lng: myPos.lng }); });
  else if (a === 'go') goHotel();
  else if (a === 'del') setHotel(null);
  else if (a === 'air') airToHotel(b.getAttribute('data-air'));
}
function onHotelChange(e) { var p = /^(hotel-pick|onb-hotel)$/.test(e.target.id) && place(e.target.value); if (p) setHotel({ id: p.id, name: tx(p.name), lat: p.lat, lng: p.lng }); }
// The traveller's one answer to "how will you get around?" put on every leg still ahead (from them, if they are in town).
// kind: walk | pt (fastest public transport, a short walk stays a walk) | taxi | car | moto | auto (the app picks each leg).
function planBy(kind) {
  var ahead = plan.stops.filter(function (id) { return !isVisited(id); }).map(place).filter(Boolean);
  var pts = (myPos && ahead[0] && haversineKm(myPos, ahead[0]) < 80 ? [myPos] : []).concat(ahead);
  for (var i = 1; i < pts.length; i++) {
    var opts = wayOptions(pts[i - 1], pts[i]), key = legKey(pts[i - 1], pts[i]), pick;
    if (kind === 'pt') pick = opts[0].mode === 'walk' && opts[0].km <= 1 ? opts[0] : opts.filter(function (o) { return /^(rail|mix|bus|mini|ferry|air)$/.test(o.mode); }).sort(function (x, y) { return x.min - y.min; })[0];
    else pick = opts.filter(function (o) { return o.mode === kind; })[0];
    if (pick) plan.modes[key] = pick.mode; else delete plan.modes[key];
  }
  planChanged();
  return pts.length > 1 ? chosenWay(pts[0], pts[1]).mode : undefined;
}
var WAY_NAMES = { walk: 'wWalk', rail: 'wRail', mix: 'wMix', bus: 'wBusM', mini: 'wMini', taxi: 'wTaxi', car: 'wCar', moto: 'wMoto', ferry: 'wFerry', air: 'wAir' };
// Only the place (public) goes to the taxi app; the pickup is "my location", filled in by the app itself.
var BITAKSI = 'https://www.bitaksi.com/';
// /looking opens Uber's phone app, or its web page with the destination filled in. The older /ul/ link lost the destination there.
function uberUrl(p) {
  return 'https://m.uber.com/looking?pickup=my_location' + (p ? '&drop%5B0%5D=' + encodeURIComponent(JSON.stringify({ latitude: p.lat, longitude: p.lng, addressLine1: tx(p.name) })) : '');
}
function taxiApps(p) {
  var f = DATA.fares.taxi;
  return '<div class="row"><a class="btn small" href="' + esc(uberUrl(p)) + '" target="_blank" rel="noopener">🚕 Uber</a><a class="btn ghost small" href="' + BITAKSI + '" target="_blank" rel="noopener">🚕 BiTaksi</a></div>' +
    '<p class="where">' + esc(t('taxiNote', { s: num(f.start, 2), k: num(f.perKm, 2), w: num(f.perHourWait, 0) })) + '</p>';
}
// How much slower than usual the roads are at this time (0 = empty, 0.8 = rush hour), from İstanbul's known rhythm:
// weekday mornings 7-10 and evenings 16:30-20 (Friday evening the worst), weekend afternoons, quiet nights.
// shortcut: a fixed weekly pattern, not live traffic (no accidents or match days); upgrade with a live traffic API.
function rushJam(d) {
  var h = d.getHours() + d.getMinutes() / 60, w = d.getDay(), we = w === 0 || w === 6;
  if (h < 6 || h >= 23) return 0.05;
  if (we) return h >= 12 && h < 21 ? 0.35 : 0.15;
  if (h >= 7 && h < 10) return 0.6;
  if (h >= 16.5 && h < 20) return w === 5 ? 0.8 : 0.65;
  return 0.3;
}
function taxiPrice(o) { return o.priceHi > o.price ? money(o.price) + ' – ' + money(o.priceHi) : money(o.price); }
function waySum(o) { return t('wSum', { m: o.minHi > o.min ? o.min + '–' + o.minHi : o.min, km: num(o.km, 1) }) + (o.mode === 'taxi' ? ' · ≈ ' + taxiPrice(o) : o.mode === 'air' && o.price ? ' · ' + money(o.price) : ''); }
function wayNote(o, when) {
  if (o.legs) return transitNote(o, when);
  if (o.mode === 'car') return esc(t('wFuel', { p: money(o.price) }));
  if (o.mode === 'moto') return esc(t('wMotoNote'));
  if (o.mode === 'ferry' && o.fer) { var fp = ferryParts(o); return esc(t('fRide', { s: fp.s.name.tr, e: fp.e.name.tr, l: fp.l[0] })) + '<br>' + esc(t('fTimes', { f: clock(ferryHours(o)[0]), l: clock(ferryHours(o)[1]) })); }
  if (o.mode === 'ferry') return esc(o.note ? tx(o.note) : t('wFerryNote'));
  if (o.mode === 'air') return esc(o.line.op + ' ' + o.line.code + ' · ' + (o.toAir ? o.stop[0] : t('aiPlat', { n: o.line.peron || '' }))) + '<br>' + esc(t('aiNext', { t: airNext(o, when).join(', ') }));
  if (o.mode !== 'rail') return '';
  var rides = o.rail.steps.filter(function (x) { return x.ride; });
  return rides.map(function (x) { return lineBadge(railLine(x.line)); }).join(' <span class="flip">→</span> ') + ' ' + esc(rides.length > 1 ? t('wChanges', { n: rides.length - 1 }) : t('wDirect'));
}
// The list of ways, as buttons. attr names the data attribute the caller listens to.
function waysHtml(a, b, current, when) {
  var start = minOf(when || istNow());
  var html = wayOptions(a, b).map(function (o) {
    var card = wayCard(o, a, b, start, o.mode === current);
    if (card) return card;
    var note = wayNote(o, when);
    return '<button type="button" class="wayb" data-way="' + o.mode + '" data-leg="' + esc(legKey(a, b)) + '" aria-pressed="' + (o.mode === current ? 'true' : 'false') + '"><b>' + esc(t(WAY_NAMES[o.mode])) + '</b><span>' + esc(waySum(o)) + '</span>' + (note ? '<small>' + note + '</small>' : '') + '</button>';
  }).join('');
  if (!onIsland(a) || !onIsland(b)) html += '<a class="wayb" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&travelmode=transit&destination=' + b.lat + ',' + b.lng + (isMine(a) ? '' : '&origin=' + a.lat + ',' + a.lng) + '"><b>' + esc(t('wBus')) + '</b><small>' + esc(t('wBusNote')) + '</small></a>';
  if (TRANSIT) html += '<p class="where">' + esc(t('wData', { b: fmtDate(TRANSIT.busDate), m: fmtDate(TRANSIT.miniDate) })) + ' <a target="_blank" rel="noopener" href="https://data.ibb.gov.tr/license">' + esc(t('wLicence')) + '</a></p>';
  return '<div class="ways">' + html + '</div>';
}
function minOf(d) { return d.getHours() * 60 + d.getMinutes(); }
// Next departures at the boarding stop. The data has a day's count, first and last departure at the first stop:
// even spacing between them is our guess. at: minutes since midnight (past 1440 after midnight).
function busTimes(g, at, day) {
  var x = lineTimes(g.l, day); if (!x || x[0] < 2) return null;
  var h = (x[2] - x[1]) / (x[0] - 1), off = rideMin(g.l, g.l.pos[g.k1]), out = [];
  for (var base = -1440; base <= 1440 && out.length < 3; base += 1440)   // yesterday's last buses after midnight, today, else tomorrow's first buses
    for (var i = Math.max(0, Math.ceil((at - off - x[1] - base) / h)); i < x[0] && out.length < 3; i++) out.push(Math.round(x[1] + base + i * h + off));
  return out;
}
// A rail, bus or mixed trip as timed parts: walks, and rides with departure and arrival (minutes since midnight).
function wayPlan(way, a, b, start) {
  if (!way.rail && !way.legs) return null;
  var day = serviceDay(), at = start, segs = [], railFirst = true, lastRide = null;
  waySeq(way, a, b).forEach(function (x) {
    if (x.walk) {
      var km = haversineKm(x.walk[0], x.walk[1]), m = Math.max(1, Math.round(footMin(km)));
      segs.push({ walk: true, min: m, m: Math.max(10, Math.round(km * 130) * 10) });
      at += m;
      return;
    }
    if (x.bus) {
      var g = x.bus, times = busTimes(g, at, day), dep = times ? times[0] : Math.round(at + lineWait(g.l, day)), ride = Math.max(1, Math.round(rideMin(g.l, g.km)));
      segs.push({ ride: true, bus: g, dep: dep, arr: dep + ride, min: ride, next: times ? times.slice(1) : [], late: times ? dep > at + 90 : g.l.kind === 'b' || at % 1440 < 360,   // no timetable in the data: only the night is doubtful
       
        from: stopName(g.l.st[g.k1]), to: stopName(g.l.st[g.k2]), fc: TRANSIT.stops[g.l.st[g.k1]].slice(0, 2), tc: TRANSIT.stops[g.l.st[g.k2]].slice(0, 2) });
      at = dep + ride;
      return;
    }
    x.rail.steps.forEach(function (r) {
      if (r.walk) { segs.push({ walk: true, change: railLine(r.to.split(':')[0]), min: Math.max(1, Math.round(r.min || 0)), m: Math.max(10, Math.round(r.m / 10) * 10) }); at += r.min || 0; return; }
      var l = railLine(r.line), d0 = Math.round(at + (railFirst ? accessMin(r.line, r.from) : 0)), ride = Math.max(1, Math.round(r.min || 0));
      railFirst = false; lastRide = r;
      segs.push({ ride: true, rail: r, dep: d0, arr: d0 + ride, min: ride, late: lineRunsAt(l, d0) === false,
        from: l.stations[r.from].n, to: l.stations[r.to].n, fc: l.stations[r.from].c, tc: l.stations[r.to].c });
      at = d0 + ride;
    });
    if (lastRide) at += accessMin(lastRide.line, lastRide.to);
  });
  return { segs: segs, start: start, end: Math.round(at), rides: segs.filter(function (z) { return z.ride; }) };
}
function durHtml(m) {
  m = Math.round(m);
  return m < 60 ? '<b>' + esc(t('dMin', { m: m })) + '</b>' : '<b>' + esc(t('dH', { h: Math.floor(m / 60) })) + '</b><b>' + esc(t('dMin', { m: m % 60 })) + '</b>';
}
var VEH = { Metro: ['🚇', 'vMetro'], Tramvay: ['🚊', 'vTram'], 'Füniküler': ['🚞', 'vFuni'], Teleferik: ['🚡', 'vCable'] };
function vehicle(z) {
  if (z.rail) { var ty = railLine(z.rail.line).type; return VEH[ty && ty.tr] || ['🚆', 'vTrain']; }
  var l = z.bus.l;
  return l.kind === 'b' ? (/^34([A-Z]|$)/.test(l.no) ? ['🚍', 'vMetrobus'] : ['🚌', 'vBus']) : l.kind === 'm' ? ['🚐', 'vMini'] : ['🚐', 'vDolmus'];
}
function vehChip(z) { var v = vehicle(z); return '<span class="veh" role="img" title="' + esc(t(v[1])) + '" aria-label="' + esc(t(v[1])) + '">' + v[0] + '</span>' + segBadge(z); }
function segBadge(z) {
  if (z.rail) return lineBadge(railLine(z.rail.line));
  return '<span class="lbadge" style="background:' + LEG_COLORS[z.bus.l.kind] + ';color:#fff">' + esc(z.bus.l.no || '?') + '</span>';
}
// İstanbulkart: the full fare for the first ride; changes are cheaper, their exact price depends on the lines.
function fareTxt(pl) {
  var n = pl.rides.length, f = DATA.fares.transit;
  return money(f.fullFare) + (n > 1 ? ' + ' + t('wXfer', { n: n - 1 }) : '');
}
function wayChips(pl) {
  return pl.segs.map(function (z) {
    if (z.ride) return vehChip(z);
    return z.change ? '' : '<span class="wk" role="img" aria-label="' + esc(t('railWalkSeg', { min: z.min, m: z.m })) + '" title="' + esc(t('railWalkSeg', { min: z.min, m: z.m })) + '">🚶<sub>' + z.min + '</sub></span>';
  }).filter(Boolean).join('<span class="rsep" aria-hidden="true">›</span>');
}
// One trip as a card: length, clock times, fare, the lines in order and when the first one leaves.
function wayCard(o, a, b, start, pressed) {
  var pl = wayPlan(o, a, b, start); if (!pl || !pl.rides.length) return '';
  var f = pl.rides[0], late = pl.rides.some(function (z) { return z.late; });
  var sub = t('wcFrom', { t: clock(f.dep), s: f.from }) + (f.next && f.next.length ? ' · ' + t('wcNext', { t: f.next.map(clock).join(', ') }) : '');
  return '<button type="button" class="wcard" data-way="' + o.mode + '" data-leg="' + esc(legKey(a, b)) + '" aria-pressed="' + pressed + '">' +
    '<span class="wc-dur">' + durHtml(pl.end - start) + '</span><span class="wc-main"><span class="wc-top"><span>' + clock(start) + ' – ' + clock(pl.end) + '</span><span class="wc-fare">' + esc(fareTxt(pl)) + '</span></span>' +
    '<span class="wc-chips">' + wayChips(pl) + '</span><small>' + esc(sub) + '</small>' + (late ? '<small class="warn-line">' + esc(t('wLate')) + '</small>' : '') + '</span></button>';
}
// The chosen trip, stop by stop: stations as dots with times, rides as a bar in the line's colour, walks dotted.
// One stop of a journey. With a position it is a button: a tap shows it on the map (the click listener is in init).
function tlNode(name, c, color, tag, time) {
  var text = '<b>' + esc(name) + '</b>' + (tag ? ' <small>' + esc(tag) + '</small>' : '');
  return '<li class="tl-node"' + (c ? ' data-ll="' + c[0] + ',' + c[1] + '"' : '') + ' style="--c:' + esc(color || 'var(--muted)') + '"><span class="tl-dot"></span>' +
    (c ? '<button type="button" class="stepgo">' + text + '</button>' : '<span>' + text + '</span>') + '<time>' + time + '</time></li>';
}
function wayPlanHtml(o, a, b, start, fromName, toName) {
  var pl = wayPlan(o, a, b, start); if (!pl) return '';
  var walkIcon = '<span class="rwalk" aria-hidden="true">🚶</span>';
  var node = function (name, c, color, tag, tm) { return tlNode(name, c, color, tag, clock(tm)); };
  var seg = function (cls, color, inner) { return '<li class="tl-seg ' + cls + '" style="--c:' + esc(color || 'var(--muted)') + '"><span class="tl-bar"></span><div>' + inner + '</div></li>'; };
  var html = '<div class="wcard open"><span class="wc-dur">' + durHtml(pl.end - start) + '</span><span class="wc-main"><span class="wc-top"><span>' + clock(start) + ' – ' + clock(pl.end) + '</span><span class="wc-fare">' + esc(fareTxt(pl)) + '</span></span>' +
    '<span class="wc-chips">' + wayChips(pl) + '</span></span></div><ol class="tl">' + node(fromName, [a.lng, a.lat], '', '', start);
  var at = start;
  pl.segs.forEach(function (z) {
    if (z.walk) {
      html += seg('walk', '', '<span>' + (z.change ? '↔ ' + esc(t('railChangeSeg', { line: lineLabel(z.change), min: z.min, m: z.m })) : walkIcon + ' ' + esc(t('railWalkSeg', { min: z.min, m: z.m }))) + '</span>');
      at += z.min;
      return;
    }
    var color, head, sign, between = [], hours = '';
    if (z.rail) {
      var r = z.rail, l = railLine(r.line), dir = rideDirection(l, r.from, r.to), alts = rideAlternatives(r);
      color = l.color;
      head = '<b>' + vehicle(z)[0] + ' ' + esc(t(vehicle(z)[1])) + '</b> ' + lineBadge(l) + alts.map(function (x) { return ' ' + lineBadge(x.line); }).join('') + ' <span>' + esc(tx(l.name)) + '</span>';
      sign = dir ? '<div class="sign"><small>' + esc(t('railSignLabel')) + '</small><b><span class="flip">→</span> ' + esc(dir) + '</b>' +
        alts.filter(function (x) { return x.dir && x.dir !== dir; }).map(function (x) { return '<b class="alt">' + esc(t('railOr')) + ' <span class="flip">→</span> ' + esc(x.dir) + '</b>'; }).join('') + '</div>' : '<div class="sign"><b>' + esc(t('railLoop')) + '</b></div>';
      for (var N = l.stations.length, up = l.loop || r.from < r.to ? 1 : N - 1, k = (r.from + up) % N; k !== r.to; k = (k + up) % N) between.push(l.stations[k].n);
      hours = l.id === 'M11' ? t('aiM11') : l.hours ? t('railHours', { f: l.hours.first, l: l.hours.last }) : '';
    } else {
      var g = z.bus;
      color = LEG_COLORS[g.l.kind];
      head = '<b>' + vehicle(z)[0] + ' ' + esc(t(vehicle(z)[1])) + '</b> ' + segBadge(z) + ' <span>' + esc(g.l.name || '') + '</span>';
      sign = '<div class="sign"><small>' + esc(t('wcBusSign')) + '</small><b><span class="flip">→</span> ' + esc(stopName(g.l.st[g.l.st.length - 1])) + '</b></div>';
      for (var j = g.k1 + 1; j < g.k2; j++) between.push(stopName(g.l.st[j]));
      hours = z.next.length ? t('wcNext', { t: z.next.map(clock).join(', ') }) : lineTimes(g.l, serviceDay()) ? '' : t('wNoTimes');
    }
    var stops = t('railStopsN', { n: between.length + 1, min: z.min });
    html += node(z.from, z.fc, color, t('railBoard'), z.dep) + seg('ride', color, '<div class="rhead">' + head + '</div>' + sign +
      (between.length ? '<details><summary>' + esc(stops) + '</summary><p class="where">' + esc(between.join(' · ')) + '</p></details>' : '<p class="where">' + esc(stops) + '</p>') +
      (hours ? '<p class="where">' + esc(hours) + '</p>' : '') + (z.late ? '<p class="warn-line">' + esc(t('wLate')) + '</p>' : '')) + node(z.to, z.tc, color, t('railOff'), z.arr);
  });
  return html + node(toName, [b.lng, b.lat], '', '', pl.end) + '</ol><p class="where">' + esc(t('railTip')) + '</p>';
}
var drawnStops = [];   // place ids of the numbered stops now on the map
function drawRoute(r, still) {      // still: drawn again under way, the map stays where the walker is
  if (!still) countUse('route');
  // The map is created once at start-up (so it can use the saved offline copy); until then, remember the request.
  if (!map || !overlaysReady) { pendingRoute = r; return; }
  drawnStops = r.stops.filter(function (s) { return s.place && place(s.place); }).map(function (s) { return s.place; });
  if (!drawnStops.length) { clearRoute(); return; }
  var pts = drawnStops.map(function (id) { var p = place(id); return [p.lng, p.lat]; });
  var feats = pts.map(function (c, i) { return { type: 'Feature', properties: { n: i + 1 }, geometry: { type: 'Point', coordinates: c } }; });
  map.getSource('route').setData({ type: 'FeatureCollection', features: feats });
  // Lines follow real streets or tracks, so they arrive one by one; a leg without a known street line stays undrawn.
  // A visitor cannot jump to the first stop: when we know where they are (and it is in the city), the route starts there.
  var me = myPos && haversineKm(myPos, place(drawnStops[0])) < 80 ? myPos : null;
  if (me) pts.unshift([me.lng, me.lat]);
  var turn = ++routeTurn, chain = (me ? [me] : []).concat(drawnStops.map(place)), lines = [], missing = 0, waiting = chain.length - 1;
  if (!still) cat('route', chain.map(function (p) { return { lat: p.lat, lng: p.lng }; }));
  chain.slice(1).forEach(function (b, i) {
    var a = chain[i];
    wayFeatures(a, b, chosenWay(a, b)).then(function (fs) {
      if (turn !== routeTurn || !map || !overlaysReady) return;
      if (!fs.length) missing++;
      lines = lines.concat(fs.filter(function (f) { return f.geometry.type === 'LineString'; }));   // stop dots belong to the single-trip view
      map.getSource('route').setData({ type: 'FeatureCollection', features: lines.concat(feats) });
      if (--waiting === 0 && missing && !streetNoted) { streetNoted = true; toast(t('streetOff')); }
    });
  });
  var b = new maplibregl.LngLatBounds(pts[0], pts[0]);
  pts.forEach(function (c) { b.extend(c); });
  if (!still) fitMap(b, { padding: mapPadding(), maxZoom: 16 });
}
// The way the phone points, as a 45° beam from the location dot (like the big map apps).
function coneImage() {
  var n = 160, c = document.createElement('canvas'); c.width = c.height = n;
  var x = c.getContext('2d'), g = x.createRadialGradient(n / 2, n, 0, n / 2, n, n);
  g.addColorStop(0, 'rgba(229,72,77,0.55)'); g.addColorStop(1, 'rgba(229,72,77,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(n / 2, n); x.arc(n / 2, n, n, -Math.PI / 2 - Math.PI / 8, -Math.PI / 2 + Math.PI / 8); x.closePath(); x.fill();
  return x.getImageData(0, 0, n, n);
}
var myHeading = null, compassOn = false, headingAt = 0;
// Call from a tap: iPhones ask for permission and only allow the question inside one.
function startCompass() {
  if (compassOn || !window.DeviceOrientationEvent) return;
  var go = function () {
    compassOn = true;
    var on = function (e) {
      var h = typeof e.webkitCompassHeading === 'number' ? e.webkitCompassHeading : e.absolute && e.alpha !== null ? 360 - e.alpha : null;
      if (h === null) return;
      h = (h + ((screen.orientation && screen.orientation.angle) || 0) + 360) % 360;
      if (myHeading !== null && Math.abs(((h - myHeading + 540) % 360) - 180) < 3) return;
      myHeading = h;
      if (Date.now() - headingAt > 100) { headingAt = Date.now(); setMe(true); }
    };
    window.addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', on);
  };
  if (typeof DeviceOrientationEvent.requestPermission === 'function') DeviceOrientationEvent.requestPermission().then(function (r) { if (r === 'granted') go(); }).catch(function () {});
  else go();
}
function setMe(turnOnly) {
  if (!map || !overlaysReady || !myPos) return;
  map.getSource('me').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: myHeading === null ? {} : { h: myHeading }, geometry: { type: 'Point', coordinates: [myPos.lng, myPos.lat] } }] });
  if (!trip.on && !turnOnly) cat('here', { lat: myPos.lat, lng: myPos.lng, acc: myPos.acc || 50 });   // on a trip, 'pos' does it
}
function locate() {
  if (!navigator.geolocation) { alertSheet(t('locateFail')); return; }
  navigator.geolocation.getCurrentPosition(function (pos) {
    myPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (map) { setMe(); map.flyTo({ center: [myPos.lng, myPos.lat], zoom: 15, padding: mapPadding() }); }
    renderTransportOptions();
  }, function () { alertSheet(t('locateFail')); }, { enableHighAccuracy: true, timeout: 10000 });
}
function alertSheet(msg) {
  $('view-yer').innerHTML = '<button type="button" class="back" id="place-back">' + esc(t('back')) + '</button><p class="error">' + esc(msg) + '</p>';
  showView('yer');
  $('place-back').addEventListener('click', function () { showView(currentTab); });
}

// ---------- Offline map download ----------
// ---------- Offline map licence: {code, exp, at} in localStorage, checked with the server at most once a day ----------
// shortcut: offline, the end date is compared with the phone's clock, so a clock set back keeps the map; the next
// check online corrects it. Fine while codes are handed out by hand; a paid plan may want a signed token.
var licMem = null;   // the code while the phone's storage is blocked
function licGet() { if (licMem) return licMem; try { var l = JSON.parse(localStorage.getItem('rota-lic') || 'null'); return l && typeof l.code === 'string' && isFinite(l.exp) ? l : null; } catch (e) { return null; } }
function licSet(l) { licMem = null; try { if (l) localStorage.setItem('rota-lic', JSON.stringify(l)); else localStorage.removeItem('rota-lic'); } catch (e) { licMem = l; } }
// The server refused the code (402): it ended or was taken back. One refusal can be a mistake, so the code itself is asked about first.
function licLost() { var l = licGet(); (l ? licAsk(l.code).catch(function () {}) : Promise.resolve()).then(function () { return licEnforce(l); }); }
// Subscriptions have not started yet: everything is open. Set true together with PAYWALL = "on" in server/wrangler.toml.
var PAYWALL = false;
function licOk() { if (!PAYWALL) return true; var l = licGet(); return !!l && l.exp > Date.now(); }
// Asks the server; resolves true/false, rejects when it cannot be reached (then nothing changes).
function licAsk(code, take) {
  return serverPost('/license', { code: code, take: !!take }).then(function (r) { return r.json(); }).then(function (d) {
    if (d.ok) licSet({ code: code, exp: d.exp, at: Date.now() }); else if (licGet() && licGet().code === code) licSet(null);
    if (d.moved) toast(t('licMoved'));
    return !!d.ok;
  }, function (e) { if (e.status === 400) { licSet(null); return false; } throw e; });   // other errors: no answer, keep what we have
}
// The saved map goes when a code this phone had is over and the map can be loaded again (online). Otherwise the lock screen is enough.
// had: the code the server just refused; licAsk has already dropped it from the phone.
function licEnforce(had) {
  var l = licGet() || had;
  // A "checked" date in the future (set by hand in the browser) counts as never checked.
  var check = l && navigator.onLine && (Date.now() - (l.at || 0) > 864e5 || l.at > Date.now() + 6e4) ? licAsk(l.code).catch(function () {}) : Promise.resolve();
  return check.then(function () {
    if (!mapFile || licOk() || !l || !navigator.onLine) { renderMapStatus(); return; }
    return caches.open(MAP_CACHE).then(function (c) { return c.delete(absUrl(MAP_URL)); }).then(function () { mapFile = null; renderMapStatus(); resetMap(); toast(t('licEnded')); });
  });
}
// The lock screen: shown without a valid code, except on the emergency page (#yardim), which is always free.
// The top bar (language, help) and the cat (petting, emergency words) stay above it (CSS body.locked).
function renderPaywall() {
  var ok = licOk(), box = $('paywall');
  if (document.body.classList.contains('locked') === ok) { document.body.classList.toggle('locked', !ok); if (window.RotaCat && RotaCat.place) RotaCat.place(); }
  box.hidden = ok || location.hash === '#yardim';
  if (box.hidden || box.getAttribute('data-lang') === lang) return;
  box.setAttribute('data-lang', lang);
  box.innerHTML = '<div class="pw"><h2>' + esc(t('pwTitle')) + '</h2><p>' + esc(t('pwText')) + '</p><p><b>' + esc(t('pwPlans')) + '</b></p><p class="where">' + esc(t('pwBuy')) + '</p>' +
    '<div class="row"><input id="pw-code" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="' + esc(t('licPh')) + '" placeholder="' + esc(t('licPh')) + '"><button type="button" class="btn" id="pw-use">' + esc(t('licUse')) + '</button></div>' +
    '<p><a class="btn ghost" href="#yardim">' + esc(t('pwSos')) + '</a></p></div>';
  $('pw-use').addEventListener('click', function () { useLicence('pw-code', 'pw-use'); });
}
// First open: a short tour before the map (internet, hotel, İstanbulkart, plan); the cat says each step. Shown once.
// help: [section id, item index] in DATA.help, so the texts stay the checked ones from the help tab.
var ONB = [
  { h: 'onbH1', c: 'onbC1', intro: true },
  { h: 'onbH2', c: 'onbC2', help: [['gelmeden', 0], ['gelmeden', 1], ['gelmeden', 2], ['gelmeden', 3], ['gelmeden', 4], ['internet', 0]] },
  { h: 'onbH3', c: 'onbC3', hotel: true, help: [['gelmeden', 9]] },
  { h: 'onbH4', c: 'onbC4', help: [['ulasim', 0], ['ulasim', 1], ['gelmeden', 8], ['gelmeden', 6]] },
  { h: 'onbH5', c: 'onbC5', plan: true, help: [['gelmeden', 10], ['gelmeden', 5]] }
];
var onbStep = -1;
// The tour covers the whole screen: building the map behind it only slows the tour on a phone, so the map waits for its end.
var mapAfterTour = false;
function mapWhenSeen() { if (onbStep >= 0) mapAfterTour = true; else ensureMap(); }
function onbFlag(v) { try { if (v) localStorage.setItem('rota-onb', v); return localStorage.getItem('rota-onb'); } catch (e) { return '1'; } }
function helpAt(a) { var s = DATA.help && DATA.help.sections.filter(function (x) { return x.id === a[0]; })[0]; return s && s.items[a[1]]; }
function catTalk(k) { if (window.RotaCat && RotaCat.talk) RotaCat.talk(t(k)); }
function behindOnb(v) { $('sheet').inert = $('map').inert = document.querySelector('.topbar').inert = v; }   // the page under the tour cannot be reached
function onbOpen() { onbFlag('0'); onbStep = 0; behindOnb(true); document.body.classList.add('onb'); if (window.RotaCat && RotaCat.place) RotaCat.place(); renderOnb(); }
function onbEnd() {
  onbFlag('1'); onbStep = -1; behindOnb(false); document.body.classList.remove('onb');
  $('onb').hidden = true; $('onb').innerHTML = '';
  if (window.RotaCat && RotaCat.place) RotaCat.place();
  catTalk('onbC6');
  if (mapAfterTour) { mapAfterTour = false; ensureMap(); }
}
// The tour's view is a picture made with Blender (tools/pictures): the Bosphorus, and its ferry, which goes on by one stop at each step.
// Until both are here the drawing of SKETCH stands in for them, but not at once: it would only flash up for a moment on most phones.
var PIER = [[156.2, 184.9, 1], [162.9, 157, .927], [188.6, 135.1, .87], [222.8, 116.6, .822], [257.9, 101.6, .783]];   // the stops in the picture, and the size of the ferry there; build.py prints them
var heroPic = false;   // [the view, the ferry]; null = on their way, false = late, missing or never asked for
function loadHero() {
  var late = function () { heroPic = heroPic || false; drawHero(); };
  heroPic = null; setTimeout(late, 1200);
  // Fetched first: an <img> that is still on its way holds up the page's load event, and the offline copy waits for that.
  Promise.all(['welcome', 'boat'].map(function (n) {
    return fetch('data/pictures/' + n + '.webp').then(function (r) { return r.blob(); }).then(function (b) {
      return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i.src); }; i.onerror = no; i.src = URL.createObjectURL(b); });
    });
  })).then(function (p) { heroPic = p; drawHero(); }, late);
}
function drawHero() {
  var art = document.querySelector('#onb .hero'), pic = !!heroPic, stops = pic ? PIER : heroPic === false && SKETCH && SKETCH.hero && SKETCH.hero.s;
  if (!art || onbStep < 0) return;
  if (!stops) { if (heroPic === false && SKETCH === false) art.remove(); return; }   // neither of them comes: no empty place
  if (!art.firstChild || art.classList.contains('pic') !== pic) {
    art.classList.toggle('pic', pic);
    art.innerHTML = pic ? '<image href="' + heroPic[0] + '" width="390" height="240"/><path class="way" d="M' + stops.map(function (p) { return p[0] + ' ' + p[1]; }).join('L') + '"/>' +
      stops.map(function (p) { return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="' + 4.6 * p[2] + '" ry="' + 3.2 * p[2] + '"/>'; }).join('') + '<g class="boat"><image href="' + heroPic[1] + '" x="-30" y="-28" width="66" height="42"/></g>' :
      '<path class="sk-w" d="' + SKETCH.hero.w + '"/><path class="sk-l" d="' + SKETCH.hero.l + '"/>' +
      stops.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="5"/>'; }).join('') + '<g class="boat"><circle r="17"/><path transform="translate(-12 -12.500)" d="' + CAT_ICON.iskele + '"/></g>';
  }
  var at = stops[onbStep] || stops[stops.length - 1];
  document.querySelectorAll('.hero > circle, .hero > ellipse').forEach(function (c, i) { c.classList.toggle('on', i <= onbStep); });
  art.querySelector('.boat').style.transform = 'translate(' + at[0] + 'px,' + at[1] + 'px) scale(' + (at[2] || 1) + ')';
}
function renderOnb() {
  var box = $('onb'); if (onbStep < 0) return;
  var s = ONB[onbStep], last = onbStep === ONB.length - 1, key = box.dataset.step === String(onbStep) && !box.hidden ? focusKey(box) : '';
  box.hidden = false; box.dataset.step = onbStep;
  // The view comes later; its place is kept from the start, so the buttons do not move under the finger.
  if (!box.firstChild) box.innerHTML = '<svg class="hero" viewBox="0 0 390 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true"></svg><div class="pw"></div>';
  drawHero();
  box.querySelector('.pw').innerHTML = '<p class="onb-dots" role="img" aria-label="' + (onbStep + 1) + '/' + ONB.length + '">' + ONB.map(function (x, i) { return '<span' + (i === onbStep ? ' class="on"' : '') + '></span>'; }).join('') + '</p>' +
    '<h2 id="onb-h">' + esc(t(s.h)) + '</h2>' +
    (s.intro ? '<p>' + esc(t('onbIntro')) + '</p><label class="label" for="onb-lang" style="margin-top:16px">Dil / Language</label><select id="onb-lang">' +
      APP_LANGS.map(function (c) { return '<option value="' + c + '"' + (c === lang ? ' selected' : '') + '>' + c.toUpperCase() + ' · ' + LANG_LABEL[c] + '</option>'; }).join('') + '</select>' : '') +
    (s.hotel ? hotelSelect('onb-hotel', t('onbH3')) : '') +
    (s.plan ? '<p class="ok">' + esc(t(PAYWALL ? 'pwPlans' : 'onbFree')) + '</p>' : '') +
    (s.help || []).map(function (a) { var it = helpAt(a); return it ? helpItem(it, true) : ''; }).join('') +
    '<div class="row onb-nav">' + (onbStep ? '<button type="button" class="btn ghost" data-onb="back">' + esc(t('onbBack')) + '</button>' : '') +
    '<button type="button" class="btn ghost" data-onb="skip">' + esc(t('onbSkip')) + '</button>' +
    '<button type="button" class="btn" data-onb="next">' + esc(t(last ? 'onbGo' : 'onbNext')) + '</button></div>';
  if (key) focusBack(box, key); else focusHead(box);
  box.scrollTop = 0;
  catTalk(s.c);
}
function onOnbClick(e) {
  var b = e.target.closest('[data-onb]'); if (!b) return;
  var a = b.getAttribute('data-onb');
  if (a === 'skip' || (a === 'next' && onbStep === ONB.length - 1)) { onbEnd(); return; }
  onbStep += a === 'back' ? -1 : 1; renderOnb();
}
function useLicence(field, btn) {
  field = field || 'lic-code'; btn = btn || 'lic-use';
  var code = String($(field).value || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{12}$/.test(code)) { toast(t('licBad')); return; }
  $(btn).disabled = true;
  licAsk(code, true).then(function (ok) { if (!ok) toast(t('licBad')); renderMapStatus(); }, function (e) { toast(t(e.status === 429 ? 'asstLimit' : 'licNoNet')); })
    .then(function () { var b = $(btn); if (b) b.disabled = false; });   // gone once a valid code is in
}
function renderLicence() {
  if (!PAYWALL) { $('lic-box').innerHTML = ''; return; }   // nothing to enter while everything is open
  var l = licGet(), ok = licOk();
  $('lic-box').innerHTML = ok ? '<p class="where">' + esc(t('licUntil', { d: new Date(l.exp).toLocaleDateString(locale()) })) + '</p>' :
    '<p class="where">' + esc(t('licNeed')) + '</p><div class="row"><input id="lic-code" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="' + esc(t('licPh')) + '" placeholder="' + esc(t('licPh')) + '"><button type="button" class="btn small" id="lic-use">' + esc(t('licUse')) + '</button></div>';
  if (!ok) $('lic-use').addEventListener('click', function () { useLicence(); });
}
var mapBusy = false;   // a download is running: its progress stays on the screen, a second one would delete the first one's copy
function renderMapStatus() {
  var saved = !!mapFile;
  renderLicence(); renderPaywall(); if (mapBusy) return;
  $('map-download').hidden = saved || !licOk();
  $('map-download').disabled = false;
  $('map-download').textContent = t('mapDownload', { s: MAP_MB });
  $('map-remove').hidden = !saved;
  $('map-remove').textContent = t('mapRemove');
  $('map-status').className = 'status' + (saved ? ' saved' : '');
  $('map-status').textContent = saved ? t('mapSaved') : (mapWasBroken ? t('mapWasBroken') + ' ' : '') + (navigator.onLine ? t('mapOnline') : t('mapNeedDownload'));
}
function downloadMap() {
  if (mapBusy) return;
  if (!licOk()) { renderMapStatus(); return; }
  mapBusy = $('map-download').disabled = true;
  // The file streams straight into the cache (counted on the way for the progress bar), so the ~50 MB
  // never sits in JS memory. The saved copy is read back as a browser-managed Blob, like loadSavedMap does.
  var url = absUrl(MAP_URL), cache = null, total = 0, got = 0;
  caches.open(MAP_CACHE)
    .then(function (c) { cache = c; return fetch(MAP_URL, { cache: 'no-store' }); })
    .then(function (res) {
      if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
      total = Number(res.headers.get('content-length')) || 0;
      var reader = res.body.getReader();
      var counted = new ReadableStream({
        pull: function (ctl) {
          return reader.read().then(function (r) {
            if (r.done) { ctl.close(); return; }
            got += r.value.length;
            $('map-status').textContent = t('mapDownloading', { p: total ? Math.round(got / total * 100) + '%' : Math.round(got / 1e6) + ' MB' });
            ctl.enqueue(r.value);
          });
        },
        cancel: function (why) { return reader.cancel(why); }
      });
      return cache.put(url, new Response(counted, { headers: { 'Content-Type': 'application/octet-stream' } }));
    })
    .then(function () {
      if (total && got < total) throw new Error('short');   // never keep a cut-off file
      return cache.match(url).then(function (r) { return r ? r.blob() : null; });
    })
    .then(function (blob) {
      return mapComplete(blob).then(function (ok) { if (!ok) throw new Error('short'); return blob; });
    })
    .then(function (blob) {
      mapFile = blob; mapBusy = false;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      renderMapStatus(); resetMap();
    })
    .catch(function () {
      mapBusy = false; if (cache) cache.delete(url).catch(function () {});   // drop a partial or broken copy
      $('map-status').textContent = t('mapDownloadFail'); $('map-download').disabled = false;
    });
}
function removeMap() {
  caches.open(MAP_CACHE).then(function (c) { return c.delete(absUrl(MAP_URL)); }).then(function () { mapFile = null; renderMapStatus(); resetMap(); });
}

// ---------- Explore: filter places and pick them for the plan ----------
var exploreMode = 'paket';
var filt = { cats: [], free: false, district: 'all', q: '', open: false, short: false, near: false };
// Facts marked "info" (water quality, Blue Flag) are not prices, so they do not decide "free".
function isFree(p) {
  var fees = (p.fees || []).filter(function (f) { return !f.info; });
  return fees.length > 0 && fees.every(function (f) { return /^Ücretsiz/.test(f.tr); });
}
function renderExplore() {
  var key = focusKey($('view-rotalar'));
  Array.prototype.forEach.call($('explore-seg').querySelectorAll('button'), function (b) {
    var m = b.getAttribute('data-mode');
    b.textContent = m === 'paket' ? t('modePackages') : t('modeExplore');
    b.setAttribute('aria-pressed', exploreMode === m ? 'true' : 'false');
  });
  $('mode-paket').hidden = exploreMode !== 'paket';
  $('mode-kesfet').hidden = exploreMode !== 'kesfet';
  $('cat-chips').innerHTML = Object.keys(DATA.categories).map(function (k) {
    return '<button type="button" class="chip small" data-cat="' + k + '" aria-pressed="' + (filt.cats.indexOf(k) >= 0 ? 'true' : 'false') + '">' + esc(tx(DATA.categories[k])) + '</button>';
  }).join('');
  $('free-chip').textContent = t('onlyFree');
  $('free-chip').setAttribute('aria-pressed', filt.free ? 'true' : 'false');
  [['open-chip', 'open', 'fOpenToday'], ['short-chip', 'short', 'fShort'], ['near-chip', 'near', 'fNear']].forEach(function (c) {
    $(c[0]).textContent = t(c[2]); $(c[0]).setAttribute('aria-pressed', filt[c[1]] ? 'true' : 'false');
  });
  var districts = DATA.places.map(function (p) { return p.district; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
  $('explore-district').innerHTML = '<option value="all">' + esc(t('allDistricts')) + '</option>' + districts.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + '</option>'; }).join('');
  $('explore-district').value = filt.district;
  // Search looks at the name in every language, the district, the category and the note.
  var q = fold(filt.q || '').trim(), today = istNow();
  var list = DATA.places.filter(function (p) {
    // Hotels only when asked for: the hotel filter, or a search for one by name.
    if (!sight(p) && filt.cats.indexOf('otel') < 0 && !q) return false;
    if (q) {
      var hay = fold([tx(p.name), p.name.tr, p.name.en, p.district, tx(DATA.categories[p.cat]), tx(p.note)].join(' '));
      if (q.split(/\s+/).some(function (w) { return hay.indexOf(w) < 0; })) return false;
    }
    return (!filt.cats.length || filt.cats.indexOf(p.cat) >= 0) && (!filt.free || isFree(p)) && (filt.district === 'all' || p.district === filt.district) &&
      (!filt.open || !closedOn(p, today)) && (!filt.short || visitMin(p) <= 60);
  });
  var dist = function (p) { return myPos ? haversineKm(myPos, { lat: p.lat, lng: p.lng }) : 0; };
  list.sort(filt.near && myPos ? function (a, b) { return dist(a) - dist(b); } : function (a, b) { return tx(a.name).localeCompare(tx(b.name), lang); });
  $('explore-list').innerHTML = list.length ? list.map(function (p) {
    var on = inPlan(p.id);
    return '<div class="pitem"><button type="button" class="open" data-open="' + esc(p.id) + '"><i class="pin" style="background:' + DATA.categories[p.cat].color + '">' + catIcon(p.cat) + '</i><h3>' + esc(tx(p.name)) + (isFree(p) ? '<span class="badge">' + esc(t('free')) + '</span>' : '') + '</h3><span class="where">' +
      esc(tx(DATA.categories[p.cat])) + ' · ' + esc(p.district) + (filt.near && myPos ? ' · ' + esc(num(dist(p), 1)) + ' km' : '') + '</span></button><button type="button" class="add" data-add="' + esc(p.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc((on ? t('inPlanRemove') : t('addToPlan')) + ': ' + tx(p.name)) + '">' + (on ? '✓' : '+') + '</button></div>';
  }).join('') : '<p class="where">' + esc(t('noResults')) + '</p>';
  focusBack($('view-rotalar'), key);
}

// ---------- Planner ----------
var VISIT_MIN = { muze: 90, cami: 30, tarihi: 60, carsi: 60, doga: 90, tiyatro: 120, semt: 45, iskele: 15, plaj: 180, aktivite: 180, yemek: 90, kiralama: 120, sakin: 60 };
var plan = { stops: [], start: 'tomorrow', modes: {} };   // modes: the way picked for a leg, 'fromId>toId' -> mode
try {
  var savedPlan = JSON.parse(localStorage.getItem('rota-plan') || 'null');
  if (savedPlan && Array.isArray(savedPlan.stops)) plan = { stops: savedPlan.stops, start: savedPlan.start || 'tomorrow', modes: savedPlan.modes && typeof savedPlan.modes === 'object' ? savedPlan.modes : {} };
} catch (e) {}
// A start that still holds: "now", or a picked day that is not past.
function startHolds() { var d = istNow(); d.setHours(0, 0, 0, 0); return plan.start === 'now' || new Date(plan.start) >= d; }
function savePlan() {
  if (plan.stops.length && !startHolds()) plan.start = wallIso(planStartDate());   // "tomorrow" is kept as its date: the word alone would slide on every midnight
  try { localStorage.setItem('rota-plan', JSON.stringify(plan)); } catch (e) {}
}
function inPlan(id) { return plan.stops.indexOf(id) >= 0; }
function planChanged() { savePlan(); pushTexts(); renderPlan(); renderExplore(); if (currentTab === 'plan' && $('view-plan').hidden === false) drawPlan(); }
function togglePlan(id) {
  var i = plan.stops.indexOf(id);
  if (i >= 0) plan.stops.splice(i, 1); else plan.stops.push(id);
  planChanged();
  if (i < 0) { if (schedule().items.some(function (it) { return it.closed || it.late; })) cat('closed'); cat('add'); }
}
function addRouteToPlan(r) {
  r.stops.forEach(function (s) { if (s.place && !inPlan(s.place)) plan.stops.push(s.place); });
  planChanged();
  location.hash = '#plan';
}
function visitMin(p) { return p.visitMin || VISIT_MIN[p.cat] || 60; }
function planStartDate() {
  var d = istNow(); d.setSeconds(0, 0);   // a picked start is parsed as local time, so it reads as Istanbul wall time too
  if (!startHolds()) { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; }
  var c = plan.start === 'now' ? d : new Date(plan.start);
  return c > d ? c : d;   // the day has begun: what is left goes on from now
}
function wallIso(d) { var p2 = function (n) { return ('0' + n).slice(-2); }; return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + hhmm(d); }
function hhmm(d) { return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
// hours: { open, close, last? } in minutes after midnight, Istanbul time. Late = arriving before opening or after
// the last entry (close - 30 when not given), or still inside at closing. A close at/before open runs past midnight.
function lateAt(h, arrive, leave) {
  if (!h) return false;
  var o = h.open, c = h.close <= o ? h.close + 1440 : h.close, a = arrive.getHours() * 60 + arrive.getMinutes();
  if (a < o && a + 1440 < c) a += 1440;   // after midnight at a place that is open overnight
  var last = h.last == null ? c - 30 : h.last < o ? h.last + 1440 : h.last;
  return a < o || a > last || a + (leave - arrive) / 60000 > c;
}
function fmtDay(d) { return d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }); }
// Visited stops are passed: they get no time and no leg. The day starts where the visitor is (when known and in the
// city), so the way to the first open stop counts in the times; otherwise it starts at the first open stop.
function schedule() {
  var start = planStartDate(), cur = new Date(start), items = [], walkKm = 0, roadKm = 0, left = 0;
  var firstOpen = plan.stops.filter(function (id) { return !isVisited(id); }).map(place)[0];
  var prev = myPos && firstOpen && haversineKm(myPos, firstOpen) < 80 ? myPos : null;
  plan.stops.forEach(function (id) {
    var p = place(id), leg = null;
    if (isVisited(id)) { items.push({ p: p, done: true }); return; }
    left++;
    if (prev) {
      leg = Object.assign({}, chosenWay(prev, p)); leg.from = prev; leg.fromMe = prev === myPos; leg.when = new Date(cur);
      cur = new Date(cur.getTime() + leg.min * 60000);
      roadKm += leg.km;
      if (leg.mode === 'walk') walkKm += leg.km;
    }
    var arrive = new Date(cur), leave = new Date(cur.getTime() + visitMin(p) * 60000);
    var closed = closedOn(p, arrive);
    items.push({ p: p, leg: leg, arrive: arrive, leave: leave, closed: closed, late: !closed && lateAt(p.hours, arrive, leave) });
    cur = leave; prev = p;
  });
  return { items: items, start: start, end: cur, walkKm: walkKm, roadKm: roadKm, left: left };
}
function renderPlan() {
  if (sortDrag) { sortDrag.late = true; return; }   // do not rebuild the list under the finger
  $('t-plan-start').textContent = t('planStart');
  var sd = wallIso(planStartDate()), tom = istNow(); tom.setDate(tom.getDate() + 1); tom.setHours(9, 0, 0, 0);
  Array.prototype.forEach.call(document.querySelectorAll('[data-start]'), function (b) {
    var now = b.getAttribute('data-start') === 'now';
    b.textContent = now ? t('startNow') : t('startTomorrow');
    b.setAttribute('aria-pressed', String(now ? plan.start === 'now' : plan.start !== 'now' && sd === wallIso(tom)));
  });
  $('plan-custom').value = sd;   // never an empty box: the start in use
  plan.stops = plan.stops.filter(function (id) { return !!place(id); });
  if (!plan.stops.length) {
    $('plan-body').innerHTML = '<div class="panel"><p class="label">' + esc(t('planEmptyH')) + '</p><p class="where">' + esc(t('planEmpty')) + '</p>' +
      '<div class="row"><button type="button" class="btn" data-goexplore="1">' + esc(t('planExplore')) + '</button></div></div>';
    return;
  }
  var s = schedule();
  var done = s.items.length - s.left;
  var html = '<div class="summary"><div><b>' + s.left + '</b><span>' + esc(t('sumStops')) + (done ? ' · ✓ ' + done : '') + '</span></div>' +
    // "(+1)" when the plan runs into the next day, so 09:00–14:26 is not read as a five-hour day.
    '<div><b>' + hhmm(s.start) + '–' + hhmm(s.end) + (function () { var d = Math.round((new Date(s.end).setHours(0, 0, 0, 0) - new Date(s.start).setHours(0, 0, 0, 0)) / 864e5); return d > 0 ? ' (+' + d + ')' : ''; })() + '</b><span>' + esc(fmtDay(s.start)) + '</span></div>' +
    '<div><b>' + num(s.roadKm, 1) + ' km</b><span>' + esc(t('sumRoad')) + (s.walkKm ? ' · ' + num(s.walkKm, 1) + ' km ' + esc(t('sumWalk')) : '') + '</span></div></div>';
  // Far-apart stops (e.g. Sarıyer, then Pendik, then Florya) make a day of driving: say so plainly.
  var roadKm = s.roadKm;
  if (roadKm > 60 || s.end - s.start > 12 * 3600000) html += '<p class="warn" style="margin:10px 0 0">' + esc(t('planFar', { km: Math.round(roadKm), t: (s.end.toDateString() === s.start.toDateString() ? '' : fmtDay(s.end) + ' ') + hhmm(s.end), opt: t('planOptimize') })) + '</p>';
  html += sorterHtml(s.items);
  if (!myPos && s.left) html += '<button type="button" class="btn ghost small" data-act="mepos" style="margin:10px 0">' + esc(t('wFromMe')) + '</button>';
  s.items.forEach(function (it, i) {
    // A passed stop folds into one dim row, so the way ahead is what stands out.
    if (it.done) {
      html += '<div class="pstop passed"><div class="time">✓</div><button type="button" class="open" data-open="' + esc(it.p.id) + '" style="border:0;background:transparent;text-align:start;padding:0;cursor:pointer;min-width:0;color:inherit"><h3>' + esc(tx(it.p.name)) + '</h3></button>' +
        '<div class="tools"><button type="button" class="tool done" data-visit="' + esc(it.p.id) + '" aria-pressed="true" aria-label="' + esc(t('visitedBtn') + ': ' + tx(it.p.name)) + '">✓</button>' +
        '<button type="button" class="tool" data-del="' + i + '" aria-label="' + esc(t('remove') + ': ' + tx(it.p.name)) + '">×</button></div></div>';
      return;
    }
    if (it.leg) html += wayDetails(it.leg.from, it.p, it.leg, it.leg.fromMe ? t('wFromMe') : '');
    html += '<div class="pstop"><div class="time">' + hhmm(it.arrive) + '<small>' + esc(t('leave', { t: hhmm(it.leave) })) + '</small></div>' +
      '<button type="button" class="open" data-open="' + esc(it.p.id) + '" style="border:0;background:transparent;text-align:start;padding:0;cursor:pointer;min-width:0;color:inherit">' +
      '<h3>' + esc(tx(it.p.name)) + '</h3><span class="where">' + esc(tx(DATA.categories[it.p.cat])) + ' · ' + esc(it.p.district) + ' · ' + esc(t('stayMin', { m: visitMin(it.p) })) + '</span>' +
      (it.closed ? '<p class="warn">' + esc(t('closedWarn', { d: it.closed === 'date' ? it.arrive.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) : dayName(it.arrive.getDay()) })) + '</p>' : '') +
      (it.late ? '<p class="warn">' + esc(t('lateWarn', { o: clock(it.p.hours.open), c: clock(it.p.hours.close) })) + '</p>' : '') + '</button>' +
      '<div class="tools"><button type="button" class="tool' + (isVisited(it.p.id) ? ' done' : '') + '" data-visit="' + esc(it.p.id) + '" aria-label="' + esc(t('markVisit') + ': ' + tx(it.p.name)) + '" aria-pressed="' + (isVisited(it.p.id) ? 'true' : 'false') + '">✓</button>' +
      '<button type="button" class="tool" data-up="' + i + '" aria-label="' + esc(t('moveUp') + ': ' + tx(it.p.name)) + '">↑</button>' +
      '<button type="button" class="tool" data-down="' + i + '" aria-label="' + esc(t('moveDown') + ': ' + tx(it.p.name)) + '">↓</button>' +
      '<button type="button" class="tool" data-del="' + i + '" aria-label="' + esc(t('remove') + ': ' + tx(it.p.name)) + '">×</button></div></div>';
  });
  html += '<div class="actions"><button type="button" class="btn" data-act="map">' + esc(t('planMap')) + '</button>' +
    '<button type="button" class="btn ghost" data-act="opt">' + esc(t('planOptimize')) + '</button>' +
    '<button type="button" class="btn ghost" data-act="ics">' + esc(t('planCalendar')) + '</button>' +
    '<button type="button" class="btn ghost" data-act="clear">' + esc(t(clearArmed ? 'planClearConfirm' : 'planClear')) + '</button></div>' +
    '<p class="where" style="margin-top:10px">' + esc(t('planNote')) + '</p>';
  $('plan-body').innerHTML = html;
}
// One leg: the picked way, opening into all the others.
function wayDetails(a, b, way, title) {
  return '<details class="wayd"><summary>' + (title ? '<b>' + esc(title) + '</b><br>' : '') + esc(t(WAY_NAMES[way.mode])) + ' · ' + esc(waySum(way)) + '<span>' + esc(t('waysH')) + '</span></summary>' + waysHtml(a, b, way.mode, way.when) + '</details>';
}
// ---------- Drag to reorder ----------
// A short list of all stops: the cards below are tall, so dragging those would mean a lot of scrolling.
var sortDrag = null;
function sorterHtml(items) {
  if (items.length < 2) return '';
  return '<div class="sorter"><p><b>' + esc(t('sortH')) + '</b> <span class="where">' + esc(t('sortHint')) + '</span></p><div id="sorter">' + items.map(function (it, i) {
    return '<div class="srow" data-i="' + i + '"><button type="button" class="grip" data-grip="' + i + '" aria-label="' + esc(t('sortGrip', { p: tx(it.p.name) })) + '">≡</button><b class="sn">' + (i + 1) + '</b>' +
      '<span class="sname">' + esc(tx(it.p.name)) + '<small>' + esc(it.p.district) + (it.leg ? ' · +' + num(it.leg.km, 1) + ' km' : '') + '</small></span></div>';
  }).join('') + '</div></div>';
}
function moveStop(from, to) {
  if (from === to || to < 0 || to >= plan.stops.length) return false;
  plan.stops.splice(to, 0, plan.stops.splice(from, 1)[0]);
  planChanged();
  return true;
}
function onSortDown(e) {
  var g = e.target.closest('[data-grip]');
  if (!g || sortDrag || (e.button !== undefined && e.button > 0)) return;
  e.preventDefault();
  var rows = Array.prototype.slice.call(document.querySelectorAll('#sorter .srow')), from = +g.getAttribute('data-grip'), body = $('sheet-body');
  var tops = rows.map(function (r) { return r.offsetTop; }), step = rows.length > 1 ? tops[1] - tops[0] : rows[0].offsetHeight;
  sortDrag = { from: from, to: from, y: e.clientY, scroll: body.scrollTop, late: false };
  var row = rows[from], last = e.clientY, timer = null;
  row.classList.add('drag');
  try { g.setPointerCapture(e.pointerId); } catch (x) {}
  var place1 = function () {
    var dy = last - sortDrag.y + body.scrollTop - sortDrag.scroll;
    dy = Math.max(-from * step, Math.min((rows.length - 1 - from) * step, dy));
    sortDrag.to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / step)));
    rows.forEach(function (r, i) {
      var sh = i === from ? dy : i > from && i <= sortDrag.to ? -step : i < from && i >= sortDrag.to ? step : 0;
      r.style.transform = sh ? 'translateY(' + sh + 'px)' : '';
      r.querySelector('.sn').textContent = i === from ? sortDrag.to + 1 : i + 1 + (i > from && i <= sortDrag.to ? -1 : i < from && i >= sortDrag.to ? 1 : 0);
    });
  };
  // Near the edge of the panel the list scrolls by itself.
  timer = setInterval(function () {
    var r = body.getBoundingClientRect(), d = last < r.top + 44 ? -7 : last > r.bottom - 44 ? 7 : 0;
    if (d) { body.scrollTop += d; place1(); }
  }, 30);
  var move = function (ev) { if (ev.pointerId !== e.pointerId) return; last = ev.clientY; place1(); ev.preventDefault(); };
  var end = function (ev) {
    if (ev.pointerId !== e.pointerId) return;
    clearInterval(timer);
    g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end);
    var d = sortDrag, top = body.scrollTop; sortDrag = null;
    if (ev.type === 'pointercancel' || !moveStop(d.from, d.to)) renderPlan();
    body.scrollTop = top;
  };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
}
function onSortKey(e) {
  var g = e.target.closest('[data-grip]'); if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  var i = +g.getAttribute('data-grip'), to = i + (e.key === 'ArrowUp' ? -1 : 1), top = $('sheet-body').scrollTop;
  if (moveStop(i, to)) { $('sheet-body').scrollTop = top; var n = document.querySelector('[data-grip="' + to + '"]'); if (n) n.focus({ preventScroll: true }); }
}
// Only the stops still ahead: passed (visited) ones are off the line.
function planRoute() { return { stops: plan.stops.filter(function (id) { return !isVisited(id); }).map(function (id) { return { place: id }; }) }; }
function drawPlan() {
  if (!plan.stops.length) { clearRoute(); return; }
  drawRoute(planRoute());
  // Where the visitor is now (a fix up to a minute old will do), so the line and the times start at them;
  // drawn again once known. Silently skipped if refused or on a trip (the trip keeps myPos fresh itself).
  if (!trip.on && navigator.geolocation) navigator.geolocation.getCurrentPosition(function (g) {
    myPos = { lat: g.coords.latitude, lng: g.coords.longitude, acc: g.coords.accuracy || 999 }; setMe();
    if (plan.stops.length && currentTab === 'plan') { drawRoute(planRoute()); renderPlan(); }
  }, function () {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}
function optimizePlan() {
  // Start at the visitor (or keep the first stop), then always go to the nearest remaining place.
  var done = plan.stops.filter(isVisited), ahead = plan.stops.filter(function (id) { return !isVisited(id); });   // nobody goes back to a visited stop
  if (ahead.length < (myPos ? 2 : 3)) return;
  var rest = myPos ? ahead : ahead.slice(1), order = myPos ? [] : [ahead[0]];
  while (rest.length) {
    var last = order.length ? place(order[order.length - 1]) : myPos, bi = 0, bd = Infinity;
    rest.forEach(function (id, i) { var dd = haversineKm(last, place(id)); if (dd < bd) { bd = dd; bi = i; } });
    order.push(rest.splice(bi, 1)[0]);
  }
  plan.stops = done.concat(order);
  planChanged();
}
function icsDate(d) { var p = function (n) { return ('0' + n).slice(-2); }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + 'T' + p(d.getHours()) + p(d.getMinutes()) + '00'; }
function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
function downloadIcs() {
  var s = schedule(), stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aigato//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  s.items.forEach(function (it, i) {
    if (it.done) return;
    lines.push('BEGIN:VEVENT', 'UID:' + stamp + '-' + i + '@aigato', 'DTSTAMP:' + stamp,
      'DTSTART:' + icsDate(it.arrive), 'DTEND:' + icsDate(it.leave),
      'SUMMARY:' + icsText(tx(it.p.name)), 'LOCATION:' + icsText(it.p.district + ', İstanbul'),
      'GEO:' + it.p.lat + ';' + it.p.lng, 'DESCRIPTION:' + icsText(tx(it.p.note)), 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
  a.download = 'aigato-plan.ics';
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
var clearArmed = 0;   // "Sure?" is asked: the timer that takes the question back
function onPlanClick(e) {
  var b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-goexplore')) { exploreMode = 'kesfet'; renderExplore(); location.hash = '#rotalar'; return; }
  if (b.hasAttribute('data-open')) { openPlace(b.getAttribute('data-open')); return; }
  if (b.hasAttribute('data-visit')) { toggleVisit(b.getAttribute('data-visit')); return; }
  var i;
  if (b.hasAttribute('data-up')) { i = +b.getAttribute('data-up'); if (i > 0) { plan.stops.splice(i - 1, 0, plan.stops.splice(i, 1)[0]); planChanged(); focusBack($('plan-body'), '[data-up="' + (i - 1) + '"]'); } return; }
  if (b.hasAttribute('data-down')) { i = +b.getAttribute('data-down'); if (i < plan.stops.length - 1) { plan.stops.splice(i + 1, 0, plan.stops.splice(i, 1)[0]); planChanged(); focusBack($('plan-body'), '[data-down="' + (i + 1) + '"]'); } return; }
  if (b.hasAttribute('data-del')) { plan.stops.splice(+b.getAttribute('data-del'), 1); planChanged(); return; }
  var act = b.getAttribute('data-act');
  if (b.hasAttribute('data-way')) { plan.modes[b.getAttribute('data-leg')] = b.getAttribute('data-way'); planChanged(); cat('way', b.getAttribute('data-way')); return; }
  if (act === 'mepos') {
    if (!navigator.geolocation) { toast(t('locateFail')); return; }
    navigator.geolocation.getCurrentPosition(function (pos) { myPos = { lat: pos.coords.latitude, lng: pos.coords.longitude }; if (map) setMe(); renderPlan(); },
      function () { toast(t('locateFail')); }, { enableHighAccuracy: true, timeout: 10000 });
    return;
  }
  if (act === 'map') { drawPlan(); setSheet('peek'); askWay(false); }
  else if (act === 'opt') optimizePlan();
  else if (act === 'ics') downloadIcs();
  else if (act === 'clear') {
    if (!clearArmed) {
      b.textContent = t('planClearConfirm'); srSay(b.textContent);
      clearArmed = setTimeout(function () { clearArmed = 0; var c = document.querySelector('[data-act=clear]'); if (c) c.textContent = t('planClear'); }, 15000);
      return;
    }
    clearTimeout(clearArmed); clearArmed = 0; plan.stops = []; planChanged();
  }
}

// ---------- Memories: visits, points, badges, levels (stored on this phone) ----------
var visits = {};
try { visits = JSON.parse(localStorage.getItem('rota-visits') || '{}') || {}; } catch (e) { visits = {}; }
function saveVisits() { try { localStorage.setItem('rota-visits', JSON.stringify(visits)); } catch (e) {} }
function isVisited(id) { return !!visits[id]; }
var LEVELS = [
  { min: 0, name: { tr: 'Yolcu', en: 'Traveller' } },
  { min: 60, name: { tr: 'Seyyah', en: 'Explorer' } },
  { min: 150, name: { tr: 'Gezgin', en: 'Guide' } },
  { min: 300, name: { tr: 'İstanbul ustası', en: 'Istanbul master' } }
];
var BADGES = [
  { id: 'first', color: '#1D9E75', name: { tr: 'İlk adım', en: 'First step' }, desc: { tr: '1 yer gez', en: 'Visit 1 place' }, ok: function (s) { return s.count >= 1; } },
  { id: 'five', color: '#185FA5', name: { tr: 'Beş durak', en: 'Five stops' }, desc: { tr: '5 yer gez', en: 'Visit 5 places' }, ok: function (s) { return s.count >= 5; } },
  { id: 'ten', color: '#534AB7', name: { tr: 'On durak', en: 'Ten stops' }, desc: { tr: '10 yer gez', en: 'Visit 10 places' }, ok: function (s) { return s.count >= 10; } },
  { id: 'history', color: '#7B3FA0', name: { tr: 'Tarihçi', en: 'Historian' }, desc: { tr: '3 müze ya da tarihi yer', en: '3 museums or historic sites' }, ok: function (s) { return (s.cat.muze || 0) + (s.cat.tarihi || 0) >= 3; } },
  { id: 'domes', color: '#0F7A6C', name: { tr: 'Kubbeler altında', en: 'Under the domes' }, desc: { tr: '3 cami', en: '3 mosques' }, ok: function (s) { return (s.cat.cami || 0) >= 3; } },
  { id: 'nature', color: '#2E8B3A', name: { tr: 'Doğa sever', en: 'Nature lover' }, desc: { tr: '2 doğa ve piknik yeri', en: '2 nature spots' }, ok: function (s) { return (s.cat.doga || 0) >= 2; } },
  { id: 'ferry', color: '#0E6BA8', name: { tr: 'Vapur yolcusu', en: 'Ferry rider' }, desc: { tr: '2 iskele', en: '2 ferry piers' }, ok: function (s) { return (s.cat.iskele || 0) >= 2; } },
  { id: 'continents', color: '#C77D1E', name: { tr: 'İki kıta', en: 'Two continents' }, desc: { tr: 'Hem Avrupa hem Asya yakası', en: 'Both the European and Asian side' }, ok: function (s) { return s.asia && s.europe; } },
  { id: 'route', color: '#B8325A', name: { tr: 'Rota bitirici', en: 'Route finisher' }, desc: { tr: 'Bir rotayı tamamla', en: 'Finish a route' }, ok: function (s) { return s.routes.length >= 1; } },
  { id: 'allroutes', color: '#993C1D', name: { tr: 'Tüm rotalar', en: 'All routes' }, desc: { tr: 'Bütün hazır rotaları bitir', en: 'Finish every ready route' }, ok: function (s) { return s.routes.length === DATA.routes.length; } }
];
function routeStopIds(r) { return r.stops.filter(function (s) { return s.place; }).map(function (s) { return s.place; }); }
function memStats() {
  var s = { count: 0, cat: {}, asia: false, europe: false, routes: [] };
  Object.keys(visits).forEach(function (id) {
    var p = place(id); if (!p) return;
    s.count++;
    s.cat[p.cat] = (s.cat[p.cat] || 0) + 1;
    if (ASIA_DISTRICTS.test(p.district)) s.asia = true; else s.europe = true;
  });
  DATA.routes.forEach(function (r) { if (routeStopIds(r).every(isVisited)) s.routes.push(r.id); });
  s.points = s.count * 10 + s.routes.length * 50;
  return s;
}
function levelFor(points) { var l = 0; LEVELS.forEach(function (x, i) { if (points >= x.min) l = i; }); return l; }
function medal(color) {
  return '<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M12 2h5l-3 9h-5zM24 2h-5l3 9h5z" fill="' + color + '" opacity=".6"/><circle cx="18" cy="22" r="11" fill="' + color + '"/><path d="m18 15 2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7z" fill="#fff"/></svg>';
}
// ---------- Microphone: speak instead of typing ----------
// Uses the phone's own speech recognition (Chrome on Android, Safari on iPhone). Browsers without it get no button.
var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
var SPEECH_LANG = { tr: 'tr-TR', en: 'en-US', ru: 'ru-RU', de: 'de-DE', ar: 'ar-SA', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', fa: 'fa-IR', az: 'az-AZ', tk: 'tk-TM', uk: 'uk-UA', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR' };
var micRec = null;
function micBtn(target, mode) {
  if (!SpeechRec) return '';
  return '<button type="button" class="mic" data-mic="' + target + '" data-mmode="' + mode + '" aria-label="' + esc(t('micLabel')) + '" title="' + esc(t('micLabel')) + '">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>';
}
// Which language to listen for: the app's language, Turkish (station names), or the translator's source language.
function micLang(mode) {
  if (mode === 'tr') return 'tr-TR';
  if (mode === 'trsrc') { var c = asst.dir === 'to' ? (asst.from === 'auto' ? lang : asst.from) : 'tr'; return SPEECH_LANG[c] || 'tr-TR'; }
  return SPEECH_LANG[lang] || 'tr-TR';
}
function micOff() { micRec = null; Array.prototype.forEach.call(document.querySelectorAll('.mic.on'), function (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }); }
function startMic(btn) {
  if (micRec) { micRec.stop(); return; }                 // second tap stops listening
  var el = $(btn.getAttribute('data-mic')); if (!el) return;
  var r = new SpeechRec(), base = el.value ? el.value.replace(/\s*$/, ' ') : '';
  r.lang = micLang(btn.getAttribute('data-mmode')); r.interimResults = true; r.maxAlternatives = 1;
  r.onresult = function (e) {
    var said = ''; for (var i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
    el.value = base + said;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  r.onerror = function (e) { toast(t(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'micDenied' : e.error === 'no-speech' ? 'micNoSpeech' : 'micFail')); };
  r.onend = micOff;
  micRec = r; btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true');
  try { r.start(); } catch (err) { micOff(); }
}

// What happens in the app, for the guide cat (cat.js).
function cat(ev, d) { if (window.RotaCat) window.RotaCat.on(ev, d); }
// With a plan, the cat first asks how the traveller will get around. false: no cat or nothing to ask about.
function askWay(trip0) {
  var next = plan.stops.filter(function (id) { return !isVisited(id); })[0];
  return !!(next && window.RotaCat && RotaCat.prefs.on && RotaCat.way(next, trip0));
}
var toastTimer = null;
function toast(msg) {
  var el = $('toast');
  el.textContent = msg; el.hidden = false; srSay(msg);
  el.style.pointerEvents = /^https?:/.test(msg) ? 'auto' : '';      // it can lie over the tabs, so the finger goes through it; only a link that could not be copied can be selected by hand
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.hidden = true; }, Math.max(5000, msg.length * 80));   // long enough to read
}
function toggleVisit(id) {
  var before = memStats();
  if (visits[id]) delete visits[id]; else visits[id] = { date: new Date().toISOString() };
  saveVisits(); pushTexts();
  var after = memStats(), msgs = [];
  if (visits[id]) {
    cat('visit', place(id));
    msgs.push(t('toastVisit', { name: tx(place(id).name) }));
    after.routes.forEach(function (rid) { if (before.routes.indexOf(rid) < 0) msgs.push(t('toastRoute', { name: tx(DATA.routes.filter(function (r) { return r.id === rid; })[0].name) })); });
    BADGES.forEach(function (b) { if (b.ok(after) && !b.ok(before)) msgs.push(t('toastBadge', { name: tx(b.name) })); });
  }
  // Show the newest news; when a route or badge was just earned, show it together with the one before it.
  if (msgs.length) toast(msgs.slice(-2).join(' · '));
  renderMemories(); renderPlan(); refreshMapPlaces();
  if (inPlan(id) && currentTab === 'plan') drawRoute(planRoute());
}
function renderMemories() {
  var s = memStats(), li = levelFor(s.points), L = LEVELS[li], next = LEVELS[li + 1];
  var pct = next ? Math.round((s.points - L.min) / (next.min - L.min) * 100) : 100;
  var html = '<div class="level"><span class="lv-cat" aria-hidden="true">' + (window.RotaCat ? RotaCat.still(RotaCat.breed()) : '') + '</span><div><b class="name">' + esc(t('levelOf', { n: li + 1, name: tx(L.name) })) + '</b>' +
    '<div class="bar"><i style="width:' + pct + '%"></i></div><small>' + s.points + ' ' + esc(t('points')) + '. ' + esc(next ? t('toNext', { p: next.min - s.points }) : t('maxLevel')) + '</small></div></div>';
  html += '<div class="section"><h3>' + esc(t('badgesH')) + '</h3><div class="badges">' + BADGES.map(function (b) {
    var got = b.ok(s);
    return '<div class="bdg' + (got ? '' : ' locked') + '"><div class="coin">' + medal(b.color) + '<i style="background-image:url(data/pictures/' + b.id + '.webp)"></i></div><b>' + esc(tx(b.name)) + '</b><span>' + esc(tx(b.desc)) + '</span></div>';
  }).join('') + '</div></div>';
  // A drawing starts grey; every visited stop is filled, and the finished route gets its line in colour.
  html += '<div class="section"><h3>' + esc(t('routesH')) + '</h3><p class="where">' + esc(t('stampHint')) + '</p><div class="stamps">' + DATA.routes.map(function (r) {
    var ids = routeStopIds(r), done = ids.filter(isVisited).length;
    return '<button type="button" class="stamp' + (done === ids.length ? ' full' : '') + '" data-stamp="' + esc(r.id) + '">' + sketch(r) + '<b>' + esc(tx(r.name)) + '</b><span class="mono">' + (done === ids.length ? '✓ ' : '') + done + '/' + ids.length + '</span></button>';
  }).join('') + '</div></div>';
  // Rated but not marked as visited, or a sight of the map without an id of ours: shown too, else the rating looks lost.
  var revs = window.RotaCat && RotaCat.reviews ? RotaCat.reviews() : {};
  var rated = Object.keys(revs).filter(function (id) { return !(visits[id] && place(id)); }).map(function (id) { return '<div class="vitem"><b>' + esc(place(id) ? tx(place(id).name) : revs[id].name || '') + '</b></div>' + reviewHtml(id); }).join('');
  var list = Object.keys(visits).filter(function (id) { return visits[id] && place(id); }).sort(function (a, b) { return visits[b].date < visits[a].date ? -1 : 1; });
  html += '<div class="section"><h3>' + esc(t('historyH')) + '</h3>' + (list.length ? '<div class="vlist">' + list.map(function (id) {
    var p = place(id), d = new Date(visits[id].date);
    return '<div class="vitem"><span class="d">' + esc(d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'Europe/Istanbul' })) + '</span>' +
      '<button type="button" class="open" data-open="' + esc(id) + '" style="border:0;background:transparent;text-align:start;padding:0;cursor:pointer;color:inherit;font-weight:600">' + esc(tx(p.name)) + '</button>' +
      '<button type="button" class="tool" style="width:auto;padding:0 8px" data-unvisit="' + esc(id) + '">' + esc(t('undo')) + '</button></div>' + reviewHtml(id);
  }).join('') + '</div>' : '<p class="where">' + esc(t('noVisits')) + '</p>') + rated + '</div><p class="where">' + esc(t('memNote')) + '</p>';
  $('view-anilar').innerHTML = html;
}
function reviewHtml(id) {
  var r = window.RotaCat && RotaCat.review(id); if (!r) return '';
  return '<div class="vitem" style="padding-top:0">' + (r.photo ? '<img src="' + esc(r.photo) + '" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:10px">' : '') + (r.stars ? '<span aria-label="' + (+r.stars) + '/5" style="color:#E0A100;font-size:18px">' + '★★★★★'.slice(0, r.stars) + '<span style="opacity:.3">' + '★★★★★'.slice(r.stars) + '</span></span>' : '') + (r.text ? '<p>' + esc(r.text) + '</p>' : '') + '</div>';
}
function onMemClick(e) {
  var b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-open')) openPlace(b.getAttribute('data-open'));
  else if (b.hasAttribute('data-stamp')) { exploreMode = 'paket'; renderExplore(); routeId = b.getAttribute('data-stamp'); location.hash = '#rotalar'; show(); openRoute(routeId); }
  else if (b.hasAttribute('data-unvisit')) toggleVisit(b.getAttribute('data-unvisit'));
}
// ---------- Morning tip notifications (Web Push) ----------
// The Worker keeps only this phone's push address and sends an empty push from 09:00 on; the words come from the list
// below, written in the visitor's language and saved for the service worker (sw.js, 'rota-push').
var PUSH_KEY = 'BBxyLjEVHCrk4My7kJ6v923HMhHNiYT7GCBtR4FFncaJUAm8AL1XZp3a60A6h6I7qh5DQZrgBwTYh99M9eiZx0A';
function pushOK() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!ASSIST_URL; }
function pushOn() { try { return localStorage.getItem('rota-push') === '1' && Notification.permission === 'granted'; } catch (e) { return false; } }
function keyBytes(s) { var b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, function (c) { return c.charCodeAt(0); }); }
// A sentence that tells what the place is: notes may open with hours, a CLOSED warning or "not verified", which make a poor invitation.
var UNCHECKED = /doğrula|verif|vérifi|провер|prüf|تحقق/i;   // "verify" in the app's 7 languages
function inviteLine(s) {
  var parts = String(s || '').match(/[\s\S]+?(?:[.!?]\s+|$)/g) || [];
  for (var i = 0; i < parts.length; i++) { var x = parts[i].trim(); if (x.length >= 20 && x.length <= 160 && !/\d/.test(x) && (x !== x.toUpperCase() || x === x.toLowerCase()) && !UNCHECKED.test(x)) return x; }   // Arabic has no capitals
  return t('pushTipB');
}
function pushTexts() {
  if (!pushOn() || !DATA || !('caches' in window)) return;
  // The next push: today's if it is not yet 09:00 in Istanbul (the first ones go then), else tomorrow's.
  var now = Date.now() + 108e5, day = Math.floor(now / 864e5) + (now % 864e5 >= 9 * 36e5 ? 1 : 0), items = [];
  var stops = plan.stops.map(place).filter(function (p) { return p && !isVisited(p.id); }), sd = planStartDate(), planIn = Math.floor(Date.UTC(sd.getFullYear(), sd.getMonth(), sd.getDate()) / 864e5) - day;
  if (stops.length) var planItem = { title: t('pushPlanT'), body: t('pushPlanB', { p: stops.slice(0, 3).map(function (p) { return tx(p.name); }).join(', ') }), url: './#plan', once: true };   // once: not repeated when the list wraps (the plan may be old by then)
  var pool = DATA.places.filter(function (p) { return sight(p) && !p.extra && p.cat !== 'otel' && p.note && !isVisited(p.id); }), used = {};
  for (var i = 0; items.length < 14 && i < pool.length; i++) {
    var p = pool[(day * 7 + i * 11) % pool.length];
    if (used[p.id]) continue;
    used[p.id] = 1;
    items.push({ title: t('pushTipT', { p: tx(p.name) }), body: inviteLine(tx(p.note)), url: './?yer=' + encodeURIComponent(p.id) });
  }
  if (planItem && planIn >= 0 && planIn < items.length) items.splice(planIn, 0, planItem);   // on the plan's own morning
  caches.open('rota-push').then(function (c) { return c.put('push.json', new Response(JSON.stringify({ day: day, items: items }), { headers: { 'Content-Type': 'application/json' } })); }).catch(function () {});
}
function pushPost(path, sub) {
  return fetch(ASSIST_URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) })
    .then(function (r) { if (!r.ok) throw new Error(r.status); });
}
// The address last given to the Worker, and when.
function pushSent(s) { try { if (s) localStorage.setItem('rota-push-ep', JSON.stringify({ e: s.endpoint, at: Date.now() })); else localStorage.removeItem('rota-push-ep'); } catch (e) {} }
// Safari never tells the service worker when it replaces or drops a subscription (no pushsubscriptionchange), so
// each app start checks: no subscription any more: make a new one; a new address: tell the Worker; the same one:
// tell it again once a week, in case the Worker dropped it after a failed send.
function checkPush() {
  if (!pushOK() || !pushOn()) return;
  var last = null; try { last = JSON.parse(localStorage.getItem('rota-push-ep') || 'null'); } catch (e) {}
  navigator.serviceWorker.ready.then(function (r) {
    return r.pushManager.getSubscription().then(function (s) { return s || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUSH_KEY) }); });
  }).then(function (s) {
    var moved = last && last.e && last.e !== s.endpoint;
    if (!moved && last && Date.now() - last.at < 7 * 864e5) return;
    if (moved) pushPost('/push/unsub', { endpoint: last.e }).catch(function () {});
    return pushPost('/push/sub', s).then(function () { pushSent(s); });
  }).catch(function () {});
}
function setPush(on) {
  var reg = navigator.serviceWorker.ready;
  if (!on) {
    try { localStorage.removeItem('rota-push'); } catch (e) {}
    pushSent(null);
    reg.then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) { if (s) { pushPost('/push/unsub', s).catch(function () {}); return s.unsubscribe(); } }).catch(function () {}).then(renderPush);
    return;
  }
  Notification.requestPermission().then(function (perm) {
    if (perm !== 'granted') { renderPush(); return; }
    return reg.then(function (r) { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUSH_KEY) }); })
      .then(function (s) { return pushPost('/push/sub', s).then(function () { pushSent(s); }); })
      .then(function () { localStorage.setItem('rota-push', '1'); pushTexts(); renderPush(); toast(t('pushIsOn')); });
  }).catch(function () { toast(t('pushFail')); renderPush(); });
}
function renderPush() {
  var ok = pushOK(), on = ok && pushOn(), denied = ok && Notification.permission === 'denied';
  $('push-btn').hidden = !ok || denied;
  $('push-btn').textContent = t(on ? 'pushTurnOff' : 'pushTurnOn');
  $('push-btn').className = on ? 'btn ghost' : 'btn';
  $('push-status').textContent = !ok ? t('pushNo') : denied ? t('pushDenied') : on ? t('pushIsOn') : t('pushNote');
}
function refreshMapPlaces() { if (map && overlaysReady) map.getSource('places').setData(placesGeoJSON()); }

// ---------- Trip mode: live location, distance, steps, nearby check-in, metro estimate ----------
var trip = { on: false, watchId: null, start: 0, last: null, meters: 0, motionSteps: 0, motionOK: false, dismissed: {}, wake: null, metro: null, metroForm: false, follow: true, timer: null, fix: false };
var mot = { avg: 9.8, lastPeak: 0, above: false };
function onMotion(e) {
  // Rough step counter: count peaks in the acceleration (only while the app is open).
  var a = e.accelerationIncludingGravity;
  if (!a || a.x === null) return;
  var m = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z), now = Date.now();
  mot.avg = mot.avg * 0.9 + m * 0.1;
  if (!mot.above && m > mot.avg + 1.2 && now - mot.lastPeak > 300) { mot.above = true; mot.lastPeak = now; trip.motionSteps++; trip.motionOK = true; }
  else if (mot.above && m < mot.avg) mot.above = false;
}
// The trip is kept on the phone, so a phone that closed the app in the background does not forget it.
var TRIP_KEY = 'rota-trip', TRIP_KEEP = 8 * 3600000;
function saveTrip() {
  try {
    if (!trip.on) return;   // a trip not yet resumed stays saved until the traveller answers
    var tour = window.RotaCat && RotaCat._ && RotaCat._.tour();
    localStorage.setItem(TRIP_KEY, JSON.stringify({ start: trip.start, meters: Math.round(trip.meters), dismissed: trip.dismissed, goal: guide && guide.id, tour: tour && tour.id, at: Date.now() }));
  } catch (e) {}
}
function savedTrip() {
  try { var s = JSON.parse(localStorage.getItem(TRIP_KEY)); return s && s.start && Date.now() - s.at < TRIP_KEEP ? s : null; } catch (e) { return null; }
}
function offerResume() {
  var s = savedTrip(); if (!s || trip.on) { if (!s) try { localStorage.removeItem(TRIP_KEY); } catch (e) {} return; }
  var el = $('nearby');
  el.innerHTML = '<b>' + esc(t('tripResumeQ')) + '</b><div class="row"><button type="button" class="btn" data-resume="go">' + esc(t('tripGoOn')) + '</button>' +
    '<button type="button" class="btn ghost" data-resume="end">' + esc(t('tripStop')) + '</button></div>';
  el.setAttribute('aria-label', t('tripResumeQ'));
  el.hidden = false;
}
function resumeTrip() {
  var s = savedTrip(); if (!s) return;
  startTrip(s);
  if (s.tour && place(s.tour) && window.RotaCat && RotaCat._) RotaCat._.begin(s.tour);
  if (s.goal && place(s.goal)) guideTo(s.goal).catch(function () {});
}
// The browser drops the screen lock whenever the page is hidden (screen off, other app): take it again on return.
function keepAwake() {
  if (trip.on && navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(function (w) { trip.wake = w; }).catch(function () {});
}
function startTrip(resume) {
  if (trip.on) return;   // one position watch and one clock are enough
  if (!navigator.geolocation) { toast(t('noGeo')); return; }
  $('nearby').hidden = true;   // the question about the old trip is answered by this one
  var r = resume && resume.start ? resume : null;
  if (!r && plan.stops.length && planStartDate() > istNow()) { plan.start = 'now'; planChanged(); }   // the plan is walked today: its hours and "closed" warnings are today's
  trip.on = true; trip.start = r ? r.start : Date.now(); trip.meters = r ? r.meters || 0 : 0; trip.motionSteps = 0; trip.motionOK = false; trip.last = null; trip.dismissed = r && r.dismissed || {}; trip.fix = false; trip.follow = true;
  if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function') {
    DeviceMotionEvent.requestPermission().then(function (s) { if (s === 'granted') window.addEventListener('devicemotion', onMotion); }).catch(function () {});
  } else if (window.DeviceMotionEvent) window.addEventListener('devicemotion', onMotion);
  trip.watchId = navigator.geolocation.watchPosition(onTripPos, function () { toast(t('noGeo')); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  keepAwake();
  trip.timer = setInterval(function () {
    if (document.hidden) return; renderTrip(); cat('tick', { ms: Date.now() - trip.start, meters: trip.meters });
    if (map && map.getLayer('route-off')) map.setPaintProperty('route-off', 'circle-radius', (trip.pulse = !trip.pulse) ? 20 : 11);
  }, 1000);
  if (!r) cat('start');
  saveTrip();
  renderTrip();
}
function stopTrip() {
  trip.on = false; endGuide();
  if (trip.watchId !== null) navigator.geolocation.clearWatch(trip.watchId);
  trip.watchId = null; trip.metro = null; trip.metroForm = false;
  window.removeEventListener('devicemotion', onMotion);
  if (trip.wake) { trip.wake.release().catch(function () {}); trip.wake = null; }
  clearInterval(trip.timer);
  hideNearby();
  try { localStorage.removeItem(TRIP_KEY); } catch (e) {}
  renderTrip();
  cat('stop');
}
function onTripPos(pos) {
  var p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy || 999, at: pos.timestamp || Date.now() };
  myPos = p; trip.fix = true;
  // A good position at the entrance or on a tram is no way out: only the first one after a silence underground is.
  if (trip.metro && p.acc < 50) { if (p.at - (trip.metro.seen || trip.metro.t0) > 9e4) { trip.metro = null; toast(t('metroExit')); } else trip.metro.seen = p.at; }
  // Count distance only from good fixes and real moves (ignore GPS jitter and jumps). After a gap (screen off, a tunnel)
  // a longer move still counts if it fits walking speed (under 3 m/s); a ride on a tram, ferry or car does not.
  if (trip.last && p.acc <= 30) { var dm = haversineKm(trip.last, p) * 1000, secs = (p.at - (trip.last.at || p.at)) / 1000; if (dm >= 5 && (dm < 200 || dm <= secs * 3)) trip.meters += dm; }
  if (p.acc <= 30 || !trip.last) trip.last = p;
  setMe();
  if (map && trip.follow) map.easeTo({ center: [p.lng, p.lat], padding: mapPadding(), duration: 600 });
  if (p.acc <= 60) checkNearby(p);
  // The plan's "from my location" leg and times follow the walker: redo them every 150 m.
  if (plan.stops.length && currentTab === 'plan' && p.acc <= 60 && (!trip.planAt || haversineKm(trip.planAt, p) > 0.15)) { trip.planAt = p; renderPlan(); if (!guide) drawRoute(planRoute(), true); }
  guideMoved(p);
  cat('pos', p);
  if (!trip.savedAt || p.at - trip.savedAt > 5000) { trip.savedAt = p.at; saveTrip(); }
}
function checkNearby(p) {
  if (!$('nearby').hidden) return;
  var cands = plan.stops.map(place).filter(Boolean).concat(DATA.places.filter(sight));
  for (var i = 0; i < cands.length; i++) {
    var c = cands[i];
    if (isVisited(c.id) || trip.dismissed[c.id]) continue;
    if (haversineKm(p, c) * 1000 <= 80) { showNearby(c); return; }
  }
}
function showNearby(c) {
  var el = $('nearby');
  el.innerHTML = '<b>' + esc(t('nearbyQ', { name: tx(c.name) })) + '</b><div class="row"><button type="button" class="btn" data-nvisit="' + esc(c.id) + '">' + esc(t('nearbyVisit')) + '</button>' +
    '<button type="button" class="btn ghost" data-nlater="' + esc(c.id) + '">' + esc(t('later')) + '</button></div>';
  el.setAttribute('aria-label', t('nearbyQ', { name: tx(c.name) }));
  el.hidden = false;
  cat('near', c);
}
function onNearbyClick(e) {
  var b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-resume')) { if (b.getAttribute('data-resume') === 'go') resumeTrip(); else try { localStorage.removeItem(TRIP_KEY); } catch (x) {} }
  else if (b.hasAttribute('data-nvisit')) toggleVisit(b.getAttribute('data-nvisit'));
  else trip.dismissed[b.getAttribute('data-nlater')] = true;
  hideNearby();
}
// Focus inside the popup would be lost when it hides: put it on the open tab.
function hideNearby() {
  var el = $('nearby'), had = el.contains(document.activeElement);
  el.hidden = true;
  if (had) { var f = document.querySelector('.tabs a[aria-current="page"]'); if (f) f.focus(); }
}
function fmtDur(ms) { var m = Math.floor(ms / 60000); return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2); }
function metroState() {
  var M = trip.metro; if (!M) return null;
  var line = DATA.metro.lines.filter(function (l) { return l.id === M.line; })[0];
  var dir = M.to >= M.from ? 1 : -1, total = Math.abs(M.to - M.from);
  var passed = Math.min(total, Math.floor((Date.now() - M.t0) / 60000 / line.minPerStop));
  return { line: line, idx: M.from + dir * passed, left: total - passed, min: Math.max(0, Math.round(total * line.minPerStop - (Date.now() - M.t0) / 60000)) };
}
function renderTrip() {
  var el = $('trip-panel'); if (!el || !DATA) return;
  if (!trip.on) {
    el.innerHTML = '<div class="trip"><h3>' + esc(t('tripH')) + '</h3><p class="where">' + esc(t('tripIntro')) + '</p><div class="row"><button type="button" class="btn" data-trip="start">' + esc(t('tripStart')) + '</button>' + hotelBtn() + '</div></div>';
    return;
  }
  var steps = trip.motionOK ? trip.motionSteps : Math.round(trip.meters / 0.75);
  var html = '<div class="trip"><span class="live"><i></i>' + esc(trip.fix ? t('tripLive') : t('tripWaiting')) + '</span>' +
    '<div class="stats"><div><b id="trip-clock"></b><span>' + esc(t('tripTime')) + '</span></div>' +
    '<div><b>' + num(trip.meters / 1000, 2) + ' km</b><span>' + esc(t('tripKm')) + '</span></div>' +
    '<div><b>' + num(steps) + '</b><span>' + esc(t('tripSteps')) + '</span></div></div>';
  var nextId = plan.stops.filter(function (id) { return !isVisited(id); })[0];
  if (plan.stops.length) {
    if (nextId && myPos) {
      var np = place(nextId), km = haversineKm(myPos, np) * DATA.fares.roadFactor;
      html += '<div class="next"><span class="where">' + esc(t('tripNext')) + '</span><b>' + esc(tx(np.name)) + '</b><span class="where">' +
        esc(t('tripNextLine', { d: km < 1 ? Math.round(km * 1000) + ' m' : num(km, 1) + ' km', m: Math.max(1, Math.round(km / 4.5 * 60)) })) + '</span></div>';
    } else if (!nextId) html += '<div class="next"><b>' + esc(t('tripDone')) + '</b></div>';
  }
  var ms = metroState();
  if (ms) {
    if (ms.left === 0 && !trip.metro.told) { trip.metro.told = true; toast(t('metroArrive', { st: ms.line.stations[ms.idx] })); }
    html += '<div class="metro"><span class="where">' + esc(ms.line.name) + '</span><span class="est">' + esc(t('metroEst', { st: ms.line.stations[ms.idx] })) + '</span><span>' +
      esc(t('metroLeft', { n: ms.left, m: ms.min })) + '</span><span class="where">' + esc(t('metroNote')) + '</span><div class="row"><button type="button" class="btn ghost" data-trip="metro-off">' + esc(t('metroCancel')) + '</button></div></div>';
  } else if (trip.metroForm) {
    var cur = $('m-line') ? $('m-line').value : DATA.metro.lines[0].id;
    var line = DATA.metro.lines.filter(function (l) { return l.id === cur; })[0] || DATA.metro.lines[0];
    var opts = function (sel) { return line.stations.map(function (s, i) { return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join(''); };
    html += '<div class="metro"><label class="label" for="m-line">' + esc(t('metroLine')) + '</label><select id="m-line">' + DATA.metro.lines.map(function (l) { return '<option value="' + l.id + '"' + (l.id === line.id ? ' selected' : '') + '>' + esc(l.name) + '</option>'; }).join('') + '</select>' +
      '<label class="label" for="m-from">' + esc(t('metroFrom')) + '</label><select id="m-from">' + opts(0) + '</select>' +
      '<label class="label" for="m-to">' + esc(t('metroTo')) + '</label><select id="m-to">' + opts(line.stations.length - 1) + '</select>' +
      '<div class="row"><button type="button" class="btn" data-trip="metro-go">' + esc(t('metroGo')) + '</button></div></div>';
  }
  html += '<div class="row">' + (!ms && !trip.metroForm ? '<button type="button" class="btn ghost" data-trip="metro">' + esc(t('metroBtn')) + '</button>' : '') +
    (trip.follow ? '' : '<button type="button" class="btn ghost" data-trip="follow">' + esc(t('follow')) + '</button>') +
    hotelBtn() + '<button type="button" class="btn ghost" data-trip="stop">' + esc(t('tripStop')) + '</button></div></div>';
  // Keep the metro form's choices while the panel refreshes every second.
  if (trip.metroForm && !ms && $('m-from') && el.contains($('m-from'))) return;
  // This runs every second: draw again only when something other than the clock changed, and keep the focus where it was.
  if (html !== trip.html || !$('trip-clock')) { var key = focusKey(el); el.innerHTML = trip.html = html; focusBack(el, key); }
  $('trip-clock').textContent = fmtDur(Date.now() - trip.start);
}
function hotelBtn() { return '<button type="button" class="btn ghost" data-trip="hotel">' + esc(t(prefs.hotel ? 'hotelGo' : 'hotelSet')) + '</button>'; }
function onTripClick(e) {
  var b = e.target.closest('[data-trip]'); if (!b) return;
  var a = b.getAttribute('data-trip');
  if (a === 'start') { startCompass(); if (!askWay(true)) startTrip(); }
  else if (a === 'stop') stopTrip();
  else if (a === 'hotel') goHotel();
  else if (a === 'follow') { trip.follow = true; if (myPos && map) map.easeTo({ center: [myPos.lng, myPos.lat], padding: mapPadding() }); renderTrip(); }
  else if (a === 'metro') { trip.metroForm = true; $('trip-panel').innerHTML = ''; renderTrip(); }
  else if (a === 'metro-go') {
    var from = +$('m-from').value, to = +$('m-to').value;
    if (from !== to) trip.metro = { line: $('m-line').value, from: from, to: to, t0: Date.now(), told: false };
    trip.metroForm = false; $('trip-panel').innerHTML = ''; renderTrip();
  }
  else if (a === 'metro-off') { trip.metro = null; renderTrip(); }
}
function onTripChange(e) {
  if (e.target.id === 'm-line') { $('trip-panel').innerHTML = ''; trip.metroForm = true; var v = e.target.value; renderTrip(); if ($('m-line')) $('m-line').value = v; renderTripForm(v); }
}
function renderTripForm(lineId) {
  var line = DATA.metro.lines.filter(function (l) { return l.id === lineId; })[0];
  ['m-from', 'm-to'].forEach(function (id, k) {
    $(id).innerHTML = line.stations.map(function (s, i) { return '<option value="' + i + '"' + (i === (k ? line.stations.length - 1 : 0) ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('');
  });
}

// ---------- Help: tourist first aid kit (content lives in DATA.help) ----------
var bigPhrase = null;
// ---------- Safety: nearest tourist police, police, gendarmerie, hospital, pharmacy, toilet (data/safety.json, from the map) ----------
var SAFETY = null, safetyKind = 'tourist', safetyAt = '', SF_KINDS = ['tourist', 'police', 'gendarme', 'hospital', 'pharmacy', 'toilet'];
function loadSafety() {
  if (SAFETY) return Promise.resolve(SAFETY);
  return fetch('data/safety.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { SAFETY = d; return d; }, function () { return null; });
}
// The nearest place of a kind; anything over 5 km away is no real help on foot, so it is left out.
function nearestSafety(k, at) {
  var best = null;
  SAFETY.points.forEach(function (x) { if (x[0] !== k) return; var km = haversineKm(at, { lng: x[2], lat: x[3] }); if (!best || km < best.km) best = { k: k, n: x[1], lng: x[2], lat: x[3], km: km }; });
  return best && best.km <= 5 ? best : null;
}
function safetyPoint() { return safetyAt ? place(safetyAt) : myPos || place(plan.stops[0]) || place('sultanahmet'); }
function renderSafety() {
  var box = $('safety'); if (!box) return;
  if (!SAFETY) { loadSafety().then(function (d) { if (d) renderSafety(); }); return; }
  var at = safetyPoint(); if (!at) return;
  // One place per kind, the nearest.
  var list = SF_KINDS.map(function (k) { return nearestSafety(k, at); }).filter(Boolean);
  var opts = '<option value="">' + esc(myPos ? t('myLocation') : t('sfFrom')) + '</option>' + DATA.places.slice().sort(function (a, b) { return tx(a.name).localeCompare(tx(b.name), lang); })
    .map(function (p) { return '<option value="' + esc(p.id) + '"' + (safetyAt === p.id || (!safetyAt && !myPos && at.id === p.id) ? ' selected' : '') + '>' + esc(tx(p.name)) + '</option>'; }).join('');
  var cries = ['Yardım edin!', 'Polis çağırın!', 'Ambulans çağırın!', 'Kayboldum'];
  box.innerHTML = '<div class="sf"><h2>' + esc(t('sfTitle')) + '</h2><div class="row"><select id="sf-at" aria-label="' + esc(t('sfFrom')) + '">' + opts + '</select><button type="button" class="btn ghost small" data-sfme="1">' + esc(t('sfMe')) + '</button></div>' +
    (list.length ? list.map(function (x, i) {
      return '<div class="sfrow"><div><b>' + esc(t('sf_' + x.k)) + '</b>' + (x.n ? '<span>' + esc(x.n) + '</span>' : '') + '<small>' + (x.km < 1 ? Math.round(x.km * 100) * 10 + ' m' : num(x.km, 1) + ' km') + '</small></div><div class="hactions">' +
        '<a class="btn small" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=' + x.lat + ',' + x.lng + '">' + esc(t('sfGo')) + '</a>' +
        '<button type="button" class="btn ghost small" data-sfmap="' + x.lng + ',' + x.lat + '" data-sfname="' + esc(x.n || t('sf_' + x.k)) + '">' + esc(t('sfMap')) + '</button></div></div>';
    }).join('') : '<p class="where">' + esc(t('sfNone')) + '</p>') +
    (list.some(function (x) { return x.k === 'pharmacy'; }) ? '<p><a class="link" target="_blank" rel="noopener" href="https://istanbuleczaciodasi.org.tr/nobetci-eczane">' + esc(t('sfDuty')) + '</a></p>' : '') +
    '<p class="where">' + esc(t('sfNote', { d: fmtDate(SAFETY.updated) })) + '</p>' +
    '<p class="label">' + esc(t('sfSay')) + '</p><div class="chips">' + cries.map(function (c) {
      var ph = allPhrases().filter(function (x) { return x.p.tr === c; })[0];
      return ph ? '<button type="button" class="chip small" data-cry="' + esc(c) + '">▶ ' + esc(lang === 'tr' ? c : meaning(ph.p)) + '</button>' : '';
    }).join('') + '</div><button type="button" class="btn ghost" data-sfshare="1">' + esc(t('sfHere')) + '</button></div>';
  $('sf-at').addEventListener('change', function () { safetyAt = this.value; renderSafety(); });
}
function withPos(then) {
  if (!navigator.geolocation) { toast(t('locateFail')); return; }
  navigator.geolocation.getCurrentPosition(function (p) { myPos = { lat: p.coords.latitude, lng: p.coords.longitude }; if (map) setMe(); then(); },
    function () { toast(t('locateFail')); }, { enableHighAccuracy: true, timeout: 10000 });
}
function onSafetyClick(e) {
  var b = e.target.closest('[data-sf],[data-sfme],[data-sfmap],[data-cry],[data-sfshare]'); if (!b) return false;
  if (b.hasAttribute('data-sf')) { safetyKind = b.getAttribute('data-sf'); renderSafety(); }
  else if (b.hasAttribute('data-cry')) say(b.getAttribute('data-cry'), 'tr', true);
  else if (b.hasAttribute('data-sfme')) withPos(function () { safetyAt = ''; renderSafety(); });
  else if (b.hasAttribute('data-sfmap')) {
    var c = b.getAttribute('data-sfmap').split(',').map(Number);
    setSheet('peek');
    if (map) { map.easeTo({ center: c, zoom: 16, padding: mapPadding() }); new maplibregl.Popup({ closeButton: true }).setLngLat(c).setText(b.getAttribute('data-sfname')).addTo(map); }
  } else withPos(function () {
    // Only when the traveller taps it, and only to whom they choose.
    var url = 'https://maps.google.com/?q=' + myPos.lat.toFixed(5) + ',' + myPos.lng.toFixed(5);
    if (navigator.share) navigator.share({ text: url }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast(t('sfCopied')); }, function () { toast(url); });
    else toast(url);
  });
  return true;
}
// ---------- More about a place: website, a short Wikipedia text (online), the guide ----------
var INFO = null, wikiMemo = {};
function loadInfo() {
  if (INFO) return Promise.resolve(INFO);
  return fetch('data/info.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { INFO = d; return d; }, function () { return {}; });
}
function infoHtml(p) {
  return '<details class="more" id="place-more"><summary>' + esc(t('inMore')) + '</summary><div id="more-text"></div><div class="actions" id="more-links"></div></details>';
}
function bindInfo(p) {
  $('ask-guide').addEventListener('click', function () {
    // The cat answers on top of the map; without it, the assistant screen opens.
    if (window.RotaCat && window.RotaCat.prefs.on && window.RotaCat.ask(p)) return;
    asst.mode = 'chat'; location.hash = '#asistan';
    setTimeout(function () { renderAssistant(); var el = $('asst-q'); if (el) { el.value = t('inAskQ', { p: tx(p.name) }).replace(/[\u2066-\u2069]/g, ''); el.focus(); } }, 60);
  });
  var opened = false;
  $('place-more').addEventListener('toggle', function () {
    if (opened) return; opened = true;
    var linkBox = $('more-links'), box = $('more-text');   // of this card: another place may be open when the answer comes
    loadInfo().then(function (all) {
      var x = all[p.id] || {}, w = x.w || {}, l = w[lang] ? lang : w.en && lang !== 'tr' ? 'en' : w.tr ? 'tr' : w.en ? 'en' : null, links = '';
      var a = function (href, txt) { return '<a class="btn ghost small" target="_blank" rel="noopener" href="' + esc(href) + '">' + esc(txt) + '</a>'; };
      if (x.s) links += a(x.s, t('inSite'));
      var page = l ? 'https://' + l + '.wikipedia.org/wiki/' + encodeURIComponent(w[l].replace(/ /g, '_')) : null;
      if (page) links += a(page, t('inWiki'));
      links += a('https://www.google.com/search?q=' + encodeURIComponent(tx(p.name) + ' İstanbul'), t('inSearch'));
      linkBox.innerHTML = links;
      if (!l) return;
      if (!navigator.onLine) { box.innerHTML = '<p class="where">' + esc(t('inNet')) + '</p>'; return; }
      var key = l + w[l];
      (wikiMemo[key] = wikiMemo[key] || fetch('https://' + l + '.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(w[l].replace(/ /g, '_'))).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }))
        .then(function (d) { if (d.extract) box.innerHTML = '<p lang="' + l + '" dir="auto">' + esc(d.extract) + '</p><p class="where">' + esc(t('inCredit')) + '</p>'; },
          function () { delete wikiMemo[key]; });
    });
  });
}
function helpItem(it, noAction) {
  var k = it.kind, tag = k === 'verified' ? '<span class="tag ok">' + esc(t('tagOk')) + '</span>' : k === 'unverified' ? '<span class="tag no">' + esc(t('tagNo')) + '</span>' : '<span class="tag tip">' + esc(t('tagTip')) + '</span>';
  return '<div class="hitem"><h3>' + esc(tx(it.title)) + '</h3><p>' + esc(tx(it.text)) + '</p><div class="hactions">' + tag +
    (it.call ? '<a class="btn small" href="tel:' + esc(it.call) + '">' + esc(t('call')) + ' ' + esc(it.call.replace(/^\+90/, '0')) + '</a>' : '') +
    (it.action && !noAction ? '<a class="btn ghost small" href="' + esc(it.action) + '">' + esc(t('open')) + '</a>' : '') +
    (it.source ? '<a class="where link" target="_blank" rel="noopener" href="' + esc(it.source) + '">' + esc(t('source')) + '</a>' : '') + '</div></div>';
}
function renderHelp() {
  var H = DATA.help;
  if (!H) { $('view-yardim').innerHTML = ''; return; }
  var html = leaveBtn() + '<div class="sos"><h2>' + esc(t('sosTitle')) + '</h2><p>' + esc(t('sosText')) + '</p><a href="tel:112">' + esc(t('sosCall')) + ' 112</a></div><div id="safety"></div>';
  H.sections.forEach(function (s, si) {
    html += '<details class="hsec"' + (si === 0 ? ' open' : '') + '><summary>' + esc(tx(s.title)) + '</summary>';
    s.items.forEach(function (it) { html += helpItem(it); });
    html += '</details>';
  });
  html += '<a class="asst-link" href="#asistan"><b>' + esc(t('asstTitle')) + '</b><span>' + esc(t(asstState() === 'ready' ? 'asstReadyShort' : 'asstNoBackendShort')) + '</span></a>';
  html += '<details class="hsec" id="phrasebook" open><summary>' + esc(t('phrasebook')) + '</summary><div class="hitem"><p class="where">' + esc(t('phraseHint')) + ' ' + esc(t('aiVoice')) + '</p>' +
    '<div class="row"><input type="search" id="phrase-q" placeholder="' + esc(t('phraseSearch')) + '" aria-label="' + esc(t('phraseSearch')) + '" value="' + esc(phraseQ) + '">' + micBtn('phrase-q', 'app') + '</div>' +
    '<div class="chips" id="phrase-groups" role="group" style="margin-bottom:0">' + H.phraseGroups.map(function (g) {
      return '<button type="button" class="chip small" data-pgroup="' + esc(g.id) + '" aria-pressed="' + (!phraseQ && g.id === phraseGroup) + '">' + esc(tx(g.title)) + '</button>';
    }).join('') + '</div></div><div id="phrase-list"></div></details>';
  $('view-yardim').innerHTML = html;
  renderSafety();
  var row = $('phrase-groups'), on = row.querySelector('[aria-pressed="true"]');
  if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 16;   // keep the chosen category in view
  renderPhraseList();
}
// The phrasebook shows one category at a time, or the search results across all of them.
var phraseGroup = 'temel', phraseQ = '';
function allPhrases() {
  var out = [];
  DATA.help.phraseGroups.forEach(function (g) { g.phrases.forEach(function (p, i) { out.push({ key: g.id + ':' + i, p: p, g: g }); }); });
  return out;
}
function phraseByKey(k) {
  var parts = k.split(':'), g = DATA.help.phraseGroups.filter(function (x) { return x.id === parts[0]; })[0];
  return g ? g.phrases[+parts[1]] : null;
}
// Accents and the dotless ı are dropped too, so "kapali carsi" finds Kapalıçarşı (both sides go through fold).
function fold(s) { return String(s).toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[.,!?¿¡()/'’"-]/g, ' '); }
// Score phrases by how many of the typed words they contain (both Turkish and English sides).
function phraseMatches(text, max) {
  var words = fold(text).split(/\s+/).filter(function (w) { return w.length >= 2; });
  if (!words.length) return [];
  return allPhrases().map(function (x) {
    var hay = ' ' + fold(x.p.tr + ' ' + x.p.en + ' ' + meaning(x.p)) + ' ';
    var s = 0;
    words.forEach(function (w) { if (hay.indexOf(' ' + w) >= 0) s += w.length >= 4 ? 2 : 1; });
    return { x: x, s: s };
  }).filter(function (m) { return m.s > 0; }).sort(function (a, b) { return b.s - a.s || a.x.p.en.length - b.x.p.en.length; }).slice(0, max || 50).map(function (m) { return m.x; });
}
function meaning(p) { return lang === 'tr' || lang === 'en' ? p.en : fromEn(p.en); }
function phraseRow(x) {
  return '<div class="phrase"><b lang="tr" dir="ltr">' + esc(x.p.tr) + '</b><span>' + esc(meaning(x.p)) + ' · <i>' + esc(x.p.say) + '</i></span><div class="pbtns">' +
    '<button type="button" class="tool" style="width:auto;padding:0 8px" data-say="' + esc(x.key) + '">' + esc(t('listen')) + '</button>' +
    '<button type="button" class="tool" style="width:auto;padding:0 8px" data-big="' + esc(x.key) + '">' + esc(t('showBig')) + '</button></div></div>';
}
function bigBox(p) { return '<div class="show-big" tabindex="-1"><b>' + esc(p.tr) + '</b><span>' + esc(meaning(p)) + '</span></div>'; }
function renderPhraseList() {
  var box = $('phrase-list'); if (!box) return;
  var list = phraseQ ? phraseMatches(phraseQ) : allPhrases().filter(function (x) { return x.g.id === phraseGroup; });
  var big = bigPhrase ? phraseByKey(bigPhrase) : null;
  box.innerHTML = (big ? '<div class="hitem">' + bigBox(big) + '</div>' : '') +
    (phraseQ ? '<p class="where hitem">' + esc(list.length ? t('phraseFound', { n: list.length }) : t('phraseNone')) + '</p>' : '') +
    list.map(phraseRow).join('');
}
// Reads text aloud with the phone's own voices (works offline when the phone has the voice).
// Only a voice of the right language is used: when the device has none, the browser used to read the text
// with its default (often English) voice, which sounds like a strong foreign accent. Then we say so instead.
var VOICES = [];
var VOICE_TAGS = { tr: 'tr-TR', en: 'en-US', ru: 'ru-RU', de: 'de-DE', ar: 'ar-SA', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', fa: 'fa-IR', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', uk: 'uk-UA', az: 'az-AZ', nl: 'nl-NL', pt: 'pt-BR' };
function loadVoices() { try { VOICES = window.speechSynthesis.getVoices() || []; } catch (e) { VOICES = []; } }
function pickVoice(code) {
  var base = String(code).split('-')[0].toLowerCase(), want = (VOICE_TAGS[base] || '').toLowerCase();
  var same = VOICES.filter(function (v) { return String(v.lang).replace('_', '-').toLowerCase().split('-')[0] === base; });
  // Prefer the clearer network voices (Google, Microsoft "Natural/Online"), then the main country of the language.
  var score = function (v) { return (/natural|neural|online|google|enhanced|premium/i.test(v.name) ? 2 : 0) + (String(v.lang).replace('_', '-').toLowerCase() === want ? 1 : 0); };
  return same.sort(function (a, b) { return score(b) - score(a); })[0] || null;
}
// Returns false when it cannot read the text in that language.
function sayIn(text, code) {
  if (!('speechSynthesis' in window)) return false;
  if (!VOICES.length) loadVoices();
  var v = pickVoice(code);
  // The voice list is known and has no voice for this language: reading would come out in the wrong accent.
  if (!v && VOICES.length) return false;
  var u = new SpeechSynthesisUtterance(text);
  u.lang = v ? v.lang : (VOICE_TAGS[code] || code);
  if (v) u.voice = v;
  u.rate = 0.9;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return true;
}
// Our server reads the text with a voice of that very language (Turkish by a Turkish voice, English by an English
// one ...), whatever this phone has installed. The phone's own voice is only the fallback (e.g. without internet).
// keep: fixed app text (phrasebook) that the server may store; text the visitor typed is never stored.
var speechAudio = null, speechUrl = null, speechTurn = 0;
var SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
// Fixed Turkish sentences are recorded files (audio/tr, made by tools/build-audio.mjs), so they need no voice on the
// phone, no server and, once saved, no internet. The name is a hash of the sentence.
function audioName(text) {
  var h = 0x811c9dc5;
  for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
}
function say(text, code, keep) {
  text = String(text || '').trim(); if (!text) return;
  var turn = ++speechTurn;
  var fallback = function () {
    if (turn !== speechTurn) return;
    if (!sayIn(text, code)) toast(t('noVoiceLang', { l: code === 'tr' ? 'Türkçe' : langName(code) }));
  };
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (speechAudio) speechAudio.pause();
  var recorded = keep && code === 'tr', online = ASSIST_URL && navigator.onLine && text.length <= 400 && (keep || licOk());   // without a code: kept phrases only
  // The server voice is asked only for texts the recordings do not cover.
  if (!recorded && !online) { fallback(); return; }
  // Phones allow sound only during the tap itself: start a silent clip now, then swap in the real one.
  if (!speechAudio) speechAudio = new Audio();
  speechAudio.src = SILENT;
  var unlock = speechAudio.play(); if (unlock && unlock.catch) unlock.catch(function () {});
  var server = function () { return serverPost('/tts', { l: code, t: text, keep: !!keep }); };
  var get = !recorded ? server() : fetch('audio/tr/' + audioName(text) + '.mp3').then(function (r) { if (!r.ok) throw new Error('audio'); return r; })
    .catch(function (e) { if (online) return server(); throw e; });
  get.then(function (r) { return r.blob(); }).then(function (b) {
    if (turn !== speechTurn) return;
    if (speechUrl) URL.revokeObjectURL(speechUrl);
    speechUrl = URL.createObjectURL(b);
    speechAudio.src = speechUrl;
    return speechAudio.play();
  }).catch(fallback);
}
// A plain POST to the app's server; an answer other than 200 becomes an error with its status.
function serverPost(path, body, ms) {
  var ctrl = window.AbortController ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 12000);
  return fetch(ASSIST_URL.replace(/\/$/, '') + path, { method: 'POST', headers: serverHeaders(path), body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { clearTimeout(timer); if (r.status === 402) licLost(); if (!r.ok) { var e = new Error('http'); e.status = r.status; throw e; } return r; },
      function (e) { clearTimeout(timer); throw e; });
}
function onHelpClick(e) {
  if (onSafetyClick(e)) return;
  var g = e.target.closest('[data-pgroup]');
  if (g) { phraseGroup = g.getAttribute('data-pgroup'); phraseQ = ''; bigPhrase = null; renderHelp(); return; }
  var b = e.target.closest('[data-say],[data-big]');
  if (!b) return;
  var k = b.getAttribute('data-say') || b.getAttribute('data-big'), p = phraseByKey(k);
  if (!p) return;
  if (b.hasAttribute('data-say')) { say(p.tr, 'tr', true); return; }
  bigPhrase = bigPhrase === k ? null : k;
  renderPhraseList();
  var box = $('phrase-list').querySelector('.show-big');
  if (box) box.scrollIntoView({ behavior: GLIDE, block: 'center' });
}
function onPhraseInput(e) {
  if (e.target.id !== 'phrase-q') return;
  phraseQ = e.target.value.trim(); bigPhrase = null;
  Array.prototype.forEach.call(document.querySelectorAll('#phrase-groups [data-pgroup]'), function (c) {
    c.setAttribute('aria-pressed', String(!phraseQ && c.getAttribute('data-pgroup') === phraseGroup));
  });
  renderPhraseList();
}

// ---------- Assistant (chat) and translator ----------
// Both need internet and the app's own small server, which holds the AI key (never the phone).
// Until ASSIST_URL is set, the screen works but says plainly that it is not ready.
// Google Maps Embed API key for the 360° street view. A browser key is public by design: in Google Cloud limit it to the
// Maps Embed API and to this site's address. Empty: only the link to Google Maps is shown.
var SV_KEY = '';
var ASSIST_URL = 'https://aigato.aigato.workers.dev';
var ASSIST_COOLDOWN_MS = 4000;
var TR_LANGS = [
  { c: 'en', tr: 'İngilizce', en: 'English', n: 'English' }, { c: 'ar', tr: 'Arapça', en: 'Arabic', n: 'العربية' },
  { c: 'ru', tr: 'Rusça', en: 'Russian', n: 'Русский' }, { c: 'de', tr: 'Almanca', en: 'German', n: 'Deutsch' },
  { c: 'fr', tr: 'Fransızca', en: 'French', n: 'Français' }, { c: 'es', tr: 'İspanyolca', en: 'Spanish', n: 'Español' },
  { c: 'it', tr: 'İtalyanca', en: 'Italian', n: 'Italiano' }, { c: 'fa', tr: 'Farsça', en: 'Persian', n: 'فارسی' },
  { c: 'az', tr: 'Azerbaycan Türkçesi', en: 'Azerbaijani', n: 'Azərbaycanca' }, { c: 'tk', tr: 'Türkmence', en: 'Turkmen', n: 'Türkmençe' },
  { c: 'uk', tr: 'Ukraynaca', en: 'Ukrainian', n: 'Українська' }, { c: 'zh', tr: 'Çince', en: 'Chinese', n: '中文' },
  { c: 'ja', tr: 'Japonca', en: 'Japanese', n: '日本語' }, { c: 'ko', tr: 'Korece', en: 'Korean', n: '한국어' }
];
var asst = { mode: 'chat', msgs: [], busy: false, last: 0, share: { plan: false, loc: false }, dir: 'to', from: 'auto', to: 'en', tr: null };
try {
  var savedAsst = JSON.parse(localStorage.getItem('rota-asst') || '{}');
  if (savedAsst.share) asst.share = { plan: !!savedAsst.share.plan, loc: !!savedAsst.share.loc };
  if (savedAsst.to) asst.to = savedAsst.to;
} catch (e) {}
function saveAsst() { try { localStorage.setItem('rota-asst', JSON.stringify({ share: asst.share, to: asst.to })); } catch (e) {} }
function asstState() { return !ASSIST_URL ? 'nobackend' : navigator.onLine ? 'ready' : 'offline'; }
function langName(c) { var l = TR_LANGS.filter(function (x) { return x.c === c; })[0]; return !l ? c : (lang === 'tr' || lang === 'en') ? l[lang] + ' · ' + l.n : l.n; }

// What the server may see: only what the user ticked. Location is rounded (3 decimals ≈ 100 m).
function asstContext() {
  var ctx = { lang: lang, today: new Date(Date.now() + 108e5).toISOString().slice(0, 10), weekday: istNow().getDay() };
  if (asst.share.plan && plan.stops.length) {
    var s = schedule();
    ctx.plan = s.items.filter(function (it) { return !it.done; }).map(function (it) { return { id: it.p.id, arrive: hhmm(it.arrive), day: it.arrive.getDay() }; });
  }
  if (asst.share.loc && myPos) {
    ctx.near = { lat: Math.round(myPos.lat * 1000) / 1000, lng: Math.round(myPos.lng * 1000) / 1000 };
    // Measured from the rounded place: distances from the exact one would give it away.
    ctx.nearby = DATA.places.map(function (p) { return { id: p.id, m: Math.round(haversineKm(ctx.near, p) * 10) * 100 }; }).sort(function (x, y) { return x.m - y.m; }).slice(0, 8);
  }
  return ctx;
}
// Headers of every call to the app's server. The phone's random number goes only together with an access code (the server
// ties a code to one phone with it). Without a code there is no number: start() removes an old one.
function serverHeaders(path) {
  var h = { 'Content-Type': 'application/json' }, lc = path === '/hit' ? null : licGet(), dev = lc || path === '/license' ? deviceId() : '';
  if (dev) h['X-Device'] = dev;   // never with the usage counter: it knows no one
  if (lc) h['X-License'] = lc.code;   // paid server features
  return h;
}
// ---------- Who writes the AI's answers ----------
// Google's free service may use what is written to improve its products and people may read it; it is for adults only. So the
// visitor chooses before the first question: 'g' = Google first (Cloudflare when Google is full), 'cf' = Cloudflare only.
var aiKept = '';   // when the phone keeps nothing (private window): good until the app is closed
function aiWho() { var v = aiKept; try { v = localStorage.getItem('rota-ai') || v; } catch (e) {} return v === 'g' || v === 'cf' ? v : ''; }
function withAi(body) { if (aiWho() === 'cf') body.ai = 'cf'; return body; }
function needAi(then, no) { if (aiWho()) then(); else askAiWho(then, no); }
function askAiWho(then, no) {
  if (document.querySelector('dialog.aiwho')) { if (no) no(); return; }
  var d = document.createElement('dialog'), done = false;
  if (!d.showModal) { aiKept = 'cf'; if (then) then(); return; }   // iPhones before iOS 15.4 cannot ask: the choice that gives Google nothing
  d.className = 'aiwho'; d.setAttribute('aria-labelledby', 'aiwho-h');
  d.innerHTML = '<h2 id="aiwho-h">' + esc(t('aiWhoH')) + '</h2><p><b>Google Gemini:</b> ' + esc(t('aiWhoG')) + '</p><p><b>Cloudflare:</b> ' + esc(t('aiWhoC')) + '</p>' +
    '<div class="aiwho-b"><button type="button" class="btn ghost" data-who="g">' + esc(t('aiYesG')) + '</button><button type="button" class="btn ghost" data-who="cf">' + esc(t('aiYesC')) + '</button></div>' +
    '<p class="where">' + esc(t('aiWhoNote')) + ' <a href="gizlilik.html' + (lang === 'tr' ? '' : '#' + lang) + '" target="_blank" rel="noopener">' + esc(t('catAiLink')) + '</a></p>';
  d.addEventListener('click', function (e) {
    var b = e.target.closest('[data-who]'); if (!b) return;
    aiKept = b.getAttribute('data-who'); try { localStorage.setItem('rota-ai', aiKept); } catch (x) {}
    done = true; d.close();
  });
  d.addEventListener('close', function () { d.remove(); if (done) { if (then) then(); } else if (no) no(); });
  document.body.appendChild(d); d.showModal();
}
// A random id for this phone, sent only with an access code (serverHeaders). It says nothing about the person.
function deviceId() {
  try {
    var id = localStorage.getItem('rota-device');
    if (!id) {
      id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + String(Math.random()).slice(2, 10);
      localStorage.setItem('rota-device', id);
    }
    return id;
  } catch (e) { return ''; }
}
// One request to the app's server. Errors come back as a short code the screen can explain.
function askServer(path, body) {
  if (path === '/chat') countUse('ask');
  var ctrl = window.AbortController ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 30000);
  return fetch(ASSIST_URL.replace(/\/$/, '') + path, {
    method: 'POST', headers: serverHeaders(path), body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined
  }).then(function (r) {
    if (r.status === 402) licLost();
    if (r.status === 429) return r.json().catch(function () { return {}; }).then(function (b) { throw new Error(/^(busy|day)$/.test(b.error) ? b.error : 'limit'); });
    if (!r.ok) throw new Error('error');
    return r.json();   // the time limit holds until the last byte
  }).then(function (d) { clearTimeout(timer); return d; }, function (e) { clearTimeout(timer); throw /^(busy|limit|day)$/.test(e.message) ? e : new Error('error'); });
}
// The cat's question: the answer arrives in pieces. on(o) gets {t} text, {act, input}, {reset}.
function askStream(body, on) {
  countUse('ask');
  var ctrl = window.AbortController ? new AbortController() : null, timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 40000);
  return fetch(ASSIST_URL.replace(/\/$/, '') + '/chat', { method: 'POST', headers: serverHeaders('/chat'), body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
    if (r.status === 402) licLost();
    if (r.status === 429) return r.json().catch(function () { return {}; }).then(function (b) { throw new Error(/^(busy|day)$/.test(b.error) ? b.error : 'limit'); });
    if (!r.ok) throw new Error('error');
    // An older server answers in one piece.
    if (!/ndjson/.test(r.headers.get('Content-Type') || '') || !r.body) return r.json().then(function (d) { on({ t: String(d.reply || '') }); });
    var reader = r.body.getReader(), td = new TextDecoder(), rest = '', ended = false;
    function lines(last) {
      var p = rest.split('\n'); rest = last ? '' : p.pop();
      p.forEach(function (s) { if (!s.trim()) return; var o = JSON.parse(s); if (o.err) throw new Error(o.err === 'busy' ? 'busy' : 'error'); if (o.end) ended = true; else on(o); });
    }
    return (function pump() {
      return reader.read().then(function (x) {
        if (x.done) { lines(true); if (!ended) throw new Error('error'); return; }
        rest += td.decode(x.value, { stream: true }); lines(false); return pump();
      });
    })();
  }).then(function () { clearTimeout(timer); }, function (e) { clearTimeout(timer); throw /^(busy|limit|day)$/.test(e.message) ? e : new Error('error'); });
}
function asstErrKey(err) { return err.message === 'day' ? 'asstDay' : err.message === 'limit' ? 'asstLimit' : err.message === 'busy' ? 'asstBusy' : 'asstError'; }
function cooledDown() {
  if (Date.now() - asst.last < ASSIST_COOLDOWN_MS) return false;
  asst.last = Date.now(); return true;
}
function asstNote(key) { asst.msgs.push({ role: 'note', text: t(key) }); srSay(t(key)); }
function asstSend(text) {
  text = (text || '').trim();
  if (!text || asst.busy) return;
  var st = asstState();
  if (st === 'ready' && !aiWho()) { askAiWho(function () { asstSend(text); }, function () { var q = $('asst-q'); if (q && !q.value) q.value = text; }); return; }
  if (st === 'ready' && !cooledDown()) { asstNote('asstWait'); renderAssistant(); return; }   // the words stay in the box
  if ($('asst-q') && $('asst-q').value.trim() === text) $('asst-q').value = '';
  asst.msgs.push({ role: 'user', text: text });
  if (st !== 'ready') { asstNote(st === 'offline' ? 'asstOffline' : 'asstNoBackend'); renderAssistant(); return; }
  asst.busy = true; renderAssistant();
  var history = asst.msgs.filter(function (m) { return m.role === 'user' || m.role === 'assistant'; }).slice(-10)
    .map(function (m) { return { role: m.role, content: m.text }; });
  // The name of the place asked about, so the server sends its checked facts along. The names come with the cat's window;
  // when it was never opened they are fetched here (3 seconds at most, then the question goes without).
  Promise.race([window.RotaNames ? RotaNames.load() : 0, new Promise(function (ok) { setTimeout(ok, 3000); })]).then(function () {
    if (window.RotaCat && text.length < 520) history[history.length - 1].content += RotaCat.hint(text);
    return askServer('/chat', withAi({ messages: history, context: asstContext() }));
  }).then(function (r) {
    asst.msgs.push({ role: 'assistant', text: String(r.reply || '') }); srSay(String(r.reply || '').replace(/\*\*/g, ''));
  }, function (err) { asstNote(asstErrKey(err)); }).then(function () {
    asst.busy = false; renderAssistant();
  });
}
function asstTranslate(text) {
  text = (text || '').trim();
  if (!text) { asst.tr = { text: '', err: 'trEmpty' }; renderAssistant(); return; }
  if (asstState() === 'ready' && !aiWho()) { askAiWho(function () { asstTranslate(text); }); return; }
  var from = asst.dir === 'to' ? asst.from : 'tr', to = asst.dir === 'to' ? 'tr' : asst.to;
  // The phrasebook match runs on the phone, so there is always something useful offline.
  var tr = asst.tr = { text: text, from: from, to: to, matches: phraseMatches(text, 3), result: null, err: null };
  var st = asstState();
  if (st !== 'ready') { asst.tr.err = st === 'offline' ? 'asstOffline' : 'asstNoBackend'; renderAssistant(); return; }
  if (!cooledDown()) { asst.tr.err = 'asstWait'; renderAssistant(); return; }
  asst.busy = true; renderAssistant();
  askServer('/translate', withAi({ text: text, from: from, to: to })).then(function (r) {
    tr.result = String(r.text || '');
  }, function (err) { tr.err = asstErrKey(err); }).then(function () {
    asst.busy = false; renderAssistant();
  });
}
function renderAssistant() {
  var v = $('view-asistan'); if (!v || !DATA) return;
  var keep = { q: $('asst-q') ? $('asst-q').value : '', tx: $('tr-text') ? $('tr-text').value : (asst.tr ? asst.tr.text : '') };
  var st = asstState();
  var banner = st === 'ready' ? '' : '<div class="asst-banner"><p>' + esc(t(st === 'offline' ? 'asstOffline' : 'asstNoBackend')) + '</p>' +
    '<a class="btn ghost small" href="#yardim" data-goto="phrasebook">' + esc(t('asstToPhrasebook')) + '</a></div>';
  var html = leaveBtn() + '<h2 class="asst-h">' + esc(t('asstTitle')) + '</h2>' +
    '<div class="seg two" role="group"><button type="button" data-amode="chat" aria-pressed="' + (asst.mode === 'chat') + '">' + esc(t('asstChat')) + '</button>' +
    '<button type="button" data-amode="translate" aria-pressed="' + (asst.mode === 'translate') + '">' + esc(t('asstTranslate')) + '</button></div>' + banner;
  if (asst.mode === 'chat') {
    html += '<div class="bubbles" id="bubbles"><div class="msg bot">' + esc(t('asstHello')) + '</div>' +
      asst.msgs.map(function (m) {
        // Answers may mark words as **bold**; show that as bold, everything else as plain escaped text.
        var body = m.role === 'assistant' ? esc(m.text).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>') : esc(m.text);
        return '<div class="msg ' + (m.role === 'user' ? 'me' : m.role === 'assistant' ? 'bot' : 'note') + '" dir="auto">' + body + '</div>';
      }).join('') + (asst.busy ? '<div class="msg bot wait">' + esc(t('asstThinking')) + '</div>' : '') + '</div>';
    if (!asst.msgs.length) html += '<div class="chips">' + ['asstSug1', 'asstSug2', 'asstSug3'].map(function (k) {
      return '<button type="button" class="chip small" data-sug="' + k + '">' + esc(t(k)) + '</button>'; }).join('') + '</div>';
    html += '<form class="asst-form" id="asst-form"><textarea id="asst-q" rows="2" maxlength="600" placeholder="' + esc(t('asstPlaceholder')) + '" aria-label="' + esc(t('asstPlaceholder')) + '"></textarea>' + micBtn('asst-q', 'app') +
      '<button class="btn" type="submit"' + (asst.busy ? ' disabled' : '') + '>' + esc(t('asstSend')) + '</button></form>' +
      '<div class="consent"><label><input type="checkbox" data-share="plan"' + (asst.share.plan ? ' checked' : '') + '> ' + esc(t('asstSharePlan')) + '</label>' +
      '<label><input type="checkbox" data-share="loc"' + (asst.share.loc ? ' checked' : '') + '> ' + esc(t('asstShareLoc')) + '</label>' +
      '<p class="where">' + esc(t('asstShareNote')) + '</p></div>' +
      (asst.msgs.length ? '<button type="button" class="back" data-aclear="1">' + esc(t('asstClear')) + '</button>' : '');
  } else {
    var opts = (asst.dir === 'to' ? '<option value="auto">' + esc(t('trAuto')) + '</option>' : '') + TR_LANGS.map(function (l) {
      var sel = (asst.dir === 'to' ? asst.from : asst.to) === l.c;
      return '<option value="' + l.c + '"' + (sel ? ' selected' : '') + '>' + esc(langName(l.c)) + '</option>';
    }).join('');
    html += '<div class="seg two" role="group"><button type="button" data-dir="to" aria-pressed="' + (asst.dir === 'to') + '">' + esc(t('trToTr')) + '</button>' +
      '<button type="button" data-dir="from" aria-pressed="' + (asst.dir === 'from') + '">' + esc(t('trFromTr')) + '</button></div>' +
      '<div class="field"><label for="tr-lang">' + esc(t('trLang')) + '</label><select id="tr-lang">' + opts + '</select></div>' +
      '<form class="field" id="tr-form" style="margin-top:10px"><label for="tr-text">' + esc(t('trInput')) + '</label>' +
      '<textarea id="tr-text" maxlength="1000" placeholder="' + esc(t('trInputPh')) + '"></textarea>' +
      '<div class="row">' + micBtn('tr-text', 'trsrc') + '<button class="btn" type="submit" style="flex:1"' + (asst.busy ? ' disabled' : '') + '>' + esc(asst.busy ? t('asstThinking') : t('trGo')) + '</button></div></form>' +
      (SpeechRec ? '<p class="where">' + esc(t('micHint')) + '</p>' : '');
    var r = asst.tr;
    if (r) {
      if (r.result) {
        html += '<div class="tr-out"><span class="label">' + esc(t('trResult')) + ' · ' + esc(r.to === 'tr' ? 'Türkçe' : langName(r.to)) + '</span><p class="tr-big" dir="auto">' + esc(r.result) + '</p>' +
          '<div class="hactions"><button type="button" class="btn ghost small" data-trsay="1">' + esc(t('trSay')) + '</button></div></div>';
      }
      if (r.err) html += '<p class="msg note" style="margin-top:12px">' + esc(t(r.err)) + '</p>';
      if (r.matches) {
        html += '<div class="hsec tr-matches"><p class="label" style="padding:10px 14px 0">' + esc(t('trMatches')) + '</p>' +
          (r.matches.length ? r.matches.map(phraseRow).join('') : '<p class="where hitem">' + esc(t('trNoMatch')) + '</p>') + '</div>';
      }
    }
  }
  html += '<p class="where asst-privacy">' + esc(t('asstPrivacy')) + '</p><button type="button" class="back" data-ai>' + esc(aiWho() ? t('aiNow', { a: aiWho() === 'g' ? 'Google Gemini' : 'Cloudflare' }) : t('aiWhoH')) + '</button>';
  v.innerHTML = html;
  if ($('asst-q')) $('asst-q').value = keep.q;
  if ($('tr-text')) $('tr-text').value = keep.tx;
  var bub = $('bubbles'); if (bub && asst.msgs.length) bub.lastElementChild.scrollIntoView({ block: 'nearest' });
}
// Opens Help at one part of it. The screen comes first: a hidden part has no place to scroll to.
// The focus goes along for a screen reader: to the title where there is one, because on the whole phrasebook it would read out every phrase.
function openHelpAt(part, block) {
  location.hash = '#yardim'; show(); renderHelp();
  var el = $('view-yardim').querySelector(part); if (!el) return;
  (el.querySelector('summary') || el).focus({ preventScroll: true }); el.scrollIntoView({ block: block });
}
function onAsstClick(e) {
  var el = e.target.closest('[data-amode],[data-sug],[data-dir],[data-aclear],[data-trsay],[data-say],[data-big],[data-goto],[data-ai]');
  if (!el) return;
  if (el.hasAttribute('data-ai')) { askAiWho(renderAssistant); return; }
  if (el.hasAttribute('data-goto')) { bigPhrase = null; phraseQ = ''; openHelpAt('#phrasebook', 'start'); return; }
  if (el.hasAttribute('data-amode')) { asst.mode = el.getAttribute('data-amode'); renderAssistant(); return; }
  if (el.hasAttribute('data-sug')) { $('asst-q').value = t(el.getAttribute('data-sug')); $('asst-q').focus(); return; }
  if (el.hasAttribute('data-dir')) { asst.dir = el.getAttribute('data-dir'); asst.tr = null; renderAssistant(); return; }
  if (el.hasAttribute('data-aclear')) { asst.msgs = []; renderAssistant(); return; }
  if (el.hasAttribute('data-trsay')) { say(asst.tr.result, asst.tr.to, false); return; }
  var p = phraseByKey(el.getAttribute('data-say') || el.getAttribute('data-big'));
  if (!p) return;
  if (el.hasAttribute('data-say')) { say(p.tr, 'tr', true); return; }
  // "Show" from the translator opens the same big card in the phrasebook.
  bigPhrase = el.getAttribute('data-big'); phraseQ = ''; phraseGroup = bigPhrase.split(':')[0];
  openHelpAt('.show-big', 'center');
}
function onAsstChange(e) {
  var s = e.target.getAttribute('data-share');
  if (s) { asst.share[s] = e.target.checked; saveAsst(); return; }
  if (e.target.id === 'tr-lang') {
    if (asst.dir === 'to') asst.from = e.target.value; else { asst.to = e.target.value; saveAsst(); }
  }
}
function onAsstSubmit(e) {
  e.preventDefault();
  if (e.target.id === 'asst-form') asstSend($('asst-q').value);
  if (e.target.id === 'tr-form') asstTranslate($('tr-text').value);
}
function onAsstKey(e) {
  // Enter sends, Shift+Enter makes a new line (chat box only).
  if (e.target.id === 'asst-q' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('asst-form').requestSubmit ? $('asst-form').requestSubmit() : onAsstSubmit({ preventDefault: function () {}, target: $('asst-form') }); }
}

// ---------- Rail: lines on the map and "which train, which direction" ----------
// data/rail.json is built by tools/build-rail.mjs from Metro İstanbul and İBB open data.
// In Istanbul the platform direction is signed with the line's LAST station, so every ride step
// names that station: "take M2 from the platform signed Hacıosman".
var RAIL = null, railIdx = null, railSel = { from: '', to: '' }, railResult = null;
var railWait = null;
function loadRail() {
  return railWait = railWait || fetch('data/rail.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { fetch('data/rail-exits.json').then(function (r) { return r.json(); }).then(function (x) { EXITS = x.e; }).catch(function () {}); RAIL = d; buildRailIndex(); renderRail(); renderAir(); if (overlaysReady) addRailLayers(); renderPlan(); if (currentTab === 'plan') drawPlan(); })
    .catch(function () { RAIL = null; railWait = null; renderRail(); setTimeout(function () { if (!RAIL) loadRail(); }, 15000); });   // "loading" stays true: it goes on trying
}
function railLine(id) { return railIdx.lines[id]; }
function lineLabel(l) { return l.label || l.id; }
function buildRailIndex() {
  var lines = {}, stops = {}, adj = {};
  RAIL.lines.forEach(function (l) {
    lines[l.id] = l;
    l.stations.forEach(function (s, i) {
      var k = l.id + ':' + i;
      adj[k] = [];
      (stops[s.n] = stops[s.n] || { n: s.n, c: s.c, nodes: [] }).nodes.push(k);
    });
  });
  RAIL.lines.forEach(function (l) {
    var hop = l.type && l.type.tr === 'Tramvay' ? 1.5 : l.stations.length === 2 ? 3 : 2;   // minutes, an estimate
    for (var i = 0; i < l.stations.length - 1; i++) {
      // Far stations take longer (M11 runs fast between its few stops).
      var p0 = l.stations[i].c, p1 = l.stations[i + 1].c, far = haversineKm({ lng: p0[0], lat: p0[1] }, { lng: p1[0], lat: p1[1] }) / (l.id === 'M11' ? 1.15 : 0.7), w = Math.max(hop, Math.round(far * 10) / 10);
      if (l.mins) w = l.mins[i + 1] - l.mins[i];                          // official minutes
      adj[l.id + ':' + i].push({ to: l.id + ':' + (i + 1), w: w, ride: true });
      if (!l.loop) adj[l.id + ':' + (i + 1)].push({ to: l.id + ':' + i, w: w, ride: true });
    }
    if (l.loop) adj[l.id + ':' + (l.stations.length - 1)].push({ to: l.id + ':0', w: hop, ride: true });
  });
  RAIL.transfers.forEach(function (t) {
    var w = 4 + t[4] / 70, a = t[0] + ':' + t[1], b = t[2] + ':' + t[3];
    adj[a].push({ to: b, w: w, m: t[4] }); adj[b].push({ to: a, w: w, m: t[4] });
  });
  railIdx = { lines: lines, stops: stops, adj: adj };
}
function nodeStation(k) { var p = k.split(':'); return railLine(p[0]).stations[+p[1]]; }
function nearestStop(pt) {
  var best = null, bd = Infinity;
  Object.keys(railIdx.stops).forEach(function (n) {
    var s = railIdx.stops[n], d = haversineKm({ lat: pt.lat, lng: pt.lng }, { lat: s.c[1], lng: s.c[0] });
    if (d < bd) { bd = d; best = s; }
  });
  return { stop: best, km: bd };
}
// Shortest trip (estimated minutes) from any platform of one stop to any platform of another.
// from / to: one station, or a list [{stop, c}] of stations with the minutes it takes to get there (the cheapest whole trip wins).
function railRoute(fromStop, toStop) {
  var list = function (x) { return x.nodes ? [{ stop: x, c: 0 }] : x; };
  // Stations are grouped by name, and a few names are used twice far apart (Yenimahalle on M3 and on Marmaray): only the platforms here count.
  var here = function (e) { return e.stop.nodes.filter(function (k) { return haversineKm(ptOf(nodeStation(k).c), ptOf(e.stop.c)) < 1; }); };
  var dist = {}, prev = {}, done = {}, targets = {}, start = {}, u = null, best = Infinity;
  list(toStop).forEach(function (e) { here(e).forEach(function (k) { if (!targets[k] || e.c < targets[k].c) targets[k] = e; }); });
  list(fromStop).forEach(function (e) { here(e).forEach(function (k) { if (!(k in dist) || e.c < dist[k]) { dist[k] = e.c; start[k] = e; } }); });
  for (;;) {
    var v = null;
    Object.keys(dist).forEach(function (k) { if (!done[k] && (v === null || dist[k] < dist[v])) v = k; });
    if (v === null || dist[v] >= best) break;
    if (targets[v] && dist[v] + targets[v].c < best) { best = dist[v] + targets[v].c; u = v; }
    done[v] = true;
    railIdx.adj[v].forEach(function (e) {
      var nd = dist[v] + e.w;
      if (dist[e.to] === undefined || nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = { from: v, e: e }; }
    });
  }
  if (u === null) return null;
  var path = [u];
  while (prev[path[0]]) path.unshift(prev[path[0]].from);
  // Turn the node path into ride and walk steps.
  var steps = [], i = 0;
  while (i < path.length - 1) {
    var a = path[i].split(':'), b = path[i + 1].split(':');
    if (a[0] === b[0]) {
      var j = i + 1;
      while (j < path.length - 1 && path[j + 1].split(':')[0] === a[0]) j++;
      steps.push({ ride: true, line: a[0], from: +a[1], to: +path[j].split(':')[1], min: dist[path[j]] - dist[path[i]] });
      i = j;
    } else {
      steps.push({ walk: true, from: path[i], to: path[i + 1], m: prev[path[i + 1]].e.m || 0, min: dist[path[i + 1]] - dist[path[i]] });
      i++;
    }
  }
  // Changing between platforms of the very same station (e.g. M1A/M1B at Otogar) is not a real step.
  steps = steps.filter(function (s) { return !(s.walk && s.m === 0 && nodeStation(s.from).n === nodeStation(s.to).n); });
  return { steps: steps, min: Math.round(dist[u] - dist[path[0]]), a: start[path[0]], b: targets[u] };
}
// The station the train is heading to: that is what the platform sign says.
function rideDirection(l, from, to) {
  if (l.loop) return null;
  return to > from ? l.stations[l.stations.length - 1].n : l.stations[0].n;
}
// Other lines that run the same stretch (M1A and M1B share Yenikapı–Otogar).
function rideAlternatives(step) {
  var l = railLine(step.line), a = l.stations[step.from].n, b = l.stations[step.to].n, out = [];
  RAIL.lines.forEach(function (o) {
    if (o.id === l.id) return;
    var ia = -1, ib = -1;
    o.stations.forEach(function (s, i) { if (s.n === a) ia = i; if (s.n === b) ib = i; });
    if (ia >= 0 && ib >= 0 && Math.abs(ib - ia) === Math.abs(step.to - step.from)) out.push({ line: o, dir: rideDirection(o, ia, ib) });
  });
  return out;
}
function textOn(hex) {
  // Black or white, whichever is easier to read on it (WCAG luminance): one of the two always reaches 4.5.
  var c = parseInt(hex.slice(1), 16), l = [c >> 16, (c >> 8) & 255, c & 255].map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] > 0.179 ? '#000000' : '#FFFFFF';
}
function lineBadge(l) {
  return '<span class="lbadge" style="background:' + esc(l.color) + ';color:' + textOn(l.color) + '">' + esc(lineLabel(l)) + '</span>';
}
function minutesOfDay(hhmm) { var p = String(hhmm || '').split(':'); return p.length === 2 ? (+p[0]) * 60 + (+p[1]) : null; }
function lineRunningNow(l) { var d = istNow(); return lineRunsAt(l, d.getHours() * 60 + d.getMinutes()); }
function lineRunsAt(l, now) {
  now = now % 1440;
  if (!l.hours) return now < 360 ? false : null;   // hours not known (no official page gives them): not offered between midnight and 6
  var f = minutesOfDay(l.hours.first), last = minutesOfDay(l.hours.last);
  if (f === null || last === null) return null;
  if (last < f) last += 24 * 60;                  // last train after midnight
  if (now < f && now + 24 * 60 <= last) return true;
  return now >= f && now <= last;
}

// What the user can pick: "my location", places from the app, or any station.
function railChoices() {
  var out = [];
  Object.keys(railIdx.stops).sort(function (a, b) { return a.localeCompare(b, 'tr'); }).forEach(function (n) {
    var lines = railIdx.stops[n].nodes.map(function (k) { return lineLabel(railLine(k.split(':')[0])); })
      .filter(function (x, i, arr) { return arr.indexOf(x) === i; });
    // Extra words people actually type: the new airport is "İstanbul Havalimanı"; the old Atatürk airport has no passenger flights.
    var hint = /^İstanbul Havalimanı/.test(n) ? ' (' + t('railNewAirport') + ')' : /^Atatürk Havalimanı/.test(n) ? ' (' + t('railOldAirport') + ')' : '';
    out.push({ label: n + hint + ' · ' + lines.join(' '), kind: 'stop', stop: railIdx.stops[n] });
  });
  // Places also match their Turkish and English names (what people see on signs), whatever the app language.
  DATA.places.forEach(function (p) { out.push({ label: tx(p.name) + ' (' + t('railPlace') + ')', alt: p.name.tr + ' ' + p.name.en, kind: 'place', place: p }); });
  return out;
}
function findChoice(text) {
  if (!text) return null;
  if (text === t('railMe')) return { kind: 'me' };
  var all = railChoices(), f = fold(text).trim();
  return all.filter(function (c) { return c.label === text; })[0] ||
    all.filter(function (c) { return fold(c.label).indexOf(f) === 0 || fold(c.alt || '').indexOf(f) === 0; })[0] ||
    all.filter(function (c) { return fold(c.label + ' ' + (c.alt || '')).indexOf(f) >= 0; })[0] || null;
}
// Resolve a choice to a stop, plus the walk to/from it when the choice is a place or the user's position.
function resolveChoice(c) {
  if (!c) return null;
  if (c.kind === 'stop') return { stop: c.stop, label: c.stop.n };
  var pt = c.kind === 'place' ? { id: c.place.id, lat: c.place.lat, lng: c.place.lng } : myPos;
  if (!pt) return null;
  var near = nearestStop(pt);
  return { stop: near.stop, walkKm: near.km, label: c.kind === 'place' ? tx(c.place.name) : t('railMe'), pt: pt };
}

function renderRail() {
  var box = $('rail-box'); if (!box || !DATA) return;
  if (!RAIL || !railIdx) { box.innerHTML = '<p class="where">' + esc(t('railLoading')) + '</p>'; return; }
  var opts = railChoices().map(function (c) { return '<option value="' + esc(c.label) + '">'; }).join('');
  var html = '<h3 class="rail-h">' + esc(t('railTitle')) + '</h3><p class="where">' + esc(t('railIntro')) + '</p>' +
    '<datalist id="rail-list"><option value="' + esc(t('railMe')) + '">' + opts + '</datalist>' +
    '<div class="field"><label for="rail-from">' + esc(t('railFrom')) + '</label><div class="row">' +
    '<input id="rail-from" list="rail-list" autocomplete="off" placeholder="' + esc(t('railPh')) + '" value="' + esc(railSel.from) + '">' +
    micBtn('rail-from', 'tr') + '<button type="button" class="btn ghost small" id="rail-me">' + esc(t('railUseMe')) + '</button></div></div>' +
    '<div class="field"><label for="rail-to">' + esc(t('railTo')) + '</label><div class="row">' +
    '<input id="rail-to" list="rail-list" autocomplete="off" placeholder="' + esc(t('railPh')) + '" value="' + esc(railSel.to) + '">' +
    micBtn('rail-to', 'tr') + '<button type="button" class="btn ghost small" id="rail-swap" aria-label="' + esc(t('railSwap')) + '">⇅</button></div></div>' +
    '<button type="button" class="btn" id="rail-go">' + esc(t('railGo')) + '</button>' +
    '<div id="rail-result" aria-live="polite"></div>' +
    '<p class="src">' + esc(t('railSource', { d: fmtDate(RAIL.updated) })) + '</p>';
  box.innerHTML = html;
  renderRailResult();
}
function renderRailResult() {
  var box = $('rail-result'); if (!box) return;
  var r = railResult;
  if (!r) { box.innerHTML = ''; return; }
  if (r.err) { box.innerHTML = '<p class="msg note" style="margin-top:12px">' + esc(t(r.err)) + '</p>'; return; }
  box.innerHTML = railStepsHtml(r);
}
// A rail trip as a timeline, like the big map apps: stations with clock times, walks as dots, rides as a bar in the
// line's colour with the platform sign and the stops in between. Used by the Transport finder and a place's directions.
// Tap a station: the map goes there.
function clockIn(min) {
  var d = istNow(), m = d.getHours() * 60 + d.getMinutes() + Math.round(min);
  return ('0' + Math.floor(m / 60) % 24).slice(-2) + ':' + ('0' + m % 60).slice(-2);
}
function railStepsHtml(r) {
  var rides = r.steps.filter(function (s) { return s.ride; }), at = 0;
  var walkIcon = '<span class="rwalk" aria-hidden="true">🚶</span>';
  var chips = (r.startWalk ? [walkIcon] : []).concat(rides.map(function (s) { return lineBadge(railLine(s.line)); }), r.endWalk ? [walkIcon] : []);
  var node = function (name, c, color, tag) { return tlNode(name, c, color, tag, clockIn(at)); };
  var seg = function (cls, color, inner) { return '<li class="tl-seg ' + cls + '" style="--c:' + esc(color || 'var(--muted)') + '"><span class="tl-bar"></span><div>' + inner + '</div></li>'; };
  var walkSeg = function (w) { return seg('walk', '', '<span>' + walkIcon + ' ' + esc(t('railWalkSeg', { min: w.min, m: w.m })) + '</span>' + (w.far ? '<p class="warn-line">' + esc(t('railFar')) + '</p>' : '')); };
  var html = '<div class="rail-sum"><div class="rchips">' + chips.join('<span class="rsep" aria-hidden="true">›</span>') + '</div>' +
    '<div class="rtime"><b>' + esc(t('railSummary', { m: r.total, n: Math.max(0, rides.length - 1) })) + '</b><small>' + esc(t('railArrive', { t: clockIn(r.total) })) + '</small></div></div><ol class="tl">';
  var a = r.ends && r.ends.a.pt, b = r.ends && r.ends.b.pt;
  if (r.startWalk) { html += node(r.startWalk.from, a ? [a.lng, a.lat] : null) + walkSeg(r.startWalk); at += r.startWalk.min; }
  r.steps.forEach(function (s) {
    if (s.walk) {
      var lb = railLine(s.to.split(':')[0]);
      html += seg('walk', '', '<span>↔ ' + esc(t('railChangeSeg', { line: lineLabel(lb), min: Math.max(1, Math.round(s.min || 0)), m: Math.max(10, Math.round(s.m / 10) * 10) })) + '</span>');
      at += s.min || 0;
      return;
    }
    var l = railLine(s.line), dir = rideDirection(l, s.from, s.to);
    var n = l.loop ? (s.to - s.from + l.stations.length) % l.stations.length : Math.abs(s.to - s.from);
    var alts = rideAlternatives(s), run = lineRunningNow(l), between = [];
    if (!l.loop) { var st = s.from < s.to ? 1 : -1; for (var k = s.from + st; k !== s.to; k += st) between.push(l.stations[k].n); }
    var from = l.stations[s.from], to = l.stations[s.to];
    html += node(from.n, from.c, l.color, t('railBoard'));
    var stops = t('railStopsN', { n: n, min: Math.max(1, Math.round(s.min || 0)) });
    html += seg('ride', l.color,
      '<div class="rhead">' + lineBadge(l) + alts.map(function (x) { return ' ' + lineBadge(x.line); }).join('') + ' <span>' + esc(tx(l.name)) + '</span></div>' +
      (dir ? '<div class="sign" aria-label="' + esc(t('railSignLabel')) + '"><small>' + esc(t('railSignLabel')) + '</small><b><span class="flip">→</span> ' + esc(dir) + '</b>' +
        alts.filter(function (x) { return x.dir && x.dir !== dir; }).map(function (x) { return '<b class="alt">' + esc(t('railOr')) + ' <span class="flip">→</span> ' + esc(x.dir) + '</b>'; }).join('') + '</div>'
        : '<div class="sign"><b>' + esc(t('railLoop')) + '</b></div>') +
      (between.length ? '<details><summary>' + esc(stops) + '</summary><p class="where">' + esc(between.join(' · ')) + '</p></details>' : '<p class="where">' + esc(stops) + '</p>') +
      (l.id === 'M11' ? '<p class="where">' + esc(t('aiM11')) + '</p>' : l.hours ? '<p class="where">' + esc(t('railHours', { f: l.hours.first, l: l.hours.last })) + '</p>' : '') +
      (run === false ? '<p class="warn-line">' + esc(t('railNotNow')) + '</p>' : '') +
      (l.orderComputed ? '<p class="where">' + esc(t('railComputed')) + '</p>' : ''));
    at += s.min || 0;
    html += node(to.n, to.c, l.color, t('railOff'));
  });
  if (r.endWalk) { html += walkSeg(r.endWalk); at = r.total; html += node(r.endWalk.to, b ? [b.lng, b.lat] : null); }
  html += '</ol><p class="where">' + esc(t('railTip')) + '</p>';
  return html;
}
function walkInfo(from, to, k) { var m = Math.round(k * 1300 / 10) * 10; return { from: from, to: to, m: m, min: Math.max(1, Math.round(m / 75)), far: k > 2 }; }
function railGo() {
  railSel.from = $('rail-from').value.trim(); railSel.to = $('rail-to').value.trim();
  var cf = findChoice(railSel.from), ct = findChoice(railSel.to);
  if (!cf || !ct) { railResult = { err: 'railPick' }; renderRailResult(); return; }
  if ((cf.kind === 'me' || ct.kind === 'me') && !myPos) {
    if (!navigator.geolocation) { railResult = { err: 'railNoPos' }; renderRailResult(); return; }
    railResult = { err: 'railLocating' }; renderRailResult();
    navigator.geolocation.getCurrentPosition(function (p) { myPos = { lat: p.coords.latitude, lng: p.coords.longitude }; if (map) setMe(); railGo(); },
      function () { railResult = { err: 'railNoPos' }; renderRailResult(); }, { enableHighAccuracy: true, timeout: 10000 });
    return;
  }
  var a = resolveChoice(cf), b = resolveChoice(ct);
  if (!a || !b) { railResult = { err: 'railPick' }; renderRailResult(); return; }
  if (a.stop === b.stop) { railResult = { err: 'railSame' }; renderRailResult(); return; }
  var r = railRoute(a.stop, b.stop);
  if (!r) { railResult = { err: 'railNone' }; renderRailResult(); return; }
  r.startWalk = a.walkKm !== undefined ? walkInfo(a.label, a.stop.n, a.walkKm) : null;
  r.endWalk = b.walkKm !== undefined ? walkInfo(b.stop.n, b.label, b.walkKm) : null;
  r.total = r.min + (r.startWalk ? r.startWalk.min : 0) + (r.endWalk ? r.endWalk.min : 0);
  r.ends = { a: a, b: b };
  railResult = r; renderRailResult(); drawRailRoute(r);
}

// ---------- Rail on the map ----------
function railLinesGeoJSON() {
  return { type: 'FeatureCollection', features: RAIL.lines.filter(function (l) { return l.geom && l.geom.length; }).map(function (l) {
    return { type: 'Feature', properties: { id: l.id, color: l.color }, geometry: { type: 'MultiLineString', coordinates: l.geom } };
  }) };
}
function railStationsGeoJSON() {
  return { type: 'FeatureCollection', features: Object.keys(railIdx.stops).map(function (n) {
    var s = railIdx.stops[n], l = railLine(s.nodes[0].split(':')[0]);
    return { type: 'Feature', properties: { n: n, color: l.color }, geometry: { type: 'Point', coordinates: s.c } };
  }) };
}
function addRailLayers() {
  if (!map || !RAIL || !railIdx || map.getSource('rail-lines')) return;
  map.addSource('rail-lines', { type: 'geojson', data: railLinesGeoJSON() });
  map.addLayer({ id: 'rail-lines', type: 'line', source: 'rail-lines', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.7, 17, 0.45], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 2.5, 17, 3] } }, 'route-line');
  map.addSource('rail-route', { type: 'geojson', data: emptyFC(), attribution: ORS_CREDIT });
  map.addLayer({ id: 'rail-inside', type: 'line', source: 'rail-route', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['has', 'inside']], layout: { 'line-cap': 'round' },
    paint: { 'line-color': isDark() ? '#BDC1C6' : '#5F6368', 'line-width': 3, 'line-dasharray': [1, 1.2] } }, 'route-line');
  map.addLayer({ id: 'rail-inside-label', type: 'symbol', source: 'rail-route', filter: ['has', 'lab'],
    layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'lab'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-offset': [0, -0.9], 'text-allow-overlap': true },
    paint: { 'text-color': isDark() ? '#E8EAED' : '#3C4043', 'text-halo-color': isDark() ? '#0E1215' : '#FFFFFF', 'text-halo-width': 2 } });
  map.addLayer({ id: 'rail-walk', type: 'line', source: 'rail-route', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['has', 'walk'], ['!', ['has', 'inside']]], layout: { 'line-cap': 'round' },
    paint: { 'line-color': isDark() ? '#8AB4F8' : '#1A73E8', 'line-width': 7, 'line-dasharray': [0.1, 1.5] } }, 'route-line');
  var RIDE = { filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['has', 'walk']]], layout: { 'line-cap': 'round', 'line-join': 'round' } };
  map.addLayer(Object.assign({ id: 'rail-route-case', type: 'line', source: 'rail-route',
    paint: { 'line-color': isDark() ? '#0E1215' : '#FFFFFF', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 7, 15, 11] } }, RIDE), 'route-line');
  map.addLayer(Object.assign({ id: 'rail-route', type: 'line', source: 'rail-route',
    paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 7] } }, RIDE), 'route-line');
  map.addSource('rail-stations', { type: 'geojson', data: railStationsGeoJSON() });
  map.addLayer({ id: 'rail-st', type: 'circle', source: 'rail-stations', minzoom: 12,
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 6], 'circle-color': '#FFFFFF', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2 } }, 'route-line');
  map.addLayer({ id: 'rail-st-label', type: 'symbol', source: 'rail-stations', minzoom: 13.5,
    layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13.5, 11, 17, 15], 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true },
    paint: { 'text-color': '#1A1A1A', 'text-halo-color': '#FFFFFF', 'text-halo-width': 2 } }, 'route-line');
  // The airport stations carry their line and name already far out.
  var airSt = [];
  RAIL.lines.forEach(function (l) { if (l.id === 'M11' || l.id === 'M4') l.stations.forEach(function (s) { if (/Havalimanı$/.test(s.n)) airSt.push({ type: 'Feature', properties: { n: l.id + ' · ' + s.n, color: l.color }, geometry: { type: 'Point', coordinates: s.c } }); }); });
  map.addSource('air-st', { type: 'geojson', data: { type: 'FeatureCollection', features: airSt } });
  map.addLayer({ id: 'air-st', type: 'symbol', source: 'air-st', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 14, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-allow-overlap': true }, paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#FFFFFF', 'text-halo-width': 2.5 } });
  map.addLayer({ id: 'rail-route-st', type: 'circle', source: 'rail-route', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': ['case', ['has', 'mid'], 4, 8], 'circle-color': '#FFFFFF', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': ['case', ['has', 'mid'], 2, 4] } }, 'places');
  map.addLayer({ id: 'route-off', type: 'circle', source: 'rail-route', filter: ['has', 'off'],
    paint: { 'circle-radius': 12, 'circle-radius-transition': { duration: 900 }, 'circle-color': 'rgba(26,115,232,0.22)', 'circle-stroke-color': '#1A73E8', 'circle-stroke-width': 2 } }, 'rail-route-st');
  map.addLayer({ id: 'rail-route-st-label', type: 'symbol', source: 'rail-route', filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'n']],
    layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 14, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true },
    paint: { 'text-color': '#1A1A1A', 'text-halo-color': '#FFFFFF', 'text-halo-width': 2 } }, 'places');
  if (railResult && railResult.steps) drawRailRoute(railResult);
  addTransitLayers();
  syncTransit();
}
// Tap a station: which lines stop there.
function showStationPopup(n) {
  var s = railIdx && railIdx.stops[n]; if (!s) return;
  var badges = s.nodes.map(function (k) { return railLine(k.split(':')[0]); }).filter(function (l, i, arr) { return arr.indexOf(l) === i; }).map(lineBadge).join(' ');
  showMapCard({ title: n, kind: t('stRail'), color: '#1F48A8', at: s.c, body: '<div style="margin-top:12px">' + badges + '</div>',
    photos: loadStationPhotos().then(function (d) { return commonsPhotos(d.rail && d.rail[n]); }) });
}
var railTurn = 0;
function clearRailFeatures() { if (map && map.getSource('rail-route')) map.getSource('rail-route').setData(emptyFC()); railDrawn = false; syncTransit(); }
// Like a maps app: thin metro/tram/Metrobüs lines and stations show on every tab; while a trip is drawn they step aside so only that trip shows.
var NET_LAYERS = ['rail-lines', 'rail-st', 'rail-st-label', 'air-st', 'tr-mini', 'tr-mb-case', 'tr-mb', 'tr-stop', 'tr-stop-label'], railDrawn = false;
function syncTransit() {
  if (!map) return;
  var vis = railDrawn ? 'none' : 'visible';
  NET_LAYERS.forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis); });
}
function clearRailRoute() { railTurn++; clearRailFeatures(); }
function drawRailRoute(r) {
  if (!map || !overlaysReady || !map.getSource('rail-route')) return;
  railDrawn = true; syncTransit();
  var turn = ++railTurn, feats = [], pts = [];
  (r.steps || []).forEach(function (s) {
    if (!s.ride) return;
    var l = railLine(s.line), coords = rideCoords(s);
    feats.push(lineFeature(coords, { color: l.color }));
    [l.stations[s.from], l.stations[s.to]].forEach(function (x) { feats.push({ type: 'Feature', properties: { color: l.color, n: x.n }, geometry: { type: 'Point', coordinates: x.c } }); });
    pts = pts.concat(coords);
  });
  var a = r.ends && r.ends.a.pt, b = r.ends && r.ends.b.pt;
  [a, b].forEach(function (p) { if (p) pts.push([p.lng, p.lat]); });
  map.getSource('rail-route').setData({ type: 'FeatureCollection', features: feats });
  // Walks follow the streets; they are added when the server answers.
  Promise.all(railWalks(r, a, b).map(walkFeature)).then(function (ws) {
    if (turn !== railTurn || !map || !map.getSource('rail-route')) return;
    map.getSource('rail-route').setData({ type: 'FeatureCollection', features: feats.concat.apply(feats, ws) });
  });
  if (pts.length) {
    var bd = new maplibregl.LngLatBounds(pts[0], pts[0]);
    pts.forEach(function (p) { bd.extend(p); });
    fitMap(bd, { padding: mapPadding(), maxZoom: 15 });
  }
}
function onRailClick(e) {
  if (e.target.id === 'rail-go') { railGo(); return; }
  if (e.target.id === 'rail-me') { $('rail-from').value = t('railMe'); return; }
  if (e.target.id === 'rail-swap') { var a = $('rail-from').value; $('rail-from').value = $('rail-to').value; $('rail-to').value = a; }
}

// ---------- Transport ----------
function renderTransportOptions() {
  ['from', 'to'].forEach(function (id) {
    var sel = $(id), cur = sel.value;
    var places = DATA.places.slice().sort(function (a, b) { return tx(a.name).localeCompare(tx(b.name), lang); });
    var opts = (myPos ? ['<option value="me">' + esc(t('myLocation')) + '</option>'] : []).concat(
      places.map(function (p) { return '<option value="' + p.id + '">' + esc(tx(p.name)) + ' (' + esc(p.district) + ')</option>'; }));
    sel.innerHTML = opts.join('');
    if (cur && sel.querySelector('option[value="' + cur + '"]')) sel.value = cur;
  });
  if (!$('from').dataset.init) { $('from').value = 'sultanahmet'; $('to').value = 'taksim'; $('from').dataset.init = '1'; setDistanceFromSelection(); }
}
function pointFor(v) { return v === 'me' ? myPos : place(v); }
function setDistanceFromSelection() {
  var a = pointFor($('from').value), b = pointFor($('to').value);
  if (!a || !b) return;
  var km = Math.max(1, Math.round(roadKm(a, b)));
  $('km').value = Math.min(km, Number($('km').max));
  calc();
}
function calc() {
  var f = DATA.fares;
  var km = Number($('km').value), wait = Number($('wait').value), fuel = Number($('fuel').value) || 0;
  $('km-val').textContent = km; $('wait-val').textContent = wait;
  var taxi = Math.max(f.taxi.min, f.taxi.start + km * f.taxi.perKm + (wait / 60) * f.taxi.perHourWait);
  var car = km * (f.car.litersPer100km / 100) * fuel;
  var ends = [pointFor($('from').value), pointFor($('to').value)], boat = ends.some(function (p) { return p && onIsland(p); });   // no road to the islands, no cars on them
  $('results').innerHTML = (boat ? '' :
    '<div class="result main"><strong>' + esc(t('taxi')) + '</strong><span class="amt">≈ ' + money(taxi) + '</span><span class="how">' +
      esc(t('taxiHow', { s: num(f.taxi.start, 2), k: num(f.taxi.perKm, 2), w: num(f.taxi.perHourWait, 2), m: num(f.taxi.min) })) + '</span></div>' +
    '<div class="result"><strong>' + esc(t('car')) + '</strong><span class="amt">≈ ' + money(car) + '</span><span class="how">' + esc(t('carHow', { l: f.car.litersPer100km })) + '</span></div>') +
    '<div class="result"><strong>' + esc(t('transit')) + '</strong>' +
      (f.transit ? '<span class="amt">' + num(f.transit.fullFare, 2) + ' TL <span style="font-size:13px">' + esc(t('perRide')) + '</span></span>'
                 : '<span class="amt" style="font-size:15px">' + esc(t('transitAmt')) + '</span>') +
      '<span class="how">' + esc(f.transit ? t('transitHow', { st: num(f.transit.studentFare, 2), single: num(f.transit.singleTicket), card: num(f.transit.cardPrice), ferry: num(f.transit.ferryKarakoyKadikoy, 2), d: fmtDate(f.transit.checked) }) : '') + '</span></div>';
  $('fare-src').innerHTML = esc(t('fareSrc', { d: fmtDate(f.taxi.checked) })) + ' <a href="' + esc(f.taxi.source) + '" target="_blank" rel="noopener">PDF</a>';
}

// ---------- Markets ----------
function renderMarkets() {
  var d = istNow().getDay();
  var sel = $('district'), cur = sel.value || 'all';
  var districts = DATA.markets.map(function (m) { return m.district; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
  sel.innerHTML = '<option value="all">' + esc(t('allDistricts')) + '</option>' + districts.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + '</option>'; }).join('');
  sel.value = cur;
  // A market can be held on several days (m.days); older data has a single m.day.
  function daysOf(m) { return m.days && m.days.length ? m.days : (m.day === null || m.day === undefined ? [] : [m.day]); }
  function nextIn(m) { var ds = daysOf(m); return ds.length ? Math.min.apply(null, ds.map(function (x) { return (x - d + 7) % 7; })) : 99; }
  var list = DATA.markets.filter(function (m) { return cur === 'all' || m.district === cur; }).sort(function (a, b) { return nextIn(a) - nextIn(b); });
  // One heading per day, today first; a market held on several days also says which.
  $('markets').innerHTML = list.length ? list.map(function (m, i) {
    var ds = daysOf(m), n = nextIn(m), head = i && nextIn(list[i - 1]) === n ? '' :
      '<h3 class="dayh' + (n ? '' : ' today') + '">' + esc(n === 99 ? t('unknownDay') : (n ? '' : t('today') + ', ') + dayName((d + n) % 7)) + '</h3>';
    return head + '<button type="button" class="market" data-market="' + esc(m.id) + '"><b>' + esc(tx(m.name)) + '</b><span class="where">' +
      esc(tx(m.where)) + ', ' + esc(m.district) + '</span><span>' + esc(tx(m.sells)) + '</span>' + (ds.length > 1 ? '<span class="where">' + esc(ds.map(dayName).join(', ')) + '</span>' : '') +
      (m.verified ? '' : '<span class="facts"><span class="fact check">' + esc(t('toVerify')) + '</span></span>') + '</button>';
  }).join('') : '<p class="where">' + esc(t('noMarkets')) + '</p>';
  Array.prototype.forEach.call($('markets').querySelectorAll('[data-market]'), function (el) {
    el.addEventListener('click', function () { openMarketOnMap(el.getAttribute('data-market')); });
  });
}

// ---------- Settings ----------
// On its own: the browser may offer the install at any moment, and drawing all settings again would drop the keyboard focus.
function renderInstall() {
  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  var isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('install').hidden = !installEvent || standalone;
  $('install-hint').textContent = standalone ? t('installed') : (installEvent ? '' : (isIos ? t('installIos') : t('installOther')));
}
function renderSettings() {
  $('swatches').innerHTML = Object.keys(PALETTES).map(function (k) {
    var p = PALETTES[k], c = isDark() ? p.dark : p.light;
    return '<button type="button" class="swatch" data-palette="' + k + '" aria-pressed="' + (prefs.palette === k ? 'true' : 'false') + '"><span class="dots">' +
      '<i style="background:' + c.primary + '"></i><i style="background:' + c.accent + '"></i><i style="background:' + c.bg + '"></i></span>' + esc(tx(p.name)) + '</button>';
  }).join('');
  Array.prototype.forEach.call($('swatches').querySelectorAll('[data-palette]'), function (el) {
    el.addEventListener('click', function () { prefs.palette = el.getAttribute('data-palette'); savePrefs(); onThemeChange(); });
  });
  var labels = { auto: t('themeAuto'), light: t('themeLight'), dark: t('themeDark') };
  Array.prototype.forEach.call($('theme-seg').querySelectorAll('button'), function (el) {
    var k = el.getAttribute('data-theme');
    el.textContent = labels[k];
    el.setAttribute('aria-pressed', prefs.theme === k ? 'true' : 'false');
  });
  renderInstall();
  if (window.RotaCat) {
    $('cat-set').innerHTML = '<p class="label">' + esc(t('catSetH')) + '</p>' + [['on', 'catShow'], ['sound', 'catSound']].map(function (x) {
      return '<label class="catopt"><input type="checkbox" data-cat="' + x[0] + '"' + (window.RotaCat.prefs[x[0]] ? ' checked' : '') + '> ' + esc(t(x[1])) + '</label>';
    }).join('') + '<p class="label" style="margin:14px 0 8px" id="cat-pick-h">' + esc(t('catPick')) + '</p><div class="swatches" id="cat-breeds" role="group" aria-labelledby="cat-pick-h">' + RotaCat.breeds.map(function (id) {
      return '<button type="button" class="swatch catbreed" data-breed="' + id + '" aria-pressed="' + (id === RotaCat.breed()) + '">' + RotaCat.still(id) + esc(t('catN_' + id)) + '</button>';
    }).join('') + '</div><p class="where" style="margin:10px 0" id="cat-about" aria-live="polite">' + esc(t('catD_' + RotaCat.breed())) + '</p><p class="where" id="cat-pack"></p><p class="where">' + esc(t('catTip')) + '</p><p class="where">' + esc(t('catSfx')) + ' ' + '<a target=\"_blank\" rel=\"noopener\" href=\"https://commons.wikimedia.org/wiki/File:Purring_cat_bertie.ogg\">jim_mowatt</a> (Public domain), <a target=\"_blank\" rel=\"noopener\" href=\"https://commons.wikimedia.org/wiki/File:Cat_making_noises_at_the_birds_outside.webm\">Ali T</a> (CC BY 2.0)' + '</p>';
    window.RotaCat.packRow($('cat-pack'), true);
    $('cat-set').onchange = function (e) { var k = e.target.getAttribute('data-cat'); if (k && k !== 'x') window.RotaCat.toggle(k, e.target.checked); };
    $('cat-breeds').onclick = function (e) {
      var b = e.target.closest('[data-breed]'); if (!b) return;
      RotaCat.pick(b.getAttribute('data-breed')); askFace();
      this.querySelectorAll('[data-breed]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      $('cat-about').textContent = t('catD_' + RotaCat.breed());
    };
    window.RotaCat.relabel();
  }
  renderHotel();
  $('about').textContent = t('about', { d: fmtDate(DATA.updated) });
}
function onThemeChange() {
  var wasDark = document.documentElement.style.colorScheme === 'dark';
  applyTheme();
  renderSettings();
  // The map's colours (route, stops, base map) follow the palette and theme.
  if (map) {
    if (wasDark !== isDark()) { resetMap(); }
    else if (overlaysReady) {
      var tk = tokens();
      map.setPaintProperty('route-line', 'line-color', tk.primary);
      map.setPaintProperty('route-stops', 'circle-color', tk.primary);
      map.setPaintProperty('route-num', 'text-color', tk['on-primary']);
    }
  }
}

// ---------- Reports ----------
// Where the phone's storage is full or blocked, the waiting reports are kept in memory: they still go out while the app is open.
var reportsMem = null;
function readReports() { if (reportsMem) return reportsMem; try { return JSON.parse(localStorage.getItem('rota-reports')).filter(Boolean); } catch (e) { return []; } }
function keepReports(list) { try { localStorage.setItem('rota-reports', JSON.stringify(list)); reportsMem = null; } catch (e) { reportsMem = list; } }
var REPORT_QUEUE = 20;
function saveReport(text, contact) {
  var list = readReports();
  list.push({ text: text, place: reportPlaceId, at: new Date().toISOString(), v: appV || undefined, contact: contact || undefined });
  reportPlaceId = null;
  if (list.length > REPORT_QUEUE) { list = list.slice(-REPORT_QUEUE); toast(t('reportDropped')); }   // a phone offline for long must not fill its storage
  keepReports(list);
  return list.length;
}
var reportPlaceId = null, reportSending = false;
// The app version (the sw.js CACHE name) goes with each report, so the owner can tell whether a fix had already shipped.
var appV = null;
if (window.caches) caches.keys().then(function (ks) { appV = ks.filter(function (k) { return /^rota-v\d+$/.test(k); }).sort(function (a, b) { return b.slice(6) - a.slice(6); })[0] || null; }, function () {});
// Sends the waiting reports to the app's server one by one. What could not be sent stays on the phone
// and is tried again when the app opens or the internet comes back.
function sendReports() {
  var list = readReports();
  if (!ASSIST_URL || !navigator.onLine || reportSending || !list.length) return Promise.resolve(list.length);
  reportSending = true;
  function next() {
    var cur = readReports();
    if (!cur.length) return Promise.resolve(0);
    var r = cur[0], all = String(r.text), at = all.lastIndexOf(' ', 1000), part = all.length > 1000 ? all.slice(0, at > 0 ? at : 1000) : all, ctl = window.AbortController ? new AbortController() : null, timer = ctl && setTimeout(function () { ctl.abort(); }, 20000);
    // A bad mobile connection must not leave the queue stuck at "Sending…" until the app is closed.
    return fetch(ASSIST_URL.replace(/\/$/, '') + '/report', { method: 'POST', headers: serverHeaders('/report'), signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({ text: part, lang: lang, place: r.place || undefined, at: r.at || r.date, v: r.v || appV || undefined, contact: r.contact ? String(r.contact).slice(0, 120) : undefined }) })
      .then(function (res) {
        clearTimeout(timer);
        // 400/413: the server will never take this one; keeping it would block every report after it.
        if (!res.ok && res.status !== 400 && res.status !== 413) throw new Error(res.status);
        // The server takes at most 1000 characters at a time: the rest of a long text goes next, nothing is cut off.
        cur = readReports(); var rest = all.slice(part.length).trim();
        if (rest) cur[0].text = rest; else cur.shift();
        keepReports(cur);
        return next();
      });
  }
  return next().catch(function () {}).then(function () { reportSending = false; return readReports().length; });
}

// ---------- Usage counter ----------
// The server keeps only daily totals per event (see gizlilik.html). Each event is sent at most once a day per phone,
// with no id and no place. Events of a day that could not be sent are dropped the next day.
var useSending = false;
function readUse() {
  var day = new Date(Date.now() + 108e5).toISOString().slice(0, 10), s = null;
  try { s = JSON.parse(localStorage.getItem('rota-hits') || 'null'); } catch (e) {}
  return s && s.day === day && Array.isArray(s.done) && Array.isArray(s.wait) ? s : { day: day, done: [], wait: [] };
}
// Monday of the current Istanbul week, e.g. 2026-12-07
function istWeek() { var d = new Date(Date.now() + 108e5); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
function countUse(e) {
  var s = readUse();
  if (s.done.indexOf(e) >= 0) return;
  s.done.push(e); s.wait.push(e);
  try { localStorage.setItem('rota-hits', JSON.stringify(s)); } catch (x) { return; }
  sendUse();
}
function sendUse() {
  var s = readUse(), sent = s.wait.slice();
  // localhost is the app on its maker's own computer, not a visitor; the live server takes that address and would count it.
  if (!ASSIST_URL || location.hostname === 'localhost' || !navigator.onLine || useSending || !sent.length) return;
  useSending = true;
  serverPost('/hit', { e: sent }).then(function () {
    var cur = readUse();
    cur.wait = cur.wait.filter(function (e) { return sent.indexOf(e) < 0; });
    try { localStorage.setItem('rota-hits', JSON.stringify(cur)); if (sent.indexOf('week') >= 0) localStorage.setItem('rota-week', istWeek()); } catch (x) {}
  }, function () {}).then(function () { useSending = false; if (readUse().wait.length && readUse().wait.length !== sent.length) sendUse(); });
}

// ---------- Text, language ----------
function renderText() {
  document.documentElement.lang = lang;
  renderOnb();
  TABS.forEach(function (k) { $('tab-' + k).querySelector('span').textContent = t('tab' + k.charAt(0).toUpperCase() + k.slice(1)); });
  $('offline').textContent = t('offline');
  $('explore-q').placeholder = t('searchPh'); $('explore-q').setAttribute('aria-label', t('searchPh'));
  $('q-mic').innerHTML = micBtn('explore-q', 'app');
  askFace(); $('t-ask').textContent = t('askTitle'); $('t-ask-sub').textContent = t('askSub');
  $('asst-btn').setAttribute('aria-label', t('asstTitle'));
  [['help-btn', 'a11yHelp'], ['locate', 'a11yLocate'], ['handle', 'a11yHandle'], ['sheet', 'a11ySheet'], ['map', 'a11yMap'], ['plan-custom', 'a11yStart'], ['explore-district', 'district'], ['tabs', 'a11yTabs']].forEach(function (x) { $(x[0]).setAttribute('aria-label', t(x[1])); });
  document.title = t('a11yTitle');
  ['rotalar', 'plan', 'ulasim', 'pazarlar', 'ayarlar'].forEach(function (k) { $('h-' + k).textContent = t('tab' + k.charAt(0).toUpperCase() + k.slice(1)); });
  $('t-from').textContent = t('from'); $('t-to').textContent = t('to');
  $('t-km').textContent = t('km'); $('t-wait').textContent = t('wait'); $('t-min').textContent = t('min');
  $('t-fuel').textContent = t('fuel'); $('t-fuel-note').textContent = t('fuelNote');
  $('t-district').textContent = t('district');
  $('t-look').textContent = t('look'); $('t-palette').textContent = t('palette'); $('t-theme').textContent = t('theme');
  $('t-offline-map').textContent = t('offlineMap');
  $('t-push-h').textContent = t('pushH'); renderPush(); pushTexts();
  $('t-package').textContent = t('package'); $('t-package-note').textContent = t('packageNote');
  $('t-install-h').textContent = t('installH'); $('install').textContent = t('install');
  $('t-report-h').textContent = t('reportH'); $('privacy-link').textContent = t('privacyLink'); $('privacy-link').href = 'gizlilik.html' + (lang === 'tr' ? '' : '#' + lang); $('faq-link').textContent = t('faqLink'); $('faq-link').href = 'sss.html' + (lang === 'tr' ? '' : '#en'); $('t-report-label').textContent = t('reportLabel');
  $('report-hint').textContent = t('reportHint'); $('t-report-want').textContent = t('reportWant'); $('t-report-kvkk').textContent = t('reportKvkk'); $('t-report-contact').textContent = t('reportContact');
  $('t-report-send').textContent = t('reportSend'); $('report-copy').textContent = t('reportCopy');
  $('lang-sel').value = lang;
  $('lang-code').textContent = lang.toUpperCase();
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  renderRoutes(); renderExplore(); renderPlan(); renderTrip(); renderMemories(); renderHelp(); renderAssistant(); renderRail(); renderAir(); renderTransportOptions(); calc(); renderMarkets(); renderSettings(); renderMapStatus();
  if (!$('view-yer').hidden) showView(currentTab);
}
var langWant = '';
function setLang(l) {
  langWant = l;
  // Extra languages are loaded first; if that fails (e.g. offline before the first visit), keep the current one.
  loadLang(l).then(function () {
    if (langWant !== l) return;   // another one was picked while this one was loading
    lang = l;
    try { localStorage.setItem('rota-lang', l); } catch (e) {}
    renderText();
    if (map) resetMap();   // map labels follow the chosen language
  }, function () { if (langWant !== l) return; $('lang-sel').value = lang; toast(UI.loadError[lang] || UI.loadError.en); });
}
function updateOnline() { if (navigator.onLine) licEnforce(); $('offline').hidden = navigator.onLine; if (navigator.onLine && mapFails) { mapFails = 0; resetMap(); } renderMapStatus(); renderAssistant(); sendReports(); sendUse(); }

function bind() {
  $('lang-sel').innerHTML = APP_LANGS.map(function (c) { return '<option value="' + c + '">' + c.toUpperCase() + ' · ' + LANG_LABEL[c] + '</option>'; }).join('');
  $('lang-sel').addEventListener('change', function () { setLang($('lang-sel').value); });
  $('handle').addEventListener('click', function () { if (!sheetDragged) cycleSheet(); });
  bindSheetDrag();
  // Code that sets the address and calls show() itself gets this event a moment later. Showing the screen again then would take the reader from the part it scrolled to back to the top.
  window.addEventListener('hashchange', function () { if (location.hash !== shownAt) show(); });
  window.addEventListener('online', updateOnline);
  document.addEventListener('click', function (e) { var n = e.target.closest && e.target.closest('.tl-node[data-ll]'); if (n) mapTo(n.getAttribute('data-ll').split(',').map(Number)); });
  window.addEventListener('offline', updateOnline);
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (prefs.theme === 'auto') onThemeChange(); });
  $('locate').addEventListener('click', function () { startCompass(); locate(); });
  // Explore and plan lists are re-rendered often, so their buttons use one delegated listener each.
  $('explore-seg').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mode]'); if (!b) return;
    exploreMode = b.getAttribute('data-mode'); renderExplore();
  });
  $('cat-chips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cat]'); if (!b) return;
    var k = b.getAttribute('data-cat'), i = filt.cats.indexOf(k);
    if (i >= 0) filt.cats.splice(i, 1); else filt.cats.push(k);
    renderExplore();
  });
  $('free-chip').addEventListener('click', function () { filt.free = !filt.free; renderExplore(); });
  $('open-chip').addEventListener('click', function () { filt.open = !filt.open; renderExplore(); });
  $('short-chip').addEventListener('click', function () { filt.short = !filt.short; renderExplore(); });
  $('near-chip').addEventListener('click', function () {
    if (filt.near || myPos) { filt.near = !filt.near; renderExplore(); return; }
    if (!navigator.geolocation) { toast(t('locateFail')); return; }
    navigator.geolocation.getCurrentPosition(function (p) { myPos = { lat: p.coords.latitude, lng: p.coords.longitude }; if (map) setMe(); filt.near = true; renderExplore(); },
      function () { toast(t('locateFail')); }, { enableHighAccuracy: true, timeout: 10000 });
  });
  // Typing in the search box switches to "Explore places" and filters as you type.
  var exploreT; $('explore-q').addEventListener('input', function () { clearTimeout(exploreT); exploreT = setTimeout(function () { filt.q = $('explore-q').value; if (filt.q && exploreMode !== 'kesfet') exploreMode = 'kesfet'; renderExplore(); }, 150); });
  $('explore-district').addEventListener('change', function () { filt.district = $('explore-district').value; renderExplore(); });
  $('explore-list').addEventListener('click', function (e) {
    var add = e.target.closest('[data-add]'); if (add) { togglePlan(add.getAttribute('data-add')); return; }
    var open = e.target.closest('[data-open]'); if (open) openPlace(open.getAttribute('data-open'));
  });
  $('plan-body').addEventListener('click', onPlanClick);
  $('plan-body').addEventListener('pointerdown', onSortDown);
  $('plan-body').addEventListener('keydown', onSortKey);
  $('view-yardim').addEventListener('click', onHelpClick);
  $('view-yardim').addEventListener('input', onPhraseInput);
  $('view-asistan').addEventListener('click', onAsstClick);
  $('rail-box').addEventListener('click', onRailClick);
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-mic]'); if (b) { e.preventDefault(); startMic(b); } });
  $('rail-box').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); railGo(); } });
  $('view-asistan').addEventListener('change', onAsstChange);
  $('view-asistan').addEventListener('submit', onAsstSubmit);
  $('view-asistan').addEventListener('keydown', onAsstKey);
  $('view-anilar').addEventListener('click', onMemClick);
  $('trip-panel').addEventListener('click', onTripClick);
  $('trip-panel').addEventListener('change', onTripChange);
  $('nearby').addEventListener('click', onNearbyClick);
  // Last moment before the phone may close the app: keep where the trip stands.
  var seenDay = istNow().toDateString();
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { saveTrip(); return; }
    keepAwake();
    var day = istNow().toDateString(), next = day !== seenDay;   // left open overnight: "today" is another day now
    if (next) { seenDay = day; renderMarkets(); renderExplore(); }
    if (next || plan.start === 'now') renderPlan();
  });
  window.addEventListener('pagehide', saveTrip);
  Array.prototype.forEach.call(document.querySelectorAll('[data-start]'), function (b) {
    b.addEventListener('click', function () { plan.start = b.getAttribute('data-start'); planChanged(); });
  });
  $('plan-custom').addEventListener('change', function () { if ($('plan-custom').value) { plan.start = $('plan-custom').value; planChanged(); } });
  $('from').addEventListener('change', setDistanceFromSelection);
  $('to').addEventListener('change', setDistanceFromSelection);
  ['km', 'wait', 'fuel'].forEach(function (id) { $(id).addEventListener('input', calc); });
  $('district').addEventListener('change', renderMarkets);
  $('map-download').addEventListener('click', downloadMap);
  $('push-btn').addEventListener('click', function () { setPush(!pushOn()); });
  $('map-remove').addEventListener('click', removeMap);
  Array.prototype.forEach.call($('theme-seg').querySelectorAll('button'), function (el) {
    el.addEventListener('click', function () { prefs.theme = el.getAttribute('data-theme'); savePrefs(); onThemeChange(); });
  });
  $('hotel-set').addEventListener('click', onHotelClick);
  $('hotel-set').addEventListener('change', onHotelChange);
  $('report-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var text = $('report-text').value.trim();
    $('report-ok').hidden = false;
    if (!text) { $('report-ok').textContent = t('reportEmpty'); return; }
    saveReport(($('report-kvkk').checked ? 'KVKK: ' : '') + text, $('report-want').checked ? $('report-contact').value.trim() : '');   // the contact goes only when ticked
    $('report-text').value = ''; $('report-contact').value = ''; $('report-want').checked = false; $('report-kvkk').checked = false; reportBoxes();
    $('report-ok').textContent = t('reportSending');
    sendReports().then(function (left) { $('report-ok').textContent = left ? t('reportSaved', { n: left }) : t('reportSent'); });
  });
  // A request about one's own data needs an address for the answer (the law gives 30 days), so that tick brings the other.
  function reportBoxes() {
    var want = $('report-want'), kvkk = $('report-kvkk').checked;
    if (kvkk) want.checked = true;
    want.disabled = kvkk; $('report-contact').required = kvkk; $('report-contact-box').hidden = !want.checked;
    $('report-hint').textContent = t(kvkk ? 'reportKvkkHint' : 'reportHint');
  }
  ['report-want', 'report-kvkk'].forEach(function (id) { $(id).addEventListener('change', function () { reportBoxes(); if (this.checked) $('report-contact').focus(); }); });
  $('report-copy').addEventListener('click', function () {
    var text = $('report-text').value.trim();
    $('report-ok').hidden = false;
    if (!text) { $('report-ok').textContent = t('reportEmpty'); return; }
    var done = function () { $('report-ok').textContent = t('reportCopied'); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { $('report-text').select(); });
    else $('report-text').select();
  });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvent = e; renderInstall(); });
  $('install').addEventListener('click', function () {
    if (!installEvent) return;
    installEvent.prompt();
    installEvent.userChoice.then(function () { installEvent = null; renderInstall(); });
  });
}

function start() {
  // Tour first (LCP): paint it before the rest of the start-up work, which runs after a yield.
  var firstOpen = !['rota-hits', 'rota-device', 'rota-visits'].some(function (k) { try { return localStorage.getItem(k) !== null; } catch (e) { return true; } });
  if (!licGet()) try { localStorage.removeItem('rota-device'); } catch (e) {}   // older versions made one for every phone
  var qs = new URLSearchParams(location.search), deep = qs.get('yer'), deepRoute = qs.get('rota');
  // New phones get the tour; '0' = left half way (closed the app), so it shows again.
  var tour = !(deep && place(deep)) && !DATA.routes.some(function (r) { return r.id === deepRoute; }) && location.hash !== '#yardim' && onbFlag() !== '1' && (firstOpen || onbFlag() === '0');
  if (tour) {
    $('onb').addEventListener('click', onOnbClick);
    $('onb').addEventListener('change', function (e) { if (e.target.id === 'onb-lang') setLang(e.target.value); else onHotelChange(e); });
    loadHero();   // asked for at once: the rest of the start-up work keeps a slow phone busy for a while
    onbOpen();
    setTimeout(function () { startRest(firstOpen, deep, deepRoute, tour); }, 0);
  } else startRest(firstOpen, deep, deepRoute, tour);
}
function startRest(firstOpen, deep, deepRoute, tour) {
  $('fuel').value = DATA.fares.car.fuelPriceExample;
  bind();
  renderText();
  updateOnline();
  show();
  loadSketch();
  // The browser fills the voice list a moment after the page opens.
  if (window.RotaCat) window.RotaCat.start();
  // transit.json is big (~1.2 MB to parse and index): load it on the first tap, or long after load. Asking for a route loads it itself.
  var tLater = function () { ['pointerdown', 'keydown'].forEach(function (ev) { removeEventListener(ev, tLater, true); }); if (!TRANSIT) loadTransit(); };
  ['pointerdown', 'keydown'].forEach(function (ev) { addEventListener(ev, tLater, { capture: true, once: true }); });
  setTimeout(function () { (window.requestIdleCallback || function (f) { f(); })(tLater, { timeout: 10000 }); }, 8000);
  loadAir();
  loadFerry();
  if ('speechSynthesis' in window) { loadVoices(); window.speechSynthesis.addEventListener('voiceschanged', loadVoices); }
  // Map first: open it right away (from the saved offline copy when the phone has one).
  loadSavedMap().then(function () { licEnforce(); }).then(mapWhenSeen, mapWhenSeen);   // the map does not wait for the licence answer
  window.addEventListener('hashchange', renderPaywall);
  setInterval(function () { renderPaywall(); if (mapFile && !licOk()) licEnforce(); }, 60000);   // a plan that ends while the app is open
  if (plan.stops.length) savePlan();   // a plan from an older version, or for a day gone by, gets its date
  loadRail();
  sendReports();   // reports written earlier while offline
  countUse('open');
  // once a week, marked only after the server took it; with it the browser language, as one of a fixed list of codes (else 'other'), never the full tag
  try { if (localStorage.getItem('rota-week') !== istWeek()) { countUse('week'); var bl = String(navigator.language || '').split('-')[0].toLowerCase(); countUse('lang-' + (['tr', 'en', 'ru', 'de', 'ar', 'fa', 'fr', 'es', 'uk', 'az', 'zh', 'it'].indexOf(bl) >= 0 ? bl : 'other')); } } catch (e) {}
  if (firstOpen) countUse('new');
  if ((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone) countUse('app');
  // Which channel sent this visit: ?src=tg-<chat> / qr-<hostel> / otel (the hotel's message) / video / ani (memory card) /
  // sira (card at a queue) / gsc, or a Google search. Only the fixed tag before '-' is
  // counted (the chat or hostel name never leaves the phone), then ?src= is dropped so a reload or home-screen copy is not counted again.
  var q = new URLSearchParams(location.search), src = (q.get('src') || '').split('-')[0].toLowerCase();
  if (src) { countUse('src-' + (['tg', 'qr', 'gsc', 'otel', 'video', 'ani', 'sira'].indexOf(src) >= 0 ? src : 'other')); q.delete('src'); history.replaceState(history.state, '', location.pathname + (String(q) ? '?' + q : '') + location.hash); }
  else if (/^https:\/\/(www\.)?google\.[a-z.]+\/$/.test(document.referrer)) countUse('src-gsc');
  // Opened from a place's web page (yer/<id>.html): show that place, then drop ?yer= so a reload starts normally.
  // ?rota=<id> (a route's web page or a QR card) does the same for a ready route.
  if (deep && place(deep)) { history.replaceState(null, '', location.pathname + location.hash); openPlace(deep); }
  else if (DATA.routes.some(function (r) { return r.id === deepRoute; })) { history.replaceState(null, '', location.pathname + '#rotalar'); routeId = deepRoute; show(); renderRoutes(); }
  if (!tour) { $('onb').addEventListener('click', onOnbClick); $('onb').addEventListener('change', function (e) { if (e.target.id === 'onb-lang') setLang(e.target.value); else onHotelChange(e); }); }
  offerResume();
  checkPush();
  startBack();
  soft = true;
}

fetch('data/istanbul.json')
  .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(function (d) {
    DATA = d;
    // A saved extra language is loaded before the first paint; if it cannot be loaded, English is used.
    return loadLang(lang).catch(function () { lang = 'en'; }).then(start);
  })
  .catch(function (err) {
    // Right after an update the phone can briefly mix an old saved page with new code.
    // If the page is missing something this code needs, reload once to get the matching page.
    var reloaded = false;
    try { reloaded = sessionStorage.getItem('rota-reloaded') === '1'; } catch (e) {}
    if (err instanceof TypeError && !reloaded) {
      try { sessionStorage.setItem('rota-reloaded', '1'); } catch (e) {}
      location.reload();
      return;
    }
    $('load-error').hidden = false; $('load-error').textContent = UI.loadError[lang];
  });
window.addEventListener('load', function () { setTimeout(function () { try { sessionStorage.removeItem('rota-reloaded'); } catch (e) {} }, 5000); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}
