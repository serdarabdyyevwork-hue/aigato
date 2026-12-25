// The guide cat: lives on the map, hops between corners, purrs when stroked, sleeps while held, and talks.
// It uses functions of app.js (t, esc, askServer, pickVoice ...). app.js tells it what happens through cat(event, data).
// Its own lines (data/cat.json) are recorded in audio/cat/<lang>/ by tools/build-cat-audio.mjs, so they need no
// internet. Free answers come from the assistant server; they are spoken by the voice pack (voice-worker.js, made on
// this device, no limit) when it is saved, else by the phone's own voice.
(function () {
  'use strict';
  var prefs = { on: true, sound: true };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem('rota-cat') || '{}')); } catch (e) {}
  function savePrefs() { try { localStorage.setItem('rota-cat', JSON.stringify(prefs)); } catch (e) {} }
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LINES = null, box, panel, slot = 'br', x = 0, y = 0, mood = '', busyTill = 0, lastAuto = 0, idleTimer = null;
  var SIZE = 92;

  var SVG = '<svg viewBox="0 0 120 130" aria-hidden="true">' +
    '<g class="k-all"><path class="k-tail" d="M84 108 Q116 112 108 78 Q104 66 96 72" fill="none" stroke="#E39A4F" stroke-width="10" stroke-linecap="round"/>' +
    '<g class="k-body"><ellipse cx="60" cy="96" rx="31" ry="29" fill="#E39A4F"/><ellipse cx="60" cy="101" rx="18" ry="22" fill="#FFF3E0"/>' +
    '<ellipse cx="44" cy="120" rx="13" ry="7" fill="#E39A4F"/><ellipse cx="76" cy="120" rx="13" ry="7" fill="#E39A4F"/>' +
    '<g class="k-pawl"><ellipse cx="49" cy="112" rx="8" ry="10" fill="#F0B06C"/></g><g class="k-pawr"><ellipse cx="71" cy="112" rx="8" ry="10" fill="#F0B06C"/></g></g>' +
    '<g class="k-head"><g class="k-earl"><path d="M28 34 L25 4 L50 22Z" fill="#E39A4F"/><path d="M31 28 L30 13 L43 22Z" fill="#F8C3C3"/></g>' +
    '<g class="k-earr"><path d="M92 34 L95 4 L70 22Z" fill="#E39A4F"/><path d="M89 28 L90 13 L77 22Z" fill="#F8C3C3"/></g>' +
    '<ellipse cx="60" cy="50" rx="37" ry="31" fill="#E39A4F"/><ellipse cx="60" cy="61" rx="21" ry="15" fill="#FFF3E0"/>' +
    '<path d="M60 20 V32 M52 22 L54 31 M68 22 L66 31" stroke="#B86F2A" stroke-width="3.5" stroke-linecap="round" fill="none"/>' +
    // Cat eyes: green-gold iris, upright slit pupil, a dark rim and a shine (the pupils and shine move when it looks).
    '<g class="k-eo"><ellipse cx="46" cy="47" rx="6.5" ry="7.5" fill="#B9CF4A" stroke="#3A2A12" stroke-width="1.4"/><ellipse cx="74" cy="47" rx="6.5" ry="7.5" fill="#B9CF4A" stroke="#3A2A12" stroke-width="1.4"/>' +
    '<g class="k-pup"><ellipse cx="46" cy="47.5" rx="2" ry="4.8" fill="#1A1410"/><ellipse cx="74" cy="47.5" rx="2" ry="4.8" fill="#1A1410"/><circle cx="48.6" cy="43.6" r="1.7" fill="#fff"/><circle cx="76.6" cy="43.6" r="1.7" fill="#fff"/></g></g>' +
    '<g class="k-ec"><path d="M39 48 Q46 54 53 48 M67 48 Q74 54 81 48" stroke="#22313F" stroke-width="3" fill="none" stroke-linecap="round"/></g>' +
    '<g class="k-eh"><path d="M39 50 Q46 41 53 50 M67 50 Q74 41 81 50" stroke="#22313F" stroke-width="3" fill="none" stroke-linecap="round"/></g>' +
    '<circle class="k-chk" cx="36" cy="58" r="4.5" fill="#F3B08B"/><circle class="k-chk" cx="84" cy="58" r="4.5" fill="#F3B08B"/><path d="M55.5 56 H64.5 L60 61Z" fill="#D9534F"/>' +
    '<path class="k-m0" d="M60 61 Q56 67 51 64 M60 61 Q64 67 69 64" stroke="#7A4A20" stroke-width="2" fill="none" stroke-linecap="round"/><ellipse class="k-m1" cx="60" cy="67" rx="5.5" ry="4.5" fill="#8E2F2B"/><path class="k-m2" d="M52 66 q2 -3 4 0 t4 0 t4 0 t4 0" stroke="#7A4A20" stroke-width="2" fill="none" stroke-linecap="round"/>' +
    '<path d="M34 60 L16 57 M34 64 L16 67 M86 60 L104 57 M86 64 L104 67" stroke="#7A4A20" stroke-width="1.6" stroke-linecap="round"/></g>' +
    '<rect x="39" y="77" width="42" height="8" rx="4" fill="#1F48A8"/><circle cx="60" cy="86" r="5.5" fill="#F2C14E"/>' +
    '<g class="k-arm"><path d="M84 92 Q104 70 93 36" fill="none" stroke="#E39A4F" stroke-width="13" stroke-linecap="round"/><ellipse cx="92" cy="33" rx="9" ry="8" fill="#F0B06C"/></g>' +
    // The tail brought round to the front, over the eyes, for sleeping. The first line is its edge.
    '<g class="k-wrap" fill="none" stroke-linecap="round"><path d="M96 118 C122 112 108 84 72 87 Q44 90 17 94" stroke="#000" stroke-opacity=".3" stroke-width="21"/><path d="M96 118 C122 112 108 84 72 87 Q44 90 17 94" stroke="#E39A4F" stroke-width="18"/></g></g>' +
    '<g class="k-bowl"><ellipse cx="60" cy="126" rx="20" ry="5" fill="#1F48A8"/><path d="M42 122 Q60 136 78 122Z" fill="#3E6AD4"/><path d="M52 119 q4 -5 8 0 q4 -5 8 0" stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round"/></g>' +
    '<g class="k-zzz" fill="#1F48A8" font-family="sans-serif" font-weight="700"><text x="92" y="30" font-size="13">z</text><text x="101" y="19" font-size="16">z</text><text x="110" y="8" font-size="11">z</text></g>' +
    '<g class="k-love" fill="#E5484D"><path d="M16 34c-6-6 1-14 6-8 5-6 12 2 6 8l-6 6z"/><path d="M92 18c-5-5 1-11 5-6 4-5 10 1 5 6l-5 5z"/></g></svg>';

  // ---------- The six cats ----------
  // The drawing above is the Sarman. Every other cat is the same skeleton with other colours and a few extra shapes, so
  // each move works for all of them. tip: ears and tail; paw: paws and feet; lid: closed eyes; ear: [closer in, tip height];
  // body: half width; back, chest, mask: extra shapes behind the head, on the body and on the face.
  function fluff(cx, cy, rx, ry, w, c) { return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-dasharray="0 ' + (w * .8).toFixed(1) + '"/>'; }
  var BREEDS = {
    sarman: null,
    smokin: { coat: '#474C58', tip: '#474C58', paw: '#FFFFFF', belly: '#FFFFFF', face: '#FFFFFF', lid: '#F1F1F1', hair: '#8D929C', eye: ['#E3BE3C', '#E3BE3C'], ear: [0, 4], body: 30, tail: 10,
      mask: '<path d="M60 30 Q54 44 51 54 H69 Q66 44 60 30Z" fill="#FFFFFF"/>' },
    van: { coat: '#F4EEE3', tip: '#F4EEE3', paw: '#FFFFFF', belly: '#FFFFFF', face: '#FFFFFF', lid: '#22313F', hair: '#A79C8C', eye: ['#63B4EC', '#E8A33A'], ear: [0, 2], body: 30, tail: 14,
      chest: fluff(60, 82, 17, 6, 8, '#FFFFFF') },
    siyam: { coat: '#EFDFC6', tip: '#5B4538', paw: '#5B4538', belly: '#F9F0E0', face: '#5B4538', lid: '#F6E9D6', say: '#E9857C', hair: '#8C7663', eye: ['#66B5F0', '#66B5F0'], ear: [-4, 0], body: 27, tail: 8,
      mask: '<ellipse cx="60" cy="54" rx="29" ry="21" fill="#5B4538" opacity=".82"/>', mouth: '#F0DCC6' },
    iran: { coat: '#CDB79F', tip: '#CDB79F', paw: '#DECDB9', belly: '#EFE4D6', face: '#EFE4D6', lid: '#22313F', hair: '#8F7B66', eye: ['#E08A2E', '#E08A2E'], ear: [5, 12], body: 34, tail: 19, flat: true,
      back: fluff(60, 52, 37, 30, 13, '#CDB79F'), chest: fluff(60, 97, 32, 26, 12, '#CDB79F') + fluff(60, 84, 21, 7, 10, '#EFE4D6') },
    british: { coat: '#8794A6', tip: '#8794A6', paw: '#9DA9B9', belly: '#A9B4C2', face: '#A9B4C2', lid: '#22313F', hair: '#5E6A7A', eye: ['#E8A03A', '#E8A03A'], ear: [4, 11], body: 37, tail: 13,
      back: '<ellipse cx="60" cy="56" rx="42" ry="26" fill="#8794A6"/>' }
  };
  // How each cat spends its time. pace: smaller is livelier (shorter rests, quicker walk); acts: one is drawn at random, so a repeated one is likelier.
  // tone: its voice (1 is the voice as recorded, higher is thinner and quicker). every: minutes between its own remarks.
  var TEMPER = {
    sarman: { pace: 1, tone: 1, every: 8, acts: 'walk walk walk hop hop roll roll lie nap lick look ear stretch'.split(' ') },
    smokin: { pace: .85, tone: 0.97, every: 9, acts: 'walk walk walk walk hop hop look look look ear ear roll lick stretch lie'.split(' ') },
    van: { pace: .7, tone: 1.05, every: 7, acts: 'hop hop hop walk walk walk walk roll look ear stretch lick'.split(' ') },
    siyam: { pace: .85, tone: 1.1, every: 5, acts: 'walk walk walk hop roll roll look look ear ear lick stretch lie'.split(' ') },
    iran: { pace: 1.5, tone: 0.94, every: 14, acts: 'nap nap nap nap lie lie lie lick lick look stretch walk'.split(' ') },
    british: { pace: 1.6, tone: 0.88, every: 20, acts: 'lie lie lie lie nap nap look look ear lick walk'.split(' ') }
  };
  function breed() { return typeof prefs.breed === 'string' && Object.prototype.hasOwnProperty.call(BREEDS, prefs.breed) ? prefs.breed : 'sarman'; }
  function draw(id) {
    var b = BREEDS[id], s = SVG; if (!b) return s;
    var ear = function (x, y) { return 'L' + x + ' ' + y + ' '; }, dx = b.ear[0], top = b.ear[1];
    [[/stroke="#E39A4F" stroke-width="10"/, 'stroke="' + b.tip + '" stroke-width="' + b.tail + '"'], [/stroke="#E39A4F" stroke-width="18"/, 'stroke="' + b.tip + '" stroke-width="18"'], [/22Z" fill="#E39A4F"/g, '22Z" fill="' + b.tip + '"'], [/ry="7" fill="#E39A4F"/g, 'ry="7" fill="' + b.paw + '"'],
      [/L25 4 /, ear(25 + dx, top)], [/L95 4 /, ear(95 - dx, top)], [/L30 13 /, ear(30 + dx, 13 + (top - 4) * .7)], [/L90 13 /, ear(90 - dx, 13 + (top - 4) * .7)],
      [/rx="31" ry="29"/, 'rx="' + b.body + '" ry="29"'], [/ry="22" fill="#FFF3E0"/, 'ry="22" fill="' + b.belly + '"'], [/ry="15" fill="#FFF3E0"/, 'ry="15" fill="' + b.face + '"'],
      [/<path d="M60 20 V32[^>]*>/, ''], [/#E39A4F/g, b.coat], [/#F0B06C/g, b.paw], [/#22313F/g, b.lid], [/#B9CF4A/, b.eye[0]], [/#B9CF4A/, b.eye[1]],
      [/#8E2F2B/, b.say || '#8E2F2B'], [/stroke="#7A4A20" stroke-width="1.6"/, 'stroke="' + b.hair + '" stroke-width="1.6"'], [/#7A4A20/g, b.mouth || '#6B4A35'],
      [/<g class="k-head">/, '$&' + (b.back || '')], [/<g class="k-pawl">/, (b.chest || '') + '$&'], [/<g class="k-eo">/, (b.mask || '') + '$&']
    ].concat(b.flat ? [[/M55\.5 56 H64\.5 L60 61Z/, 'M55.5 52 H64.5 L60 57Z'], [/M60 61/g, 'M60 57']] : []).forEach(function (r) { s = s.replace(r[0], r[1]); });
    return s;
  }
  // The cat as a picture (settings, share card): without the parts that only show while it moves or feels something.
  function still(id) {
    var d = document.createElement('div'); d.innerHTML = draw(id); d.firstChild.setAttribute('data-face', id); portrait(id);
    d.querySelectorAll('.k-ec,.k-eh,.k-m1,.k-m2,.k-arm,.k-wrap,.k-zzz,.k-love,.k-bowl').forEach(function (n) { n.remove(); });
    if (faces[id]) d.firstChild.innerHTML = faces[id];
    return d.innerHTML;
  }
  // The same picture of the 3D cat, once cat3d.js runs. Drawings already on the page change into it when it is ready.
  var faces = {}, FIT = [-18.3, -11.8, 156.7];      // FIT: left, top and size of that picture in the drawing's own 120 x 130 units: ears, tail and paws are inside
  function portrait(id) {
    if (!d3 || faces[id] !== undefined) return;
    faces[id] = '';
    d3.picture(id, 320).then(function (url) {
      faces[id] = '<image href="' + url + '" x="' + FIT[0] + '" y="' + FIT[1] + '" width="' + FIT[2] + '" height="' + FIT[2] + '"/>';
      document.querySelectorAll('svg[data-face="' + id + '"]').forEach(function (s) { s.innerHTML = faces[id]; });
    }).catch(function () { delete faces[id]; });
  }

  var CSS = '#cat{position:fixed;left:0;top:0;width:' + SIZE + 'px;height:' + SIZE + 'px;z-index:16;pointer-events:none;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}' +
    '#cat svg{width:100%;height:100%;overflow:visible;display:block;filter:drop-shadow(0 4px 6px rgba(0,0,0,.28))}#cat .k-all{pointer-events:auto;cursor:pointer;touch-action:none;outline-offset:2px}' +
    '#cat[hidden],#cat-panel[hidden]{display:none}#cat g,#cat path,#cat ellipse{transform-box:fill-box}' +
    '#cat .k-ec,#cat .k-eh,#cat .k-m1,#cat .k-arm,#cat .k-zzz,#cat .k-love{opacity:0}#cat .k-arm,#cat .k-zzz,#cat .k-love,#cat .k-bowl{pointer-events:none}#cat .k-bowl{opacity:0;transition:opacity .3s}#cat.hungry .k-bowl,#cat.eat .k-bowl{opacity:1}#cat.hungry .k-head{animation:kBeg 1.4s ease-in-out infinite}#cat.hungry .k-earl{transform:rotate(-14deg)}#cat.hungry .k-earr{transform:rotate(14deg)}#cat.hungry .k-pawl{animation:kRub .6s ease-in-out infinite alternate;transform-origin:50% 0}#cat.eat .k-head{animation:kChew .35s ease-in-out infinite alternate}#cat.eat .k-eo{opacity:0;animation:none}#cat.eat .k-eh{opacity:1}@keyframes kBeg{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg) translateY(2px)}}@keyframes kRub{from{transform:translateY(0)}to{transform:translateY(-6px)}}@keyframes kChew{from{transform:translateY(5px)}to{transform:translateY(9px)}}@keyframes kMouth{from{transform:scaleY(.7)}to{transform:scaleY(1.2)}}' +
    // Feelings from what is said (f-love, f-excited, f-hungry; the hungry mood too): happy eyes and hearts; big round eyes and a hop; big begging eyes and a wobbly mouth.
    '#cat .k-m2{opacity:0}#cat .k-eo>ellipse,#cat .k-pup ellipse,#cat .k-chk{transform-origin:50% 50%;transition:transform .3s}#cat.f-love .k-eo{opacity:0;animation:none}#cat.f-love .k-eh{opacity:1}#cat.f-love .k-love{opacity:1;animation:kFloat 1.4s ease-in-out infinite}#cat.f-love .k-chk{transform:scale(1.5)}' +
    '#cat.f-excited .k-eo,#cat.f-hungry .k-eo,#cat.hungry .k-eo{animation:none}#cat.f-excited .k-eo>ellipse,#cat.f-hungry .k-eo>ellipse,#cat.hungry .k-eo>ellipse{transform:scale(1.25)}#cat.f-excited .k-pup ellipse,#cat.f-hungry .k-pup ellipse,#cat.hungry .k-pup ellipse{transform:scale(2.3,1.1)}#cat.f-excited .k-all{animation:kHop .45s ease-in-out 2}#cat.f-excited .k-earl,#cat.f-excited .k-earr{transform:translateY(-3px)}' +
    '#cat.f-hungry:not(.talk) .k-m0,#cat.hungry .k-m0{opacity:0}#cat.f-hungry:not(.talk) .k-m2,#cat.hungry .k-m2{opacity:1}#cat.f-hungry .k-chk,#cat.hungry .k-chk{transform:scale(1.3)}@keyframes kHop{50%{transform:translateY(-9px)}}' +
    '#cat .k-tail{transform-origin:10% 95%;animation:kTail 2.6s ease-in-out infinite}#cat .k-body{transform-origin:50% 100%;animation:kBreath 3s ease-in-out infinite}' +
    '#cat .k-eo{transform-origin:50% 50%;animation:kBlink 4.6s infinite}#cat .k-head{transform-origin:50% 90%;transition:transform .35s}#cat .k-earl,#cat .k-earr{transform-origin:50% 100%}' +
    '#cat .k-all{transform-origin:50% 100%;transition:transform .35s}#cat .k-pup{transition:transform .25s}' +
    // Poses use transform only. Chrome does not paint translate, scale or rotate on an SVG part whose transform is animated.
    // A pose is the transform; its own small movement (--p at both ends) starts when the part has arrived.
    '#cat .k-body,#cat .k-head,#cat .k-pawl,#cat .k-pawr,#cat .k-tail,#cat .k-body>ellipse,#cat .k-all>rect,#cat .k-all>circle{transition:transform .5s ease-in-out,opacity .3s}' +
    '#cat .k-wrap{opacity:0;pointer-events:none;transition:opacity .3s}#cat .k-wrap path{stroke-dasharray:140;stroke-dashoffset:140}' +
    '#cat.sleep .k-eo,#cat.purr .k-eo{opacity:0;animation:none}#cat.sleep .k-ec,#cat.purr .k-eh,#cat.joy .k-eh{opacity:1}#cat.joy .k-eo{opacity:0;animation:none}' +
    // Asleep: rolled up in a ball, the tail comes round and covers the eyes.
    '#cat.sleep .k-body,#cat.nap .k-body{transform:scale(1.32,.68);animation:kBall 3.4s ease-in-out .5s infinite}#cat.sleep .k-head,#cat.nap .k-head{transform:translate(-12px,40px) rotate(-6deg)}#cat.sleep .k-tail,#cat.nap .k-tail,#cat.sleep .k-pawl,#cat.nap .k-pawl,#cat.sleep .k-pawr,#cat.nap .k-pawr,#cat.sleep .k-all>rect,#cat.nap .k-all>rect,#cat.sleep .k-all>circle,#cat.nap .k-all>circle{opacity:0}' +
    '#cat.sleep .k-wrap,#cat.nap .k-wrap{opacity:1;transform-origin:90% 100%;animation:kTip 3.6s ease-in-out 1.8s infinite}#cat.sleep .k-wrap path,#cat.nap .k-wrap path{stroke-dashoffset:0;transition:stroke-dashoffset 1.1s ease-in-out .5s}#cat.nap .k-eo{opacity:0;animation:none}#cat.nap .k-ec{opacity:1}' +
    '#cat.sleep .k-zzz,#cat.nap .k-zzz{opacity:1;animation:kFloat 2.2s ease-in-out infinite}#cat.sleep .k-zzz text,#cat.nap .k-zzz text{transform:translateY(26px)}@keyframes kBall{0%,100%{transform:scale(1.32,.68)}50%{transform:scale(1.34,.72)}}@keyframes kTip{0%,60%,100%{transform:none}72%{transform:rotate(1.6deg)}84%{transform:rotate(-1deg)}}' +
    // Stretching: front paws out, head down, the back and the tail up, and a yawn.
    '#cat.stretch .k-body{transform:translateY(-40px);animation:none}#cat.stretch .k-body>ellipse:nth-of-type(n+2){opacity:0}#cat.stretch .k-head,#cat.stretch .k-all>rect,#cat.stretch .k-all>circle{transform:translateY(26px)}#cat.stretch .k-tail{--p:translate(-14px,-68px) rotate(-20deg);--q:rotate(9deg);transform:var(--p);animation:kPose .7s ease-in-out .5s infinite alternate}' +
    '#cat.stretch .k-pawl{--p:translate(-12px,42px) scale(1.2,1.5);--q:translate(-1px,-3px)}#cat.stretch .k-pawr{--p:translate(12px,42px) scale(1.2,1.5);--q:translate(1px,-3px)}#cat.stretch .k-pawl,#cat.stretch .k-pawr{transform:var(--p);animation:kPose .6s ease-in-out .5s infinite alternate}#cat.stretch .k-pawr{animation-delay:1.1s}@keyframes kPose{from{transform:var(--p)}to{transform:var(--p) var(--q)}}' +
    '#cat.stretch .k-eo,#cat.stretch .k-m0{opacity:0;animation:none}#cat.stretch .k-ec,#cat.stretch .k-m1{opacity:1}#cat .k-m1{transform-origin:50% 0;transition:transform .5s .3s}#cat.stretch .k-m1{transform:scale(1.7,2.2)}' +
    '#cat.purr svg{animation:kPurr .12s linear infinite}#cat.purr .k-love{opacity:1;animation:kFloat 1.2s ease-in-out infinite}' +
    '#cat.talk .k-m0{opacity:0}#cat.talk .k-m1{opacity:1;transform-origin:50% 50%;animation:kMouth .26s ease-in-out infinite alternate}#cat.talk .k-head{animation:kNod 1.1s ease-in-out infinite}' +
    '#cat.listen .k-all{transform:rotate(-9deg) scale(1.1)}#cat.listen .k-head{transform:rotate(-7deg)}#cat.listen .k-arm{opacity:1}#cat.listen .k-pawr{opacity:0}#cat.listen .k-earr{animation:kEar .7s ease-in-out infinite}#cat.listen .k-tail{animation-duration:1.1s}' +
    '#cat.think .k-head{transform:rotate(10deg)}#cat.think .k-pup{transform:translate(2px,-3px)}' +
    // Washing: the paw is licked, then rubbed over the ear and the cheek.
    '#cat.lick .k-arm{opacity:1;transform-origin:5% 100%;animation:kWash 2.6s ease-in-out infinite}#cat.lick .k-pawr{opacity:0}#cat.lick .k-head{transform:translateY(4px) rotate(5deg)}#cat.lick .k-eo{opacity:0;animation:none}#cat.lick .k-eh{opacity:1}@keyframes kWash{0%,16%,32%,100%{transform:rotate(-40deg) scale(.62)}8%,24%{transform:rotate(-37deg) scale(.7)}46%,72%{transform:rotate(-4deg)}59%,85%{transform:rotate(-20deg) scale(.82)}}' +
    '#cat.look .k-pup{animation:kLook 1.8s ease-in-out}#cat.ear .k-earl,#cat.ear .k-earr{animation:kEar .35s ease-in-out 3}' +
    '@keyframes kTail{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(12deg)}}@keyframes kBreath{50%{transform:scale(1.02,1.035)}}@keyframes kBlink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}' +
    '@keyframes kFloat{0%{transform:translateY(4px);opacity:.2}60%{opacity:1}100%{transform:translateY(-8px);opacity:0}}@keyframes kPurr{0%{transform:translateX(-.8px)}100%{transform:translateX(.8px)}}' +
    '@keyframes kMouth{from{transform:scaleY(.35)}to{transform:scaleY(1.15)}}@keyframes kNod{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg) translateY(1px)}}@keyframes kEar{50%{transform:rotate(14deg)}}' +
    '@keyframes kLook{0%,100%{transform:none}25%{transform:translateX(-4px)}65%{transform:translateX(3px)}}' +
    '@media (prefers-reduced-motion:reduce){#cat *{animation:none!important;transition:none!important}}' +
    // Curious: head tilted, one ear up. Wow: big eyes, open mouth, a hop. Sad: ears down, half-closed eyes, wobbly mouth.
    '#cat.curious .k-head{transform:rotate(-11deg);transform-origin:50% 85%;transition:transform .35s}#cat.curious .k-earr{transform:rotate(16deg);transform-origin:10% 100%}' +
    '#cat.wow .k-eo{animation:none}#cat.wow .k-eo>ellipse{transform:scale(1.35)}#cat.wow .k-pup ellipse{transform:scale(1.5)}#cat.wow .k-m0{opacity:0}#cat.wow .k-m1{opacity:1}#cat.wow .k-all{animation:kHop .45s ease-in-out 2}' +
    '#cat.sad .k-earl{transform:rotate(-30deg);transform-origin:90% 100%}#cat.sad .k-earr{transform:rotate(30deg);transform-origin:10% 100%}#cat.sad .k-eo{animation:none}#cat.sad .k-eo>ellipse{transform:scaleY(.55)}#cat.sad .k-m0{opacity:0}#cat.sad .k-m2{opacity:1}#cat.sad .k-tail{animation:none}' +
    '#cat-ask{position:fixed;z-index:17;max-width:min(260px,70vw);background:var(--surface);color:var(--ink);border:2px solid var(--primary);border-radius:16px;padding:8px 12px 10px;font-size:14px;line-height:1.35;font-weight:600;box-shadow:0 6px 18px rgba(0,0,0,.22)}#cat-ask[hidden]{display:none}#cat-ask p{margin:0 0 8px}#cat-ask div{display:flex;gap:8px}#cat-ask .btn{flex:1}' +
    '#cat-bubble{position:fixed;z-index:17;max-width:min(240px,62vw);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;overflow:clip;overflow-clip-margin:content-box;cursor:pointer;background:var(--surface);color:var(--ink);border:2px solid var(--primary);border-radius:16px;padding:8px 12px;font-size:14px;line-height:1.35;font-weight:600;box-shadow:0 6px 18px rgba(0,0,0,.22)}#cat-bubble.full{-webkit-line-clamp:unset;max-height:45vh;overflow:hidden auto}#cat-bubble[hidden]{display:none}' +
    '#cat-panel{position:fixed;left:50%;transform:translateX(-50%);z-index:30;width:min(440px,calc(100% - 20px));background:var(--surface);color:var(--ink);border:2px solid var(--primary);border-radius:20px;padding:12px 14px 14px;box-shadow:0 10px 30px rgba(0,0,0,.3);display:grid;gap:10px}' +
    '#cat-panel .cp-top{display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:34px;padding-left:' + (SIZE + 4) + 'px}#cat-panel .cp-log{max-height:26vh;overflow:auto;display:grid;gap:8px;font-size:15px}#cat-panel .cp-log p{margin:0;padding:8px 11px;border-radius:13px;background:var(--bg);white-space:pre-wrap}#cat-panel .cp-log p.me{justify-self:end;background:var(--primary);color:var(--on-primary)}' +
    '#cat-panel form{display:flex;flex-wrap:wrap;gap:8px}#cat-panel input{flex:1 1 100%;min-width:0;min-height:46px;padding:0 14px;border-radius:14px;border:1.5px solid var(--field);background:var(--surface);color:inherit;font:inherit;font-size:16px}#cat-panel form .btn{flex:1}#cat-panel .cp-chips{display:flex;flex-wrap:wrap;gap:6px}#cat-panel .cp-chips:empty{display:none}#cat-panel .cp-chips button{border:1.5px solid var(--primary);background:var(--surface);color:var(--primary);border-radius:999px;padding:8px 13px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;min-height:40px}#cat-panel .cp-chips button.hot{background:var(--primary);color:var(--on-primary)}#cat-panel.mini .cp-log{max-height:24vh;font-size:14px}#cat-panel .cp-log ol{margin:0;padding:0;padding-inline-start:4px;list-style:none;font-size:14px}#cat-panel .cp-log li{padding:7px 8px;border-inline-start:4px solid var(--primary);margin:0 0 5px;background:var(--bg);border-radius:10px;border-start-start-radius:0;border-end-start-radius:0;cursor:pointer}#cat-panel.mini .cp-pack,#cat-panel.mini form,#cat-panel.mini .cp-log .me,#cat-panel.mini .cp-top b{display:none}#cat-panel.mini .cp-x{margin-inline-start:auto}#cat-panel .cp-share{margin-inline-start:auto}#cat-panel .cp-share+.cp-x{margin-inline-start:0}#cat-panel.mini{gap:7px;padding:6px 10px 10px}#cat-panel.mini .cp-chips button{padding:6px 11px;font-size:13.5px}#cat-panel .cp-food{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:6px 0}#cat-panel .cp-food button{border:1.5px solid var(--primary);background:var(--surface);color:var(--ink);border-radius:12px;padding:6px 4px;font:inherit;font-size:13px;cursor:pointer;display:grid;gap:2px;justify-items:center}#cat-panel .cp-food button b{display:block;width:34px;height:34px}#cat-panel .cp-food button b svg{width:100%;height:100%}#cat-panel .cp-coins{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:13.5px}#cat-panel .cp-stars button{border:0;background:transparent;font-size:30px;color:var(--field);cursor:pointer;padding:0 2px;min-width:44px;min-height:44px}#cat-panel .cp-stars button.on{color:#E0A100}#cat-panel .cp-pack{display:flex;gap:8px;align-items:center;font-size:13.5px;padding:8px 11px;border-radius:13px;background:var(--bg)}#cat-panel .cp-pack[hidden]{display:none}#cat-panel .cp-pack span{flex:1}#cat-panel .cp-x{border:0;background:transparent;color:inherit;font-size:22px;width:44px;height:44px;cursor:pointer}#cat-panel .cp-mic.on{background:#D63F45;color:#fff;border-color:#D63F45}#cat-panel small{color:var(--muted)}#cat-panel .cp-ai{display:block;margin-top:6px;text-align:center}#cat-panel .cp-ai a{color:inherit}';

  // Moves the cat makes on its own, and its weight (--fat, 0 to 5). Apart from CSS, which the showcase page copies.
  var MOVES = '#cat .k-body>ellipse{transform:scaleX(calc(1 + var(--fat,0)*.06));transform-origin:50% 50%;transition:transform 1.2s}#cat .k-head>ellipse{transform:scaleX(calc(1 + var(--fat,0)*.018));transform-origin:50% 50%;transition:transform 1.2s}' +
    '#cat.walk .k-all{animation:kSway .5s ease-in-out infinite alternate}#cat.walk .k-head{transform:translateX(calc(var(--dir,1)*4px)) rotate(calc(var(--dir,1)*4deg))}#cat.walk .k-pup{transform:translateX(calc(var(--dir,1)*2.5px))}' +
    '#cat.walk .k-pawl,#cat.walk .k-pawr,#cat.roll .k-pawl,#cat.roll .k-pawr{animation:kStep .25s ease-in-out infinite alternate}#cat.walk .k-pawr,#cat.roll .k-pawr{animation-delay:-.25s}#cat.walk .k-tail{animation-duration:1s}' +
    '#cat.roll .k-all{transform-origin:50% 60%;animation:kRoll 2.4s ease-in-out}#cat.roll .k-eo{opacity:0;animation:none}#cat.roll .k-eh{opacity:1}' +
    // Lying: chest on the ground, slow blinks; one front leg goes out to the side and comes back.
    '#cat.lie .k-body{transform:scale(1.3,.66);animation:kChest 3.6s ease-in-out .5s infinite}#cat.lie .k-head,#cat.lie .k-all>rect,#cat.lie .k-all>circle{transform:translateY(24px)}#cat.lie .k-tail{--p:translate(8px,4px) rotate(24deg);--q:rotate(16deg);transform:var(--p);animation:kPose 1.9s ease-in-out .5s infinite alternate}#cat.lie .k-pawl{transform:scale(.9,1.2)}#cat.lie .k-pawr{animation:kLeg 9s ease-in-out}#cat.lie .k-eo{animation:kSlow 4.5s ease-in-out infinite}' +
    '@keyframes kChest{0%,100%{transform:scale(1.3,.66)}50%{transform:scale(1.31,.69)}}@keyframes kLeg{0%,15%,72%,100%{transform:none}28%,60%{transform:translate(18px,3px) scale(2,.8)}44%{transform:translate(21px,3px) scale(2.1,.75)}}@keyframes kSlow{0%,40%,80%,100%{transform:none}55%,65%{transform:scaleY(.08)}}' +
    '@keyframes kSway{from{transform:rotate(-4deg)}to{transform:rotate(4deg) translateY(-2px)}}@keyframes kStep{to{transform:translateY(-7px)}}@keyframes kRoll{0%{transform:none}35%,60%{transform:rotate(calc(var(--dir,1)*180deg))}100%{transform:rotate(calc(var(--dir,1)*360deg))}}' +
    // With the 3D cat (cat3d.js) the drawing under it is invisible and still, but it takes the touches. Hearts and "zzz" stay drawings.
    // Lying down, or with the bowl in front of it, it sits a little further back: nothing disappears behind the sheet.
    '#cat canvas{position:absolute;left:-64px;top:-73px;pointer-events:none;opacity:0;transition:opacity .35s,transform .35s}#cat.g3 canvas{opacity:1}#cat.g3.sleep canvas,#cat.g3.nap canvas,#cat.g3.lie canvas,#cat.g3.roll canvas{transform:translateY(-8px)}#cat.g3.hungry canvas,#cat.g3.eat canvas{transform:translateY(-17px)}' +
    '#cat.g3 svg{position:relative}#cat.g3 svg,#cat.g3 .k-all{filter:none;animation:none!important;transform:none!important}#cat.g3 .k-zzz text{transform:translateY(6px)!important}#cat.g3 .k-all *{animation:none!important}#cat.g3 .k-all>*,#cat.g3 .k-bowl{opacity:0!important;transition:opacity .35s!important}';

  function el(tag, id, html) { var e = document.createElement(tag); e.id = id; e.innerHTML = html || ''; document.body.appendChild(e); return e; }
  var bubble, bubbleTimer = null, askBox = null, askTimer = null, askAt = 0;

  // ---------- Where it sits ----------
  function sheetTop() { return $('sheet').getBoundingClientRect().top; }
  function spot(s) {
    var top = sheetTop(), right = innerWidth - SIZE - 8, bottom = Math.max(150, top - SIZE + 6);
    var up = Math.min(170, bottom);
    if (/\b(locked|onb)\b/.test(document.body.className)) up = bottom = innerHeight - SIZE - 8;   // the lock screen fills the top: sit at the bottom, off its buttons
    return { x: s.charAt(1) === 'l' ? 8 : right, y: s.charAt(0) === 't' ? up : bottom };
  }
  function put(nx, ny) { x = nx; y = ny; box.style.transform = 'translate(' + x + 'px,' + y + 'px)'; placeBubble(); }
  function settle() {
    if (!box) return;
    var room = sheetTop() > 190 || /\b(locked|onb)\b/.test(document.body.className), open = !panel.hidden;   // locked: the sheet is under the lock screen
    box.hidden = !prefs.on || (!room && !open);
    if (box.hidden) { bubble.hidden = true; if (askBox) askBox.hidden = true; return; }
    if (open) { placePanel(); return; }
    var p = spot(slot); put(p.x, p.y);
  }
  function placeBubble() {
    var left = x > innerWidth / 2;
    // Above the cat, on its side, so it covers a corner and not the middle of the map.
    [bubble, askBox].forEach(function (b) {
      if (!b || b.hidden) return;
      b.style.top = 'auto';
      b.style.bottom = (innerHeight - y + (d3 ? 18 : 4)) + 'px';      // the 3D cat is a little taller
      b.style.left = left ? 'auto' : Math.max(8, x) + 'px';
      b.style.right = left ? Math.max(8, innerWidth - x - SIZE) + 'px' : 'auto';
    });
  }
  function placePanel() {
    var top = sheetTop(), h = panel.offsetHeight, py = Math.max(74 + SIZE * .55, panel.classList.contains('mini') ? innerHeight - h - 10 : Math.min(top - h - 10, innerHeight - h - 12));
    panel.style.top = py + 'px';
    var r = panel.getBoundingClientRect();
    put(r.left + 8, py - SIZE * .56);
    box.style.zIndex = 31;
  }
  function hop(to) {
    if (box.hidden || !panel.hidden) return;
    slot = to;
    var a = { x: x, y: y }, b = spot(to), lift = Math.min(150, 60 + Math.abs(b.x - a.x) * .25), dir = b.x < a.x ? -1 : 1;
    if (calm || !box.animate) { put(b.x, b.y); return; }
    set('hop', Math.abs(b.x - a.x) > 4 ? dir : 0);
    var f = [], h = d3 && d3.hop;      // the 3D cat crouches, jumps and lands by itself: the box only flies in between
    for (var i = 0; i <= 12; i++) {
      var u = i / 12, px = a.x + (b.x - a.x) * u, py = a.y + (b.y - a.y) * u - lift * 4 * u * (1 - u), at = 'translate(' + px + 'px,' + py + 'px)';
      f.push(h ? { transform: at, offset: (h.up + h.air * u) / h.end } : { transform: at + ' rotate(' + (-14 * dir * Math.cos(Math.PI * u)) + 'deg) scale(' + (u > .05 && u < .95 ? '.95,1.06' : '1.1,.88') + ')' });
    }
    if (h) f = [{ transform: f[0].transform }].concat(f, { transform: at });
    var an = box.animate(f, h ? { duration: h.end * 1000 } : { duration: 900, easing: 'cubic-bezier(.35,.1,.35,1)' });
    put(b.x, b.y); bubble.hidden = true;
    an.onfinish = function () { if (mood === 'hop') set(''); };
  }

  // A stroll along the bottom of the map. A touch or a word stops it on the spot (set); the next move on its own brings it home.
  var stroll = null;
  function halt() {
    if (!stroll) return;
    var r = box.getBoundingClientRect(), an = stroll; stroll = null; an.onfinish = null; an.cancel(); put(r.left, r.top);
  }
  function walk(to) {
    if (box.hidden || !panel.hidden || !box.animate) return;
    slot = to;
    var a = { x: x, y: y }, b = spot(to), dir = b.x < a.x ? -1 : 1, way = Math.hypot(b.x - a.x, b.y - a.y) || 1, pace = TEMPER[breed()].pace, ms = Math.max(600, way * 14 * pace);
    var at = function (k) { return 'translate(' + (a.x + (b.x - a.x) * k) + 'px,' + (a.y + (b.y - a.y) * k) + 'px)'; }, f = [{ transform: at(0) }, { transform: at(1) }];
    box.style.setProperty('--dir', dir);
    set('walk', dir); bubble.hidden = true;
    if (d3) {
      // The 3D cat's legs go as fast as the box, so its paws do not slide: an even speed, with a soft start and stop.
      var ramp = .35, T = Math.max(2 * ramp, way * pace / 52 + ramp), v = way / (T - ramp), end = []; f = []; ms = T * 1000; d3.go(v, T, ramp);
      for (var i = 0; i <= 5; i++) { var k = i / 5, s = k * k * v * ramp / 2 / way; f.push({ offset: k * ramp / T, transform: at(s) }); end.unshift({ offset: 1 - k * ramp / T, transform: at(1 - s) }); }
      f = f.concat(end);
    }
    stroll = box.animate(f, { duration: ms, easing: 'linear' });
    put(b.x, b.y);
    stroll.onfinish = function () { stroll = null; if (mood === 'walk') set(''); };
  }

  // ---------- Moods ----------
  var MOODS = ['sleep', 'purr', 'talk', 'listen', 'think', 'lick', 'look', 'ear', 'stretch', 'joy', 'hop', 'hungry', 'eat', 'curious', 'wow', 'sad', 'walk', 'lie', 'roll', 'nap'];
  // to: which way it goes, 1 right, -1 left, 0 up or down (3D cat only; without it the cat turns to the middle of the screen).
  function set(m, to) { if (m !== 'walk') halt(); mood = m; MOODS.forEach(function (k) { box.classList.toggle(k, k === m); }); if (d3) d3.mood(m, to); }
  // The face follows what is said. First match wins: hunger, then love, then excitement.
  // Latin words are matched whole ("eat" not inside "great", "tea" not inside "team"); Turkish stems may take endings.
  var FEEL = [['hungry', /aç(ım|ıktım|lık)|yemek|simit|çay|kahve|balık|lokum|kebap|dondurma|\b(hungry|food|eat|snack|tea|coffee|hunger|hungrig|essen|faim|manger|hambre|comida|comer)\b|голод|еда|ча[йю]|جائع|طعام|شاي/i],
    ['love', /kedi|sev(gi|iyor|dim|me|in)|tatlı|❤|🐾|\b(cats?|love|cute|aww|katzen?|lieb|chats?|aime|amour|gatos?|amor)\b|кот|люб|мил|قط|حب/i],
    ['excited', /harika|muhteşem|vay|aaa|çok güzel|sevindim|heyecan|\b(wow|ooh|great|amazing|lovely|wonderful|glad|toll|schön|génial|ravie|genial|bonito)\b|здорово|рада|радост|رائع|سعيد/i]], feelTimer = null, felt;      // felt: the feeling on its face now
  function face(name) { felt = name; ['hungry', 'love', 'excited'].forEach(function (k) { box.classList.toggle('f-' + k, k === name); }); if (d3) d3.feel(name); }
  function feel(text) {
    if (!box) return;
    var f = FEEL.filter(function (x) { return x[1].test(text); })[0];
    face(f && f[0]);
    // The face relaxes after a while.
    clearTimeout(feelTimer); if (f) feelTimer = setTimeout(face, 9000);
  }
  var briefTimer = null;   // one timer: an earlier one would cut the same move short when it is made again
  function brief(m, ms) { set(m); clearTimeout(briefTimer); briefTimer = setTimeout(function () { if (mood === m) set(''); }, ms); }
  // One thing the cat does by itself. Nothing when the phone asks for less motion.
  var LASTS = { lick: 5200, look: 1900, ear: 1200, stretch: 2800, roll: 2400, lie: 9000, nap: 13000 };
  function act(name) {
    if (calm) return;
    var home = spot(slot);
    if (Math.abs(home.x - x) + Math.abs(home.y - y) > 4) return walk(slot);   // stopped halfway earlier: first back to its corner
    if (LASTS[name]) { if (name === 'roll') box.style.setProperty('--dir', slot === 'br' ? -1 : 1); return brief(name, LASTS[name]); }
    (name === 'hop' ? hop : walk)(slot === 'br' ? 'bl' : 'br');
  }
  function idle() {
    clearTimeout(idleTimer);
    var me = TEMPER[breed()];
    idleTimer = setTimeout(function () {
      idle();
      if (document.hidden || !box || box.hidden || mood || !panel.hidden || Date.now() < busyTill) return;
      act(me.acts[Math.floor(Math.random() * me.acts.length)]);
    }, (3500 + Math.random() * 5500) * me.pace);
  }

  // ---------- Sounds ----------
  var audio = null, actx = null, purrStop = null, talkTurn = 0;
  function tone() { return TEMPER[breed()].tone; }
  // Every voice plays here. The cat's tone is the speed, and the pitch goes with it, so a recorded line and
  // the voice pack sound like the same cat. A new src resets the speed to the default one.
  function load(src) {
    if (!audio) audio = new Audio();
    audio.preservesPitch = audio.webkitPreservesPitch = false;
    audio.defaultPlaybackRate = tone(); audio.src = src; audio.playbackRate = tone();
    if (d3) hear(src);
  }
  function purr(on) {
    if (!on) { if (purrStop) { purrStop(); purrStop = null; } return; }
    if (purrStop || !prefs.sound) return;
    var live = true; purrStop = function () { live = false; };
    sound('purr').then(function (buf) {
      if (!live || !buf) { if (live) purrStop = null; return; }
      var src = actx.createBufferSource(), g = actx.createGain();
      // MP3 adds a little silence at both ends: loop only the middle, so the purr never stops for a moment.
      src.buffer = buf; src.playbackRate.value = tone(); src.loop = true; src.loopStart = 0.06; src.loopEnd = buf.duration - 0.06;
      g.gain.value = 0.45; src.connect(g); g.connect(soft()); src.start(0, 0.06);
      // The purr swells and sinks with the breath of the 3D cat: a slow wave on the volume, started when its breath starts.
      var wave = actx.createOscillator(), depth = actx.createGain(); wave.frequency.value = 1 / .75; depth.gain.value = d3 ? .15 : 0; wave.connect(depth); depth.connect(g.gain); wave.start(actx.currentTime + .75 - (d3 ? d3.breath() : 0));
      purrStop = function () { depth.gain.value = 0; g.gain.setTargetAtTime(0, actx.currentTime, .15); setTimeout(function () { try { src.stop(); wave.stop(); } catch (e) {} }, 700); };
    });
  }
  // Every cat sound goes through this: about 9 dB quieter, and the harsh top cut (on a phone speaker the recordings
  // rang like a loudspeaker). No compressor: the browser's one adds its own make-up gain back.
  var softOut = null;
  function soft() {
    if (softOut) return softOut;
    var lp = actx.createBiquadFilter(), g = actx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.5;
    g.gain.value = 0.35;
    lp.connect(g); g.connect(actx.destination);
    return (softOut = lp);
  }
  // Real cat sounds, recorded (Wikimedia Commons, see sounds/credits.json). Decoded once, kept in memory.
  var SFX = {};
  // Browsers start audio only after a tap; before it, fetching and decoding the sound is wasted work. Old browsers lack the API: play as before.
  function tapped() { return !navigator.userActivation || navigator.userActivation.hasBeenActive; }
  function sound(name) {
    if (!tapped()) return Promise.resolve(null);
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { return Promise.resolve(null); }
    if (!SFX[name]) SFX[name] = fetch('sounds/' + name + '.mp3').then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(function (b) { return new Promise(function (ok, no) { var p = actx.decodeAudioData(b, ok, no); if (p && p.catch) p.catch(function () {}); }); })   // newer browsers also return a promise: unhandled, its failure lands in the console
      .catch(function () { delete SFX[name]; return null; });
    return SFX[name];
  }
  // A short, quiet "mrr": a slice of the purr that swells and fades. It replaced the recorded meows, which came out as
  // a loud "waaa" on a phone speaker (startling in a crowd, or next to a sleeping baby).
  function mrr() {
    return sound('purr').then(function (buf) {
      if (!buf) return;
      var src = actx.createBufferSource(), g = actx.createGain(), t0 = actx.currentTime, len = 0.75;
      src.buffer = buf; src.playbackRate.value = tone(); src.connect(g); g.connect(soft());
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.7, t0 + 0.2); g.gain.linearRampToValueAtTime(0, t0 + len);
      src.start(t0, 0.3, len * tone());
      return new Promise(function (ok) { setTimeout(ok, len * 1000 + 100); });
    });
  }
  // A soft kitten "mew", made here (no recording): a buzzy tone through two moving vowel filters, "m-i-ew",
  // the pitch rising then falling, a gentle start and a slow fade. Quiet on purpose; a little different each time.
  // ctx/out are given so a test can render it offline.
  function mew(ctx, out, t0) {
    var k = (0.92 + Math.random() * 0.16) * tone(), d = 0.52, o = ctx.createOscillator(), v = ctx.createOscillator(), vg = ctx.createGain(), env = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(560 * k, t0); o.frequency.linearRampToValueAtTime(820 * k, t0 + 0.16); o.frequency.exponentialRampToValueAtTime(560 * k, t0 + d);
    v.frequency.value = 6; vg.gain.value = 9 * k; v.connect(vg); vg.connect(o.frequency);      // a slight living wobble
    [[650, 1150, 750, 5], [1700, 2500, 1800, 7]].forEach(function (f) {
      var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = f[3];
      bp.frequency.setValueAtTime(f[0], t0); bp.frequency.linearRampToValueAtTime(f[1], t0 + 0.14); bp.frequency.linearRampToValueAtTime(f[2], t0 + d);
      o.connect(bp); bp.connect(env);
    });
    env.gain.setValueAtTime(0.0001, t0); env.gain.exponentialRampToValueAtTime(0.9, t0 + 0.07); env.gain.setValueAtTime(0.9, t0 + 0.2); env.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    env.connect(out); o.start(t0); v.start(t0); o.stop(t0 + d + 0.05); v.stop(t0 + d + 0.05);
    return d;
  }
  // Small sounds of its moves, made here like the mew: paws, a "prrt" when it jumps, the landing, a yawn, the tongue. About 20 dB quieter than
  // its voice, and most of it above 500 Hz: a phone speaker gives nothing lower.
  // rush: filtered noise (fur, breath); thud: a short low tone. Volume rises in "rise" seconds, stays until "hold" and is gone after d.
  function swell(ctx, out, t, d, vol, rise, hold) { var g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + rise); if (hold) g.gain.setValueAtTime(vol, t + hold); g.gain.exponentialRampToValueAtTime(.0001, t + d); g.connect(out); return g; }
  function rush(ctx, out, t, d, type, from, to, q, vol, rise) {
    var n = ctx.createBufferSource(), b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * d), ctx.sampleRate), a = b.getChannelData(0), f = ctx.createBiquadFilter(), l = 0;
    for (var i = 0; i < a.length; i++) a[i] = l = l * .6 + (Math.random() * 1.28 - .64);
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + d);
    n.buffer = b; n.connect(f); f.connect(swell(ctx, out, t, d, vol, rise || .006)); n.start(t);
  }
  function thud(ctx, out, t, d, from, to, vol) { var o = ctx.createOscillator(); o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + d); o.connect(swell(ctx, out, t, d, vol, .008)); o.start(t); o.stop(t + d + .02); }
  function prrt(ctx, out, t) {
    var k = tone(), d = .34, o = ctx.createOscillator(), r = ctx.createOscillator(), depth = ctx.createGain(), roll = ctx.createGain(), env = swell(ctx, out, t, d, .7, .06, .2);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(330 * k, t); o.frequency.exponentialRampToValueAtTime(610 * k, t + d * .8);
    r.frequency.value = 27; depth.gain.value = .45; roll.gain.value = .55; r.connect(depth); depth.connect(roll.gain); roll.connect(env);      // the rolled "rr"
    [[620, 4], [1500, 6]].forEach(function (f) { var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = f[1]; bp.frequency.setValueAtTime(f[0], t); bp.frequency.linearRampToValueAtTime(f[0] * 1.5, t + d); o.connect(bp); bp.connect(roll); });
    [o, r].forEach(function (x) { x.start(t); x.stop(t + d + .05); });
  }
  var BEATS = {
    step: function (c, o, t) { rush(c, o, t, .06, 'lowpass', 1500, 600, .5, .42); thud(c, o, t, .05, 190, 120, .08); },
    leap: function (c, o, t) { rush(c, o, t, .2, 'bandpass', 600, 1700, .8, .25, .05); if (rare()) prrt(c, o, t); },
    land: function (c, o, t) { thud(c, o, t, .13, 165, 72, .34); rush(c, o, t, .1, 'lowpass', 1500, 500, .5, .6); },
    yawn: function (c, o, t) { rush(c, o, t, .75, 'bandpass', 700, 1500, 1.4, .16, .4); rush(c, o, t + .95, .7, 'bandpass', 1500, 600, 1.4, .22, .12); },
    lick: function (c, o, t) { rush(c, o, t, .12, 'bandpass', 1100, 2300, 1.1, .26, .05); }
  };
  // Its voice while it moves: not more than once a minute, else a lively cat becomes a nuisance.
  var voiceAt = 0;
  function rare() { if (Date.now() - voiceAt < 60000) return false; voiceAt = Date.now(); return true; }
  // cat3d.js calls this at the moment of the move. Never over its own words or into the open microphone.
  function beat(name) {
    if (!prefs.sound || rec || !tapped() || mood === 'talk') return;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    if (actx.state !== 'running') return;      // not allowed to play yet: the sounds would pile up and come all at once after the next touch
    BEATS[name](actx, soft(), actx.currentTime + .01);
  }
  // The mouth of the 3D cat follows the loudness of the sentence that plays: 50 values a second, measured from the same file beside the
  // player. The phone's own voice cannot be measured: there, and until the file is measured, the mouth moves in syllables.
  var loud = null;
  function hear(src) {
    var me = loud = { v: null };
    fetch(src).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return new OfflineAudioContext(1, 1, 8000).decodeAudioData(b); }).then(function (buf) {
      var a = buf.getChannelData(0), n = Math.round(buf.sampleRate / 50), v = [], top = 0, i, k;
      for (i = 0; i < a.length; i += n) { var s = 0; for (k = i; k < i + n && k < a.length; k++) s += a[k] * a[k]; s = Math.sqrt(s / n); v.push(s); top = Math.max(top, s); }
      me.v = v.map(function (s) { return top ? Math.max(0, Math.min(1, s / top * 1.7 - .1)) : 0; });
    }).catch(function () {});
  }
  function mouth() {
    var own = audio && !audio.paused && !audio.ended && audio.currentTime > 0;
    if (own && loud && loud.v) return loud.v[Math.floor(audio.currentTime * 50 + 1.5)] || 0;      // a moment early: the picture comes after the sound
    var t = performance.now() / 1000;
    return own || ('speechSynthesis' in window && speechSynthesis.speaking) ? Math.abs(Math.sin(t * 9.2)) * (.6 + .4 * Math.sin(t * 2.3)) : 0;
  }

  // ---------- The 3D cat ----------
  // cat3d.js draws it over the drawing. It is fetched a moment after the start, so the app opens as fast as before. The drawing stays in the page:
  // it takes the touches, carries the label, and is what you see when the phone cannot do 3D, wants to save data, or takes the 3D surface away.
  var c3 = null, d3 = null, asked3 = false;      // c3: the 3D cat; d3: the same while it is on screen, null while the drawing is
  function live(on) {
    if (!c3 || !!d3 === on) return;
    d3 = on ? c3 : null; box.classList.toggle('g3', on); settle(); if (!on) return;
    d3.fat(game.state.fat); d3.feel(felt); d3.mood(mood);
    document.querySelectorAll('svg[data-face]').forEach(function (p) { portrait(p.getAttribute('data-face')); });
  }
  // Puts the chosen coat on. If its body does not come (no connection), the drawing shows that cat, until one is chosen that does.
  function dress() {
    var id = breed(), then = function (ok) { return function () { if (id === breed()) live(ok); }; };
    c3.breed(id).then(then(true), then(false));
  }
  function wake3() {
    var net = navigator.connection || {}, s = document.createElement('script');
    if (asked3 || !prefs.on || net.saveData || navigator.deviceMemory < 2) return;
    asked3 = true;
    s.src = 'cat3d.js';
    s.onload = function () {
      RotaCat3D(box, { breed: breed(), calm: calm, sound: beat, mouth: mouth, gone: function (off) { if (off) live(false); else dress(); } })
        .then(function (cat) { c3 = cat; dress(); }).catch(function (e) { console.info('No 3D cat:', e.message); });
    };
    document.head.appendChild(s);
  }

  // Plays one sound; resolves when it is over (at once when sound is off or it cannot play).
  function sfx(name) {
    if (!prefs.sound) return Promise.resolve();
    if (name === 'mrr') return mrr();
    if (name === 'mew') {
      if (!tapped()) return Promise.resolve();
      try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { return Promise.resolve(); }
      var d = mew(actx, soft(), actx.currentTime + 0.02);
      return new Promise(function (ok) { setTimeout(ok, d * 1000 + 80); });
    }
    return sound(name).then(function (buf) {
      if (!buf) return;
      var src = actx.createBufferSource(); src.buffer = buf; src.connect(soft()); src.start();
      return new Promise(function (ok) { setTimeout(ok, buf.duration * 1000 + 150); });
    });
  }
  function hush() {
    talkTurn++; filler = false; if (vw) vw.postMessage({ id: 0 });
    if (audio) { audio.pause(); audio.onended = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (mood === 'talk') set('');
  }
  // The cat has one voice. With the voice pack it is its own: the recordings are the same voice. Without the pack the
  // phone says everything, the ready lines too, so the voice never changes in the middle of a talk.
  function phoneCan() {
    if (!('speechSynthesis' in window)) return false;
    if (!VOICES.length) loadVoices();
    return !VOICES.length || !!pickVoice(lang);      // an empty list: not known yet, the phone picks by language
  }
  // A ready line. then() runs when it is over (or could not play).
  function playLine(text, then) {
    if (pack.state !== 'ready' && prefs.sound && phoneCan()) { speakPhone(text, then); return; }
    filler = false;
    var turn = ++talkTurn, over = false, done = function () { if (over || turn !== talkTurn) return; over = true; if (mood === 'talk') set(''); if (then) then(); };
    if (!prefs.sound) { setTimeout(done, 1200); return; }
    load('audio/cat/' + lang + '/' + audioName(text) + '.mp3');
    audio.onended = done; audio.onerror = done;
    var p = audio.play();
    set('talk');
    if (p && p.catch) p.catch(function () { setTimeout(done, 1400); });       // sound is blocked until the first tap
  }
  // ---------- The voice pack: the same cat voice as the recorded lines, made on this device ----------
  var VOICE_CACHE = 'rota-voice-v1', PACK_V = 2, pack = { state: 'none', p: 0 }, vw = null, job = null, restTimer = null;
  function full(u) { return new URL(u, location.href).href; }
  function packTry(n) { try { if (n === 0) localStorage.removeItem('rota-voice-try'); else localStorage.setItem('rota-voice-try', String(n)); } catch (e) {} }
  function packTries() { try { return Number(localStorage.getItem('rota-voice-try')) || 0; } catch (e) { return 0; } }
  function packSet(s, p) { pack.state = s; pack.p = p || 0; packDraw(); }
  // The site moved to /aigato/ on the same origin. A pack saved before the move is moved file by
  // file (copy, then drop the old one, so it is never stored twice), pack.json last; a cut-off move goes on next start.
  function packMove(c) {
    var here = full('voice/pack.json');
    return c.keys().then(function (reqs) {
      var old = reqs.filter(function (q) { return /\/voice\/pack\.json$/.test(q.url) && q.url !== here; })[0];
      if (!old) return null;
      var base = old.url.slice(0, -'voice/pack.json'.length);
      var files = reqs.filter(function (q) { return q.url.indexOf(base) === 0 && q.url !== old.url; }).concat([old]);
      return files.reduce(function (p, q) {
        return p.then(function () { return c.match(q); })
          .then(function (r) { return c.put(full(q.url.slice(base.length)), r); })
          .then(function () { return c.delete(q); });
      }, Promise.resolve()).then(function () { return c.match(here); });
    });
  }
  function packCheck() {
    if (!('caches' in window) || !window.Worker || !window.WebAssembly) { packSet('na'); return; }
    caches.open(VOICE_CACHE).then(function (c) { return c.match(full('voice/pack.json')).then(function (r) { return r || packMove(c); }); }).then(function (r) {
      if (pack.state === 'load') return;
      // Two starts in a row that never finished: the page most likely ran out of memory. Do not try a third time.
      if (!r) { packSet('none'); return; }
      return r.json().then(function (old) {
        if (old.v >= PACK_V) { packSet(packTries() >= 2 ? 'broken' : 'ready'); return; }
        // A newer pack (a small voice file): only what is missing is fetched, by itself.
        packSet('none'); if (navigator.onLine) packGet();
      });
    }).catch(function () { packSet('na'); });
  }
  function packGet() {
    if (pack.state === 'load') return;
    packTry(0); packSet('load', 0);
    var cache, list, got = 0, total = 0;
    Promise.all([caches.open(VOICE_CACHE), fetch('voice/pack.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })]).then(function (x) {
      cache = x[0]; list = x[1].files; list.forEach(function (f) { total += f[1]; });
      return list.reduce(function (p, f) { return p.then(function () { return one(f); }); }, Promise.resolve())
        .then(function () { return cache.put(full('voice/pack.json'), new Response(JSON.stringify(x[1]))); });      // last: marks it complete
    }).then(function () {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      packSet('ready'); if (!panel.hidden) warm();
    }).catch(function (e) { console.warn('voice pack', e); packSet('fail'); });
    function one(f) {
      return cache.match(full(f[0])).then(function (have) {
        if (have) { got += f[1]; return; }                       // a broken-off download goes on where it stopped
        return fetch(/^https:/.test(f[0]) ? f[0] : (window.HEAVY_BASE || '') + f[0]).then(function (r) {   // kept under its own-site name: voice-worker.js reads it from there
          if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
          var reader = r.body.getReader(), chunks = [];
          return (function pump() {
            return reader.read().then(function (x) {
              if (x.done) return new Blob(chunks).arrayBuffer();
              chunks.push(x.value); got += x.value.length;
              var p = Math.min(99, Math.floor(got / total * 100)); if (p !== pack.p) packSet('load', p);
              return pump();
            });
          })();
        }).then(function (b) {
          return crypto.subtle.digest('SHA-256', b).then(function (d) {
            var h = btoa(String.fromCharCode.apply(null, new Uint8Array(d)));
            if (b.byteLength !== f[1] || h !== f[2]) throw new Error('bad file ' + f[0]);
            return cache.put(full(f[0]), new Response(b));
          });
        });
      });
    }
  }
  function packDel() { rest(); packTry(0); caches.delete(VOICE_CACHE).then(function () { packSet('none'); }); }
  function rest() { if (vw) { vw.terminate(); vw = null; job = null; packTry(0); } }
  function packText() { return { none: t('catPackAsk'), fail: t('catPackFail'), load: t('catPackLoad', { p: pack.p }), ready: t('catPackOk'), broken: t('catPackBroken') }[pack.state] || ''; }
  // Where it is shown: in the talk panel until it is saved, and in the settings (app.js calls packRow).
  var rows = [];
  function packRow(node, all) { rows = rows.filter(function (r) { return r.node.isConnected && r.node !== node; }); rows.push({ node: node, all: all }); packDraw(); }
  function packDraw() {
    rows.forEach(function (r) {
      var s = pack.state, btn = s === 'none' ? ['get', 'catPackGet'] : s === 'fail' || s === 'broken' ? ['get', 'catPackRetry'] : s === 'ready' && r.all ? ['del', 'catPackDel'] : null;
      // In the talk panel the offer leaves with the first question: the room is for the talk.
      r.node.hidden = s === 'na' || (!r.all && (s === 'ready' || !prefs.sound || (s === 'none' && !!log().querySelector('.me'))));
      r.node.innerHTML = '<span>' + esc(packText()) + '</span>' + (btn ? ' <button type="button" class="btn ghost small" data-pack="' + btn[0] + '">' + esc(t(btn[1])) + '</button>' : '');
      var b = r.node.querySelector('button'); if (b) b.addEventListener('click', function () { if (b.getAttribute('data-pack') === 'del') packDel(); else packGet(); });
    });
    if (panel && !panel.hidden) placePanel();
  }
  function warm() {
    clearTimeout(restTimer);
    if (vw || pack.state !== 'ready' || !prefs.sound) return;
    packTry(packTries() + 1);
    try { vw = new Worker('voice-worker.js'); } catch (e) { packSet('broken'); return; }
    var w = vw;
    w.onmessage = function (e) {
      var m = e.data; if (w !== vw) return;
      if (m.ready) { packTry(0); return; }
      if (m.fatal) { console.warn('voice', m.fatal); failed(); return; }
      if (!job || m.id !== job.id) return;
      if (m.wav) { job.rt = m.rt || 0; job.q.push(wavUrl(m.wav, m.rate)); job.pump(); }
      else if (m.end) { job.over = true; job.pump(); }
      else if (m.error) { console.warn('voice', m.error); job.over = true; if (job.played) job.pump(); else { var j = job; job = null; j.fallback(); } }
    };
    w.onerror = function (e) { if (w === vw) { console.warn('voice', e.message); failed(); } };
    function failed() { w.terminate(); vw = null; packTry(2); packSet('broken'); var j = job; job = null; if (j) j.fallback(); }
  }
  // 16-bit wav; the rate is written 1.5 semitones higher, which gives the soft, childlike tone: the same as in the recordings
  // (tools/build-cat-audio.mjs), whatever the cat feels.
  function wavUrl(a, rate) {
    var n = a.length, b = new DataView(new ArrayBuffer(44 + n * 2)), sr = Math.round(rate * Math.pow(2, 1.5 / 12)), peak = 0.05, i, y = 0;
    for (i = 0; i < n; i++) { y += 0.45 * (a[i] - y); a[i] = a[i] * 0.45 + y * 0.55; }        // takes the edge off the highest tones
    for (i = 0; i < n; i++) peak = Math.max(peak, Math.abs(a[i]));
    // Every piece gets the same average loudness (not the same peak), the loudest peaks are rounded off, the ends faded.
    var sum = 0, cnt = 0, fade = Math.round(rate * 0.012);
    for (i = 0; i < n; i++) if (Math.abs(a[i]) > peak * 0.03) { sum += a[i] * a[i]; cnt++; }
    var lift = 0.1 / Math.max(0.01, Math.sqrt(sum / Math.max(1, cnt)));
    for (i = 0; i < n; i++) a[i] = Math.tanh(a[i] * lift * 1.4) / 1.4 * Math.min(1, i / fade, (n - 1 - i) / fade);
    var g = 32767, str = function (o, s) { for (var k = 0; k < s.length; k++) b.setUint8(o + k, s.charCodeAt(k)); };
    str(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, n * 2, true);
    for (i = 0; i < n; i++) b.setInt16(44 + i * 2, a[i] * g, true);
    return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
  }
  // text null: pieces follow with add(text) and end().
  function speakLocal(text, then) {
    warm();
    if (!vw) { if (text !== null) speakPhone(text, then); return; }
    var all = text || '', turn = ++talkTurn, playing = null, j = job = { id: turn, q: [], over: false, played: false };
    if (!filler) { set('think'); status('catThinking'); }
    function finish() { if (turn !== talkTurn) return; if (mood === 'talk' || mood === 'think') set(''); status(''); if (job === j) job = null; if (then) then(); }
    j.fallback = function () { if (turn !== talkTurn) return; set(''); status(''); speakPhone(all, then); };
    j.pump = function () {
      if (turn !== talkTurn) { j.q.forEach(function (u) { URL.revokeObjectURL(u); }); j.q = []; return; }
      if (playing || filler) return;
      if (!j.q.length) { if (j.over) finish(); return; }
      // A slow phone: begin when two pieces are ready, so there is no long gap after the first.
      if (!j.played && !j.over && j.rt > 0.95 && j.q.length < 2) return;
      var url = playing = j.q.shift(), past = false, next = function () { if (past) return; past = true; URL.revokeObjectURL(url); playing = null; if (turn === talkTurn) { if (!j.q.length && !j.over && mood === 'talk') set('think'); j.pump(); } };
      load(url); audio.onended = next; audio.onerror = next;
      set('talk'); status(''); j.played = true;
      var p = audio.play();
      // Sound refused (no tap yet): stop here instead of failing once per sentence.
      if (p && p.catch) p.catch(function (e) { if (turn !== talkTurn || past) return; if (e && e.name === 'NotAllowedError') { past = true; if (vw) vw.postMessage({ id: 0 }); speakPhone(all, then); } else next(); });
    };
    if (text !== null) { vw.postMessage({ id: turn, text: text.slice(0, 1200), lang: lang }); return; }
    return {
      add: function (s) { all += s; if (turn === talkTurn && vw) vw.postMessage({ id: turn, text: s, lang: lang, more: true }); },
      end: function () { if (turn === talkTurn && vw) vw.postMessage({ id: turn, close: true, lang: lang }); }
    };
  }
  // A short recorded word at once, so nobody waits in silence while the answer is being made.
  var filler = false;
  function fill(id) {
    var text = line(id); if (!text || !prefs.sound || pack.state !== 'ready') return;
    var over = function () { if (filler !== over) return; filler = false; if (mood === 'talk') set('think'); if (job) job.pump(); };
    filler = over; load('audio/cat/' + lang + '/' + audioName(text) + '.mp3'); audio.onended = over; audio.onerror = over;
    set('talk');
    var p = audio.play(); if (p && p.catch) p.catch(over);
    setTimeout(over, 4500);
  }
  // Free text: the voice pack, else the phone's own voice.
  var SILENT1 = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  // Phones allow sound only after it was started inside a tap: do that once, silently, when the talk opens.
  function unlock() {
    if (!prefs.sound) return;
    if (!audio) audio = new Audio();
    try { audio.onended = audio.onerror = null; audio.src = SILENT1; var p = audio.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    if ('speechSynthesis' in window) { try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {} }
  }
  // A cat says "mrr" before it talks: a short soft purr first (not more than once in 20 s), then the words.
  var chirpAt = 0;
  function speakFree(text, then) {
    text = text.replace(/[⁦-⁩]/g, '');
    feel(text);
    if (!prefs.sound || !tapped()) { if (then) then(); return; }   // before the first tap no voice can play: do not fetch one
    var say = function () { if (pack.state === 'ready') speakLocal(text, then); else speakPhone(text, then); };
    if (Date.now() - chirpAt < 20000) { say(); return; }
    chirpAt = Date.now();
    var turn = talkTurn;
    sfx('mrr').then(function () { if (turn === talkTurn) say(); });
  }
  // The phone's own voice in this language, always a little higher, softer and slower. Not much higher: at 1.55 the
  // phone voices sounded like a robot, not a cat.
  function speakPhone(text, then) {
    filler = false;
    var turn = ++talkTurn, done = function () { if (turn !== talkTurn) return; if (mood === 'talk') set(''); if (then) then(); };
    if (!prefs.sound || !('speechSynthesis' in window)) { done(); return; }
    if (!VOICES.length) loadVoices();
    var v = pickVoice(lang);
    // Only voices of other languages: reading would come out with a foreign accent. Say why it is silent.
    if (!v && VOICES.length) { if (mood === 'think') set(''); if (!panel.hidden && once('novoice', 600000)) note(t('catNoVoice')); done(); return; }
    speechSynthesis.cancel(); set('talk');
    // Long texts are cut into sentences: some phones stop in the middle of a long one. The dot in "1.5 km" ends nothing.
    var parts = text.replace(/[*_#`]/g, '').match(/[^\n]+?(?:[.!?…؟]+(?=\s|$)|\n|$)\s*/g) || [text], i = 0;
    (function next() {
      if (turn !== talkTurn) return;
      if (i >= parts.length) { done(); return; }
      var u = new SpeechSynthesisUtterance(parts[i++]);
      u.lang = v ? v.lang : (VOICE_TAGS[lang] || lang); if (v) u.voice = v;
      u.pitch = 1.2 * tone(); u.rate = .95 * tone(); u.volume = .9; u.onend = next; u.onerror = next;
      speechSynthesis.speak(u);
    })();
  }

  // ---------- What it says by itself ----------
  function line(id) { var l = LINES && LINES[id]; return l ? l[lang] || l.en : ''; }
  function show(text, ms) {
    bubble.textContent = text; if (!prefs.sound && !box.hidden) srSay(text); bubble.classList.remove('full'); bubble.hidden = box.hidden || !panel.hidden; placeBubble(); feel(text);
    // Short look only: the voice goes on, the words fold away so the map stays clear. Tap it to read it all.
    clearTimeout(bubbleTimer); bubbleTimer = setTimeout(function () { if (document.activeElement !== bubble) bubble.hidden = true; }, prefs.sound ? Math.min(ms || 6000, 8000) : Math.max(8000, text.length * 90));
  }
  function tell(id, force) {
    var text = line(id);
    if (!text || !prefs.on || !box || box.hidden) return;
    // Not more than one remark every 15 seconds, and never over a conversation.
    if (!panel.hidden || (!force && (Date.now() - lastAuto < 15000 || mood === 'sleep' || mood === 'listen'))) return;
    lastAuto = Date.now(); busyTill = Date.now() + 8000;
    show(text); playLine(text);
    return true;
  }
  // Now and then a remark of its own, never the same one twice in a row. Not while leading, in a talk or over a question.
  var chatAt = Date.now(), chatNo = 0;
  function chatter(now) {
    if (now - chatAt < TEMPER[breed()].every * 60000 || trip.on || tour || mood || document.hidden || asking()) return false;
    chatNo = (chatNo + 1 + Math.floor(Math.random() * 2)) % 3;
    if (!tell('talk' + (chatNo + 1) + '_' + breed())) return false;
    chatAt = now;
    return true;
  }
  // Save this language's recordings for offline use, quietly: the shared lines and the chosen cat's own.
  function keepLines() {
    if (!LINES || !navigator.onLine || !prefs.on || !prefs.sound) return;
    Object.keys(LINES).forEach(function (k) {
      var own = k.split('_')[1];
      if ((!own || own === breed()) && line(k)) fetch('audio/cat/' + lang + '/' + audioName(line(k)) + '.mp3').catch(function () {});
    });
  }
  // A question with Yes / No under it (like "shall I make you a route?"). At most one every 4 minutes, never over a
  // conversation, and not while leading somewhere unless it belongs to the walk (force). No answer: it folds away.
  function asking() { return askBox && !askBox.hidden; }
  function offer(text, yes, opt) {
    opt = opt || {};
    if (!text || !prefs.on || !box || box.hidden || !panel.hidden || asking()) return false;
    if (!opt.force && (Date.now() - askAt < 240000 || Date.now() < busyTill || mood === 'sleep' || mood === 'listen' || guide)) return false;
    askAt = lastAuto = Date.now(); busyTill = Date.now() + 20000;
    bubble.hidden = true;
    askBox.innerHTML = '<p dir="auto"></p><div><button type="button" class="btn small" data-a="y"></button><button type="button" class="btn ghost small" data-a="n"></button></div>';
    askBox.querySelector('p').textContent = text; askBox.setAttribute('aria-label', text); if (!prefs.sound) srSay(text);
    askBox.querySelector('[data-a="y"]').textContent = t('askYes'); askBox.querySelector('[data-a="n"]').textContent = t('askNo');
    askBox.hidden = false; placeBubble(); set('curious');
    askBox.onclick = function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      askBox.hidden = true; clearTimeout(askTimer); hush(); busyTill = 0;
      if (b.getAttribute('data-a') === 'y') { brief('joy', 2200); unlock(); yes(); } else brief('sad', 2600);
    };
    clearTimeout(askTimer); askTimer = setTimeout(function () { if (asking() && !askBox.contains(document.activeElement)) { askBox.hidden = true; if (mood === 'curious') set(''); } }, 25000);
    if (opt.speak !== false && prefs.sound) speakFree(text, function () { if (asking()) set('curious'); });
    return true;
  }
  // The nearest place of these kinds within km of here.
  function nearOf(cats, km) {
    if (!myPos || !DATA) return null;
    return DATA.places.filter(function (q) { return !q.extra && cats.indexOf(q.cat) >= 0 && haversineKm(myPos, q) < km; })
      .sort(function (a, b) { return haversineKm(myPos, a) - haversineKm(myPos, b); })[0] || null;
  }
  // Every half minute: is there something to ask? A route when there is no plan, a meal near lunch or dinner time,
  // food for the cat when it is hungry.
  var bornAt = Date.now(), feedAskAt = 0;
  function nudge() {
    if (!prefs.on || !box || box.hidden || !panel.hidden || document.hidden || asking() || !DATA) return;
    var now = new Date(), h = now.getHours(), meal = h >= 12 && h < 14 ? 'l' : h >= 19 && h < 21 ? 'd' : '', key = 'meal' + now.toDateString() + meal;
    if (meal && !seen[key]) {
      var q = nearOf(['yemek', 'carsi'], 1);
      if (q && offer(t('askMeal', { p: tx(q.name) }), function () { openPlace(q.id); })) { seen[key] = Date.now(); return; }
    }
    if (!seen.askPlan && !plan.stops.length && !trip.on && Date.now() - bornAt > 90000) {
      if (offer(t('askPlan'), function () { exploreMode = 'paket'; renderExplore(); location.hash = '#rotalar'; setSheet('half'); })) { seen.askPlan = Date.now(); return; }
    }
    if (game.hungry() && Date.now() - bornAt > 600000 && Date.now() - feedAskAt > 40 * 60000) {
      if (offer(t('askFeed'), function () { game.basket(); })) feedAskAt = Date.now();
    }
  }
  var seen = {}, turnAt = 0;
  function once(key, ms) { var n = Date.now(); if (seen[key] && n - seen[key] < ms) return false; seen[key] = n; return true; }
  var WAY = { walk: 'walk', rail: 'rail', bus: 'bus', mini: null, taxi: 'taxi', ferry: 'ferry', car: 'far', moto: 'helmet' };
  function on(ev, d) {
    if (box && ev === 'tick') game.burn(d.meters);
    if (!box || !LINES) return;
    if (ev === 'start') { seen = {}; tell('start', true); }
    else if (ev === 'stop') { tour = null; tell('done', true); }
    else if (ev === 'unguide') tour = null;
    else if (ev === 'near') { var k = d.cat === 'cami' ? 'mosque' : d.cat === 'carsi' ? 'crowd' : d.cat === 'muze' || d.cat === 'tarihi' ? 'near' : 'photo'; if (k !== 'photo' || !offer(t('askPhoto'), function () { game.photo(d); }, { force: true })) tell(k, true); }
    else if (ev === 'visit') { tell('visited', true); game.visit(d); }
    else if (ev === 'arrive') game.arrive(d);
    else if (ev === 'way' && WAY[d]) tell(WAY[d]);
    else if (ev === 'closed') { if (once('closed', 300000)) tell('closed', true); }
    else if (ev === 'add') { if (once('add', 60000)) tell('plan'); }
    // A direction ('turn left', 'get off at …') stays on screen: other lines about where you are wait until it is read.
    else if (ev === 'pos') { if (Date.now() - turnAt < 9000) return; onTour(d); game.pos(d); }
    else if (ev === 'here') game.spot(d);
    else if (ev === 'route') game.route(d);
    else if (ev === 'look') look(d);
    else if (ev === 'turn') { turnAt = Date.now(); if (tour) tour.last = Math.max(tour.last, Date.now() - 20000); hush(); show(d, 9000); if (prefs.on && panel.hidden) speakFree(d); }
    else if (ev === 'tick') {
      if (d.ms > 1500000 && once('water', 1800000)) tell('water');
      else if (d.meters > 2000 && once('rest' + Math.floor(d.meters / 2000), 1e12)) { var q = nearOf(['doga', 'sakin', 'yemek'], 0.5); if (!q || !offer(t('askRest', { p: tx(q.name) }), function () { openPlace(q.id); }, { force: true })) tell('rest'); }
    }
  }

  // ---------- Conversation, on top of the map ----------
  var rec = null, about = null, aboutSaid = false, waiting = false, opener = null;   // opener: what had focus before the panel, to get it back on close
  // The same note is never there twice.
  function note(text) { Array.prototype.forEach.call(log().querySelectorAll('small'), function (s) { if (s.textContent === text) s.remove(); }); var p = document.createElement('small'); p.textContent = text; log().appendChild(p); log().scrollTop = 1e6; placePanel(); }
  function log() { return panel.querySelector('.cp-log'); }
  function add(cls, text) { var p = document.createElement('p'); p.className = cls; p.dir = 'auto'; p.textContent = text; log().appendChild(p); if (cls === 'me') packDraw(); log().scrollTop = 1e6; placePanel(); return p; }
  function status(k) { var s = panel.querySelector('.cp-st'); if (s) s.textContent = k ? t(k) : ''; }
  function open(place0, quiet) {
    if (!panel.contains(document.activeElement)) opener = document.activeElement;
    about = place0 || null; aboutSaid = false; hush(); warm(); if (window.RotaNames) RotaNames.load(); panel.classList.remove('mini'); bubble.hidden = true; if (askBox) askBox.hidden = true; purr(false);
    panel.innerHTML = '<div class="cp-top"><b>' + esc(about ? tx(about.name) : t('catAsk')) + '</b><button type="button" class="cp-x cp-share" aria-label="' + esc(t('catShare')) + '" title="' + esc(t('catShare')) + '">📸</button><button type="button" class="cp-x" aria-label="' + esc(t('catClose')) + '">×</button></div>' +
      '<div class="cp-log" aria-live="polite"></div><div class="cp-chips"></div><small class="cp-st" role="status"></small><div class="cp-pack" hidden></div>' +
      '<form><input type="text" maxlength="400" autocomplete="off" placeholder="' + esc(t('catType')) + '" aria-label="' + esc(t('catType')) + '"><button type="button" class="btn ghost small cp-mic" aria-pressed="false">' + esc(t('catMic')) + '</button><button class="btn small cp-send">' + esc(t('catSendBtn')) + ' <span class="flip">➤</span></button><button type="button" class="btn ghost small cp-feed" aria-label="' + esc(t('gmBasket')) + '">🥫</button></form>' +
      '<small class="cp-ai">' + esc(t('catAi')) + ' <a href="gizlilik.html' + (lang === 'tr' ? '' : '#' + lang) + '" target="_blank" rel="noopener">' + esc(t('catAiLink')) + '</a></small>';
    panel.setAttribute('aria-label', about ? tx(about.name) : t('catAsk'));
    panel.hidden = false; box.hidden = false; panel.querySelector('.cp-x:not(.cp-share)').focus({ preventScroll: true }); unlock(); packRow(panel.querySelector('.cp-pack'), false);
    panel.querySelector('input').addEventListener('input', function () { hands = false; if (rec) { stopMic(); status('catSend'); } });      // typing takes over from the microphone
    panel.querySelector('.cp-x:not(.cp-share)').addEventListener('click', close);
    panel.querySelector('.cp-share').addEventListener('click', shareCard);
    panel.querySelector('.cp-feed').addEventListener('click', function () { game.basket(); });
    panel.querySelector('.cp-mic').addEventListener('click', micTap);
    panel.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); var i = panel.querySelector('input'), v = i.value.trim(); if (!v || waiting) return; stopMic(); i.value = ''; hush(); ask(v); });
    settle(); hands = false;
    // The first time: what the cat is and where the words go, before anything is heard. The microphone then waits for "Talk".
    var told = true; try { told = !!localStorage.getItem('rota-cat-ok'); localStorage.setItem('rota-cat-ok', '1'); } catch (e) {}
    if (!told) add('', t('catNotice'));
    if (quiet) return;
    if (!navigator.onLine) { add('', line('offline')); playLine(line('offline')); return; }
    // Later the microphone opens by itself, inside the same tap.
    if (told) talk();
  }
  // A 1080×1350 picture: what the cat said last, the cat, the app's address. Shared as a file where the phone can, else saved.
  function shareCard() {
    var said = Array.prototype.filter.call(panel.querySelectorAll('.cp-log p'), function (p) { return !p.classList.contains('me') && p.textContent.trim(); }).pop();
    var text = said ? said.textContent.trim() : t('catShareDef'), url = 'serdarabdyyevwork-hue.github.io/aigato';
    var c = document.createElement('canvas'), g = c.getContext('2d'), W = c.width = 1080, H = c.height = 1350, rtl = lang === 'ar';
    var bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#1F48A8'); bg.addColorStop(1, '#0E2A63'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '600 54px system-ui, sans-serif';
    var words = text.length > 220 ? (text.slice(0, 217) + '…').split(' ') : text.split(' '), rows = [], row = '';
    words.forEach(function (w) { var n = row ? row + ' ' + w : w; if (g.measureText(n).width > W - 200 && row) { rows.push(row); row = w; } else row = n; }); if (row) rows.push(row);
    var top = 150, lh = 72, bh = rows.length * lh + 90;
    g.fillStyle = '#fff'; g.beginPath(); if (g.roundRect) g.roundRect(70, top, W - 140, bh, 40); else g.rect(70, top, W - 140, bh); g.fill();
    g.beginPath(); g.moveTo(W / 2 - 40, top + bh); g.lineTo(W / 2 + 40, top + bh); g.lineTo(W / 2, top + bh + 50); g.fill();
    g.fillStyle = '#16213A'; rows.forEach(function (r, i) { g.fillText(r, W / 2, top + 75 + i * lh); });
    var img = new Image();
    var solid = false;
    img.onload = function () {
      var s = Math.min(520, H - (top + bh + 90) - 230), cw = s * 120 / 130, u = s / 130;
      if (solid) g.drawImage(img, (W - cw) / 2 + FIT[0] * u, top + bh + 80 + FIT[1] * u, FIT[2] * u, FIT[2] * u); else g.drawImage(img, (W - cw) / 2, top + bh + 80, cw, s);
      g.fillStyle = '#fff'; g.font = '700 64px system-ui, sans-serif'; g.fillText('Aigato', W / 2, H - 130);
      g.font = '400 36px system-ui, sans-serif'; g.fillStyle = '#C9D6F5'; g.fillText(url, W / 2, H - 70);
      c.toBlob(function (blob) {
        if (!blob) return;
        var file = typeof File === 'function' ? new File([blob], 'aigato-kedi.png', { type: 'image/png' }) : null;
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], text: 'https://' + url + '/' }).catch(function () {}); return; }
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'aigato-kedi.png'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      }, 'image/png');
    };
    var drawn = function () { img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(still(breed()).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')); };
    if (d3) d3.picture(breed(), 750).then(function (pic) { solid = true; img.src = pic; }).catch(drawn); else drawn();
  }
  function close() {
    var had = panel.contains(document.activeElement);
    stopMic(); hush(); panel.hidden = true;
    if (had && opener && opener !== document.body && document.body.contains(opener)) opener.focus();
    opener = null; about = null; box.style.zIndex = ''; set(''); settle(); idle(); clearTimeout(restTimer); restTimer = setTimeout(function () { if (!tour) rest(); }, 180000); }
  // hands: the visitor is talking (a tap on the cat or "Talk"), so the microphone comes back after an answer. Not after typing.
  var autoSend = null, hands = false;
  function talk() { hands = true; listen(); }
  function stopMic() { clearTimeout(autoSend); if (rec) { var r = rec; rec = null; try { r.abort(); } catch (e) {} } var b = panel.querySelector('.cp-mic'); if (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); } if (mood === 'listen') set(''); status(''); }
  function micTap() { if (rec) { hands = false; stopMic(); status(panel.querySelector('input').value.trim() ? 'catSend' : ''); } else { hush(); talk(); } }
  // Writes down what is said until the visitor presses Send: pauses do not end it. Phones stop listening at every pause,
  // so it is started again and goes on after the words already there; 40 seconds of silence switch it off.
  var QUIET = 40000, talkEnd = 0;
  // True while the cat is speaking and for a moment after (the echo of the room).
  function catSpeaking() {
    var now = Date.now();
    if (mood === 'talk' || (audio && !audio.paused && !audio.ended) || ('speechSynthesis' in window && speechSynthesis.speaking)) talkEnd = now;
    return now - talkEnd < 700;
  }
  function best(res) {
    if (!res.isFinal || res.length < 2) return res[0].transcript;
    if (!res.rota) {
      var top = res[0].transcript, score = -1;
      for (var i = 0; i < res.length; i++) { var h = heard(res[i].transcript), s = h.best && !h.mode ? h.best.q - i * 0.02 : 0; if (s > score + 0.05) { score = s; top = res[i].transcript; } }
      res.rota = top;
    }
    return res.rota;
  }
  var micOff = false;   // no permission, or no speech recognition: said once, and tried again only when the visitor taps or opens the cat
  function listen() {
    if (rec || waiting || panel.hidden) return;
    micOff = false;
    if (typeof SpeechRec === 'undefined' || !SpeechRec) { micOff = true; note(t('catNoMic')); panel.querySelector('input').focus(); return; }
    var b = panel.querySelector('.cp-mic'), input = panel.querySelector('input'), heardAt = Date.now(), quick = 0;
    (function cycle() {
      var r = new SpeechRec(), base = input.value.trim(), began = Date.now(), stop = false, mine = {};
      r.lang = SPEECH_LANG[lang] || 'tr-TR'; r.interimResults = true; r.maxAlternatives = 5;
      r.continuous = !/android/i.test(navigator.userAgent);        // Android repeats words in this mode
      r.onresult = function (e) {
        if (rec !== r) return;
        // The cat's own voice comes back through the microphone: what is heard while it speaks is not the visitor's.
        if (catSpeaking()) for (var k = e.resultIndex; k < e.results.length; k++) mine[k] = 1;
        var said = ''; for (var i = 0; i < e.results.length; i++) if (!mine[i]) said += best(e.results[i]);
        if (!said.trim()) return;
        heardAt = Date.now(); quick = 0;
        input.value = ((base ? base + ' ' : '') + said.trim()).slice(0, 400); input.scrollLeft = input.scrollWidth;
        status('catAuto');
        clearTimeout(autoSend);
        // Send only after a real pause: 2 s after a finished phrase, 3.5 s while the phone still thinks the sentence goes on.
        // (!rec, not rec !== r: on Android the listener restarts after each phrase, and the words heard must still be sent.)
        var fin = e.results[e.results.length - 1].isFinal;
        autoSend = setTimeout(function () { if (!rec || waiting || catSpeaking()) return; var v = input.value.trim(); if (!v) return; stopMic(); input.value = ''; hush(); ask(v); }, fin ? 2000 : 3500);
      };
      r.onerror = function (e) {
        if (rec !== r || e.error === 'no-speech' || e.error === 'aborted') return;
        stop = micOff = true; note(t(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'micDenied' : 'micFail'));
      };
      r.onend = function () {
        if (rec !== r) return;
        if (Date.now() - began < 700) quick++;
        if (!stop && quick < 4 && !panel.hidden && Date.now() - heardAt < QUIET) { setTimeout(function () { if (rec === r) cycle(); }, 150); return; }
        stopMic(); status(input.value.trim() ? 'catSend' : micOff ? '' : 'catHint');
      };
      rec = r; b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); set('listen'); status(base ? 'catAuto' : 'catListening');
      try { r.start(); } catch (e) { stopMic(); }
    })();
  }
  // [label, what a tap does, true when the buttons stay after the tap]
  function chips(list) {
    var box0 = panel.querySelector('.cp-chips'); if (!box0) return;
    box0.innerHTML = '';
    (list || []).forEach(function (c, i) { var b = document.createElement('button'); b.type = 'button'; b.textContent = c[0]; if (!i) b.className = 'hot'; b.addEventListener('click', function () { stopMic(); hush(); unlock(); if (!c[2]) chips(); c[1](); }); box0.appendChild(b); });
    placePanel();
  }
  // Emergency words of the 7 app languages, matched on both(): plain text (no accents, й is и), Arabic on the text itself.
  // SOS counts anywhere; SOS_SHORT has an everyday meaning too ("help me find a café"), so it counts only in up to 3 words.
  var SOS = new RegExp([' (' + ['imdat|ambulans\\S*|acil|acilen|soyuldu\\S*|(calindi|caldilar|caldirdi\\S*)|nefes al(a)?mi\\S*|bayildi|bayiliyor|(yangin (var|cikti)|yaniyoruz)|bogul(uyor|du)\\S*|taciz\\S*|tecavuz\\S*|(beni|bizi) takip ed\\S*|olmek isti\\S*|intihar\\S*|kendimi oldur\\S*|(araba|arac|motor|otobus|tramvay|taksi) carp\\S*|kaniyor\\S*|kanama(si|m)? (var|durmuyor)|deprem (oldu|oluyor)|(cocu\\S*|kiz\\S*|oglu\\S*|bebe\\S*) kayb\\S*|isir(di|ildi\\S*)|tirmaladi|kalp kriz\\S*|gogsum \\S+yor|yaralan\\S*|yarali\\S*|kaza (yapti\\S*|oldu|gecird\\S*|var)|trafik kazasi|saldir(di|iyor|ildi)\\S*|bicakla\\S*|vuruldu\\S*|zehirlen\\S*|bilinci (kapali|yok)|(polis\\S*|doktor\\S*) (cagir\\S*|ara\\S*|lazim)|112 (yi|i)? ?ara\\S*',
      'emergency|ambulance|sos|(somebody|someone) help|(was|were|got|been|am|is) (\\S+ )?(robbed|mugged|stolen|pickpocketed|attacked|assaulted|raped|bitten|bleeding|stabbed|injured|poisoned|unconscious)|(stole|robbed|attacked|bit|stabbed) (me|my|us|our)|(can ?not|can ?t) breathe|not breathing|choking|(is|s) a fire|on fire|drowning|(following|stalking) (me|us)|kill myself|suicide|want to die|(child|son|daughter|kid|baby|boy|girl) is (lost|missing)|lost my (child|son|daughter|kid)|(need|call|get) (a |the )?(doctor|police(?! station)|112)|chest pain\\S*|heart attack|fainted|passed out|(car|traffic|bad|had an|an) accident|hit by a (car|bus|tram|taxi|motorbike)|is an earthquake',
      'notfall\\S*|notruf|notarzt|krankenwagen|rettungswagen|ausgeraubt|beraubt|bestohlen|gestohlen|uberfall\\S*|angegriffen|vergewaltigt|belastigt|keine luft|nicht atmen|atmet nicht|erstick\\S*|ertrink\\S*|es brennt|herzinfarkt|bewusstlos\\S*|ohnmachtig|verletzt|blutet?|unfall|(brauche|rufen|ruf) (\\S+ )?(arzt|polizei)|polizei rufen|(verfolgt mich|werde verfolgt)|umbringen|selbstmord|kind ist (weg|verschwunden)|gebissen',
      'au secours|urgence|samu|(m|nous) (a|ont) (vole\\S*|agresse\\S*|attaque\\S*|mordu\\S*)|(peux|peut|arrive) (pas|plus) (a )?respirer|respire (pas|plus)|incendie|crise cardiaque|infarctus|accident|appele[zr]? (la )?police|blesse\\S*|violee?|(se noie|noyade)|(me|nous) (suit|suivent)|saigne\\S*|evanoui\\S*|inconscient\\S*|besoin d un (medecin|docteur)|suicid\\S*|veux mourir|(enfant|fils|fille) (a disparu|est perdue?)',
      'socorro|auxilio|emergencia|ambulancia|(me|nos) (han )?(robado|robaron|asaltaron|asaltado|atacaron|atacado|atracaron|mordi\\S*|sigue|siguen)|(puedo|puede) respirar|no respira|incendio|infarto|ataque al corazon|accidente|llam\\S* a la policia|herid[oa]s?|sangra\\S*|desmay\\S*|inconsciente|(se )?ahog(a|o|ando)|violad[oa]|matarme|suicid\\S*|(hijo|hija|nino|nina) (se )?(ha )?perd\\S*|necesito un medico',
      'спасите|на помощь|скорая|скорую|вызов\\S* (полици\\S*|врача)|ограбил\\S*|обокрал\\S*|украл\\S*|напал\\S*|избил\\S*|изнасил\\S*|не могу дышать|не дышит|задыха\\S*|пожар|горим|инфаркт\\S*|сердечн\\S* приступ|без сознания|потерял\\S* сознание|кровотечен\\S*|авария|аварию|дтп|сбил\\S* (машин\\S*|автобус\\S*)|(тонет|тону)|хочу умереть|покончить с собои|преследу\\S*|(ребен\\S*|сын|дочь) (потерял\\S*|пропал\\S*)|укусил\\S*|нужен врач'].join('|') + ') ',
    'النجدة|ساعدوني|[أا]نقذون[يا]|سرقوني|سرقوا|سُ?رقت|(لا|لم) [أا]ستطيع التنفس|لا يتنفس|حريق|نوبة قلبية|[أا]زمة قلبية|(^|[^ء-ي])(ال)?حادث(?![ء-ي])|[إا]سعاف|طوارئ|اتصلوا? بالشرطة|[أا]نزف|نزيف|يغرق|تحرش|اغتصاب|[أا]ريد [أا]ن [أا]موت|انتحار|ضاع (طفلي|ابني)|(طفلي|ابني) ضا[ئع]|عضني|[أا]حتاج (إلى |الى )?طبيب'].join('|'));
  var SOS_SHORT = / (yardim|yardim ed\S*|yangin(?! (kule|merdiven))|kaza|polis|112|help|fire(?! (tower|station|museum))|accident|police|hilfe|feuer|polizei|a l aide(?! d)|au feu(?! (rouge|vert))|police|ayuda|fuego|policia|помогите(?! (мне )?(наити|выбрать|понять|купить|добраться))|срочно|полиция|авария) |شرطة/;
  function isSos(text) {
    var s = both(text), bus = /otobus|bus|line|linie|ligne|linea|автобус|маршрут|حافلة/;   // 112 is a bus line too
    return SOS.test(s) || (plainText(text).split(' ').length <= 3 && SOS_SHORT.test(s) && !NEAR_Q.test(s) && !bus.test(s));
  }
  // "My hotel" in the 7 languages, after plainText (lower case, no accents): "the hotel" alone could be any hotel. It is the
  // goal only when it is not the start ("from my hotel to ...") nor what is looked around ("near my hotel"), and no other place is named.
  var HOTEL_WORDS = /otelim(iz)?(e|a)?( |$)|my hotel|back to (the )?hotel|(мои|моему|моем) отел|в отель|mein(em)? hotel|zum hotel|zuruck ins hotel|mon hotel|a l hotel|mi hotel|al hotel|فندقي/,
    HOTEL_FROM = /otelim\S*(d[ae]n|n?in)( |$)|otelim\S* (\S+ )?(yakin|civar|cevre|etraf)|(from|near|around|of|is) (my|the) hotel|(от|из|возле|около|рядом с) мо\S+ отел|(von|nahe|bei) mein\S* hotel|nahe mein|(de|depuis|pres de) (mon|l) hotel|(de|desde|cerca de|del) (mi )?hotel|(من|قرب|بجانب|بالقرب من) فندقي/;
  function toHotel(text) {
    var s = plainText(text); if (/istemiyorum|don't|do not|не надо/i.test(text) || HOTEL_FROM.test(s + ' ' + text) || !HOTEL_WORDS.test(s)) return false;
    var h = heard(text.replace(/\S*(otel|hotel|отел|فندق)\S*/gi, ' ')); return !(h.best && h.sure && !h.mode && h.best.q > 1.05);
  }
  function sosCheck(text) {
    var q = t('catSosQ'); add('', q); speakLocal(q);   // not playLine: there is no recording of this sentence
    chips([[t('catSosCall'), function () { location.href = 'tel:112'; }],
      [t('catSosNear'), function () { location.hash = '#yardim'; }],
      // Not an emergency after all: a real question still gets its answer.
      [t('catSosNo'), function () { if (plainText(text).split(' ').length > 3) { ask(text, true); return; } var ok = t('catSosOk'); add('', ok); speakLocal(ok); }]]);
  }
  function ask(text, calm) {
    text = (text || '').trim(); if (!text || waiting) return;
    if (!calm) add('me', text); chips();
    // Emergency words come before everything else. No hidden call: the cat asks first, and only a tap on the first chip dials 112.
    if (!calm && isSos(text)) { sosCheck(text); return; }
    // Without a subscription the cat only helps in an emergency (and is petted); everything else waits for a code.
    if (window.licOk && !licOk()) { var lq = t('catLocked'); add('', lq); speakLocal(lq); return; }
    // "Back to my hotel": the saved hotel, by the comfortable way (app.js comfortWay).
    if (toHotel(text)) {
      asst.msgs.push({ role: 'user', text: text });
      var hid = window.hotelId && hotelId();
      if (hid) go(hid); else { var hq = t('hotelAsk'); add('', hq); speakFree(hq); chips([[t('hotelSet'), function () { location.hash = '#ayarlar'; }]]); }
      return;
    }
    if (appKnows(text)) return;
    // "Take me to ..." with a place the app knows needs no AI: faster, and it works without internet.
    var w = wantsPlace(text);
    if (w && (w.from || w.starts)) { asst.msgs.push({ role: 'user', text: text }); fromHere(w, text); return; }
    if (w && !(guide && w.mode && BY_TAXI.test(both(text)))) { asst.msgs.push({ role: 'user', text: text }); if (w.id) go(w.id, wantsMode(w.rest), wantsPref(w.rest), BEST_WAY.test(both(text))); else whichOne(w); return; }
    // While a route is on the map, "by taxi" or "without hills" changes it.
    var h0 = guide && text.length < 70 && (wantsMode(text) || wantsPref(text)) ? heard(text) : null;
    if (h0 && (!h0.best || h0.mode)) { asst.msgs.push({ role: 'user', text: text }); go(guide.id, wantsMode(text) || (BEST_WAY.test(both(text)) ? undefined : wantsPref(text) ? 'walk' : guide.way.mode), wantsPref(text), true); return; }
    askAi(text);
  }
  // The start is not where the visitor stands: the directions screen draws the way between the two. Standing at the start: led as usual.
  function fromHere(w, text) {
    if (w.starts) {   // "from the airport": the one the visitor is at, else asked
      var at = myPos && w.starts.filter(function (x) { return haversineKm(myPos, x) < 4; })[0], q = t('cgWhich', { p: w.starts[0].name });
      if (!at) { add('', q); asst.msgs.push({ role: 'assistant', text: q }); chips(w.starts.map(function (x) { return [x.name, function () { fromHere({ id: w.id, from: x.id }, text); }]; })); speakFree(q); return; }
      w = { id: w.id, from: at.id };
    }
    if (myPos && haversineKm(myPos, place(w.from)) < 0.7) { go(w.id, wantsMode(text), wantsPref(text), BEST_WAY.test(both(text))); return; }
    var a = t('cgFromTo', { a: tx(place(w.from).name), b: tx(place(w.id).name) }), m = wantsMode(text), key = legKey(place(w.from), place(w.id));
    if (m) plan.modes[key] = m;
    asst.msgs.push({ role: 'assistant', text: a }); close(); openDirections(w.id, w.from); show(a, 7000); speakFree(a);
  }
  function askAi(text) {
    if (asstState() !== 'ready') { add('', line('offline')); playLine(line('offline')); return; }
    waiting = true; hush();
    // The visitor chooses first who writes the answers (app.js needAi). No choice: nothing is sent, the words go back to the box.
    needAi(function () {
      set('think'); status('catThinking');
      // Two questions too close together: the second one waits instead of failing.
      setTimeout(function () { send(text); }, Math.max(0, ASSIST_COOLDOWN_MS - (Date.now() - asst.last)));
    }, function () { waiting = false; var i = panel.querySelector('input'); if (i && !i.value) i.value = text; status('catSend'); });
  }
  function lastSaid() { var s = (asst.msgs.filter(function (m) { return m.role === 'user'; }).slice(-1)[0] || {}).text || ''; return heard(s).rest; }
  function again() { if (hands && !micOff && !panel.hidden && !rec && !panel.classList.contains('mini')) listen(); }
  // While the route is shown the panel is small; talking makes it big again.
  function grow() { panel.classList.remove('mini'); chips(); hush(); talk(); placePanel(); }
  function send(text) {
    asst.last = Date.now();
    // The place the panel was opened from goes with the first question only: later ones may be about something else.
    var q = about && !aboutSaid && text.toLocaleLowerCase(lang).indexOf(tx(about.name).toLocaleLowerCase(lang)) < 0 ? tx(about.name) + ': ' + text : text;
    aboutSaid = true;
    asst.msgs.push({ role: 'user', text: q });
    var history = asst.msgs.filter(function (m) { return m.role === 'user' || m.role === 'assistant'; }).slice(-8).map(function (m) { return { role: m.role, content: m.text }; });
    // Spoken answers must be short.
    var one = named(text), known = one && one.best;
    history[history.length - 1] = { role: 'user', content: (q.slice(0, 440) + hint(text) + ' (' + t('catShort') + ')').slice(0, 590) };
    var all = '', spoken = 0, bub = null, voice = null, acts = [], mine = talkTurn, live = pack.state === 'ready' && prefs.sound;
    var wait = setTimeout(function () { if (waiting && !all && mine === talkTurn && !panel.hidden) fill('hmm'); }, 350);
    function done() { acts.forEach(function (a) { if (a.act !== 'add_to_plan') run(a); }); if (!panel.hidden && !acts.some(function (a) { return a.act !== 'add_to_plan'; })) takeChips(all, known); if (!acts.some(function (a) { return a.act === 'guide_to'; })) again(); }
    // Complete sentences go to the voice while the rest is still being written.
    function flush(last) {
      if (!live || panel.hidden) return;
      var rest = all.slice(spoken), cut = last ? rest.length : Math.max(rest.lastIndexOf('. '), rest.lastIndexOf('? '), rest.lastIndexOf('! '), rest.lastIndexOf('؟ ')) + 1;
      if (cut < 1 || !rest.slice(0, cut).trim()) return;
      if (!voice) { voice = speakLocal(null, done); if (!voice) { live = false; return; } }
      voice.add(rest.slice(0, cut)); spoken += cut;
    }
    askStream(withAi({ messages: history, context: asstContext(), stream: true, guide: true, breed: breed() }), function (o) {
      if (o.act) { acts.push(o); return; }
      if (o.reset) { all = ''; spoken = 0; return; }
      all += o.t || '';
      if (panel.hidden || !all.trim()) return;
      if (!bub) bub = add('', ''); bub.textContent = all.replace(/[*_#`]/g, '').trim(); log().scrollTop = 1e6; placePanel();
      flush(false);
    }).then(function () {
      clearTimeout(wait); waiting = false;
      var g = acts.filter(function (a) { return a.act === 'guide_to' && place(a.input.place_id); })[0], a = all.trim();
      if (acts.some(function (z) { return z.act === 'guide_to' && !place(z.input.place_id); })) g = null;
      acts.forEach(function (z) { if (z.act === 'add_to_plan') run(z); });   // at once: a spoken answer may be interrupted
      asst.msgs.push({ role: 'assistant', text: a || (g ? t('cgGo', { p: tx(place(g.input.place_id).name) }) : '…') });
      if (panel.hidden) { set(''); status(''); return; }
      if (!a) { if (!filler) set(''); status(''); done(); return; }
      if (live) { flush(true); if (voice) { voice.end(); return; } }
      status(''); if (!filler) set('');
      speakFree(a, done);
    }, function (err) { clearTimeout(wait); asst.msgs.pop(); waiting = false; hush(); set(''); status(''); if (!panel.hidden) note(t(asstErrKey(err))); });
  }
  // The AI seldom calls offer_places, so a button for every place its answer names (three at most) is made here.
  function takeChips(text, asked) {
    var list = asked ? [asked] : [];
    if (window.RotaNames) RotaNames.mentions(text, { own: ownNames() }).forEach(function (h) { if (list.every(function (x) { return haversineKm(x, h) > 0.5; })) list.push(h); });
    if (list.length) chips(list.slice(0, 3).map(function (h) { return [t('cgTake', { p: h.id ? tx(place(h.id).name) : h.name }), function () { go(idOf(h)); }]; }));
  }
  // What the answer asked the app to do.
  function run(a) {
    if (a.act === 'guide_to' && !place(a.input.place_id)) {
      // A place outside the app's list: looked up among all Istanbul names.
      var h = a.input.place_name ? heard(a.input.place_name) : { best: null }, said0 = lastSaid();
      if (!h.best) { note(t('cgNoPlace')); speakFree(t('cgNoPlace'), again); }
      else if (h.sure) go(idOf(h.best), a.input.way || wantsMode(said0), wantsPref(said0)); else whichOne(h);
      return;
    }
    var ids = (a.input && (a.input.place_ids || [a.input.place_id]) || []).filter(function (x) { return typeof x === 'string' && place(x); });
    if (!ids.length) return;
    if (a.act === 'guide_to') { var said = lastSaid(); go(ids[0], a.input.way || wantsMode(said), wantsPref(said)); }
    else if (a.act === 'offer_places') chips(ids.slice(0, 3).map(function (id) { return [t('cgTake', { p: tx(place(id).name) }), function () { go(id); }]; }));
    else if (a.act === 'add_to_plan') { ids.forEach(function (id) { if (!inPlan(id)) plan.stops.push(id); }); planChanged(); note(t('cgAdded', { p: ids.map(function (id) { return tx(place(id).name); }).join(', ') })); }
  }
  // ---------- Leading the way ----------
  // "Take me to X" in the app's languages, and exactly one place of the app fits: its id, else ''.
  var GO = /g[oö]t[uü]r|yol tarif|nas[ıi]l gid|rota (c|ç)iz|rotay[ıi] (c|ç)iz|take me|bring me|lead me|guide me|directions? to|how (do|can) i get|how to get|navigate|отвези|проведи|веди меня|как (до|про)|маршрут|bring mich|f[uü]hr mich|wie komme ich|emm[eè]ne|am[eè]ne-moi|comment aller|itin[eé]raire|ll[eé]vame|c[oó]mo (llego|ir|voy)|خذني|اوصلني|أوصلني|كيف (أصل|اصل|أذهب|اذهب)/i;
  // Softer ways to say it: "I am going to X", "the easiest way to X". They count only when nothing else is asked: "I want
  // to go to X, what should I wear" is a question about clothes. Matched on plainText, Arabic on the text itself.
  var SOFT = new RegExp(' (' + ['gidece\\S*|gidice[mz]|gidiyor(um|uz)|gitme(m|miz|liyi[mz]) ?(lazim|gerek)?|gitmek isti\\S*|gidelim|gideyim|en (kolay|kisa|yakin|hizli|rahat|ucuz|iyi) yol\\S*( (hangisi|nedir|ne|nasil|goster))?|yolu goster',
    'i m going to|im going to|(need|have|want) to (go|get)( to)?|go to|((what s|what is|which is|show me|find) )?(the )?(easiest|shortest|fastest|quickest|best|cheapest|nearest) (way|route)( to)?',
    'еду|едем|поеду|пойду|поехали|доехать|добраться|(хочу|хотим|надо|нужно) (поехать|поити|попасть|в|на|к)|(какои )?(самыи )?(легкии|короткии|быстрыи|удобныи|дешевыи) (путь|маршрут)',
    '((was|welcher) ist )?(der )?(einfachste|kurzeste|schnellste|beste|billigste)\\S* (weg|route)|ich (fahre|gehe|muss) (nach|zu\\S*)|(ich )?(mochte|will|mochten|wollen) (nach|zu\\S*)',
    '(quel est )?(le )?(chemin|trajet|moyen) le plus \\S+|(le )?meilleur (chemin|trajet|moyen)|je vais (a|au|aux)|(je )?(veux|voudrais|dois) aller( a| au| aux)?',
    '(cual es )?(el |la )?(camino|ruta|forma) mas \\S+|(el |la )?mejor (camino|ruta|forma)|voy (a|al)|(quiero|tengo que|necesito) ir( a| al)?'].join('|') + ')(?= )', 'g');
  var SOFT_AR = /أريد الذهاب|اريد الذهاب|سأذهب|ذاهبة? إلى|(أسهل|أقصر|أقرب|أسرع|أرخص|أفضل) طريق/g;
  var OTHER_Q = / (ne|neler|nasil|kac\S*|hangi\S*|nere\S*|niye|neden|mi|mu|var|acik|kapali|bilet\S*|saat\S*|giy\S*|yasak|what|when|which|how|is|are|should|open|closed|tickets?|wear|что|когда|сколько|как|какои|какая|можно|ли|билет\S*|was|wann|wie|welche\S*|muss|kann|gibt|offen|quoi|que|quand|combien|quel\S*|faut|ouvert\S*|billets?|cuando|cuanto\S*|cual\S*|hay|debo|abierto\S*|entradas?) /;
  // "Can I get to X without changing" is about the way; "can I go to X in shorts" is not: any other word leaves it to the AI.
  var CAN_GO = / (gidebilir (miyi[mz]|mi)|can i (go|get)( to)?|можно (ли )?(доехать|добраться|проехать)|(kann|konnen) (ich|wir)|(puis je|peut on) aller|(puedo|se puede) (ir|llegar)) | هل يمكن\S*/;
  var WAY_WORDS = / (aktarma\S*|yapmadan|direkt|dogrudan|tek|vasita\S*|buradan|simdi|ile|taksi\S*|metro\S*|tramvay\S*|otobus\S*|vapur\S*|yuruyerek|from|here|without|chang\S*|transfer\S*|direct\S*|by|to|taxi|tram|bus|ferry|on|foot|без|пересад\S*|отсюда|до|на|такси|автобус\S*|трамва\S*|ohne|umsteigen|von|hier|mit|dem|der|nach|zu\S*|fahren|kommen|gehen|sans|chang\S*|correspondance\S*|d|ici|en|a|au|aux|sin|transbordo\S*|desde|aqui|al|الذهاب|الوصول|الى|إلى|أن|من|هنا|بدون|تغيير|تبديل)(?= )/g;
  // "The easiest / nearest way": draw it at once instead of asking how.
  var BEST_WAY = / en (kolay|kisa|yakin|hizli|rahat|iyi) yol|(easiest|shortest|fastest|quickest|best|nearest) (way|route)|(легкии|короткии|быстрыи|удобныи) (путь|маршрут)|(einfachste|kurzeste|schnellste|beste)\S* (weg|route)|(chemin|trajet|moyen) le plus (court|rapide|simple|facile)|meilleur (chemin|trajet|moyen)|(camino|ruta|forma) mas (corto|corta|rapid\S|facil|comod\S)|mejor (camino|ruta|forma)|(أسهل|أقصر|أقرب|أسرع|أفضل) طريق/;
  var PRICE_Q = / (ne kadar|kac (para|lira|tl)|kaca|ucret\S*|tutar|how much|cost|price|fare|сколько|цена|стоит|wie viel|kostet|preis|combien|prix|coute|cuanto|precio|cuesta) |كم|سعر|أجرة/;
  var CALL_Q = / (cagir\S*|lazim|isti\S*|bul\S*|call|need|get|order|want|book|вызв\S*|вызови\S*|нуж\S*|закаж\S*|ruf\S*|brauche\S*|bestell\S*|appel\S*|besoin|veux|voudrais|llam\S*|necesit\S*|pid\S*|quiero) |أريد|اريد|أحتاج|اطلب|اتصل/;
  var NEAR_Q = / (en yakin\S*|yakin\S*|nere\S*|nerde\S*|lazim|bul\S*|goster|gotur|gitme\S*|nearest|closest|nearby|where|need|find|ближаиш\S*|где|нуж\S*|naechste\S*|nachste\S*|wo|brauche|suche|plus proche|ou|besoin|cherche|cerca\S*|donde|necesito|busco) |أقرب|اقرب|أين|اين|وين|أحتاج/;
  var NEAR_KINDS = [['toilet', / (tuvalet\S*|lavabo\S*|wc|toilet\S*|restroom|bathroom|туалет\S*|klo|aseos?|banos?) |مرحاض|حمام|دورة مياه/], ['pharmacy', / (eczane\S*|pharmac\S*|аптек\S*|apotheke\S*|farmacia\S*) |صيدلي/], ['hospital', / (hastane\S*|hospital\S*|больниц\S*|krankenhaus|hopital|hopitaux) |مستشف/],
    ['police', / (polis\S*|karakol\S*|police|policia|comisaria|polizei\S*|полици\S*) |شرطة/], ['rail', / (metro(?!yla|b[uü]s)\S*|tramvay(?!la)\S*|tram|subway|метро|трамва\S*|u bahn|strassenbahn) |مترو|ترام/]];
  // "By metro" is a way to travel, not a station to look for.
  var BY_RAIL = / (metro|tramvay) ile | by (metro|tram|subway) | на (метро|трамвае) | mit (der|dem) (metro|u bahn|tram|strassenbahn) | en (metro|tram|tranvia) /;
  var BY_TAXI = / taksiyle | taksi ile | by (taxi|cab) | на такси | mit (dem|einem) taxi | en taxi |بالتاكسي|بتاكسي/;   // "to taxi" may be Taksim misheard
  function both(text) { return ' ' + plainText(text) + ' | ' + text + ' '; }
  // Accents and Arabic vowel signs go; Arabic letters with a hamza (أ إ) stay whole.
  function plainText(s) { return String(s).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '').normalize('NFC').replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
  // Common names the place's own name does not contain. "The Islands" means the biggest one, where the ferries go.
  var ALSO = { buyukada: ['Adalar', 'Princes Islands', 'Prince Islands', 'Принцевы острова', 'Принцевых островов', 'Prinzeninseln', 'جزر الأمراء', 'Îles des Princes', 'Islas Príncipe', 'Islas de los Príncipes'],
    sultanahmet: ['Голубой мечети', 'Голубую мечеть'], riva: ['Риву', 'Риве', 'Ривы'],
    istiklal: ['İstiklal', 'İstiklal Street', 'улица Истикляль', 'Истикляль', 'شارع الاستقلال', 'شارع استقلال', 'rue Istiklal', 'calle Istiklal', 'İstiklalstraße'] };
  // Istanbul names in any language (names.js): the app's own places, quarters, stations, hospitals, hotels, restaurants ...
  function ownNames() {
    if (ownNames.l === lang && ownNames.v) return ownNames.v;
    var df = {}, toks = function (p) { return [p.name.tr, p.name.en].map(function (n) { return RotaNames.key(n).split(' ')[0]; }).filter(function (w, i, a) { return w.length >= 4 && a.indexOf(w) === i; }); };
    DATA.places.forEach(function (p) { RotaNames.key(p.name.tr + ' ' + p.name.en).split(' ').filter(function (w, i, a) { return a.indexOf(w) === i; }).forEach(function (w) { df[w] = (df[w] || 0) + 1; }); });
    var v = DATA.places.map(function (p) { return { id: p.id, name: p.name.tr, lng: p.lng, lat: p.lat, also: [p.name.en, tx(p.name)].concat(ALSO[p.id] || [], toks(p).filter(function (w) { return df[w] === 1; })) }; });
    if (RAIL) RAIL.lines.forEach(function (l) { l.stations.forEach(function (s) { v.push({ name: s.n, kind: 1, lng: s.c[0], lat: s.c[1], also: [] }); }); });
    ownNames.l = lang; ownNames.v = RAIL ? v : null;
    return v;
  }
  function heard(text) { return window.RotaNames ? RotaNames.find(text, { own: ownNames(), near: myPos }) : { best: null, list: [], rest: text }; }
  function idOf(h) { return h.id || extraPlace(h); }
  function saysGo(text) {
    if (/istemiyorum|götürme|don't|do not|не надо/i.test(text)) return false;
    if (GO.test(text)) return true;
    // The ending after an apostrophe goes first: "Eminönü'ne" would leave a "ne" (what).
    var s = ' ' + plainText(text.replace(/(\p{L}{3,})['’]\p{L}{1,4}(?!\p{L})/gu, '$1')) + ' ', rest = s.replace(SOFT, ' ');
    if (CAN_GO.test(s)) return !(' ' + plainText(heard(text).rest) + ' ').replace(CAN_GO, ' ').replace(WAY_WORDS, ' ').trim();
    if (rest !== s) return !OTHER_Q.test(rest);
    return text.search(SOFT_AR) >= 0 && !/ماذا|متى|كم|هل |تذكرة/.test(text);
  }
  // The place the question is about, for the AI: " [Ayasofya = ayasofya]", or nothing. The assistant tab uses it too.
  function hint(text) { var h = named(text); return h ? ' [' + h.best.name + (h.best.id ? ' = ' + h.best.id : '') + ']' : ''; }
  // A place said for certain (not "taksi" taken for Taksim), else null.
  function named(text) { var h = heard(text); return h.best && h.sure && !h.mode && h.best.kind <= 2 && h.best.q > 1.05 ? h : null; }
  function wantsNear(text) {
    var s = both(text); if (!NEAR_Q.test(s)) return '';
    var k = NEAR_KINDS.filter(function (x) { return x[1].test(s); })[0];
    return k && !(k[0] === 'rail' && BY_RAIL.test(s)) && !named(text) ? k[0] : '';
  }
  function nearStation(at) {
    var best = null;
    RAIL.lines.forEach(function (l) { l.stations.forEach(function (x) { var km = haversineKm(at, { lng: x.c[0], lat: x.c[1] }); if (!best || km < best.km) best = { n: x.n, lng: x.c[0], lat: x.c[1], km: km }; }); });
    return best && best.km <= 5 ? best : null;
  }
  // The nearest toilet, pharmacy, station ... comes from the app's own data: the AI could only guess it.
  function showNear(kind, text) {
    var mine = ++goTurn; set('think'); status('catThinking');
    Promise.all([exactPos(), kind === 'rail' ? RAIL : loadSafety()]).then(function (x) {
      if (mine !== goTurn || panel.hidden) return;
      status(''); set('');
      var b = x[1] && (kind === 'rail' ? nearStation(x[0]) : nearestSafety(kind, x[0]));
      if (!b) { askAi(text); return; }
      var label = t(kind === 'rail' ? 'wRail' : 'sf_' + kind), name = label + (b.n && b.n !== label ? ', ' + b.n : ''), a = t('cgNear', { p: name, d: dist(b.km) }), foot = b.km < 1.5;
      add('', a); asst.msgs.push({ role: 'user', text: text }, { role: 'assistant', text: a });
      chips([[t('cgTake', { p: b.n || label }), function () { go(extraPlace({ name: b.n || label, lng: b.lng, lat: b.lat }), foot ? 'walk' : undefined, undefined, foot); }]]
        .concat(kind === 'pharmacy' ? [[t('sfDuty'), function () { window.open('https://istanbuleczaciodasi.org.tr/nobetci-eczane', '_blank', 'noopener'); }, true]] : []));
      speakFree(a, again);
    }, function () {
      if (mine !== goTurn || panel.hidden) return;
      status(''); set(''); var m = t('cgNoPos').split('. ').slice(0, 1).join('') + '.'; add('', m); speakFree(m);
    });
  }
  function taxiChips(p) {
    return [['🚕 Uber', function () { window.open(uberUrl(p), '_blank', 'noopener'); }, true], ['🚕 BiTaksi', function () { window.open(BITAKSI, '_blank', 'noopener'); }, true]];
  }
  // What the app can do or knows for certain is not left to the AI. True: it was handled here.
  var toTaxi = false;   // the cat just asked "where to?" for a taxi
  function appKnows(text) {
    var s = both(text), was = toTaxi, h; toTaxi = false;
    function mine() { asst.msgs.push({ role: 'user', text: text }); }
    if (was && text.length < 60 && !OTHER_Q.test(s) && (h = heard(text)).best && !h.mode) { mine(); if (h.sure) go(idOf(h.best), 'taxi'); else whichOne({ list: h.list, rest: 'taksi' }); return true; }
    var kind = wantsNear(text);
    if (kind) { showNear(kind, text); return true; }
    if (wantsMode(text) !== 'taxi') return false;
    h = named(text); var going = saysGo(text);
    if (h && PRICE_Q.test(s)) { mine(); go(idOf(h.best), 'taxi'); return true; }
    // With a route on the map "by taxi" changes that route (ask); trouble with a driver is not a call for a taxi.
    if (h || guide || (going && !BY_TAXI.test(s)) || !(going || CALL_Q.test(s) || PRICE_Q.test(s)) || NEAR_KINDS.some(function (x) { return x[0] === 'police' && x[1].test(s); })) return false;
    var a = t('cgTaxi0'); mine(); add('', a); asst.msgs.push({ role: 'assistant', text: a }); chips(taxiChips()); toTaxi = true; speakFree(a, again);
    return true;
  }
  // What was said names a place and a wish to go there: {id} when it is clear, {list} when it must be asked, else null.
  // Airports have many names; "the airport" alone is asked back.
  function airAsked(text) {
    var s = plainText(text);
    if (!/havaliman|havaalan|hava alan|hava liman|airport|аэропорт|flughafen|aeroport|aeropuerto|مطار|sabiha|сабих|صبيحه|صبيحة|\bsaw\b/.test(s)) return null;
    var saw = /sabiha|сабих|صبيح|\bsaw\b|pendik|kurtkoy/.test(s), ist = /istanbul|yeni hava|new airport|\bist\b|стамбул|нов|اسطنبول|إسطنبول|arnavutkoy|estambul/.test(s), rest = text.replace(/\S*(havaliman|havaalan|airport|аэропорт|flughafen|a[eé]roport|aeropuerto|مطار)\S*/gi, ' ');
    if (/araç kirala|arac kirala|rent|mietwagen/.test(s)) return null;
    if (saw !== ist) return { id: saw ? 'saw-havalimani' : 'ist-havalimani', rest: rest };
    return { list: ['ist-havalimani', 'saw-havalimani'].map(function (id) { var p = place(id); return { id: id, name: tx(p.name), kind: 0, lng: p.lng, lat: p.lat }; }), rest: rest };
  }
  // "From A to B" in the 7 languages: [the words of A, the words of B], tried in both orders. Whether they are places is checked after it.
  var FROM_TO = [/(?:^|\s)from\s+(.+?)\s+(?:to|till|until)\s+(.+)/i, /(?:^|\s)(?:von|vom|ab)\s+(.+?)\s+(?:nach|zum|zur|zu|bis)\s+(.+)/i, /(?:^|\s)(?:depuis|du|de|d['’])\s*(.+?)\s+(?:à|au|aux|vers|jusqu['’](?:à|au))\s+(.+)/i,
      /(?:^|\s)(?:desde|del|de)\s+(.+?)\s+(?:a|al|hasta)\s+(.+)/i, /(?:^|\s)(?:из|от|с|со)\s+(.+?)\s+(?:в|во|на|до|к|ко)\s+(.+)/i, /(?:^|\s)من\s+(.+?)\s+(?:إلى|الى)\s+(.+)/],
    TO_FROM = [/(?:^|\s)to\s+(.+?)\s+from\s+(.+)/i, /(?:^|\s)(?:nach|zum|zur|zu)\s+(.+?)\s+(?:von|vom|ab)\s+(.+)/i, /(?:^|\s)(?:à|au|aux)\s+(.+?)\s+(?:depuis|du|de)\s+(.+)/i, /(?:^|\s)(?:a|al)\s+(.+?)\s+(?:desde|del|de)\s+(.+)/i, /(?:^|\s)(?:в|во|на|до|к|ко)\s+(.+?)\s+(?:из|от|с|со)\s+(.+)/i, /(?:^|\s)(?:إلى|الى)\s+(.+?)\s+من\s+(.+)/];
  function fromTo(text) {
    var pairs = [], w = text.split(/\s+/), spot = function (s) {
      if (/(^| )(my|mein\S*|mon|mi|мо\S+) (hotel|отел)|^otelim|فندقي/.test(plainText(s)) && window.hotelId && hotelId()) return { id: hotelId() };
      var a = airAsked(s); if (a) return a;
      var h = heard(s); return h.best && h.sure && !h.mode && h.best.kind <= 3 && h.best.q > 0.95 ? { id: idOf(h.best), rest: h.rest } : null;
    };
    FROM_TO.forEach(function (x) { var m = x.exec(text); if (m) pairs.push([m[1], m[2]]); });
    TO_FROM.forEach(function (x) { var m = x.exec(text); if (m) pairs.push([m[2], m[1]]); });
    // Turkish says it with an ending: "Taksim'den Kadıköy'e", "havalimanından Taksim'e".
    if (lang === 'tr') w.forEach(function (x, i) { if (i < w.length - 1 && /(['’]|[^'’\s]{4})n?[dt][ae]n$/i.test(x)) pairs.push([w.slice(0, i + 1).join(' '), w.slice(i + 1).join(' ')]); });
    for (var i = 0; i < pairs.length; i++) { var b = spot(pairs[i][1]), a = b && spot(pairs[i][0]); if (a && b.id && a.id !== b.id) return { id: b.id, from: a.id, starts: a.list, rest: text }; }
    return null;
  }
  function wantsPlace(text) {
    if (/istemiyorum|götürme|don't|do not|не надо/i.test(text)) return null;
    var go2 = !OTHER_Q.test(' ' + plainText(text).replace(/\b(nasil|how|wie|как|comment|como)\b/g, '') + ' ') || saysGo(text), ab = go2 && fromTo(text);
    if (ab) return ab;
    if (!saysGo(text)) return null;
    var fly = airAsked(text);
    if (fly) return fly;
    var h = heard(text);
    if (!h.best) return about && text.length < 40 ? { id: about.id, rest: text } : null;
    return h.sure ? { id: idOf(h.best), rest: h.rest } : { list: h.list, mode: h.mode, rest: h.rest };
  }
  function whichOne(h) {
    goTurn++; status('');
    var q = t(h.mode ? 'cgTaxiQ' : h.list.length > 1 ? 'cgWhich' : 'cgDid', { p: h.list[0].name });
    add('', q); asst.msgs.push({ role: 'assistant', text: q });
    chips(h.list.map(function (x) { return [x.name + (myPos && h.list.length > 1 ? ' · ' + dist(haversineKm(myPos, x)) : ''), function () { go(idOf(x), h.mode ? undefined : wantsMode(h.rest), wantsPref(h.rest)); }]; }).concat([[t('cgOther0'), function () { note(t('cgSay')); talk(); }]]));
    speakFree(q);
  }
  function dist(km) { return km < 1 ? t('cgM', { n: num(Math.round(km * 20) * 50) }) : t('cgK', { n: num(km, 1) }); }
  function walkText(w) {
    return t('cgWalk', { m: w.min, k: dist(w.km) }) + ' ' + t(w.up === undefined || !ELEV ? 'cgHillNo' : w.up < 8 ? 'cgFlat' : w.up < 25 ? 'cgHill1' : 'cgHill2', { u: w.up }) + (w.stairs > 10 ? ' ' + t('cgStairs') : '');
  }
  // The way in a few words. The details are behind the "Step by step" button, and the trip tells them one by one.
  function wayText(r) {
    var w = r.way, lines = [];
    if (w.mode === 'walk') return r.walk ? walkText(r.walk) : t('cgWalk', { m: w.min, k: dist(w.km) });
    if (w.mode === 'air') return t(w.toAir ? 'aiSay' : 'aiSayBack', { l: w.line.op + ' ' + w.line.code, s: w.stop[0], a: AIR.airports[w.line.air].name, m: w.min, n: w.line.peron || '' }) + ' ' + t('aiNext', { t: airNext(w).join(', ') }) + '.' + (w.price ? ' ' + t('cgPrice', { p: money(w.price) }) : '');
    if (w.mode === 'rail') lines = w.rail.steps.filter(function (x) { return x.ride; }).map(function (x) { return lineLabel(railLine(x.line)); });
    else if (w.legs) lines = w.legs.map(function (g) { return g.l.no; }).filter(Boolean);
    else if (w.mode !== 'mix') return t('cgOther', { w: t(WAY_NAMES[w.mode]), m: w.min, k: dist(w.km) }) + (w.mode === 'taxi' ? ' ' + t('cgPrice', { p: money(w.price) }) : '');
    return t(WAY_NAMES[w.mode]) + (lines.length ? ' (' + lines.join(', ') + ')' : '') + '. ' + t('cgTotal', { m: w.min });
  }
  // What was said about the way: "by taxi", "without hills", "the shortest".
  function wantsMode(text) {
    var s = ' ' + plainText(text) + ' ';
    // Whole words: "taksi" must not be found inside "Taksim".
    if (/havaist|havabus|хаваист|shuttle|servis/.test(s)) return 'air';
    return / (taksi(yle|ye|den|de|ci|nin|yi)?|taxis?|cab|такси|(بال|ب|ال)?تاكسي) /.test(s) ? 'taxi' : / (araba(yla|m|mla|ile)?|otomobil\S*|car|drive|driving|машин\S*|auto|voiture|coche|سيارة|بالسيارة) /.test(s) ? 'car' : / (motor(la|um|umla|siklet\S*)?|scooter|motorbike|мото\S*) /.test(s) ? 'moto'
      : / (metro(yla|ya|dan|su)?|tramvay\S*|tram|marmaray\S*|tren(le)?|subway|train|метро|трамва\S*|bahn|zug|مترو|بالمترو) /.test(s) ? 'rail' : / (vapur\S*|feribot\S*|ferry|паром\S*|faehre|bateau|ferri|عبارة|بالعبارة) /.test(s) || /fähre/i.test(text) ? 'ferry' : / (otobus\S*|minibus\S*|dolmus\S*|bus|автобус\S*|autobus|حافلة|بالحافلة) /.test(s) ? 'bus' : / (yuru\S*|yaya|walk(ing)?|on foot|пешком|zu fuss|zu fuß|a pied|a pie|سيرا|مشيا) /.test(s) ? 'walk' : undefined;
  }
  function wantsPref(text) {
    var s = plainText(text);
    return /yokus|duz yol|kolay|rahat|guvenli|merdiven|flat|easy|safe|no hills|ровн|безопасн|flach|sicher|plat\b|llano|seguro|آمن|مستو/.test(s) ? 'easy' : /en kisa|kestirme|shortest|кратчаиш|kurzest|plus court|mas corto|أقصر/.test(s) ? 'short' : undefined;
  }
  function wayLabel(o) { return t(WAY_NAMES[o.mode]) + ' · ' + t('cgMin', { m: o.min }) + (o.mode === 'taxi' ? ' · ≈ ' + money(o.price) : o.mode === 'air' && o.price ? ' · ' + money(o.price) : ''); }
  // All the ways as buttons; a walk in two kinds when they differ.
  function wayChips(id, r, but) {
    var out = [];
    r.opts.forEach(function (o) {
      if (o.mode !== 'walk' || !r.easy || !r.short) { if (o.mode !== but) out.push([wayLabel(o), function () { go(id, o.mode, undefined, true); }]); return; }
      var two = Math.abs(r.easy.min - r.short.min) > 1 || r.easy.up + 5 < r.short.up || r.easy.stairs + 10 < r.short.stairs;
      if (two || but !== 'walk') out.push([t(two ? 'wp_easy' : 'wWalk') + ' · ' + t('cgMin', { m: r.easy.min }) + (ELEV ? ' · ↗ ' + r.easy.up + ' m' : ''), function () { go(id, 'walk', 'easy', true); }]);
      if (two) out.push([t('wp_short') + ' · ' + t('cgMin', { m: r.short.min }) + (ELEV ? ' · ↗ ' + r.short.up + ' m' : ''), function () { go(id, 'walk', 'short', true); }]);
    });
    return out;
  }
  // The button opens the list and closes it again.
  function showSteps(steps) {
    var old = log().querySelector('.cp-steps'); if (old) { old.remove(); placePanel(); return; }
    var d = document.createElement('div'); d.className = 'cp-steps'; d.innerHTML = tripStepsHtml(steps); log().appendChild(d); bindSteps(d, steps);
    log().scrollTop = d.offsetTop - log().offsetTop - 4; placePanel();
  }
  var goTurn = 0;
  // picked: the traveller chose the way; otherwise the best one is drawn and the cat asks how they would like to go.
  function go(id, mode, pref, picked, lead) {
    var p = place(id); if (!p) return;
    panel.classList.add('mini'); stopMic(); setSheet('peek'); set('think'); status('catThinking'); chips();
    if (!picked) fill('go');
    var mine = ++goTurn;
    guideTo(id, mode, pref).then(function (r) {
      if (mine !== goTurn) return;
      status('');
      if (panel.hidden) return;
      var near = DATA.places.filter(function (x) { return x.id !== id && sight(x) && !inPlan(x.id) && !isVisited(x.id) && haversineKm(x, p) < 1.2 && onIsland(x) === onIsland(p); }).sort(function (x, y) { return haversineKm(x, p) - haversineKm(y, p); })[0];
      var ask0 = !picked && !mode && r.opts.length > 1, text;
      log().innerHTML = '';
      if (ask0) {
        // First the choice, in a few words: the suggested way is already on the map, the others are the buttons.
        text = t('cgAskHow', { p: tx(p.name), w: t('cgOpt', { w: t(WAY_NAMES[r.way.mode]), m: r.way.min }) });
        add('', text);
        chips([[t('cgOk', { w: t(WAY_NAMES[r.way.mode]) }), function () { go(id, r.way.mode, undefined, true); }]].concat(wayChips(id, r, r.way.mode)));
      } else {
        text = (lead ? lead + ' ' : '') + t(p.extra ? 'cgGoX' : 'cgGo', { p: tx(p.name) }) + ' ' + wayText(r) + ' ' + t('cgAsk');
        add('', text);
        chips([[t('cgStart'), function () { begin(id); }]].concat(r.way.mode === 'taxi' ? taxiChips(p) : []).concat(r.steps.length ? [[t('cgSteps'), function () { showSteps(r.steps); }, true]] : [])
          .concat(near ? [['+ ' + tx(near.name), function () { plan.stops.splice(p.extra ? 0 : 1, 0, near.id); planChanged(); note(t('cgAdded', { p: tx(near.name) })); chips([[t('cgStart'), function () { begin(id); }]]); }]] : [])
          .concat(r.opts.length > 1 ? [[t('cgWays'), function () { chips(wayChips(id, r)); }]] : []).concat([[t('catMic'), grow]]));
      }
      asst.msgs.push({ role: 'assistant', text: text });
      setTimeout(function () { if (!panel.hidden) fitGuide(r.a, p, guide && guide.line); }, 500);      // when the panel and the sheet have settled
      storyOf(id);
      speakFree(text, again);
    }, function (e) {
      if (mine !== goTurn) return;
      status(''); if (panel.hidden) return;
      var msg = t(e.message === 'far' ? 'cgFar' : 'cgNoPos'); if (p.extra) msg = msg.split('. ').slice(0, e.message === 'far' ? 1 : 2).join('. ').replace(/\.?$/, '.'); add('', msg);
      if (e.message !== 'far' && e.message !== 'nopos') console.warn('guide', e);
      chips([[t('cgRetry'), function () { go(id, mode, pref, picked); }], [t('cgSteps'), function () { close(); openDirections(id, 'me'); }]]);
      if (!inPlan(id) && !p.extra) { plan.stops.push(id); planChanged(); }
      speakFree(msg);
    });
  }
  // "How will you get around?" for the whole plan: the answer is put on every leg and drawn on the map.
  // onTrip (asked from "start trip"): the steps to the first stop follow, and Start begins the walk with stories.
  function askWay(id, onTrip) {
    open(null, true); set('listen');
    var q = t('cgHowAll'); add('', q); speakFree(q);
    chips([['🚶', 'wWalk', 'walk'], ['🚇', 'byPt', 'pt'], ['🚕', 'wTaxi', 'taxi'], ['🚗', 'wCar', 'car'], ['✨', 'byAuto', 'auto']].map(function (c) {
      return [c[0] + ' ' + t(c[1]), function () {
        var m = planBy(c[2]), glad = t('cgByOk', { w: t(c[1]) });
        set('joy');
        if (onTrip) { if (!trip.on) startTrip(); go(id, m, undefined, true, glad); return; }
        close(); show(glad, 9000); speakFree(glad);
      }];
    }));
  }
  // ---------- On the way: cheerful little stories about the goal and what is passed ----------
  var tour = null;
  function begin(id) {
    tour = { id: id, told: {}, last: Date.now(), busy: false };
    close(); setSheet('peek');
    if (!trip.on) startTrip();
    setTimeout(function () { tale(id); }, 5500);
  }
  function tale(id) {
    var tr = tour; if (!tr || tr.busy || !prefs.on || !panel.hidden || mood === 'sleep') return;
    tr.busy = true;
    storyOf(id).then(function (bits) {
      tr.busy = false;
      var n = tr.told[id] || 0;
      if (tour !== tr || n >= bits.length || !panel.hidden) return;
      tr.told[id] = n + 1; tr.last = Date.now(); lastAuto = Date.now(); busyTill = Date.now() + 15000;
      var text = (id !== tr.id && !n ? t('cgPass', { p: tx(place(id).name) }) + ' ' : '') + bits[n];
      show(text, 12000); speakFree(text);
    });
  }
  // A place the traveller opened: one bit of its story, then a nudge: what to do there, a photo, a visit, or what is
  // close by. Once per place in 10 minutes, and never over a conversation or a story of the trip.
  var LOOK_PHOTO = { viral: 1, tarihi: 1, cami: 1, doga: 1, semt: 1, sakin: 1, plaj: 1, iskele: 1 }, lookId = null;
  function look(id) {
    lookId = id;   // the story arrives later: only the place still open may be told
    var p = place(id), key = 'look:' + id;
    if (!p || p.extra || p.cat === 'otel' || p.cat === 'havalimani' || !prefs.on || !box || box.hidden || !panel.hidden) return;
    if (mood === 'sleep' || mood === 'listen' || Date.now() < busyTill || Date.now() - (seen[key] || 0) < 600000) return;
    storyOf(id).then(function (bits) {
      if (id !== lookId || !bits.length || !panel.hidden || Date.now() < busyTill || !once(key, 600000)) return;
      var near = DATA.places.filter(function (q) { return q.id !== id && !q.extra && q.cat !== 'otel'; })
        .map(function (q) { return { q: q, km: haversineKm(p, q) }; }).filter(function (o) { return o.km < 0.7; })
        .sort(function (x, y) { return x.km - y.km; })[0];
      var nudges = [t(inPlan(id) ? 'cgLookGo' : 'cgLookPlan')];
      if (bits.length > 3) nudges.push(bits[3]);   // the story's last bit is a thing to do there
      if (LOOK_PHOTO[p.cat]) nudges.push(t('cgLookPhoto'));
      if (near) nudges.push(t('cgLookNear', { p: tx(near.q.name), d: dist(near.km) }));
      // Same nudge every time for a place: the same text reuses the server's saved voice instead of spending TTS quota.
      var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
      var text = bits[0] + ' ' + nudges[h % nudges.length];
      lastAuto = Date.now(); busyTill = Date.now() + 12000;
      show(text, 12000); speakFree(text);
    });
  }
  // A ride's own little advice, once per kind of ride and trip: the long rides should not feel long.
  var RIDE_TIP = { ferry: 'tipFerry', rail: 'tipRail', bus: 'tipBus', mini: 'tipBus', air: 'tipBus', taxi: 'tipTaxi' };
  function onTour(p) {
    if (!tour) return;
    if (!trip.on) { tour = null; return; }
    // Arrived: the stories go on about the next stop of the plan.
    if (haversineKm(p, place(tour.id)) < 0.08) {
      var next = plan.stops.filter(function (id) { return id !== tour.id && !isVisited(id); })[0];
      if (next) { tour.mode = forNow(function () { return chosenWay(place(tour.id), place(next)); }).mode; tour.id = next; tour.last = Date.now(); }
    }
    if (Date.now() - tour.last < 40000) return;
    var mode = guide && guide.id === tour.id ? guide.way.mode : tour.mode, ride = mode && mode !== 'walk' ? mode : null, tip = ride && RIDE_TIP[ride];
    if (tip && !tour.tips) tour.tips = {};
    if (tip && !tour.tips[tip]) { tour.tips[tip] = 1; tour.last = Date.now(); lastAuto = Date.now(); var s = t(tip); show(s, 12000); speakFree(s); return; }
    // From a bus or a boat more is seen in passing than on foot.
    var reach = ride ? 0.5 : 0.2;
    var by = DATA.places.filter(function (x) { return x.id !== tour.id && sight(x) && !tour.told[x.id] && haversineKm(p, x) < reach; }).sort(function (x, y) { return haversineKm(p, x) - haversineKm(p, y); })[0];
    if (by) tale(by.id);
    else if (Date.now() - tour.last > 150000 && (tour.told[tour.id] || 0) < 4) tale(tour.id);
  }

  // ---------- Touch: tap = talk, hold = sleep, stroke = purr ----------
  function bindTouch() {
    var down = null, held = null, sleepTimer = null, calmTimer = null;
    box.addEventListener('pointerdown', function (e) {
      if (!e.target.closest('.k-all')) return;
      e.preventDefault(); clearTimeout(sleepTimer);
      if (calmTimer) { clearTimeout(calmTimer); calmTimer = null; purr(false); if (mood === 'purr') set(''); }   // a new touch right after a stroke: the purr must still end
      down = { x: e.clientX, y: e.clientY, way: 0, lx: e.clientX, ly: e.clientY, stroke: false };
      try { box.setPointerCapture(e.pointerId); } catch (x1) {}
      held = setTimeout(function () { if (down && !down.stroke && panel.hidden) { down.slept = true; hush(); bubble.hidden = true; set('sleep'); } }, 650);
    });
    box.addEventListener('pointermove', function (e) {
      // Up-and-down strokes count too (people pet the head and back that way), and the cat purrs while its chat is open.
      if (!down) return;
      down.way += Math.abs(e.clientX - down.lx) + Math.abs(e.clientY - down.ly); down.lx = e.clientX; down.ly = e.clientY;
      if (!down.stroke && (down.way > 46 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 34)) { clearTimeout(held); down.stroke = true; if (panel.hidden) hush(); set('purr'); purr(true); }
    });
    var up = function (e) {
      if (!down) return;
      clearTimeout(held); var d = down; down = null;
      // A touch only counts as a user gesture when the finger lifts: sound that was not allowed yet starts now.
      if (actx && actx.state !== 'running') actx.resume().catch(function () {});
      if (d.stroke) { calmTimer = setTimeout(function () { calmTimer = null; purr(false); if (mood === 'purr') { set(''); if (panel.hidden && once('pet', 20000)) tell('pet_' + breed(), true); } }, 900); return; }
      if (d.slept) { busyTill = Date.now() + 14000; sleepTimer = setTimeout(function () { if (mood === 'sleep') { set(''); tell('wake', true); } }, 9000); return; }
      if (e.type === 'pointerup') { if (panel.hidden) { sfx('mew'); open(); } else if (panel.classList.contains('mini')) grow(); else micTap(); }
    };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    var k = box.querySelector('.k-all'); k.setAttribute('role', 'button'); k.setAttribute('tabindex', '0');
    k.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  }

  // ---------- The food game: hunger, a picky cat, a basket paid with jetons, photo and stars ----------
  // shortcut: jetons live only on this phone and +10/+100 are free test jetons; connect a payment company before charging money.
  var game = (function () {
    var S = { coins: 10, fedAt: 0, reviews: {}, day: '', visitsToday: 0 }, G = null, dwell = null, hungryFor = null;
    try { Object.assign(S, JSON.parse(localStorage.getItem('rota-cat-game') || '{}')); } catch (e) {}
    // A damaged value must not take the stars and the food with it.
    ['reviews', 'spots', 'crowds'].forEach(function (k) { if (!S[k] || typeof S[k] !== 'object' || Array.isArray(S[k])) S[k] = {}; });
    Object.keys(S.reviews).forEach(function (k) { if (!S.reviews[k] || typeof S.reviews[k] !== 'object') delete S.reviews[k]; });
    if (!isFinite(S.coins)) S.coins = 10; if (!isFinite(S.fedAt)) S.fedAt = 0;
    function save() {
      try { localStorage.setItem('rota-cat-game', JSON.stringify(S)); }
      catch (e) { var ids = Object.keys(S.reviews).filter(function (k) { return S.reviews[k].photo; }); if (ids.length) { delete S.reviews[ids[0]].photo; save(); } }   // full: drop the oldest photo, keep the stars
    }
    function lines() { if (!G) G = fetch('data/cat-game.json').then(function (r) { return r.json(); }).catch(function () { G = null; return {}; }); return G; }
    // Each food its own little picture, so no two look alike (emoji gave two identical fish twice).
    var ICON = {
      wet: '<svg viewBox="0 0 32 32"><rect x="7" y="9" width="18" height="17" rx="3" fill="#3E6AD4"/><ellipse cx="16" cy="9" rx="9" ry="3" fill="#C9D3E6"/><circle cx="16" cy="18" r="3" fill="#fff"/><circle cx="12.5" cy="14.5" r="1.3" fill="#fff"/><circle cx="16" cy="13.3" r="1.3" fill="#fff"/><circle cx="19.5" cy="14.5" r="1.3" fill="#fff"/></svg>',
      dry: '<svg viewBox="0 0 32 32"><path d="M4 16h24a12 9 0 0 1-24 0z" fill="#D9534F"/><circle cx="11" cy="14" r="2.4" fill="#8B5A2B"/><circle cx="16" cy="12.5" r="2.4" fill="#A0522D"/><circle cx="21" cy="14" r="2.4" fill="#8B5A2B"/><circle cx="13.5" cy="10.5" r="2" fill="#A0522D"/><circle cx="18.5" cy="10.5" r="2" fill="#8B5A2B"/></svg>',
      salmon: '<svg viewBox="0 0 32 32"><path d="M4 20c4-9 18-12 24-8-3 7-14 12-24 8z" fill="#F47C5A"/><path d="M9 18l4-6M14 17l4-6M19 15l3-5" stroke="#FFE3D6" stroke-width="1.6" stroke-linecap="round"/></svg>',
      anchovy: '<svg viewBox="0 0 32 32"><g fill="#8FA9C4"><path d="M5 10q8-4 17 0-9 4-17 0z"/><path d="M22 10l4-3v6z"/><path d="M6 17q8-4 17 0-9 4-17 0z"/><path d="M23 17l4-3v6z"/><path d="M5 24q8-4 17 0-9 4-17 0z"/><path d="M22 24l4-3v6z"/></g><g fill="#22303C"><circle cx="8" cy="10" r=".9"/><circle cx="9" cy="17" r=".9"/><circle cx="8" cy="24" r=".9"/></g></svg>',
      mackerel: '<svg viewBox="0 0 32 32"><path d="M3 16q11-9 22 0-11 9-22 0z" fill="#C8D4DC"/><path d="M3 16q11-9 22 0z" fill="#2F7F8F"/><path d="M8 12l2 3M12 10.5l2 3.5M16 10.5l2 3.5M20 12l1.5 2.5" stroke="#183F48" stroke-width="1.2"/><path d="M25 16l5-5v10z" fill="#2F7F8F"/><circle cx="7" cy="15" r="1.1" fill="#111"/></svg>',
      bream: '<svg viewBox="0 0 32 32"><ellipse cx="14" cy="16" rx="10" ry="8" fill="#D8DDE2"/><path d="M6 12q4-3 8-2" stroke="#F2B807" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M24 16l6-6v12z" fill="#AEB7BF"/><circle cx="8" cy="15" r="1.3" fill="#111"/><path d="M10 20q5 2 10 0" stroke="#AEB7BF" stroke-width="1.2" fill="none"/></svg>',
      seabass: '<svg viewBox="0 0 32 32"><path d="M2 16q12-7 23 0-11 7-23 0z" fill="#9AA6B2"/><path d="M5 16h18" stroke="#4A5560" stroke-width="1.3"/><path d="M11 10.5l3-3 3 3z" fill="#6B7884"/><path d="M25 16l5-4v8z" fill="#6B7884"/><circle cx="6" cy="15" r="1.1" fill="#111"/><circle cx="14" cy="13" r=".8" fill="#4A5560"/><circle cx="18" cy="13.5" r=".8" fill="#4A5560"/></svg>',
      milk: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="24" rx="12" ry="4" fill="#9CC3E6"/><ellipse cx="16" cy="23" rx="9" ry="2.6" fill="#FFFFFF"/><path d="M12 6h8v4l2 3v8H10v-8l2-3z" fill="#FFFFFF" stroke="#9CC3E6" stroke-width="1.2"/><rect x="12" y="4" width="8" height="2.5" rx="1" fill="#3E6AD4"/></svg>',
      treat: '<svg viewBox="0 0 32 32"><path d="M16 4l3.4 7 7.6 1-5.5 5.3 1.3 7.6L16 21.3 9.2 24.9l1.3-7.6L5 12l7.6-1z" fill="#F28DB2" stroke="#C2577E" stroke-width="1.2"/><circle cx="14" cy="14" r="1" fill="#C2577E"/><circle cx="18" cy="16" r="1" fill="#C2577E"/></svg>'
    };
    var FISH = ['salmon', 'anchovy', 'mackerel', 'bream', 'seabass'];
    function near(p, km) { var b = null, bd = km; (DATA && DATA.places || []).forEach(function (x) { if (!sight(x)) return; var d = haversineKm(p, x); if (d < bd) { bd = d; b = x; } }); return b; }
    function here() { return hungryFor || dwell && dwell.p || (myPos && near(myPos, 0.3)); }
    // What the cat wants here: the local fish by the sea and at fish places, else wet food.
    function wants(p) {
      if (!p) return 'wet';
      var name = String(tx(p.name) || '') + ' ' + (p.id || ''), m = new Date().getMonth();
      var bridge = haversineKm(p, { lat: 41.0198, lng: 28.9733 }) < 1.2;              // Galata Bridge, Eminönü, Karaköy: the anglers' istavrit
      var fishy = p.cat === 'iskele' || p.cat === 'plaj' || /balık|balik|fish|kumkap|samatya|sarıyer|sariyer|rumeli ?kava|anadolu ?kava/i.test(name);
      if (bridge) return 'mackerel';
      if (p.lat > 41.17 || ((m >= 10 || m <= 1) && fishy)) return 'anchovy';          // Black Sea side, or the winter hamsi season
      if (fishy) return p.cat === 'yemek' ? (m % 2 ? 'seabass' : 'bream') : 'mackerel';
      return 'wet';
    }
    function pick(L, key) { var list = L[key]; if (!list || !list.length) return ''; var v = list[Math.floor(Math.random() * list.length)]; return v[lang] || v.en || v.tr; }
    // Which real sound goes before each kind of line: begging, sulking, eating, happy.
    // Which sound goes before each kind of line: a soft "mrr" (no loud meows), eating, a longer purr when full.
    var SOUND_OF = { hungry_place: 'mrr', hungry_food_place: 'mrr', want_fish: 'mrr', ask_food: 'mrr',
      refuse_wet: 'mrr', refuse_fish: 'mrr', no_tokens: 'mrr', full: 'purr1',
      thanks_food: 'eat', chubby: 'eat', earned_token: 'mrr', goal_reached: 'mrr', congrats_streak: 'mrr', thanks_rating: 'mrr', basket_added: 'mrr', spot_here: 'mrr', spot_route: 'mrr' };
    function say(key, vars) {
      return lines().then(function (L) {
        var s = pick(L, key); if (!s) return '';
        Object.keys(vars || {}).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
        if (!panel.hidden) add('', s); else if (prefs.on && !box.hidden) show(s, 9000); else if (prefs.on && typeof toast === 'function') toast(s);   // cat hidden behind a big sheet: still told
        var snd = SOUND_OF[key];
        if (snd === 'purr1') { purr(true); setTimeout(function () { purr(false); }, 1800); snd = null; }
        if (prefs.sound) (snd ? sfx(snd) : Promise.resolve()).then(function () { speakFree(s); });
        return s;
      });
    }
    function foodName(L, k) { var f = L.foods && L.foods[k]; return f ? f[lang] || f.en : k; }
    // Weight: a meal adds 1, every 2 km walked on a trip takes 1 off (0 to 5).
    var FULL = 5, walked = null;
    function weigh(d) { S.fat = Math.max(0, Math.min(FULL, (Number(S.fat) || 0) + d)); if (box) box.style.setProperty('--fat', S.fat); if (d3) d3.fat(S.fat); }
    // meters: the trip's own running total. The first number, or a smaller one (a new trip), is only where counting starts.
    function burn(meters) { if (walked !== null && meters > walked && S.fat > 0) { weigh((walked - meters) / 2000); save(); } walked = meters; }
    function hungry() { return Date.now() - S.fedAt > 45 * 60000; }
    function mood0(m, ms) { set(m); setTimeout(function () { if (mood === m) set(''); }, ms); }
    // Standing for more than 5 minutes at a place: the cat gets hungry and begs.
    // Streets known for many cats (data/cat-game.json "spots"): once a day per spot, a happy face and "pet them for me".
    function catSpot(p) {
      if (!p || p.acc > 150 || !panel.hidden) return;   // never into a conversation; told at the next position after it
      lines().then(function (L) {
        var d = new Date().toISOString().slice(0, 10), s = (L.spots || []).filter(function (x) { return haversineKm(p, x) * 1000 < x.r; })[0];
        S.spots = S.spots || {};
        if (!s || S.spots[s.id] === d || !once('catspot', 10 * 60000)) return;
        S.spots[s.id] = d; save();
        mood0('wow', 5000); say('spot_here');
      });
      // Crowded tourist area: a pickpocket and scam reminder, once a day per area.
      lines().then(function (L) {
        var d = new Date().toISOString().slice(0, 10), z = (L.crowds || []).filter(function (x) { return haversineKm(p, x) * 1000 < x.r; })[0];
        S.crowds = S.crowds || {};
        if (!z || S.crowds[z.id] === d || !once('catcrowd', 10 * 60000)) return;
        S.crowds[z.id] = d; save();
        say('crowd_here');
      });
    }
    // A new route that passes a cat street (not where it starts): a reminder to pet the cats there.
    function catRoute(chain) {
      if (!chain || chain.length < 2) return;
      lines().then(function (L) {
        var hit = null;
        for (var i = 1; i < chain.length && !hit; i++) {
          var a = chain[i - 1], b = chain[i], n = Math.max(1, Math.min(200, Math.ceil(haversineKm(a, b) * 10)));
          for (var k = 0; k <= n && !hit; k++) {
            var q = { lat: a.lat + (b.lat - a.lat) * k / n, lng: a.lng + (b.lng - a.lng) * k / n };
            hit = (L.spots || []).filter(function (x) { return haversineKm(q, x) * 1000 < x.r + 100 && haversineKm(chain[0], x) * 1000 > x.r; })[0] || null;
          }
        }
        if (hit && once('catroute', 120000)) setTimeout(function () { if (!panel.hidden) return; mood0('wow', 4000); say('spot_route', { place: hit.name[lang] || hit.name.en }); }, 2500);
      });
    }
    function pos(p) {
      catSpot(p);
      if (p.acc > 80) return;
      var at = near(p, 0.12);
      if (!at) { dwell = null; return; }
      if (!dwell || dwell.p.id !== at.id) dwell = { p: at, t: Date.now() };
      if (Date.now() - dwell.t > 5 * 60000 && hungry() && panel.hidden && once('beg', 20 * 60000)) {
        hungryFor = at; mood0('hungry', 20000);
        say(at.cat === 'yemek' || at.cat === 'carsi' ? 'hungry_food_place' : 'hungry_place').then(function (s) { if (offer(s, basket, { force: true, speak: false })) set('hungry'); });
      }
    }
    function earn(n, key, vars) { S.coins += n; save(); drawBasket(); say(key || 'earned_token', vars || { n: n }); }
    function visit(p) {
      var d = new Date().toISOString().slice(0, 10); if (S.day !== d) { S.day = d; S.visitsToday = 0; }
      S.visitsToday++; earn(3);
      if ([3, 5, 8, 12].indexOf(S.visitsToday) >= 0) setTimeout(function () { mood0('joy', 2500); if (panel.hidden) say('congrats_streak'); }, 6000);
      if (p) setTimeout(function () { askReview(p); }, 12000);
    }
    function arrive(p) {
      mood0('joy', 2500); earn(2, 'goal_reached', {});
      dwell = { p: p, t: Date.now() };
      setTimeout(function () { askReview(p); }, 20000);
    }
    function feed(k) {
      if (!hungry()) { say('full'); return; }
      if (S.coins < 1) { say('no_tokens'); return; }
      var want = wants(here()), fish = FISH.indexOf(k) >= 0;
      if (want !== 'wet' && !fish && k !== 'treat') { lines().then(function (L) { say('refuse_wet', { fish: foodName(L, want) }); }); return; }
      if (want === 'wet' && fish && k !== 'salmon') { say('refuse_fish'); return; }    // salmon is always a treat
      S.coins--; S.fedAt = Date.now(); weigh(1); save();
      hungryFor = null; mood0('eat', 3500);
      say(S.fat >= 4 ? 'chubby' : 'thanks_food'); drawBasket();
    }
    function drawBasket() {
      var b = panel.querySelector('.cp-basket'); if (!b) return;
      var want = wants(here());
      lines().then(function (L) {
        b.innerHTML = '<div class="cp-coins"><b>🪙 ' + esc(t('gmCoins', { n: S.coins })) + '</b><button type="button" class="btn ghost small" data-coins="10">+10</button><button type="button" class="btn ghost small" data-coins="100">+100</button><small>' + esc(t('gmTest')) + '</small></div>' +
          '<div class="cp-food">' + Object.keys(ICON).map(function (k) {
            return '<button type="button" data-food="' + k + '"' + (k === want ? ' style="border-width:3px"' : '') + '><b aria-hidden="true">' + ICON[k] + '</b>' + esc(foodName(L, k)) + '<small>1 🪙</small></button>';
          }).join('') + '</div>';
        placePanel();
      });
    }
    function basket() {
      if (panel.hidden) open(null, true);
      var b = panel.querySelector('.cp-basket');
      if (!b) {
        b = document.createElement('div'); b.className = 'cp-basket'; panel.insertBefore(b, panel.querySelector('.cp-chips'));
        b.addEventListener('click', function (e) {
          var f = e.target.closest('[data-food]'), c = e.target.closest('[data-coins]');
          if (f) feed(f.getAttribute('data-food'));
          else if (c) { var n = +c.getAttribute('data-coins'); S.coins += n; save(); say('basket_added', { n: n }); drawBasket(); }
        });
      }
      drawBasket();
      var want = wants(here());
      if (!hungry()) say('full');
      else if (want !== 'wet') lines().then(function (L) { say('want_fish', { fish: foodName(L, want) }); });
      else say('ask_food');
    }
    // After a visit: a photo and 1 to 5 stars, kept on this phone only.
    function askReview(p) {
      if (!panel.hidden) { setTimeout(function () { askReview(p); }, 60000); return; }   // a talk is going on: ask later
      if (!p || (S.reviews[p.id] && S.reviews[p.id].stars) || !once('review' + p.id, 3600000)) return;
      open(null, true);
      say('ask_photo').then(function () { return say('ask_rating'); });
      var b = document.createElement('div'); b.className = 'cp-review';
      b.innerHTML = '<b>' + esc(tx(p.name)) + '</b><div class="cp-stars" role="group" aria-label="' + esc(t('rateStars')) + '">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-star="' + n + '" aria-label="' + n + ' / 5" aria-pressed="false">★</button>'; }).join('') + '</div>' +
        '<label class="btn ghost small" style="cursor:pointer">📷 ' + esc(t('gmPhoto')) + '<input class="vh" type="file" accept="image/*" capture="environment"></label>';
      log().appendChild(b); placePanel();
      b.addEventListener('click', function (e) {
        var s = e.target.closest('[data-star]'); if (!s) return;
        var n = +s.getAttribute('data-star'), first = !(S.reviews[p.id] && S.reviews[p.id].stars);
        Array.prototype.forEach.call(b.querySelectorAll('[data-star]'), function (x) { x.classList.toggle('on', +x.getAttribute('data-star') <= n); x.setAttribute('aria-pressed', +x.getAttribute('data-star') <= n); });
        var r = S.reviews[p.id] = S.reviews[p.id] || {}; r.stars = n; r.at = new Date().toISOString();
        if (first) { S.coins += 1; say('thanks_rating'); }
        save(); if (typeof renderMemories === 'function') renderMemories();
      });
      b.querySelector('input').addEventListener('change', function () { keepPhoto(p, this.files && this.files[0]); });
    }
    function photo(p) {
      var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'environment');
      i.addEventListener('change', function () { keepPhoto(p, i.files && i.files[0]); });
      i.click();
    }
    function keepPhoto(p, f) {
      if (!f) return;
      {
        var img = new Image(), url = URL.createObjectURL(f);
        img.onload = function () {
          // A small copy is enough for the memories: the original stays in the phone's gallery.
          var k = Math.min(1, 360 / Math.max(img.width, img.height)), c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          (S.reviews[p.id] = S.reviews[p.id] || {}).photo = c.toDataURL('image/jpeg', 0.7); save();
          if (!panel.hidden) note(t('gmSaved')); else if (typeof toast === 'function') toast(t('gmSaved'));
          mood0('joy', 2500); if (typeof renderMemories === 'function') renderMemories();
        };
        img.src = url;
      }
    }
    function saveReview(id, r) {
      var o = S.reviews[id] = S.reviews[id] || {}, first = !o.stars;
      o.stars = r.stars; if (r.photo) o.photo = r.photo; if (r.text) o.text = r.text; if (r.name) o.name = r.name; o.at = new Date().toISOString();
      if (first) { S.coins += 1; drawBasket(); say('thanks_rating'); mood0('joy', 2500); }
      save(); if (typeof renderMemories === 'function') renderMemories();
    }
    return { weigh: weigh, burn: burn, hungry: hungry, photo: photo, saveReview: saveReview, pos: pos, spot: catSpot, route: catRoute, visit: visit, arrive: arrive, basket: basket, feed: feed, wants: wants, askReview: askReview, review: function (id) { return S.reviews[id] || null; }, state: S };
  })();

  function relabel() { if (box) box.querySelector('.k-all').setAttribute('aria-label', t('catAsk')); }
  function start() {
    var st = document.createElement('style'); st.textContent = CSS + MOVES; document.head.appendChild(st);
    box = el('div', 'cat', draw(breed()).replace(' aria-hidden="true"', '')); bubble = el('div', 'cat-bubble'); panel = el('div', 'cat-panel'); askBox = el('div', 'cat-ask');
    askBox.hidden = true; askBox.setAttribute('role', 'alertdialog');
    bubble.hidden = true; panel.hidden = true; panel.setAttribute('role', 'dialog');
    // First tap opens the whole text and keeps it; next tap closes it.
    bubble.tabIndex = 0; bubble.addEventListener('keydown', function (e) { if (e.key === 'Enter') bubble.click(); });
    bubble.addEventListener('click', function () { clearTimeout(bubbleTimer); if (bubble.classList.contains('full')) bubble.hidden = true; else bubble.classList.add('full'); });
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    bindTouch(); relabel(); game.weigh(0); settle(); packCheck();
    window.addEventListener('resize', settle);
    new MutationObserver(function () { settle(); setTimeout(settle, 420); }).observe($('sheet'), { attributes: true });
    if (window.ResizeObserver) new ResizeObserver(settle).observe($('sheet'));
    // Leaving the app: the mic stops, but a sentence already spoken goes on to its end (the phone plays it like music).
    document.addEventListener('visibilitychange', function () { if (document.hidden) { stopMic(); purr(false); } });
    fetch('data/cat.json').then(function (r) { return r.json(); }).then(function (d) {
      LINES = d; idle(); setInterval(function () { nudge(); chatter(Date.now()); }, 30000);
      var first = true; try { first = !localStorage.getItem('rota-cat-met'); localStorage.setItem('rota-cat-met', '1'); } catch (e) {}
      setTimeout(function () { if (first && !document.body.classList.contains('onb')) tell('hello', true); }, 1500);   // the tour greets instead
      setTimeout(keepLines, 9000);
    }).catch(function () {});
    setTimeout(function () { (window.requestIdleCallback || setTimeout)(wake3, { timeout: 3000 }); }, 2500);
  }
  window.RotaCat = {
    start: start, on: function (e, d) { try { on(e, d); } catch (err) { console.warn('cat', err); } }, ask: function (p) { if (!box) return false; open(p); return true; },
    way: function (id, onTrip) { if (!box) return false; askWay(id, onTrip); return true; },
    talk: function (text) { if (!box || !prefs.on || !text) return; show(text, 8000); speakFree(text); },
    breeds: Object.keys(BREEDS), breed: breed, draw: draw, still: still,
    // Only what is inside .k-all changes: the touch listeners and its label stay.
    pick: function (id) { prefs.breed = id; savePrefs(); if (!box) return; var d = document.createElement('div'); d.innerHTML = draw(breed()); box.querySelector('.k-all').innerHTML = d.querySelector('.k-all').innerHTML; if (c3) dress();
      var hi = line('hello_' + breed()); if (hi && prefs.on) { show(hi); playLine(hi); keepLines(); } },
    hint: function (text) { return window.RotaNames && RotaNames.ready() ? hint(text) : ''; },
    prefs: prefs, relabel: relabel, place: function () { if (box) settle(); }, packRow: packRow, review: function (id) { return game.review(id); }, reviews: function () { return game.state.reviews; }, saveReview: function (id, r) { game.saveReview(id, r); }, basket: function () { game.basket(); },
    toggle: function (k, v) { prefs[k] = v; savePrefs(); if (k === 'sound' && !v) { hush(); purr(false); rest(); } if (k === 'on' && !v) { hush(); purr(false); bubble.hidden = true; if (askBox) askBox.hidden = true; if (!panel.hidden) close(); } settle(); wake3(); },
    _: { ready: function () { return !!LINES; }, moods: MOODS, pack: pack, chatter: chatter, save: keepLines, act: act, temper: function (id) { return TEMPER[id]; }, hop: hop, mew: mew, beats: BEATS, mouth: mouth, solid: function () { return d3; }, wake3: wake3, set: set, tell: tell, spot: spot, ask: ask, speak: speakFree, sos: isSos, mode: wantsMode, pref: wantsPref, game: game, wants: wantsPlace, go: go, begin: begin, onTour: onTour, tour: function () { return tour; }, pack: pack, state: function () { return { mood: mood, slot: slot, x: x, y: y, purr: !!purrStop, panel: !panel.hidden, hidden: box.hidden, bubble: bubble.hidden ? null : bubble.textContent, rec: !!rec }; } }
  };
})();
