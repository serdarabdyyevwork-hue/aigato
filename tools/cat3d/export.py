# Writes the 3D cat that cat3d.js plays: data/cat3d/moves.bin (skeleton and moves) and data/cat3d/<shape>.bin (one body each).
# Run with Blender 5.3 or later, for all of it or only for what you name:
#   blender -b --factory-startup --python tools/cat3d/export.py -- moves sarman van siyam iran british
# It also prints a check of every move: its lowest point (the ground is 0) and how far a leg missed its paw.
# File: gzip of [version, length of the header] as 32-bit numbers, the header (JSON), then 16-bit numbers: all low bytes, then all high bytes.
# Every row of numbers holds differences from the one before (small numbers pack well); cat3d.js adds them up again. Raise VERSION in both files when this changes,
# and when a move or a bone gets another name: for a while a phone may hold the old files next to the new code.
import gzip, json, os, struct, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import bpy
import numpy as np
from mathutils import Vector
import model as M, moves

VERSION, OUT = 1, os.path.join(HERE, '..', '..', 'data', 'cat3d')
PART = {'head': 0, 'body': 1, 'eye.R': 2, 'eye.L': 3, 'nose': 4, 'collar': 5, 'bell': 6, 'whiskers': 7, 'bowl': 8, 'food': 9}
def bones(arm):
    """Bones that move the mesh, every parent before its children: both kinds of file count them in this order."""
    out, todo = [], [b for b in arm.data.bones if b.use_deform and not b.parent]
    while todo: b = todo.pop(0); out.append(b); todo += [c for c in b.children if c.use_deform]
    return out
def write(name, head, rows):
    d = np.concatenate([np.diff(np.asarray(r, np.int64).ravel(), prepend=0) for r in rows]).astype('<i2').view('u1'); h = json.dumps(head, separators=(',', ':')).encode()
    data = gzip.compress(struct.pack('<II', VERSION, len(h)) + h + d[0::2].tobytes() + d[1::2].tobytes(), 9, mtime=0); os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name + '.bin'), 'wb') as f: f.write(data)
    print('%s.bin: %.1f KB' % (name, len(data) / 1024))

def mesh(name):
    arm, obs = M.build(name); ix = {b.name: i for i, b in enumerate(bones(arm))}; P, U, A, I, W, F, base = [], [], [], [], [], [], 0
    for k, ob in obs.items():
        me = ob.data; n = len(me.vertices); gn = [g.name for g in ob.vertex_groups]; i4 = np.zeros((n, 4), int); w4 = np.zeros((n, 4)); uv = np.zeros((n, 2))
        for v in me.vertices:
            for j, g in enumerate(sorted(v.groups, key=lambda g: -g.weight)[:4]): i4[v.index, j] = ix[gn[g.group]]; w4[v.index, j] = g.weight
        if 'uv' in me.attributes: uv = np.array([a.vector[:] for a in me.attributes['uv'].data])
        P.append([v.co[:] for v in me.vertices]); U.append(uv); A.append(np.full(n, PART[k])); I.append(i4); W.append(np.round(w4 / w4.sum(1, keepdims=True) * 255)); F += [[base + p.vertices[min(j, len(p.vertices) - 1)] for j in range(4)] for p in me.polygons]; base += n
    P, U, A, I, W, F = map(np.concatenate, (P, U, A, I, W, [F])); S = M.S; b, t, r = S['ear']; k = r / .41; l = (t[2] - b[2]) / .74
    # paint: where cat3d.js paints what has no shape of its own: the inside of the ear (a line and its width) and how much higher the muzzle sits.
    ear = [b[0] + .015 * k, b[2] + .27 * l, t[0] - .012 * k, t[2] - .085 * l, .165 * k]
    write(name, dict(verts=len(P), quads=len(F), paint=dict(ear=[round(float(x), 3) for x in ear], dz=S['dz'])), [*np.round(P * 1000).T, *np.round(np.clip(U, -1, 1) * 127).T, A, *I.T, *W.T[1:], *F.T])
    print('  %d points, %d quads' % (len(P), len(F)))

def all_moves():
    arm, obs = M.build('sarman'); order = bones(arm); par = [next((i for i, b in enumerate(order) if b == o.parent), -1) for o in order]; pb = arm.pose.bones; rows, clips = [], {}
    for b in order: b.inherit_scale = 'NONE'
    def pose(fn, t):
        moves.set_pose(arm, fn(t)); bpy.context.view_layer.update(); return [(Vector(l), q.copy(), np.array(s)) for l, q, s in (pb[b.name].matrix.decompose() for b in order)]
    def lowest():
        dg = bpy.context.evaluated_depsgraph_get(); z = []
        for k in ('body', 'head'): e = obs[k].evaluated_get(dg); m = e.to_mesh(); c = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', c); e.to_mesh_clear(); z.append(c[2::3].min())
        return min(z)
    for name, (fn, L, fps, loop) in moves.CLIPS.items():
        n = max(2, round(L * fps)) + (0 if loop else 1); frames, low, miss, moving = [], [], [], ''
        for i in range(n):
            frames.append(pose(fn, i / (n if loop else n - 1) * L)); miss.append(max((pb[a + s].tail - pb[c + s].head).length for s in 'RL' for a, c in (('farm.', 'c_paw.'), ('shin.', 'c_foot.'))))
            if i % 3 == 0: low.append(lowest())
        for b, p in enumerate(par):
            T, R, S, last = [], [], [], None
            for f in frames:
                l, q, s = f[b]
                if p >= 0: pl, pq, _ = f[p]; l, q = pq.inverted() @ (l - pl), pq.inverted() @ q
                if last is not None and last.dot(q) < 0: q = -q
                last = q; T.append(l[:]); R.append(q[:]); S.append(s)
            for v, scale, still in ((T, 2000, .004), (R, 8000, .0015), (S, 4000, .004)):       # place, turn (w first), size
                v = np.array(v); go = np.ptp(v, axis=0).max() >= still; moving += '01'[int(go)]; rows += list(np.round((v if go else v[:1]) * scale).T)
        clips[name] = dict(L=L, n=n, loop=loop, go=moving); print('%-8s %3d frames  lowest %.3f to %.3f  leg misses paw by %.3f' % (name, n, min(low), max(low), max(miss)))
    write('moves', dict(bones=[b.name for b in order], parent=par, rest=[[round(x, 5) for x in (*b.matrix_local.translation, *b.matrix_local.to_quaternion())] for b in order], walk=moves.WALK_V, clips=clips), rows)

for what in sys.argv[sys.argv.index('--') + 1:]: all_moves() if what == 'moves' else mesh(what)
