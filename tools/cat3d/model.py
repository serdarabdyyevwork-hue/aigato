# The guide cat's body: five shapes on one skeleton, so every move (moves.py) fits all of them. Used by export.py.
# A shape is a sum of soft blobs (distance fields). The surfaces of the head and of the body become one closed mesh each; the body's blobs also say which bone moves which point.
# Axes: X right, Y back, Z up. The cat looks to -Y; at rest it stands on four legs. One unit is about 26 px in the app.
import math
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

HC = np.array([0.0, -0.98, 2.16])      # centre of the head at rest
BOWL = (0, -1.75, 0)                   # the food bowl stands in front of the cat

# ---------- The shapes ----------
# skull, cheek, jowl, pad (under the whiskers), chin, bridge (of the nose): blobs of the head, from its centre. nose: height; ear: base, tip, width.
# eye: distance from the middle, height, half width, half height, slant in degrees. body: width, length, height of the trunk. legs: thickness.
# tail: thickness from root to tip. tufts: pointed locks of hair as (bone, from, to, width); on the head they are given for one side only.
SARMAN = dict(
    skull=(1.05, .90, .85), cheek=((.50, -.26, -.30), (.56, .50, .42)), jowl=((0, -.12, -.44), (.64, .60, .36)), pad=((.15, -.80, -.315), (.225, .20, .165)),
    chin=((0, -.76, -.47), (.17, .16, .12)), bridge=((0, -.76, -.13), (.17, .18, .15)), nose=-.205, dz=0, ear=((.60, .06, .56), (.88, .10, 1.30), .41),
    eye=(.405, .045, .225, .262, 0), body=(1, 1, 1), legs=1, neck=1, tail=(.215, .20, .19, .185, .18, .175, .165, .13), tufts=[], h=.104)
def like(**k): d = dict(SARMAN); d.update(k); return d
SHAPES = dict(
    sarman=SARMAN,
    van=like(ear=((.60, .06, .56), (.90, .10, 1.36), .42), tail=(.22, .27, .31, .325, .315, .28, .20, .07), h=.098, tufts=[
        ('head', (.72, .02, -.18), (1.20, .08, -.34), .24), ('head', (.62, -.02, -.42), (1.02, .02, -.70), .23),
        ('chest', (0, -.80, 1.02), (0, -1.14, .70), .24), ('chest', (.17, -.78, 1.06), (.26, -1.08, .78), .21), ('chest', (-.17, -.78, 1.06), (-.26, -1.08, .78), .21)]),
    siyam=like(skull=(.97, .90, .82), cheek=((.42, -.30, -.30), (.46, .48, .38)), jowl=((0, -.14, -.42), (.56, .58, .34)), pad=((.14, -.86, -.32), (.205, .20, .155)), chin=((0, -.80, -.46), (.15, .15, .11)),
               bridge=((0, -.80, -.13), (.15, .20, .16)), ear=((.60, .06, .50), (1.06, .10, 1.32), .46), eye=(.385, .045, .235, .222, 13), body=(.86, .98, .90), legs=.86, neck=.86, tail=(.165, .15, .14, .135, .13, .12, .11, .085)),
    iran=like(skull=(1.08, .84, .88), cheek=((.58, -.20, -.30), (.60, .50, .48)), jowl=((0, -.10, -.44), (.72, .60, .40)), pad=((.16, -.70, -.24), (.22, .17, .15)), chin=((0, -.68, -.40), (.18, .15, .12)),
              bridge=((0, -.62, -.02), (.17, .15, .13)), nose=-.115, dz=.09, ear=((.64, .06, .50), (.84, .08, .98), .33), eye=(.43, .06, .235, .262, 0), body=(1.12, 1.02, 1.08), legs=1.16, neck=1.12,
              tail=(.24, .32, .385, .41, .40, .35, .25, .08), h=.094, tufts=[
        ('head', (.80, .05, -.06), (1.20, .12, -.12), .30), ('head', (.80, .00, -.28), (1.18, .06, -.46), .30), ('head', (.64, -.05, -.46), (.94, .00, -.78), .30), ('head', (.36, -.12, -.56), (.50, -.10, -.92), .28),
        ('chest', (0, -.84, 1.00), (0, -1.26, .62), .27), ('chest', (.22, -.80, 1.04), (.38, -1.16, .68), .25), ('chest', (-.22, -.80, 1.04), (-.38, -1.16, .68), .25),
        ('thigh.R', (.52, .55, .74), (.80, .66, .42), .24), ('thigh.L', (-.52, .55, .74), (-.80, .66, .42), .24)]),
    british=like(skull=(1.12, .92, .88), cheek=((.60, -.24, -.32), (.62, .54, .48)), jowl=((0, -.12, -.46), (.74, .62, .38)), pad=((.16, -.80, -.315), (.24, .20, .175)), ear=((.66, .06, .50), (.86, .08, 1.02), .36),
                 eye=(.42, .045, .235, .262, 0), body=(1.15, 1.03, 1.06), legs=1.15, neck=1.14, tail=(.255, .25, .24, .235, .23, .22, .205, .17)))
S = SARMAN                              # the shape being built
def use(name):
    global S
    S = SHAPES[name]

# ---------- Distance fields: how far each point of P is from a blob (minus: inside) ----------
def ell(P, c, r):
    r = np.asarray(r, float); q = P - np.asarray(c, float)
    k0 = np.linalg.norm(q / r, axis=1); k1 = np.maximum(np.linalg.norm(q / (r * r), axis=1), 1e-9)
    return k0 * (k0 - 1) / k1
def cone(P, a, b, r1, r2):
    a, b = np.asarray(a, float), np.asarray(b, float)
    ba = b - a; l2 = ba @ ba; rr = r1 - r2; a2 = l2 - rr * rr; il2 = 1 / l2
    pa = P - a; y = pa @ ba; z = y - l2; v = pa * l2 - y[:, None] * ba
    x2 = (v * v).sum(1); y2 = y * y * l2; z2 = z * z * l2; k = np.sign(rr) * rr * rr * x2
    return np.where(np.sign(z) * a2 * z2 > k, np.sqrt(x2 + z2) * il2 - r2,
           np.where(np.sign(y) * a2 * y2 < k, np.sqrt(x2 + y2) * il2 - r1, (np.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1))
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def mir(P): return np.column_stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]])
def ear_parts(q):
    b, t, r = np.array(S['ear'][0]), np.array(S['ear'][1]), S['ear'][2]; s = np.array([1, 1.35, 1.0]); e = q * s; k = r / .41; l = (t[2] - b[2]) / .74
    return (cone(e, b * s, t * s, r, .085) / 1.3, cone(e, (b + [-.03 * k, -.27 * k, .10 * l]) * s, (t + [-.03 * k, -.17 * k, -.24 * l]) * s, .29 * k, .03) / 1.3)     # the ear, and the hollow in it
def head_sdf(P):
    q = mir(P - HC); d = ell(q, (0, 0, 0), S['skull'])
    for n, k in (('cheek', .32), ('jowl', .25), ('pad', .11), ('chin', .09), ('bridge', .22)): d = smin(d, ell(q, *S[n]), k)
    for bone, a, b, r in S['tufts']:
        if bone == 'head': d = smin(d, cone(q, a, b, r, .07), .16)
    o, i = ear_parts(q)
    return smin(d, smax(o, -i, .09), .13)

J = {  # joints of the right side (+X); the left side is the mirror image
    'uarm': ((.30, -.52, 1.02), (.32, -.60, .60)), 'farm': ((.32, -.60, .60), (.32, -.60, .20)), 'paw': ((.32, -.60, .20), (.32, -.92, .12)),
    'thigh': ((.36, .62, 1.02), (.41, .42, .62)), 'shin': ((.41, .42, .62), (.41, .78, .24)), 'foot': ((.41, .78, .24), (.41, .36, .10)) }
TAIL = [np.array([0, 1.02 + .33 * i, 1.30 + .035 * i * i]) for i in range(8)]
def body_parts(P):
    """(bone, distance, softness of the join): the same blobs make the surface and say which bone moves it."""
    w, l, h = S['body']; g = S['legs']; n = S['neck']; T = S['tail']
    L = [('hips', ell(P, (0, .56, 1.06), (.64 * w, .60 * l, .61 * h)), .30), ('spine', ell(P, (0, .04, 1.02), (.62 * w, .72 * l, .58 * h)), .30), ('chest', ell(P, (0, -.48, 1.10), (.59 * w, .58 * l, .62 * h)), .30),
         ('neck', cone(P, (0, -.60, 1.30), (0, -.90, 1.78), .47 * n, .42 * n), .25)]
    for s, sx in (('R', 1), ('L', -1)):
        q = P * [sx, 1, 1]
        L += [('uarm.' + s, cone(q, *J['uarm'], .27 * g, .215 * g), .20), ('farm.' + s, cone(q, *J['farm'], .215 * g, .185 * g), .10), ('paw.' + s, ell(q, (.32, -.70, .155), (.215 * g, .28 * (.5 + .5 * g), .155)), .12),
              ('thigh.' + s, ell(q, (.37, .55, .82), (.31 * g, .42, .42)), .22), ('shin.' + s, cone(q, *J['shin'], .235 * g, .165 * g), .16), ('foot.' + s, ell(q, (.41, .56, .145), (.205 * g, .33 * (.5 + .5 * g), .145)), .12)]
    for bone, a, b, r in S['tufts']:
        if bone != 'head': L.append((bone, cone(P, a, b, r, .05), .14))
    for i in range(7): L.append(('tail%d' % (i + 1), cone(P, TAIL[i], TAIL[i + 1], T[i], T[i + 1]), .16 if i == 0 else 1e-4))
    return L
def body_sdf(P):
    d = None
    for _, f, k in body_parts(P): d = f if d is None else smin(d, f, k)
    return d

# ---------- Surface ----------
def surface(f, lo, hi, h, bend=lambda P: P, relax=6):
    """A mesh of even quads where f is 0 (surface nets), then pulled onto f and evened out. bend moves the points of the grid. Returns points and quads."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); n = np.ceil((hi - lo) / h).astype(int) + 1
    lo = lo.copy(); lo[0] = -(n[0] - 1) * h / 2                     # the grid is centred on x = 0, so left and right are alike
    G = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    V = np.concatenate([f(bend(G[i:i + 200000])) for i in range(0, len(G), 200000)]).reshape(n); I = V < 0
    acc = np.zeros(tuple(n - 1) + (3,)); cnt = np.zeros(tuple(n - 1))
    for a in range(3):
        s0 = [slice(None)] * 3; s1 = [slice(None)] * 3; s0[a] = slice(0, -1); s1[a] = slice(1, None)
        v0, v1 = V[tuple(s0)], V[tuple(s1)]; cr = (v0 < 0) != (v1 < 0); t = np.where(cr, v0 / np.where(cr, v0 - v1, 1), 0)
        b, c = [x for x in range(3) if x != a]
        for db in (0, 1):
            for dc in (0, 1):
                s = [slice(None)] * 3; s[b] = slice(db, db + n[b] - 1); s[c] = slice(dc, dc + n[c] - 1); s = tuple(s)
                m = cr[s]; cnt += m; off = np.zeros(acc.shape); off[..., a] = t[s]; off[..., b] = db; off[..., c] = dc; acc += off * m[..., None]
    act = cnt > 0; idx = -np.ones(act.shape, int); idx[act] = np.arange(act.sum())
    P = bend(lo + (np.argwhere(act) + acc[act] / cnt[act][:, None]) * h); F = []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3; s0 = [slice(None)] * 3; s1 = [slice(None)] * 3; s0[a] = slice(0, -1); s1[a] = slice(1, None)
        i0, i1 = I[tuple(s0)], I[tuple(s1)]
        for sgn, m in ((1, i0 & ~i1), (-1, ~i0 & i1)):
            e = np.argwhere(m); e = e[(e[:, b] > 0) & (e[:, c] > 0) & (e[:, b] < n[b] - 1) & (e[:, c] < n[c] - 1)]
            def cell(db, dc): q = e.copy(); q[:, b] -= db; q[:, c] -= dc; return idx[q[:, 0], q[:, 1], q[:, 2]]
            Q = np.column_stack([cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)]); F.append(Q if sgn > 0 else Q[:, ::-1])
    F = np.concatenate(F)
    def pull(P):
        for _ in range(3):
            d = f(P); g = np.stack([(f(P + e) - f(P - e)) / 2e-3 for e in np.eye(3) * 1e-3], 1)
            P = P - np.clip(d, -h, h)[:, None] * g / np.maximum((g * g).sum(1), .05)[:, None]
        return P
    P = pull(P); E = np.concatenate([F[:, [i, (i + 1) % 4]] for i in range(4)])
    for _ in range(relax):
        A = np.zeros_like(P); C = np.zeros(len(P)); np.add.at(A, E[:, 0], P[E[:, 1]]); np.add.at(C, E[:, 0], 1); np.add.at(A, E[:, 1], P[E[:, 0]]); np.add.at(C, E[:, 1], 1)
        P = pull(P * .4 + A / C[:, None] * .6)
    return P, F

def add_mesh(name, P, F):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in P], [], [tuple(int(i) for i in f) for f in F]); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob
def weigh(ob, W):
    """W: {bone: weight of every point}. The four strongest bones of a point stay."""
    names = list(W); A = np.stack([W[n] for n in names], 1); o = np.argsort(-A, 1)[:, :4]; T = np.take_along_axis(A, o, 1); T[T < .02 * T[:, :1]] = 0; T /= T.sum(1, keepdims=True)
    g = {n: ob.vertex_groups.new(name=n) for n in names}
    for v in range(len(A)):
        for j in range(T.shape[1]):
            if T[v, j] > 0: g[names[o[v, j]]].add([v], float(T[v, j]), 'REPLACE')

# ---------- Parts ----------
def front(x, z):
    """The point of the head's front at x, z (from its centre), and the direction the surface faces there."""
    o = HC + np.array([x, -2.4, z]); t = 0.0
    for _ in range(80): t += float(head_sdf((o + [0, t, 0])[None])[0]) * .8
    p = o + [0, t, 0]; g = np.array([float(head_sdf((p + e)[None])[0] - head_sdf((p - e)[None])[0]) for e in np.eye(3) * 1e-3]); return p, g / np.linalg.norm(g)
def eye_place(side):
    x, z = S['eye'][:2]; p, g = front(x * side, z); n = g * .55 + np.array([0, -1, 0]) * .45; return p, n / np.linalg.norm(n)     # turned to the front, so both eyes look at you
def eye_mesh(side):
    """A dome with (x, z) as its uv: iris, pupil and eyelids are painted on it by cat3d.js."""
    _, _, RX, RZ, slant = S['eye']; p, n = eye_place(side); r = np.cross([0, 0, 1.0], n); r /= np.linalg.norm(r); u = np.cross(n, r); a = math.radians(slant) * side; r, u = r * math.cos(a) + u * math.sin(a), u * math.cos(a) - r * math.sin(a)
    V, F, UV = [], [], []; A, B = 28, 9
    for j in range(B + 1):
        th = j / B * math.pi * .5
        for i in range(A if j else 1):
            ph = i / A * 2 * math.pi; x, z, y = math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)
            V.append(p - n * .045 + r * x * RX + u * z * RZ + n * y * .125); UV.append((x, z))
    ring = lambda j, i: 0 if j == 0 else 1 + (j - 1) * A + i % A
    for j in range(B):
        for i in range(A): F.append((0, ring(1, i), ring(1, i + 1)) if j == 0 else (ring(j, i), ring(j + 1, i), ring(j + 1, i + 1), ring(j, i + 1)))
    ob = add_mesh('eye.' + ('R' if side > 0 else 'L'), V, F); at = ob.data.attributes.new('uv', 'FLOAT2', 'POINT'); at.data.foreach_set('vector', np.array(UV, np.float32).ravel()); return ob
def whiskers():
    V, F = [], []
    for s in (1, -1):
        for z, dz, l in ((-.24, .10, .78), (-.32, -.02, .84), (-.40, -.15, .74)):
            y = front(s * .27, z + S['dz'])[0][1] - HC[1]; a = HC + [s * .27, y, z + S['dz']]; m = HC + [s * (.27 + l * .55), y + .02, z + S['dz'] + dz * .4 + .03]; b = HC + [s * (.27 + l), y + .23, z + S['dz'] + dz]; o = len(V)
            for i in range(6): t = i / 5; c = a * (1 - t) ** 2 + 2 * m * t * (1 - t) + b * t * t; w = .013 * (1 - t) + .002; V += [c + [0, 0, w], c - [0, 0, w]]
            F += [(o + 2 * i, o + 2 * i + 1, o + 2 * i + 3, o + 2 * i + 2) for i in range(5)]
    return add_mesh('whiskers', V, F)
def lathe(name, c, profile, n, sy=1.0, tilt=0, closed=False):
    """A round thing: the outline (radius, height) turned about its axis."""
    V, F = [], []; m = len(profile); M = Matrix.Rotation(tilt, 3, 'X')
    for i in range(n):
        a = i / n * 2 * math.pi
        for j, (r, z) in enumerate(profile):
            V.append(tuple(M @ Vector((r * math.cos(a), r * math.sin(a) * sy, z)) + Vector(c)))
            if j < m - 1 or closed: F.append((i * m + j, ((i + 1) % n) * m + j, ((i + 1) % n) * m + (j + 1) % m, i * m + (j + 1) % m))
    ob = add_mesh(name, V, F); bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free(); return ob
def ball(name, c, r, n=16, m=10): return lathe(name, c, [(r[0] * math.sin(j / m * math.pi), r[2] * math.cos(j / m * math.pi)) for j in range(m + 1)], n, r[1] / r[0])

# ---------- Skeleton ----------
def rig():
    arm = bpy.data.armatures.new('CatRig'); ob = bpy.data.objects.new('CatRig', arm); bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); E = arm.edit_bones
    def b(n, h, t, par=None, deform=True, up=(0, 0, 1)):
        e = E.new(n); e.head = h; e.tail = t; e.align_roll(Vector(up)); e.use_deform = deform
        if par: e.parent = E[par]
    b('root', (0, 0, 0), (0, -.4, 0)); b('hips', (0, .62, 1.06), (0, .22, 1.04), 'root'); b('spine', (0, .22, 1.04), (0, -.22, 1.08), 'hips'); b('chest', (0, -.22, 1.08), (0, -.62, 1.24), 'spine')
    b('neck', (0, -.62, 1.24), (0, -.90, 1.62), 'chest'); h = tuple(HC + [0, .10, -.52]); b('head', h, (0, h[1], h[2] + .9), 'neck', up=(0, 1, 0))
    for s, x in (('R', 1), ('L', -1)):
        m = lambda p: (p[0] * x, p[1], p[2])
        b('ear.' + s, m(HC + SARMAN['ear'][0]), m(HC + SARMAN['ear'][1]), 'head', up=(0, 1, 0)); p = HC + [.405 * x, -.80, .045]; b('eye.' + s, p, p + [0, -.2, 0], 'head')
        b('uarm.' + s, *map(m, J['uarm']), 'chest', up=(0, 1, 0)); b('farm.' + s, *map(m, J['farm']), 'uarm.' + s, up=(0, 1, 0)); b('paw.' + s, *map(m, J['paw']), 'farm.' + s)
        b('thigh.' + s, *map(m, J['thigh']), 'hips', up=(0, 1, 0)); b('shin.' + s, *map(m, J['shin']), 'thigh.' + s, up=(0, 1, 0)); b('foot.' + s, *map(m, J['foot']), 'shin.' + s)
        # Handles: a paw stays where its handle is, and the leg follows (inverse kinematics).
        b('c_paw.' + s, *map(m, J['paw']), 'root', False); b('c_foot.' + s, *map(m, J['foot']), 'root', False)
    for i in range(7): b('tail%d' % (i + 1), TAIL[i], TAIL[i + 1], 'hips' if i == 0 else 'tail%d' % i)
    b('bowl', BOWL, (0, BOWL[1], .3), 'root', up=(0, 1, 0)); b('food', (0, BOWL[1], .10), (0, BOWL[1], .4), 'bowl', up=(0, 1, 0))      # cat3d.js makes them grow and shrink
    b('c_head', h, (0, h[1], h[2] + .9), 'root', False, (0, 1, 0))
    bpy.ops.object.mode_set(mode='POSE')
    for s in 'RL':
        for tip, ctl, end in (('farm.', 'c_paw.', 'paw.'), ('shin.', 'c_foot.', 'foot.')):
            c = ob.pose.bones[tip + s].constraints.new('IK'); c.target = ob; c.subtarget = ctl + s; c.chain_count = 2; c.iterations = 60
            c = ob.pose.bones[end + s].constraints.new('COPY_ROTATION'); c.target = ob; c.subtarget = ctl + s
    c = ob.pose.bones['head'].constraints.new('COPY_ROTATION'); c.target = ob; c.subtarget = 'c_head'
    for p in ob.pose.bones: p.rotation_mode = 'QUATERNION'
    for s in 'RL':
        for n, k in (('uarm.', .3), ('farm.', .3), ('thigh.', .12), ('shin.', .12)): ob.pose.bones[n + s].ik_stretch = k      # short arms still reach the face
        for n in ('paw.', 'foot.'): arm.bones[n + s].inherit_scale = 'NONE'
    bpy.ops.object.mode_set(mode='OBJECT'); return ob

def along_tail(P):
    """The grid follows the tail and is finer where the tail is thin, so a thin tail is as round as a thick one. Ahead of the tail nothing moves."""
    y = P[:, 1]; ys = [t[1] for t in TAIL]; s = np.interp(y, ys, [1] + [min(1, max(.4, 4.5 * t)) for t in S['tail'][1:]])
    return np.column_stack([P[:, 0] * s, y, np.interp(y, ys, [t[2] for t in TAIL]) + (P[:, 2] - TAIL[0][2]) * s])
def build(name='sarman'):
    """The skeleton and the parts of one cat, bound to it."""
    use(name); bpy.ops.wm.read_factory_settings(use_empty=True); h = S['h']; m = 1.65 if S['tufts'] else 1.35; r = max(S['tail']); arm = rig(); obs = {}
    HP, HF = surface(head_sdf, HC + [-m, -1.25, -1.25], HC + [m, 1.15, 1.65], h); BP, BF = surface(body_sdf, (-1.15, -1.55, -.1), (1.15, 3.6 + r, 2.5), h * 1.04, along_tail)
    q = mir(HP - HC); o, _ = ear_parts(q); lo = S['ear'][0][2] + .10; e = np.clip((q[:, 2] - lo - .10 * (.6 - q[:, 0])) / .30, 0, 1); e = e * e * (3 - 2 * e) * (o < .12)
    obs['head'] = add_mesh('head', HP, HF); weigh(obs['head'], {'head': 1 - e + 1e-6, 'ear.R': np.where(HP[:, 0] > 0, e, 0), 'ear.L': np.where(HP[:, 0] < 0, e, 0)})
    parts = body_parts(BP); D = np.stack([p[1] for p in parts], 1); D -= D.min(1, keepdims=True); W = {}
    for i, p in enumerate(parts): W[p[0]] = W.get(p[0], 0) + np.exp(-D[:, i] / .095)
    t = np.clip((BP[:, 2] - 1.55) / .35, 0, 1) * (BP[:, 1] < 0); W['head'] = t * 3; W['neck'] = W['neck'] * (1 - .7 * t)      # the end of the neck, inside the head, turns with it
    obs['body'] = add_mesh('body', BP, BF); weigh(obs['body'], W)
    for s, n in ((1, 'R'), (-1, 'L')): obs['eye.' + n] = eye_mesh(s); weigh(obs['eye.' + n], {'eye.' + n: np.ones(len(obs['eye.' + n].data.vertices))})
    obs['whiskers'] = whiskers(); obs['nose'] = ball('nose', front(0, S['nose'])[0] + [0, -.02, 0], (.105, .06, .070)); n = S['neck']
    obs['collar'] = lathe('collar', (0, -.80, 1.485), [(.50 * n + .053 * math.cos(j / 5 * math.pi), .106 * math.sin(j / 5 * math.pi)) for j in range(10)], 36, tilt=math.radians(33), closed=True); obs['bell'] = ball('bell', (0, -.80 - .435 * n, 1.13), (.13, .13, .13))
    obs['bowl'] = lathe('bowl', BOWL, [(0, .01), (.40, .01), (.48, .03), (.58, .31), (.555, .345), (.51, .33), (.44, .12), (0, .10)], 28); obs['food'] = lathe('food', BOWL, [(.48, .16), (.42, .27), (.27, .34), (0, .37)], 20)
    for k, bone in (('whiskers', 'head'), ('nose', 'head'), ('collar', 'neck'), ('bell', 'neck'), ('bowl', 'bowl'), ('food', 'food')): weigh(obs[k], {bone: np.ones(len(obs[k].data.vertices))})
    for ob in obs.values(): ob.parent = arm; ob.modifiers.new('Armature', 'ARMATURE').object = arm
    return arm, obs
