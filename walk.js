// Walking routes worked out on this phone from the streets in our own map file (OpenStreetMap, ODbL).
// Nothing is sent anywhere, so the visitor's position stays on the phone, and it works offline with the saved map.
// RotaWalk.route(getTile, a, b, opt) -> Promise of {km, min, up, down, stairs, line: [[lng, lat] ...], steps: [{name, m, turn, at, stairs, slope}]} or null.
// opt: {easy: flat and lively streets first (else the shortest), night: be stricter about lonely paths, elev(lng, lat) -> metres or null}.
// getTile(z, x, y) -> Promise of an uncompressed vector tile (ArrayBuffer) or null. turn: '' | left | right | straight
(function (root) {
  'use strict';
  var Z = 15, EXT = 4096, W = Math.pow(2, Z) * EXT, MAX_KM = 4, KMH = 4.5;
  function px(p) { var s = Math.sin(p.lat * Math.PI / 180); return [(p.lng + 180) / 360 * W, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * W]; }
  function ll(x, y) { return [x / W * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y / W))) * 180 / Math.PI]; }

  // ---------- Vector tile: only the roads layer ----------
  function decode(buf) {
    var b = new Uint8Array(buf), td = new TextDecoder(), out = [];
    function vi(p) { var r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c & 128); return [r, p]; }
    function walk(s, e, fn) {
      var p = s, k, v;
      while (p < e) {
        k = vi(p); p = k[1]; var f = Math.floor(k[0] / 8), w = k[0] & 7;
        if (w === 0) { v = vi(p); p = v[1]; fn(f, v[0], 0); }
        else if (w === 2) { v = vi(p); p = v[1]; fn(f, p, v[0]); p += v[0]; }
        else if (w === 5) { fn(f, p, 4); p += 4; } else if (w === 1) { fn(f, p, 8); p += 8; } else throw new Error('tile');
      }
    }
    function str(s, n) { return td.decode(b.subarray(s, s + n)); }
    function nums(s, n) { var o = [], p = s, v; while (p < s + n) { v = vi(p); o.push(v[0]); p = v[1]; } return o; }
    walk(0, b.length, function (f, s, n) {
      if (f !== 3) return;
      var name = '', ext = 4096, keys = [], vals = [], feats = [];
      walk(s, s + n, function (f2, s2, n2) {
        if (f2 === 1) name = str(s2, n2);
        else if (f2 === 2) feats.push([s2, n2]);
        else if (f2 === 3) keys.push(str(s2, n2));
        else if (f2 === 4) { var v = null; walk(s2, s2 + n2, function (f3, s3, n3) { if (f3 === 1) v = str(s3, n3); else if (f3 >= 4) v = f3 === 7 ? !!s3 : s3; }); vals.push(v); }
        else if (f2 === 5) ext = s2;
      });
      if (name !== 'roads') return;
      feats.forEach(function (x) {
        var tags = [], type = 0, geo = [];
        walk(x[0], x[0] + x[1], function (f2, s2, n2) { if (f2 === 2) tags = nums(s2, n2); else if (f2 === 3) type = s2; else if (f2 === 4) geo = nums(s2, n2); });
        if (type !== 2) return;
        var props = {}, i, lines = [], cur = null, cx = 0, cy = 0, k = EXT / ext;
        for (i = 0; i < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]];
        i = 0;
        while (i < geo.length) {
          var cmd = geo[i] & 7, cnt = geo[i] >> 3; i++;
          while (cnt-- > 0 && cmd !== 7) {
            cx += (geo[i] >>> 1) ^ -(geo[i] & 1); cy += (geo[i + 1] >>> 1) ^ -(geo[i + 1] & 1); i += 2;
            if (cmd === 1) { cur = [[cx * k, cy * k]]; lines.push(cur); } else cur.push([cx * k, cy * k]);
          }
        }
        out.push({ p: props, lines: lines });
      });
    });
    return out;
  }
  // How good a street is to walk along; 0 = not for walking. In the easy kind, lonely paths, yards, tunnels, stairs and
  // fast roads cost more (there is no crime data: lively, named streets are the best sign of a comfortable walk we have).
  function cost(p, o) {
    if (/^(rail|ferry|highway|aeroway|runway|taxiway|aerialway)$/.test(p.kind)) return 0;
    if (p.access === 'no' || p.access === 'private') return 0;
    var d = p.kind_detail || '', e = o.easy, n = o.night;
    if (/^(motorway|trunk)/.test(d)) return p.is_tunnel ? 0 : e ? 3.5 : 2.5;
    if (p.kind === 'major_road') return p.is_tunnel ? 0 : e ? 1.05 : 1.15;
    if (d === 'steps') return e ? 4 : 1.3;
    if (p.is_tunnel) return e ? (n ? 5 : 2.2) : 1.1;
    if (d === 'pedestrian' || d === 'living_street') return 1;
    if (d === 'track' || d === 'path' || d === 'bridleway') return e ? (n ? 3 : 1.8) : 1.1;
    if (p.kind === 'path') return e ? (n ? 2 : 1.25) : 1;
    if (p.service) return e ? (n ? 1.9 : 1.4) : 1.2;
    return e && !p.name ? 1.15 : 1;
  }
  // Extra cost of a slope (rise / run, positive = uphill).
  function hill(s, o) {
    if (o.easy) return s > 0 ? 12 * Math.max(0, s - 0.03) + 60 * Math.max(0, s - 0.08) : 6 * Math.max(0, -s - 0.07) + 25 * Math.max(0, -s - 0.13);
    return s > 0 ? 2 * s : 0;
  }

  // ---------- Graph ----------
  function Graph() { this.x = []; this.y = []; this.adj = []; this.cells = {}; this.segs = []; this.grid = {}; }
  Graph.prototype.node = function (x, y) {                    // points closer than about 1 metre are the same point
    var T = 4, C = 8, cx = Math.floor(x / C), cy = Math.floor(y / C), i, j, k;
    for (i = -1; i <= 1; i++) for (j = -1; j <= 1; j++) {
      var l = this.cells[(cx + i) + ',' + (cy + j)] || [];
      for (k = 0; k < l.length; k++) if (Math.abs(this.x[l[k]] - x) <= T && Math.abs(this.y[l[k]] - y) <= T) return l[k];
    }
    var n = this.x.length; this.x.push(x); this.y.push(y); this.adj.push([]);
    (this.cells[cx + ',' + cy] = this.cells[cx + ',' + cy] || []).push(n);
    return n;
  };
  Graph.prototype.seg = function (a, b, c, name, stairs) {
    if (a === b) return;
    var s = { a: a, b: b, c: c, name: name, stairs: !!stairs, cuts: [] }, g = this.grid, C = 512;
    var x0 = Math.floor(Math.min(this.x[a], this.x[b]) / C), x1 = Math.floor(Math.max(this.x[a], this.x[b]) / C), y0 = Math.floor(Math.min(this.y[a], this.y[b]) / C), y1 = Math.floor(Math.max(this.y[a], this.y[b]) / C);
    this.segs.push(s);
    for (var i = x0; i <= x1; i++) for (var j = y0; j <= y1; j++) (g[i + ',' + j] = g[i + ',' + j] || []).push(s);
  };
  Graph.prototype.near = function (x, y, max, skip, good) {  // the closest segment: {s, x, y, d, t}
    var C = 512, r = Math.ceil(max / C), cx = Math.floor(x / C), cy = Math.floor(y / C), best = null;
    for (var i = -r; i <= r; i++) for (var j = -r; j <= r; j++) {
      var l = this.grid[(cx + i) + ',' + (cy + j)] || [];
      for (var k = 0; k < l.length; k++) {
        var s = l[k]; if (skip !== undefined && (s.a === skip || s.b === skip)) continue;
        if (good && !good(s)) continue;
        var ax = this.x[s.a], ay = this.y[s.a], dx = this.x[s.b] - ax, dy = this.y[s.b] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        var qx = ax + t * dx, qy = ay + t * dy, d = Math.hypot(qx - x, qy - y);
        if (d <= max && (!best || d < best.d)) best = { s: s, x: qx, y: qy, d: d, t: t };
      }
    }
    return best;
  };
  Graph.prototype.cut = function (hit) { var n = this.node(hit.x, hit.y); if (n !== hit.s.a && n !== hit.s.b) hit.s.cuts.push([hit.t, n]); return n; };
  Graph.prototype.link = function (o, mpu) {
    var self = this, H = [];
    function h(n) { if (H[n] === undefined) { var q = ll(self.x[n], self.y[n]), v = o.elev ? o.elev(q[0], q[1]) : null; H[n] = v === null ? NaN : v; } return H[n]; }
    this.adj = this.x.map(function () { return []; });
    this.segs.forEach(function (s) {
      var list = [s.a].concat(s.cuts.sort(function (p, q) { return p[0] - q[0]; }).map(function (c) { return c[1]; }), [s.b]);
      for (var i = 1; i < list.length; i++) {
        var a = list[i - 1], b = list[i]; if (a === b) continue;
        var d = Math.hypot(self.x[a] - self.x[b], self.y[a] - self.y[b]);
        // Very short pieces have no slope of their own: the height data is too coarse for that.
        var sl = o.elev ? (h(b) - h(a)) / Math.max(d * mpu, 25) : 0; if (!(Math.abs(sl) < 1)) sl = 0;
        self.adj[a].push([b, d, s, s.c + hill(sl, o)]); self.adj[b].push([a, d, s, s.c + hill(-sl, o)]);
      }
    });
  };
  // Parts of the street net that can be reached from each other; small islands (private yards) are no good as a start.
  function parts(g) {
    var id = new Int32Array(g.x.length).fill(-1), size = [], n = 0;
    for (var i = 0; i < id.length; i++) {
      if (id[i] >= 0) continue;
      var st = [i], c = 0; id[i] = n;
      while (st.length) { var u = st.pop(); c++; g.adj[u].forEach(function (e) { if (id[e[0]] < 0) { id[e[0]] = n; st.push(e[0]); } }); }
      size.push(c); n++;
    }
    return { id: id, size: size };
  }
  function search(g, s, t) {
    var dist = new Float64Array(g.x.length).fill(Infinity), from = new Array(g.x.length), done = new Uint8Array(g.x.length), heap = [];
    function push(f, n) { var i = heap.length; heap.push([f, n]); while (i) { var p = (i - 1) >> 1; if (heap[p][0] <= f) break; heap[i] = heap[p]; i = p; } heap[i] = [f, n]; }
    function pop() {
      var top = heap[0], last = heap.pop(); if (!heap.length) return top;
      var i = 0, n = heap.length;
      for (;;) { var c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; }
      heap[i] = last; return top;
    }
    function h(n) { return Math.hypot(g.x[n] - g.x[t], g.y[n] - g.y[t]); }
    dist[s] = 0; push(h(s), s);
    while (heap.length) {
      var u = pop()[1]; if (done[u]) continue; done[u] = 1;
      if (u === t) break;
      g.adj[u].forEach(function (e) { var d = dist[u] + e[1] * e[3]; if (d < dist[e[0]]) { dist[e[0]] = d; from[e[0]] = [u, e]; push(d + h(e[0]), e[0]); } });
    }
    if (!done[t]) return null;
    var path = [], n = t;
    while (n !== s) { path.push([n, from[n][1]]); n = from[n][0]; }
    return { start: s, path: path.reverse() };
  }

  var memo = {}, order = [];
  function tile(getTile, x, y) {
    var k = x + ',' + y;
    if (!memo[k]) {
      memo[k] = getTile(Z, x, y).then(function (b) { return b ? decode(b) : []; });
      memo[k].catch(function () { delete memo[k]; });
      order.push(k); if (order.length > 80) delete memo[order.shift()];
    }
    return memo[k];
  }
  function route(getTile, a, b, opt) {
    var o = opt || {};
    var A = px(a), B = px(b), mpu = 40075016.686 * Math.cos(a.lat * Math.PI / 180) / W;   // metres per unit
    if (Math.hypot(A[0] - B[0], A[1] - B[1]) * mpu > MAX_KM * 1000) return Promise.resolve(null);
    var pad = 500 / mpu, x0 = Math.floor((Math.min(A[0], B[0]) - pad) / EXT), x1 = Math.floor((Math.max(A[0], B[0]) + pad) / EXT), y0 = Math.floor((Math.min(A[1], B[1]) - pad) / EXT), y1 = Math.floor((Math.max(A[1], B[1]) + pad) / EXT);
    var jobs = [];
    for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) jobs.push({ x: x, y: y });
    return Promise.all(jobs.map(function (j) { return tile(getTile, j.x, j.y); })).then(function (tiles) {
      var g = new Graph(), ends = [];
      tiles.forEach(function (feats, i) {
        var ox = jobs[i].x * EXT, oy = jobs[i].y * EXT;
        feats.forEach(function (f) {
          var c = cost(f.p, o), st = f.p.kind_detail === 'steps'; if (!c) return;
          f.lines.forEach(function (l) {
            var prev = -1;
            for (var k = 1; k < l.length; k++) {
              var s = clip(l[k - 1], l[k]);                  // cut to the tile: neighbouring tiles overlap a little
              if (!s) { if (prev >= 0) ends.push(prev); prev = -1; continue; }
              var n0 = g.node(ox + s[0], oy + s[1]), n1 = g.node(ox + s[2], oy + s[3]);
              g.seg(n0, n1, c, f.p.name || '', st);
              if (prev !== n0) ends.push(n0);
              prev = n1;
            }
            if (prev >= 0) ends.push(prev);
          });
        });
      });
      if (!g.segs.length) return null;
      // A street that ends on the middle of another one is joined to it.
      ends.forEach(function (n) { var hit = g.near(g.x[n], g.y[n], 7, n); if (hit) { var m = g.cut(hit); if (m !== n) g.seg(n, m, 1, ''); } });
      // First without the two ends, to learn which streets hang together.
      g.link(o, mpu);
      var ps = parts(g), big = ps.size.indexOf(Math.max.apply(null, ps.size)), ok = function (s) { return ps.id[s.a] === big; }, snap = 250 / mpu;
      var start = g.near(A[0], A[1], snap, undefined, ok), end = g.near(B[0], B[1], snap, undefined, ok);
      if (!start || !end) return null;
      var sn = g.cut(start), en = g.cut(end);
      g.link(o, mpu);
      var r = search(g, sn, en);
      return r ? describe(g, r, A, B, mpu, start.d, end.d, o) : null;
    });
  }
  function clip(p, q) {
    var x0 = p[0], y0 = p[1], dx = q[0] - x0, dy = q[1] - y0, t0 = 0, t1 = 1, E = [[-dx, x0], [dx, EXT - x0], [-dy, y0], [dy, EXT - y0]];
    for (var i = 0; i < 4; i++) {
      var d = E[i][0], o = E[i][1];
      if (d === 0) { if (o < 0) return null; continue; }
      var r = o / d;
      if (d < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
    return t1 - t0 < 1e-9 ? null : [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
  }
  function describe(g, r, A, B, mpu, d0, d1, o) {
    var pts = [[g.x[r.start], g.y[r.start]]], len = 0, steps = [], names = [''], st = [false], stairs = 0;
    r.path.forEach(function (p) { pts.push([g.x[p[0]], g.y[p[0]]]); names.push(p[1][2].name); st.push(p[1][2].stairs); if (p[1][2].stairs) stairs += p[1][1] * mpu; len += p[1][1]; });
    for (var i = 1; i < pts.length; i++) {
      var d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]), cur = steps[steps.length - 1];
      // Off a named street into one without a name: said only when the way turns there.
      var off = cur && cur.name && !names[i] && turn(pts, i - 1) !== 'straight';
      if (!cur || off || (names[i] && names[i] !== cur.name) || (st[i] && !cur.stairs && d * mpu > 4)) steps.push({ name: names[i], m: 0, turn: steps.length ? turn(pts, i - 1) : '', i: i - 1, stairs: st[i] });
      steps[steps.length - 1].m += d * mpu;
    }
    // Very short pieces belong to the street before them.
    for (i = steps.length - 1; i > 0; i--) if (steps[i].m < 25 && !steps[i].stairs) { steps[i - 1].m += steps[i].m; steps.splice(i, 1); }
    for (i = steps.length - 1; i > 0; i--) if (steps[i].name === steps[i - 1].name && steps[i].stairs === steps[i - 1].stairs) { steps[i - 1].m += steps[i].m; steps.splice(i, 1); }
    var m = (len + d0 + d1) * mpu, line = [A].concat(pts, [B]).map(function (p) { var q = ll(p[0], p[1]); return [Math.round(q[0] * 1e6) / 1e6, Math.round(q[1] * 1e6) / 1e6]; });
    // Heights every 40 m; changes under 3 m are noise of the height data.
    var up = 0, down = 0, prof = [], walked = 0, next = 0, ref = null;
    for (i = 0; i < line.length; i++) {
      if (i) walked += Math.hypot((line[i][0] - line[i - 1][0]) * W / 360, (line[i][1] - line[i - 1][1]) * W / 360 / Math.cos(line[i][1] * Math.PI / 180)) * mpu;
      if (walked < next && i < line.length - 1) continue;
      next = walked + 40;
      var hh = o.elev ? o.elev(line[i][0], line[i][1]) : null; if (hh === null) continue;
      prof.push([walked, hh]);
      if (ref === null) ref = hh; else if (Math.abs(hh - ref) >= 3) { if (hh > ref) up += hh - ref; else down += ref - hh; ref = hh; }
    }
    function slope(i0, i1) {                               // of one step, over its whole length
      if (!o.elev) return '';
      var p = ll(pts[i0][0], pts[i0][1]), q = ll(pts[i1][0], pts[i1][1]), x = o.elev(p[0], p[1]), y = o.elev(q[0], q[1]), l = 0;
      for (var z = i0 + 1; z <= i1; z++) l += Math.hypot(pts[z][0] - pts[z - 1][0], pts[z][1] - pts[z - 1][1]) * mpu;
      var s = x === null || y === null || l < 50 ? 0 : (y - x) / l;
      return s > 0.1 ? 'steep' : s > 0.05 ? 'up' : s < -0.07 ? 'down' : '';
    }
    return {
      km: Math.round(m / 10) / 100, min: Math.max(1, Math.round(m / 1000 / KMH * 60 + up / 10)), up: Math.round(up), down: Math.round(down), stairs: Math.round(stairs), prof: prof, line: line,
      steps: steps.map(function (s, k) { return { name: s.name, m: Math.max(10, Math.round(s.m / 10) * 10), turn: s.turn, at: ll(pts[s.i][0], pts[s.i][1]), stairs: s.stairs, slope: slope(s.i, k + 1 < steps.length ? steps[k + 1].i : pts.length - 1) }; })
    };
  }
  // Direction change around point i, looking some metres back and ahead so small kinks do not count.
  function turn(pts, i) {
    var p = i, n = i, L = 60;
    while (p > 0 && Math.hypot(pts[i][0] - pts[p][0], pts[i][1] - pts[p][1]) < L) p--;
    while (n < pts.length - 1 && Math.hypot(pts[i][0] - pts[n][0], pts[i][1] - pts[n][1]) < L) n++;
    var a = Math.atan2(pts[i][1] - pts[p][1], pts[i][0] - pts[p][0]), b = Math.atan2(pts[n][1] - pts[i][1], pts[n][0] - pts[i][0]), d = (b - a) * 180 / Math.PI;
    while (d > 180) d -= 360; while (d < -180) d += 360;
    return Math.abs(d) < 35 ? 'straight' : d > 0 ? 'right' : 'left';           // y grows to the south, so a positive change is to the right
  }
  // Height in metres at a point from the grid of data/elev.bin ({x0, y0, step, w, h, d}), or null outside it.
  function elevAt(E, lng, lat) {
    if (!E) return null;
    var x = (lng * 3600 - E.x0) / E.step, y = (E.y0 - lat * 3600) / E.step, c = Math.floor(x), r = Math.floor(y);
    if (c < 0 || r < 0 || c >= E.w - 1 || r >= E.h - 1) return null;
    var i = r * E.w + c, u = x - c, w = y - r, d = E.d;
    return ((d[i] * (1 - u) + d[i + 1] * u) * (1 - w) + (d[i + E.w] * (1 - u) + d[i + E.w + 1] * u) * w) / 2;
  }
  var api = { route: route, elevAt: elevAt, MAX_KM: MAX_KM, _describe: describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RotaWalk = api;
})(typeof self !== 'undefined' ? self : this);
