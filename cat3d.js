// The guide cat in 3D. cat.js loads this file after the app has started and tells it the cat's mood; here the cat is moved and drawn with
// WebGL2, without a library. Its body and moves are made in Blender (tools/cat3d writes data/cat3d). The change from one move to the next, where it
// looks, blinking, the ears, the swing of the tail and the mouth are worked out here for every frame, so nothing jumps, whatever interrupts it.
// When a phone cannot do this the promise fails, and cat.js keeps the drawing.
(function () {
  'use strict';
  var VERSION = 1, SIZE = 220, PX = 132 / 5.1, VIEW = SIZE / PX, STILL = 5.1;   // the canvas in px, with room for a tail that swings round; px per unit of the cat's world; how much of that world the canvas and a small picture show
  var EYE_H = 1.8, PITCH = 9 * Math.PI / 180;                 // the camera: the height it looks at, and how far down

  // ---------- The six coats ----------
  // light: muzzle and chest; mark: stripes, or the dark points of the siyam; lash: the line of a closed eye; iris, iris2: lower and upper tone; eyeL, eyeL2: the same for the eye on the left of the screen.
  // how: stripes, points, a white blaze between the eyes (0 or 1). body: the shape in data/cat3d.
  var COLORS = ['coat', 'light', 'mark', 'paw', 'pink', 'nose', 'collar', 'bell', 'iris', 'iris2', 'mouth', 'tongue', 'inside', 'rim', 'lash', 'eyeL', 'eyeL2', 'hair'];
  var COATS = {
    sarman: { body: 'sarman', how: [1, 0, 0], coat: '#E39A4F', light: '#FFF3E0', mark: '#B86F2A', paw: '#F6C48C', pink: '#F4B3AE', nose: '#D9605A', iris: '#B9CF4A', iris2: '#7E9A2E', mouth: '#7A4A20', lash: '#33230F', hair: '#FFF3E0' },
    smokin: { body: 'sarman', how: [0, 0, 1], coat: '#474C58', light: '#FFFFFF', mark: '#3C414C', paw: '#FFFFFF', pink: '#C99A9C', nose: '#D98A86', iris: '#E3BE3C', iris2: '#B98A1E', mouth: '#5A5F6A', lash: '#D5D9E0', hair: '#F1F1F1' },
    van: { body: 'van', how: [0, 0, 0], coat: '#F4EEE3', light: '#FFFFFF', mark: '#E9DFCF', paw: '#FFFFFF', pink: '#F6C3BE', nose: '#E58F8A', iris: '#E8A33A', iris2: '#B6701C', eyeL: '#63B4EC', eyeL2: '#2F7FC0', mouth: '#8A705E', lash: '#5B4A3E', hair: '#C9BDAD' },
    siyam: { body: 'siyam', how: [0, 1, 0], coat: '#EFDFC6', light: '#F9F0E0', mark: '#5B4538', paw: '#5B4538', pink: '#B98A7C', nose: '#A8605A', iris: '#66B5F0', iris2: '#2E7CC4', mouth: '#F0DCC6', lash: '#F0DCC6', hair: '#F6E9D6' },
    iran: { body: 'iran', how: [0, 0, 0], coat: '#CDB79F', light: '#EFE4D6', mark: '#B89F84', paw: '#DECDB9', pink: '#E9B9AE', nose: '#C9776B', iris: '#E08A2E', iris2: '#A8581A', mouth: '#7C604A', lash: '#4A3526', hair: '#FFF8EE' },
    british: { body: 'british', how: [0, 0, 0], coat: '#8794A6', light: '#A9B4C2', mark: '#7C899B', paw: '#9DA9B9', pink: '#C9A3A6', nose: '#5E6470', iris: '#E8A03A', iris2: '#B66E1C', mouth: '#465062', lash: '#333C4A', hair: '#EDF1F6' }
  };
  var ALL = { collar: '#1F48A8', bell: '#F2C14E', tongue: '#EE8E86', inside: '#7E2A2A', rim: '#33230F' };
  function paint(c) {
    var out = [];
    COLORS.forEach(function (k) { var h = c[k] || ALL[k] || c[k === 'eyeL' ? 'iris' : 'iris2']; [1, 3, 5].forEach(function (i) { out.push(parseInt(h.substr(i, 2), 16) / 255); }); });
    return new Float32Array(out);
  }

  // ---------- Moods ----------
  // clip: the move; yaw: turned to the side it goes or looks to; face: eyelids (up, low), glad (closed eyes curve up), pupil, eye (size), ear (forward), out (ears to the
  // sides), mouth, sad (the mouth curves down), still (does not look around); w: how fast it settles; bowl; next: the mood after a move that ends; cues: sounds, by clip time.
  var SHUT = { up: 1, low: 1, still: 1, out: .1 }, GLAD = { up: 1, low: 1, glad: 1, out: .16 }, BEG = { eye: 1.16, pupil: .68, out: .4, sad: 1 };
  var MOODS = {
    '': { clip: 'sit' },
    sleep: { clip: 'sleep', face: SHUT, w: 6 },
    nap: { clip: 'sleep', face: SHUT, w: 6 },
    lie: { clip: 'lie', w: 7 },
    purr: { clip: 'purr', face: GLAD },
    talk: { clip: 'talk' },
    listen: { clip: 'listen', face: { pupil: .52, ear: .12 } },
    think: { clip: 'think', face: { pupil: .46 } },
    lick: { clip: 'lick', face: GLAD, cues: [[.12, 'lick'], [.5, 'lick'], [.88, 'lick']] },
    look: { clip: 'sit' },
    ear: { clip: 'sit' },
    stretch: { clip: 'stretch', yaw: .95, next: '', cues: [[.15, 'yawn']] },
    joy: { clip: 'joy', face: GLAD, cues: [[.02, 'step'], [.62, 'step']] },
    hop: { clip: 'hop', yaw: 1.05, face: { pupil: .52 }, w: 16, cues: [[.29, 'leap'], [.7, 'land']] },
    hungry: { clip: 'beg', face: BEG, bowl: 1 },
    eat: { clip: 'eat', yaw: .62, face: GLAD, bowl: 1 },
    curious: { clip: 'curious', yaw: .5, face: { pupil: .56, ear: .1 } },
    wow: { clip: 'wow', face: { eye: 1.2, pupil: .72 }, w: 16, next: '', cues: [[.44, 'land']] },
    sad: { clip: 'sad', face: { up: .4, ear: -.35, out: .85, sad: 1, pupil: .5 } },
    walk: { clip: 'walk', yaw: 1.12, cues: [[0, 'step'], [.155, 'step'], [.31, 'step'], [.465, 'step']] },
    roll: { clip: 'roll', yaw: .7, face: GLAD, next: '' }
  };
  var FEEL = { love: GLAD, excited: { eye: 1.16, pupil: .66, ear: .15 }, hungry: BEG };
  var HOP = { up: .29, air: .58, down: .41, end: 1.25 };       // seconds. up: when it leaves the ground; air: how long it flies; down: how long the clip flies, which plays slower to fill air; end: the whole jump. cat.js moves the box while it flies
  var CALM = { sit: 1, sleep: 1, lie: 1, sad: 1, think: 1, listen: 1 };      // slow moves: 30 pictures a second are enough

  // ---------- Files ----------
  // The format is described in tools/cat3d/export.py. The answer: the header, and the numbers (still as differences).
  function file(name) {
    return fetch('data/cat3d/' + name + '.bin').then(function (r) {
      if (!r.ok) throw new Error(name + ' ' + r.status);
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }).then(function (buf) {
      var v = new DataView(buf), n = v.getUint32(4, true), b = new Uint8Array(buf, 8 + n), half = b.length / 2, a = new Int16Array(half);
      if (v.getUint32(0, true) !== VERSION) throw new Error(name + ': other version');
      for (var i = 0; i < half; i++) a[i] = b[i] | b[half + i] << 8;
      return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), a: a };
    });
  }
  function sums(a, from, n) { for (var i = from + 1; i < from + n; i++) a[i] += a[i - 1]; }
  // Every clip gets the place of each bone's rows: [first number, how many (1: does not move)] for place, turn and size.
  function readMoves(f) {
    var h = f.head, o = 0;
    Object.keys(h.clips).forEach(function (k) {
      var c = h.clips[k]; c.rows = [];
      for (var i = 0; i < c.go.length; i++) { var n = c.go.charAt(i) === '1' ? c.n : 1; c.rows.push([o, n]); for (var e = i % 3 === 1 ? 4 : 3; e--; o += n) sums(f.a, o, n); }
    });
    h.a = f.a; return h;
  }
  function readBody(f) {
    var h = f.head, n = h.verts, q = h.quads, a = f.a, r = function (k) { return k * n; }, i, e;
    for (i = 0; i < 13; i++) sums(a, r(i), n);
    for (i = 0; i < 4; i++) sums(a, r(13) + i * q, q);
    var pos = new Int16Array(n * 4), uv = new Int8Array(n * 2), bone = new Uint8Array(n * 4), w = new Uint8Array(n * 4), tri = new Uint16Array(q * 6), N = new Float32Array(n * 3), nor = new Int8Array(n * 4);
    for (i = 0; i < n; i++) {
      for (e = 0; e < 3; e++) { pos[i * 4 + e] = a[r(e) + i]; w[i * 4 + e + 1] = a[r(10 + e) + i]; }
      pos[i * 4 + 3] = a[r(5) + i]; uv[i * 2] = a[r(3) + i]; uv[i * 2 + 1] = a[r(4) + i]; w[i * 4] = 255 - w[i * 4 + 1] - w[i * 4 + 2] - w[i * 4 + 3];
      for (e = 0; e < 4; e++) bone[i * 4 + e] = a[r(6 + e) + i];
    }
    for (i = 0; i < q; i++) { var o = r(13) + i, p = [a[o], a[o + q], a[o + 2 * q], a[o + 3 * q]]; [0, 1, 2, 0, 2, 3].forEach(function (k, j) { tri[i * 6 + j] = p[k]; }); }
    // Which way the surface faces at every point: the sum of the faces around it.
    for (i = 0; i < tri.length; i += 3) {
      var A = tri[i] * 4, B = tri[i + 1] * 4, C = tri[i + 2] * 4, x1 = pos[B] - pos[A], y1 = pos[B + 1] - pos[A + 1], z1 = pos[B + 2] - pos[A + 2], x2 = pos[C] - pos[A], y2 = pos[C + 1] - pos[A + 1], z2 = pos[C + 2] - pos[A + 2];
      for (e = 0; e < 3; e++) { var t = tri[i + e] * 3; N[t] += y1 * z2 - z1 * y2; N[t + 1] += z1 * x2 - x1 * z2; N[t + 2] += x1 * y2 - y1 * x2; }
    }
    for (i = 0; i < n; i++) { var l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (e = 0; e < 3; e++) nor[i * 4 + e] = N[i * 3 + e] / l * 127; }
    return { pos: pos, nor: nor, uv: uv, bone: bone, w: w, tri: tri, ear: h.paint.ear, dz: h.paint.dz };
  }

  // ---------- Shaders ----------
  // Parts: 0 head, 1 body, 2 right eye, 3 left eye, 4 nose, 5 collar, 6 bell, 7 whiskers, 8 bowl, 9 food. The coat is painted from the place of a point on the cat at rest (vR).
  function VERT(bones) {
    return '#version 300 es\nprecision highp float;layout(location=0) in vec4 aP;layout(location=1) in vec3 aN;layout(location=2) in vec2 aUV;layout(location=3) in uvec4 aI;layout(location=4) in vec4 aW;' +
      'uniform mat4 uVP,uRoot;uniform vec4 uB[' + bones * 3 + '];out vec3 vR,vN,vW;out vec2 vUV;flat out int vPart;' +
      'void main(){vec4 a=vec4(0),b=a,c=a;for(int i=0;i<4;i++){int k=int(aI[i])*3;a+=uB[k]*aW[i];b+=uB[k+1]*aW[i];c+=uB[k+2]*aW[i];}vec4 h=vec4(aP.xyz/1000.,1);' +
      'vec4 w=uRoot*vec4(dot(a,h),dot(b,h),dot(c,h),1);vR=h.xyz;vN=mat3(uRoot)*vec3(dot(a.xyz,aN),dot(b.xyz,aN),dot(c.xyz,aN));vW=w.xyz;vUV=aUV;vPart=int(aP.w);gl_Position=uVP*w;}';
  }
  var FRAG = '#version 300 es\nprecision highp float;in vec3 vR,vN,vW;in vec2 vUV;flat in int vPart;out vec4 o;' +
    // uC: colours in the order of COLORS. uHow: stripes, points, blaze, height of the muzzle. uEar: the line inside the ear. uGaze: look, pupil, glad. uLid: upper, lower, width of uEar. uMouth: open, sad.
    'uniform vec3 uC[18],uCam,uHead;uniform vec4 uHow,uEar,uGaze;uniform vec3 uLid;uniform vec2 uMouth;const vec3 HC=vec3(0,-.98,2.16);float fw;' +
    'float inv(float a,float b,float x){return 1.-smoothstep(a-fw,b+fw,x);}' +
    'float seg(vec2 p,vec2 a,vec2 b,float w0,float w1){vec2 d=b-a;float t=clamp(dot(p-a,d)/dot(d,d),0.,1.);float w=mix(w0,w1,t);return inv(w-.012,w+.014,length(p-a-d*t));}' +
    'float mask(float s,float z){return 1.-smoothstep(.50,1.10,length(vec2(s/.80,(z+.16)/.66)));}' +
    'float hash(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}' +
    'void main(){vec3 N=normalize(vN),V=normalize(uCam-vW),c=uC[0];fw=length(fwidth(vR))*.45;float gloss=.12,rough=18.,fuzz=1.;' +
    'if(vPart==0){vec3 q=vR-HC;float s=abs(q.x),y=q.y,z=q.z,m=z-uHow.w;vec2 p=vec2(s,z),n=vec2(s,m);float front=1.-smoothstep(-.15,.10,y),top=1.-smoothstep(.30,.55,y);' +
      'if(uHow.x>0.){float st=max(seg(p,vec2(0,.46),vec2(0,.95),.030,.072),seg(p,vec2(.185,.50),vec2(.30,.90),.028,.066))*top*step(.3,z);' +
      'st=max(st,max(seg(p,vec2(.80,-.03),vec2(1.12,.06),.012,.060),seg(p,vec2(.80,-.24),vec2(1.12,-.24),.012,.060))*(1.-smoothstep(.25,.5,y)));c=mix(c,uC[2],st);}' +
      'float cr=inv(.94,1.03,length(vec2(s/.60,(m+.36)/.40)));cr=max(cr,uHow.z*seg(n,vec2(0,-.15),vec2(0,.66),.27,.012));c=mix(c,uC[1],cr*front);' +
      'if(uHow.y>0.)c=mix(c,uC[2],.94*max(mask(s,m)*front,seg(p,vec2(.68,.74),uEar.zw,.34,.16)));' +
      'c=mix(c,uC[4],seg(p,uEar.xy,uEar.zw,uLid.z,.010)*(1.-smoothstep(-.10,.0,y)));' +
      'float fr=1.-smoothstep(-.45,-.25,y);c=mix(c,uC[11],.5*(1.-uHow.y)*fr*exp(-(pow(s-.70,2.)+pow(m+.20,2.))/.012));' +
      'float op=uMouth.x,e=0.;if(op>.02){e=inv(.94,1.04,length(vec2(q.x/(.15+.02*op),(m+.47)/(.02+.13*op))))*fr;float t=inv(.92,1.04,length(vec2(q.x/.10,(m+.47+.10*op)/(.02+.07*op))));c=mix(c,mix(uC[12],uC[11],t),e);}' +
      // The mouth: two small arcs under the nose, a smile; when it is sad or begs they turn over.
      'float w=.017,g=max(inv(w-.006,w+.006,abs(length(vec2(s-.125,m+.355))-.125))*step(m,-.352)*(1.-uMouth.y),inv(w-.006,w+.006,abs(length(vec2(s,m+.60))-.17))*step(-.55,m)*uMouth.y);' +
      'g=max(g,inv(w-.006,w+.006,length(vec2(s,max(abs(m+.30)-.055,0.)))));c=mix(c,uC[10],g*fr*(1.-e*.6));}' +
    'else if(vPart==1){float s=abs(vR.x),y=vR.y,z=vR.z,cr=inv(.86,1.,length(vec3(s/.37,(y+.60)/.80,(z-.72)/.66)));' +
      'if(uHow.x>0.){float st=0.,fl=smoothstep(.80,1.45,z)*step(y,1.12);if(fl>.05)for(int i=0;i<4;i++){float k=float(i)*.32-.08;st=max(st,inv(-.012,.018,abs(y-k-.10*(z-1.3))-.078*fl));}float u=(y-1.02)/.33;' +
      'if(y>1.25){for(int i=0;i<4;i++){float k=1.35+1.09*float(i);st=max(st,inv(.20,.26,abs(u-k)));}st=max(st,smoothstep(5.55,5.65,u));}' +
      'if(z<.80&&y<.9)st=max(st,max(inv(.033,.061,abs(z-.60)),inv(.028,.056,abs(z-.41)))*smoothstep(.30,.42,s));c=mix(c,uC[2],st);}' +
      'if(uHow.y>0.)c=mix(c,uC[2],.94*max(smoothstep(1.10,1.60,y),(1.-smoothstep(.28,.85,z))*smoothstep(.12,.26,s)));' +
      'c=mix(c,uC[3],1.-smoothstep(.22,.30,z));c=mix(c,uC[1],cr);}' +
    'else if(vPart<=3){vec2 e=vUV;vec3 i1=vPart==2?uC[8]:uC[15],i2=vPart==2?uC[9]:uC[16];float r=length(e),f=fwidth(r)*.7,U=uLid.x,L=uLid.y,hp=uGaze.w,t=clamp(.5+.55*e.y+.15*(r-.5),0.,1.);' +
      'vec3 i=mix(i1,i2,t);vec2 g=e-uGaze.xy;i=mix(i,i2,.45*(1.-smoothstep(0.,.18,abs(length(vec2(g.x/(uGaze.z+.10),g.y/.72))-1.))));' +
      'i=mix(i,vec3(.075,.06,.05),1.-smoothstep(.96-f,1.02+f,length(vec2(g.x/uGaze.z,g.y/.66))));i=mix(i,uC[13],smoothstep(.84-f,.90+f,r));' +
      'vec2 k=e-uGaze.xy*.45;i=mix(i,vec3(1),1.-smoothstep(.17-f,.20+f,length(k-vec2(.24,.34))));i=mix(i,vec3(1),.85*(1.-smoothstep(.075-f,.10+f,length(k+vec2(.24,.32)))));' +
      // The eyelids: two curves that meet, below the middle for sleep, above it for a glad face. On a sad face the outer corners hang.
      'float q=e.x*e.x,m=mix(-.22+.34*q,.26-.42*q,hp),up=mix(1.15-.2*q,m,U)-1.2*q*U*(1.-U)+(vPart==2?-.45:.45)*e.x*uMouth.y*U,lo=mix(-1.2,m,L),lid=max(smoothstep(-f,f,e.y-up),smoothstep(-f,f,lo-e.y));' +
      'float edge=max(1.-smoothstep(.05,.09+f,abs(e.y-up)),(1.-smoothstep(.05,.09+f,abs(e.y-lo)))*step(.5,L));c=mix(uC[0],uC[2],.94*uHow.y);c=mix(i,c,lid);c=mix(c,uC[14],edge*smoothstep(.1,.35,max(U,L)));gloss=mix(.9,.1,lid);rough=mix(90.,18.,lid);fuzz=lid;}' +
    'else if(vPart==4){c=uC[5];gloss=.5;rough=40.;fuzz=0.;}else if(vPart==5){c=uC[6];gloss=.25;fuzz=.2;}else if(vPart==6){c=uC[7];gloss=1.;rough=50.;fuzz=0.;if(abs(vR.z-1.10)<.014)c*=.55;}else if(vPart==7)c=uC[17];' +
    'else if(vPart==8){float r=length(vR.xy+vec2(0,1.75));c=r<.505&&vR.z>.09?vec3(.10,.22,.52):mix(vec3(.12,.28,.66),vec3(.26,.45,.86),smoothstep(.02,.30,vR.z));if(r>.48&&abs(vR.z-.17)<.028)c=vec3(1);gloss=.6;rough=50.;fuzz=0.;}' +
    'else{vec2 k=floor(vR.xy*9.);c=mix(vec3(.45,.24,.12),vec3(.74,.46,.24),hash(k));fuzz=0.;}' +
    'bool eye=vPart==2||vPart==3;c=pow(c,vec3(2.2));vec3 K=normalize(vec3(-.45,-.75,.80)),F=normalize(vec3(.8,-.5,.25));float d=smoothstep(-.35,.95,dot(N,K)),nv=max(dot(N,V),0.),ao=1.;' +
    // Soft shadows where things meet: the head darkens the body under it, the ground what is close to it.
    'if(vPart==1||vPart==5||vPart==6){vec3 h=uHead-vW;float l=length(h);ao=1.-.75*clamp(dot(N,h/l)*1.1+.15,0.,1.)*clamp(1.25/(l*l),0.,1.);}ao*=mix(1.,.55,clamp(1.-vW.z*1.6,0.,1.)*clamp(.35-N.z*.8,0.,1.));' +
    'vec3 lt=mix(vec3(.40,.30,.36),vec3(1.10,1.04,.96),d)+vec3(.10,.13,.17)*max(dot(N,F),0.)+vec3(.05,.07,.10)*max(N.z,0.);' +
    'vec3 x=c*lt*mix(vec3(.62,.50,.55),vec3(1),ao);if(eye)x=mix(c*1.18,x,fuzz);x+=mix(c,vec3(1,.93,.82),.55)*pow(1.-nv,2.6)*smoothstep(-.35,.7,N.z)*.55*mix(.35,1.,fuzz)*ao;' +
    'x+=vec3(1,.97,.92)*pow(max(dot(N,normalize(K+V)),0.),rough)*gloss*.55;o=vec4(pow(clamp(x,0.,1.),vec3(1./2.2)),1);}';
  // The shadow on the ground: a soft spot under the hips, the chest, the head and every paw (place, strength, size).
  var SHADOW_V = '#version 300 es\nprecision highp float;uniform mat4 uVP;out vec2 p;void main(){p=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*vec2(3.2,3.4);gl_Position=uVP*vec4(p,0.,1.);}';
  var SHADOW_F = '#version 300 es\nprecision highp float;in vec2 p;out vec4 o;uniform vec4 uS[7];uniform float uA;void main(){float s=0.;for(int i=0;i<7;i++){vec2 d=(p-uS[i].xy)/uS[i].w;s+=uS[i].z*exp(-dot(d,d));}o=vec4(0,0,0,uA*(1.-exp(-s)));}';
  // A little dust when it lands: seven soft puffs that run outwards, grow and fade. uD: age (0 to 1), px per unit.
  var DUST_V = '#version 300 es\nprecision highp float;uniform mat4 uVP;uniform vec2 uD;out float a;void main(){float s=float(gl_VertexID)/3.-1.;gl_Position=uVP*vec4(s*(.8+1.3*sqrt(uD.x)),-.4,.22+.4*uD.x*(1.2-abs(s)),1.);gl_PointSize=uD.y*(.6+.9*uD.x);a=.45*(1.-uD.x);}';
  var DUST_F = '#version 300 es\nprecision highp float;in float a;out vec4 o;void main(){float k=a*smoothstep(1.,.1,length(gl_PointCoord-.5)*2.);o=vec4(vec3(.88,.89,.90)*k,k);}';

  // ---------- Small maths: quaternions as [x, y, z, w] ----------
  function mul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  function turn(q, v) { var x = q[0], y = q[1], z = q[2], w = q[3], a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; }
  function about(x, y, z, a) { var s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; }
  function log(q) { var s = q[3] < 0 ? -1 : 1, l = Math.hypot(q[0], q[1], q[2]), k = l < 1e-6 ? 2 * s : 2 * Math.atan2(l, Math.abs(q[3])) / l * s; return [q[0] * k, q[1] * k, q[2] * k]; }
  function exp(x, y, z) { var a = Math.hypot(x, y, z), k = a < 1e-6 ? .5 : Math.sin(a / 2) / a; return [x * k, y * k, z * k, Math.cos(a / 2)]; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ease(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  // A value that follows its goal like a weight on a spring. w: how fast; z: below 1 it swings past the goal.
  function Spring(x, w, z) { this.x = x; this.v = 0; this.w = w; this.z = z || 1; }
  Spring.prototype.to = function (goal, dt) { for (var n = Math.ceil(dt / .008), h = dt / n; n--;) { this.v += (this.w * this.w * (goal - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; };

  // box: the element the cat lives in (#cat). opt: breed; calm (the phone asks for less motion: still poses only); sound(name); mouth() gives how open the mouth is (0 to 1);
  // gone(true/false): the phone took the drawing surface away, or gave it back.
  window.RotaCat3D = function (box, opt) {
    var canvas = document.createElement('canvas');
    // No real graphics chip: the browser would draw this with the processor, slower than the drawing.
    var gl = window.DecompressionStream && canvas.getContext('webgl2', { powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
    if (!gl) return Promise.reject(new Error('no WebGL2'));
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.width = canvas.style.height = SIZE + 'px';

    var D, bodies = {}, cat = null, prog, shade, dust, none, dead = false;    // D: skeleton and moves; bodies: by shape, on the graphics chip; cat: { body, colors, how } on screen
    var parallel;
    function program(v, f) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (x) { var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s); gl.attachShader(p, s); });
      gl.linkProgram(p); return p;
    }
    // Compiling takes up to half a second: with this extension it happens beside the page, and we only look in now and then.
    function linked(p) {
      return new Promise(function (ok, no) {
        (function wait() {
          if (parallel && !gl.isContextLost() && !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR)) { setTimeout(wait, 40); return; }
          if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { no(new Error('shader: ' + (gl.getAttachedShaders(p) || []).map(function (s) { return gl.getShaderInfoLog(s); }).join(' ') + gl.getProgramInfoLog(p))); return; }
          var u = { p: p }; for (var i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { var a = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[a] = gl.getUniformLocation(p, a); }
          ok(u);
        })();
      });
    }
    function body(name) {
      if (!bodies[name]) {
        bodies[name] = file(name).then(readBody).then(function (m) {
          var vao = gl.createVertexArray(), put = function (at, data, size, type, norm) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(at); if (at === 3) gl.vertexAttribIPointer(at, size, type, 0, 0); else gl.vertexAttribPointer(at, size, type, norm, 0, 0); };
          gl.bindVertexArray(vao); put(0, m.pos, 4, gl.SHORT, false); put(1, m.nor, 4, gl.BYTE, true); put(2, m.uv, 2, gl.BYTE, true); put(3, m.bone, 4, gl.UNSIGNED_BYTE); put(4, m.w, 4, gl.UNSIGNED_BYTE, true);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.tri, gl.STATIC_DRAW); gl.bindVertexArray(null);
          return { vao: vao, count: m.tri.length, ear: m.ear, dz: m.dz };
        });
        bodies[name].catch(function () { delete bodies[name]; });       // no connection: the next try may work
      }
      return bodies[name];
    }
    function dressed(id) { var c = COATS[id]; return body(c.body).then(function (b) { return { body: b, colors: paint(c), how: c.how.concat(b.dz) }; }); }
    // The same for the calls from outside: not while the drawing surface is away, or a blank picture would be kept.
    function ready(id) { return dressed(id).then(function (c) { if (dead) throw new Error('lost'); return c; }); }
    function setup() {
      parallel = gl.getExtension('KHR_parallel_shader_compile'); bodies = {}; none = gl.createVertexArray();
      return (D ? Promise.resolve(D) : file('moves').then(readMoves)).then(function (d) { D = d; return Promise.all([linked(program(VERT(D.bones.length), FRAG)), linked(program(SHADOW_V, SHADOW_F)), linked(program(DUST_V, DUST_F)), dressed(opt.breed)]); })
        .then(function (x) { prog = x[0]; shade = x[1]; dust = x[2]; cat = x[3]; });
    }

    // ---------- Poses: ten numbers a bone (place 3, turn 4, size 3) ----------
    var K = 10, N, ix = {}, pose, prev, goal, goal2, off, vel, offT, lastDt = 1 / 60, S = { clip: 'sit', t: 0, rate: 1, w: 11 };
    var mood = '', dir = 1, moodT = 0, T = 0, face = {}, feel = null, run = null, fat = 0;
    function sample(out, name, t) {
      var c = D.clips[name], a = D.a, n = c.n, f = c.loop ? ((t / c.L % 1) + 1) % 1 * n : clamp(t / c.L, 0, 1) * (n - 1), i = Math.floor(f), u = f - i, j = c.loop ? (i + 1) % n : Math.min(i + 1, n - 1);
      for (var b = 0; b < N; b++) for (var k = 0; k < 3; k++) {
        var r = c.rows[b * 3 + k], m = r[1], o = r[0], p = m > 1 ? i : 0, q = m > 1 ? j : 0, at = b * K + (k ? k === 1 ? 3 : 7 : 0), e;
        if (k !== 1) { for (e = 0; e < 3; e++) out[at + e] = (a[o + e * m + p] * (1 - u) + a[o + e * m + q] * u) / (k ? 4000 : 2000); continue; }
        // Turns are stored with w first; between two pictures the short way round.
        var dot = 0, l = 0, g = [0, 0, 0, 0]; for (e = 0; e < 4; e++) dot += a[o + e * m + p] * a[o + e * m + q];
        for (e = 0; e < 4; e++) { g[e] = a[o + e * m + p] * (1 - u) + (dot < 0 ? -1 : 1) * a[o + e * m + q] * u; l += g[e] * g[e]; }
        l = Math.sqrt(l); out[at] = g[1] / l; out[at + 1] = g[2] / l; out[at + 2] = g[3] / l; out[at + 3] = g[0] / l;
      }
    }
    function part(p, b) { return [p[b * K + 3], p[b * K + 4], p[b * K + 5], p[b * K + 6]]; }
    function gap(out, a, b) {
      for (var i = 0; i < N; i++) { var q = part(b, i), l = log(mul(part(a, i), [-q[0], -q[1], -q[2], q[3]])); for (var e = 0; e < 3; e++) { out[i * 9 + e] = a[i * K + e] - b[i * K + e]; out[i * 9 + 3 + e] = l[e]; out[i * 9 + 6 + e] = a[i * K + 7 + e] - b[i * K + 7 + e]; } }
    }
    // A new move starts from the pose on screen: how far that is from the new move, and how fast it was going, fade away over a third of a second.
    function play(name, w) {
      sample(goal, name, 0); sample(goal2, name, -lastDt); gap(off, pose, goal); gap(vel, prev, goal2);
      for (var i = 0; i < off.length; i++) vel[i] = clamp((off[i] - vel[i]) / lastDt, -8, 8);
      offT = 0; S = { clip: name, t: 0, rate: 1, w: w || 11 };
    }

    // ---------- What lives between the moves ----------
    var sp = { yaw: new Spring(0, 8, .95), hy: new Spring(0, 9), hp: new Spring(0, 9), tilt: new Spring(0, 7, .7), ex: new Spring(0, 24), ey: new Spring(0, 24), pupil: new Spring(.4, 9, .7), up: new Spring(0, 26), low: new Spring(0, 22), glad: new Spring(0, 20),
      mouth: new Spring(0, 34), sad: new Spring(0, 14), ear: new Spring(0, 16, .45), out: new Spring(0, 14, .5), squash: new Spring(0, 22, .32), eye: new Spring(1, 16, .6), bowl: new Spring(0, 14, .6), food: new Spring(0, 5), fat: new Spring(0, 3) };
    var tailY = [], tailP = [], i; for (i = 0; i < 7; i++) { tailY.push(new Spring(0, 13 - i, .38)); tailP.push(new Spring(0, 14 - i, .38)); }
    var look = null, lookTill = 0, blinkAt = 2, blink = -1, flickAt = 3, flick = -1, side = 1, landed = -1, air = 0, vx = 0, vz = 0;
    // Things a mood does over time; f is a copy of its face. They may set where it looks and the lean of the head.
    var LIVE = {
      stretch: function (t, f) { var k = ease(.55, 1, t) - ease(1.6, 1.9, t); f.mouth = 1.35 * k; f.up = f.low = Math.min(1, k * 1.3); f.ear = -.35 * k; },
      look: function (t, f, s) { s.look = { x: t < .12 ? 0 : t < .72 ? -1 : t < 1.42 ? .9 : 0, y: .05 }; },
      ear: function (t, f) { f.out = t < 1.05 ? .42 * Math.max(0, Math.sin(t / .35 * 2 * Math.PI)) : 0; },
      talk: function (t, f, s) { var m = opt.mouth(); f.mouth = m * 1.15; s.tilt = .10 * Math.sin(t * 2.1); if (!s.look) s.look = { x: .14 * Math.sin(t * 1.3), y: .28 * m }; },
      think: function (t, f, s) { s.look = { x: .55 + .2 * Math.sin(t * .9), y: .85 }; },
      lick: function (t, f) { var k = t % 2.6; f.mouth = k < 1.1 ? .3 + .3 * Math.max(0, Math.sin(k / .38 * 2 * Math.PI)) : 0; },
      eat: function (t, f) { f.mouth = .45 * Math.abs(Math.sin(t * 6.7)); f.food = 1 - .85 * ease(.4, 3.2, t); },
      wow: function (t, f, s) { f.mouth = 1 - .6 * ease(.7, 1.4, t); if (t > .44 && !s.down) { s.down = true; landed = T; } },
      hungry: function (t, f, s) { s.look = s.look || { x: 0, y: .25 }; f.pupil = .68 + .04 * Math.sin(t * 5); },
      lie: function (t, f) { var k = t % 4.5; f.up = f.low = ease(1.8, 2.4, k) - ease(2.9, 3.5, k); },
      hop: function (t, f, s) {
        var u = (S.t - HOP.up) / HOP.down; air = u > 0 && u < 1 ? 4 * u * (1 - u) : 0; S.rate = air ? HOP.down / HOP.air : 1;
        s.vz = air ? 5 * (1 - 2 * u) / HOP.air : 0; s.vx = air ? dir * 1.6 : 0; if (u >= 1 && !s.down) { s.down = true; landed = T; sp.squash.v += 3.2; }
      },
      walk: function (t, f, s) {        // the legs go as fast as cat.js moves the box: slower at both ends of the way
        var e = run ? (performance.now() - run.t0) / 1000 : 0, v = run ? run.v * clamp(Math.min(e, run.T - e) / run.ramp, 0, 1) / PX : D.walk; S.rate = Math.max(.15, v / D.walk / .9); s.vx = dir * v;      // .9: seen a little from the front, a step looks shorter
      }
    };
    var self = {};                      // what LIVE keeps for the length of one mood
    function step(dt) {
      var M = MOODS[mood], t0 = S.t, w = S.w, i, e, b; T += dt; moodT += dt; lastDt = dt;
      face = Object.assign({}, M.face); if (!(face.up > .5)) Object.assign(face, FEEL[feel]);
      self.look = T < lookTill ? look : null; self.tilt = 0; self.vx = self.vz = 0; air = 0; if (LIVE[mood]) LIVE[mood](moodT, face, self); vx = self.vx; vz = self.vz;
      S.t += dt * S.rate; offT += dt; prev.set(pose); sample(pose, S.clip, S.t);
      var C = D.clips[S.clip], L = C.loop ? C.L : 1e9; if (!opt.calm && M.cues && M.clip === S.clip) M.cues.forEach(function (c) { if (Math.floor((S.t - c[0]) / L) > Math.floor((t0 - c[0]) / L)) opt.sound(c[1]); });
      if (!C.loop && S.t > C.L && M.next !== undefined && S.clip === M.clip) { play(MOODS[M.next].clip, 9); pose.set(goal); }      // below, the distance that play measured is added to the new move, no longer to the old one
      if (offT < 1.4) for (b = 0; b < N; b++) {
        var p = b * K, r = b * 9, x = [], ex = Math.exp(-w * offT); for (e = 0; e < 9; e++) x.push((off[r + e] + (vel[r + e] + w * off[r + e]) * offT) * ex);
        for (e = 0; e < 3; e++) { pose[p + e] += x[e]; pose[p + 7 + e] += x[6 + e]; } var q = mul(exp(x[3], x[4], x[5]), part(pose, b)); for (e = 0; e < 4; e++) pose[p + 3 + e] = q[e];
      }
      // Blinking, and an ear that flicks now and then.
      if (T > blinkAt) { blink = T; blinkAt = T + (Math.random() < .18 ? .28 : 2.2 + Math.random() * 3.6); } if (T > flickAt) { flick = T; side = -side; flickAt = T + 2.5 + Math.random() * 5; }
      // The eyes go first, the head follows. A cat turned to the side turns its face a little back to you.
      var yaw = sp.yaw.to((M.yaw || 0) * dir, dt), lk = self.look, y = clamp((lk ? clamp(lk.x, -1, 1) * .62 : 0) - yaw * (lk ? .75 : .3), -1.05, 1.05), u = lk ? clamp(lk.y, -1, 1) * .38 : 0; if (face.still) { y *= .15; u = 0; }
      sp.hy.to(y, dt); sp.hp.to(u, dt); sp.tilt.to(self.tilt, dt); sp.ex.to(clamp((y - sp.hy.x) * 1.3 + (lk ? lk.x * .16 : 0), -.34, .34), dt); sp.ey.to(clamp((u - sp.hp.x) * 1.2 + (lk ? lk.y * .16 : 0), -.26, .26), dt);
      sp.up.to(face.up || 0, dt); sp.low.to(face.low || 0, dt); sp.glad.to(face.glad || 0, dt); sp.pupil.to(face.pupil || .4, dt); sp.eye.to(face.eye || 1, dt); sp.mouth.to(face.mouth || 0, dt); sp.sad.to(face.sad || 0, dt); sp.squash.to(0, dt); sp.fat.to(fat, dt);
      sp.ear.to(clamp(-vz * .1 - Math.abs(vx) * .04, -.7, .5) + (face.ear || 0), dt); sp.out.to(face.out || 0, dt); sp.bowl.to(M.bowl || 0, dt); sp.food.to(face.food || 0, dt);
      // The tail drags behind: every piece follows the one before it.
      var ty = clamp(-vx * Math.cos(yaw) * .1 - sp.yaw.v * .3, -.5, .5), tp = clamp(-vz * .1, -.5, .5); for (i = 0; i < 7; i++) { tailY[i].to(i ? tailY[i - 1].x : ty, dt); tailP[i].to(i ? tailP[i - 1].x : tp, dt); }
    }

    // ---------- From a pose to a picture ----------
    var U, WQ = [], WT = [], root = new Float32Array(16), VP = new Float32Array(16), eyeAt;
    // Works out where every bone is. live false: the pose as it is, for the pictures of the other cats.
    function solve(ps, live) {
      var yaw = live ? sp.yaw.x : 0, v = function (s) { return live ? s.x : 0; }, tw = live && T - flick < .22 ? Math.sin((T - flick) / .22 * Math.PI) * .32 : 0, wide = v(sp.fat), b, e;
      var head = mul(about(0, 0, 1, v(sp.hy) * .72), mul(about(1, 0, 0, -v(sp.hp) * .8), about(0, 1, 0, v(sp.tilt)))), neck = about(0, 0, 1, v(sp.hy) * .28);
      for (b = 0; b < N; b++) {
        var p = b * K, up = D.parent[b], q = part(ps, b), t = [ps[p], ps[p + 1], ps[p + 2]], n = D.bones[b], s = [ps[p + 7], ps[p + 8], ps[p + 9]], k, R = D.rest[b];
        if (up >= 0) { k = turn(WQ[up], t); t = [WT[up][0] + k[0], WT[up][1] + k[1], WT[up][2] + k[2]]; q = mul(WQ[up], q); }
        if (n === 'neck') q = mul(neck, q); else if (n === 'head') q = mul(head, q);
        else if (n === 'ear.R' || n === 'ear.L') {
          var sd = n === 'ear.R' ? 1 : -1, ax = turn(WQ[ix.head], [1, 0, 0]), az = turn(WQ[ix.head], [0, 0, 1]), ay = turn(WQ[ix.head], [0, 1, 0]);
          q = mul(about(ay[0], ay[1], ay[2], sd * v(sp.out) * .45), mul(about(az[0], az[1], az[2], -sd * (v(sp.out) * .6 + (sd === side ? tw : 0))), mul(about(ax[0], ax[1], ax[2], v(sp.ear) * .8), q)));
        } else if (n.indexOf('tail') === 0) { var i = +n.slice(4) - 1; k = .22 + .06 * i; q = mul(about(1, 0, 0, v(tailP[i]) * k), mul(about(0, 0, 1, v(tailY[i]) * k), q)); }
        else if (n === 'hips' || n === 'spine' || n === 'chest') { s[0] *= 1 + .06 * wide; s[2] *= 1 + .03 * wide; }
        else if (n === 'eye.R' || n === 'eye.L') s[0] = s[1] = s[2] = live ? sp.eye.x : 1;
        else if (n === 'bowl') s[0] = s[1] = s[2] = Math.max(0, v(sp.bowl)); else if (n === 'food') { s[0] = s[2] = Math.max(0, v(sp.bowl)); s[1] = s[0] * clamp(v(sp.food), 0, 1); }
        WQ[b] = q; WT[b] = t;
        // Row by row: turn back from the rest pose, size, turn to the new pose; then the move of the bone's root.
        var iq = [-R[4], -R[5], -R[6], R[3]], o = b * 12;
        for (e = 0; e < 3; e++) { var l = turn(iq, [+(e === 0), +(e === 1), +(e === 2)]), m = turn(q, [l[0] * s[0], l[1] * s[1], l[2] * s[2]]); U[o + e] = m[0]; U[o + 4 + e] = m[1]; U[o + 8 + e] = m[2]; }
        for (e = 0; e < 3; e++) U[o + e * 4 + 3] = t[e] - (U[o + e * 4] * R[0] + U[o + e * 4 + 1] * R[1] + U[o + e * 4 + 2] * R[2]);
      }
      var c = Math.cos(yaw), z = Math.sin(yaw), h = 1 - v(sp.squash), g = 1 + v(sp.squash) * .5; root.set([c * g, z * g, 0, 0, -z * g, c * g, 0, 0, 0, 0, h, 0, 0, 0, 0, 1]);
    }
    // The camera stands still; view: how much it takes in.
    function camera(view) {
      var d = STILL / 2 / Math.tan(10 * Math.PI / 180), k = 2 * d / view, F = [0, Math.cos(PITCH), -Math.sin(PITCH)], u = [0, Math.sin(PITCH), Math.cos(PITCH)], n = d - 6, z = d + 6, A = (z + n) / (z - n), B = -2 * z * n / (z - n), e = eyeAt = [0, -F[1] * d, EYE_H - F[2] * d];
      var fx = -(F[1] * e[1] + F[2] * e[2]), ux = -(u[1] * e[1] + u[2] * e[2]); VP.set([k, 0, 0, 0, 0, k * u[1], A * F[1], F[1], 0, k * u[2], A * F[2], F[2], 0, k * ux, A * fx + B, fx]);
    }
    function place(bone, v) { var b = ix[bone], q = turn(WQ[b], v), x = WT[b][0] + q[0], y = WT[b][1] + q[1]; return [root[0] * x + root[4] * y, root[1] * x + root[5] * y, root[10] * (WT[b][2] + q[2])]; }
    function draw(c, live) {
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var s = new Float32Array(28), v = function (x) { return live ? x.x : 0; }, bt = live ? T - blink : 9, bl = blink >= 0 && bt < .2 ? (bt < .07 ? bt / .07 : 1 - (bt - .07) / .13) : 0;
      [['hips', .9, .62], ['chest', .9, .58], ['head', .35, .85], ['paw.R', 1.1, .3], ['paw.L', 1.1, .3], ['foot.R', 1.1, .32], ['foot.L', 1.1, .32]].forEach(function (x, i) { var p = place(x[0], [0, i > 2 ? .16 : 0, 0]), h = Math.max(p[2], 0); s.set([p[0], p[1], x[1] * Math.exp(-h * (i > 2 ? 2.2 : .45)), x[2] * (1 + h * .25)], i * 4); });
      gl.useProgram(shade.p); gl.bindVertexArray(none); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniformMatrix4fv(shade.uVP, false, VP); gl.uniform4fv(shade.uS, s); gl.uniform1f(shade.uA, .42 * (live ? 1 - .9 * Math.min(1, air * 2) : 1)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (live && landed >= 0 && T - landed < .45) { gl.useProgram(dust.p); gl.uniformMatrix4fv(dust.uVP, false, VP); gl.uniform2f(dust.uD, (T - landed) / .45, canvas.width / VIEW); gl.drawArrays(gl.POINTS, 0, 7); }
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.useProgram(prog.p); gl.bindVertexArray(c.body.vao);
      gl.uniformMatrix4fv(prog.uVP, false, VP); gl.uniformMatrix4fv(prog.uRoot, false, root); gl.uniform4fv(prog.uB, U); gl.uniform3fv(prog.uC, c.colors); gl.uniform4fv(prog.uHow, c.how); gl.uniform4fv(prog.uEar, c.body.ear.slice(0, 4)); gl.uniform3fv(prog.uCam, eyeAt); gl.uniform3fv(prog.uHead, place('head', [0, .5, .1]));
      gl.uniform4f(prog.uGaze, v(sp.ex), v(sp.ey), live ? sp.pupil.x : .4, clamp(v(sp.glad), 0, 1)); gl.uniform3f(prog.uLid, clamp(Math.max(v(sp.up), bl), 0, 1), clamp(Math.max(v(sp.low), bl * .35), 0, 1), c.body.ear[4]); gl.uniform2f(prog.uMouth, clamp(v(sp.mouth), 0, 1.4), clamp(v(sp.sad), 0, 1));
      gl.drawElements(gl.TRIANGLES, c.body.count, gl.UNSIGNED_SHORT, 0);
    }
    function show() { solve(pose, true); draw(cat, true); }
    function size() { var px = Math.round(SIZE * Math.min(window.devicePixelRatio || 1, 2.5)); if (canvas.width !== px) canvas.width = canvas.height = px; }

    // ---------- The clock ----------
    var last = 0, moved = 0, next, nap;
    function ask() { cancelAnimationFrame(next); clearTimeout(nap); next = requestAnimationFrame(tick); }       // never two at a time
    function tick(now) {
      if (dead) return;
      if (now - last < 10) { ask(); return; }      // a 120 Hz screen: every other picture is enough
      var dt = Math.min(.05, (now - last) / 1000); last = now;
      if (!box.hidden && dt > 0) { step(dt); show(); }
      // Hidden: only a look now and then. Breathing, sleeping: every other picture. A hidden tab asks for none.
      if (box.hidden) nap = setTimeout(ask, 300); else if (CALM[S.clip] && offT > 1 && now > moved + 1500) nap = setTimeout(ask, 20); else ask();
    }
    // Less motion: no clock; the pose of the mood, drawn once.
    function freeze() {
      if (!opt.calm || dead || !cat) return;
      var c = D.clips[MOODS[mood].clip]; for (var i = 0; i < 40; i++) step(.05); T = blinkAt - 1; blink = flick = -1; sample(pose, MOODS[mood].clip, c.loop ? 0 : c.L * .42); show();
    }
    function watch(e) {
      if (box.hidden || dead) return;
      var r = box.getBoundingClientRect(); look = { x: clamp((e.clientX - r.left - r.width / 2) / 200, -1, 1), y: clamp((r.top + r.height * .35 - e.clientY) / 260, -1, 1) }; lookTill = T + 2.4; moved = performance.now();
    }

    var api = {
      hop: HOP,
      // to: 1 right, -1 left, 0 straight ahead; without it the cat faces the middle of the screen.
      mood: function (m, to) {
        if (!MOODS[m]) m = '';
        var r = box.getBoundingClientRect(); dir = to === undefined ? (r.left + r.width / 2 > innerWidth / 2 ? -1 : 1) : to;
        if (m !== 'walk') run = null;
        var on = MOODS[m].clip === S.clip && D.clips[S.clip].loop;       // a move that ends (a jump) starts again when it is asked for again
        if (m === mood && on) return;
        mood = m; moodT = 0; self = {}; if (!on) play(MOODS[m].clip, MOODS[m].w); if (m === 'eat') sp.food.x = 1; freeze();
      },
      // A walk of T seconds at v px per second, with a start and an end of ramp seconds each.
      go: function (v, T, ramp) { run = { v: v, T: T, ramp: ramp, t0: performance.now() }; },
      feel: function (k) { if (feel !== k) { feel = k; if (k === 'excited' && !mood) { play('joy', 11); setTimeout(function () { if (!mood && S.clip === 'joy') play('sit', 9); }, 1150); } freeze(); } },
      fat: function (n) { fat = n; freeze(); },
      breed: function (id) { opt.breed = id; return ready(id).then(function (c) { if (opt.breed === id) { cat = c; freeze(); } }); },
      // The cat sitting still, px wide and high, as an address for <img>. The live cat is drawn again at once, so the screen does not flicker.
      picture: function (id, px) {
        return ready(id).then(function (c) {
          return new Promise(function (ok, no) {
            var w = canvas.width; canvas.width = canvas.height = px; camera(STILL); sample(goal, 'sit', 0); solve(goal, false); draw(c, false);
            canvas.toBlob(function (b) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; if (b) r.readAsDataURL(b); else no(new Error('no picture')); }, 'image/webp', .92);
            canvas.width = canvas.height = w; camera(VIEW); show();
          });
        });
      },
      breath: function () { return S.clip === 'purr' ? S.t % .75 : 0; }
    };
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); dead = true; opt.gone(true); });
    canvas.addEventListener('webglcontextrestored', function () { if (pose) setup().then(function () { dead = false; last = performance.now(); if (opt.calm) freeze(); else ask(); opt.gone(false); }).catch(function (e) { console.warn('cat3d', e); }); });
    size(); camera(VIEW);
    return setup().then(function () {
      if (dead) throw new Error('lost');
      N = D.bones.length; D.bones.forEach(function (b, i) { ix[b] = i; WQ.push([0, 0, 0, 1]); WT.push([0, 0, 0]); }); U = new Float32Array(N * 12);
      pose = new Float32Array(N * K); prev = new Float32Array(N * K); goal = new Float32Array(N * K); goal2 = new Float32Array(N * K); off = new Float32Array(N * 9); vel = new Float32Array(N * 9); offT = 9; sample(pose, 'sit', 0); prev.set(pose);
      window.addEventListener('resize', function () { size(); freeze(); });
      if (opt.calm) freeze(); else { window.addEventListener('pointerdown', watch, { passive: true }); window.addEventListener('pointermove', watch, { passive: true }); step(.016); show(); last = performance.now(); ask(); }
      box.insertBefore(canvas, box.firstChild);
      return api;
    });
  };
  window.RotaCat3D.moods = Object.keys(MOODS); window.RotaCat3D.breeds = Object.keys(COATS);
})();
