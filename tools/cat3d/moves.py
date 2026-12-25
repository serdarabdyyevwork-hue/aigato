# The guide cat's moves. A clip is a function of time (seconds) that gives a pose. Used by export.py; cat3d.js plays them.
# Angles are degrees in the world's axes: (nose up, turn towards +X, lean towards +X). A paw is held in place and the leg follows it.
import math
from mathutils import Matrix, Vector
S, C, TAU = math.sin, math.cos, 2 * math.pi
def Q(p=0, y=0, r=0): return Matrix.Rotation(math.radians(y), 3, 'Z') @ Matrix.Rotation(-math.radians(p), 3, 'X') @ Matrix.Rotation(math.radians(r), 3, 'Y')

# ---------- Poses ----------
# hips: how far the hips move; hipr, spine, chest, neck: bends; head: where the head points, whatever the body does. paw, foot: how far each goes, ..r: its angle.
# tpsi, teps: direction of each tail bone (turn, height). sbody: fullness of the trunk (width, length, height). air: the cat is off its feet, rolled this far about its length.
Z3 = (0, 0, 0)
STAND = dict(hips=Z3, hipr=Z3, spine=Z3, chest=Z3, neck=Z3, head=Z3, earR=Z3, earL=Z3, pawR=Z3, pawL=Z3, footR=Z3, footL=Z3, pawRr=Z3, pawLr=Z3, footRr=Z3, footLr=Z3,
             tpsi=[0] * 7, teps=[18, 38, 58, 76, 92, 106, 118], sbody=(1, 1, 1))
def mk(base, **k): d = dict(base); d.update(k); return d
def add(a, *b): return tuple(sum(x) for x in zip(a, *b))
def hand(x, y, z, side=1): return (x - .32 * side, y + .60, z - .20)      # a front paw's wrist at this very place
SIT = mk(STAND, hips=(0, -.10, -.50), hipr=(44, 0, 0), spine=(-6, 0, 0), chest=(-10, 0, 0), neck=(-14, 0, 0),
         pawR=(-.06, .20, 0), pawL=(.06, .20, 0), footR=(.15, -.42, 0), footL=(-.15, -.42, 0), footRr=(0, 14, 0), footLr=(0, -14, 0), tpsi=[30, 62, 88, 108, 122, 128, 120], teps=[-6, -2, 4, 16, 40, 66, 92])
def set_pose(arm, P):
    pb, bn = arm.pose.bones, arm.data.bones; W = {}; R = lambda n: bn[n].matrix_local.to_3x3(); I = Matrix.Identity(3)
    def rot(n, world, parent): W[n] = world; q = (R(n).inverted() @ parent.inverted() @ world @ R(n)).to_quaternion(); q0 = pb[n].rotation_quaternion; pb[n].rotation_quaternion = -q if q.dot(q0) < 0 else q
    def loc(n, v): pb[n].location = R(n).inverted() @ Vector(v)
    hq = Q(*P['hipr']); loc('hips', P['hips']); rot('hips', hq, I); rot('spine', hq @ Q(*P['spine']), hq); rot('chest', W['spine'] @ Q(*P['chest']), W['spine']); rot('neck', W['chest'] @ Q(*P['neck']), W['chest']); rot('c_head', Q(*P['head']), I)
    for s in 'RL':
        rot('ear.' + s, Q(*P['ear' + s]), I)
        for c, k in (('c_paw.', 'paw'), ('c_foot.', 'foot')):
            a = P[k + s + 'r'][0]; lift = 0 if P.get('air') else max(0, S(-math.radians(a))) * (.30 if k == 'paw' else .42)      # toes pointing down stay above the ground
            loc(c + s, add(P[k + s], (0, 0, lift))); rot(c + s, Q(*P[k + s + 'r']), I)
    par = hq
    for i in range(7):
        n = 'tail%d' % (i + 1); e0 = math.asin((R(n) @ Vector((0, 1, 0))).z)
        w = Matrix.Rotation(-math.radians(P['tpsi'][i]), 3, 'Z') @ Matrix.Rotation(math.radians(P['teps'][i]), 3, 'X') @ Q(0, 0, P.get('air', 0)) @ Matrix.Rotation(-e0, 3, 'X'); rot(n, w, par); par = w
    for n in ('hips', 'spine', 'chest'): pb[n].scale = P['sbody']

# ---------- From key poses to a smooth move ----------
KEYS = list(STAND)
LAG = {'tpsi': .10, 'teps': .10, 'earR': .05, 'earL': .05, 'head': .03}      # these follow the body a little later (seconds)
def track(keys, loop=False):
    """keys: [(time, pose)]. Every number goes through its keys smoothly and never beyond them."""
    T = [k[0] for k in keys]; V = [[float(x) for k in KEYS for x in p[k]] for _, p in keys]; n = len(T); N = len(V[0]); M = [[0.0] * N for _ in T]; L = T[-1]
    for c in range(N):
        d = [(V[i + 1][c] - V[i][c]) / (T[i + 1] - T[i]) for i in range(n - 1)]
        for i in range(1, n - 1): M[i][c] = 0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
        if loop and d[0] * d[-1] > 0: M[0][c] = M[-1][c] = 2 * d[0] * d[-1] / (d[0] + d[-1])
    lag = [LAG.get(k, 0) + (.028 * i if k in ('tpsi', 'teps') else 0) for k in KEYS for i in range(len(STAND[k]))]
    def f(t):
        out = []; P = {}
        for c in range(N):
            u = t - lag[c]; u = u % L if loop else min(max(u, T[0]), L); i = 0
            while i < n - 2 and u > T[i + 1]: i += 1
            h = T[i + 1] - T[i]; s = (u - T[i]) / h; a, b = V[i][c], V[i + 1][c]
            out.append((2 * s ** 3 - 3 * s * s + 1) * a + (s ** 3 - 2 * s * s + s) * h * M[i][c] + (3 * s * s - 2 * s ** 3) * b + (s ** 3 - s * s) * h * M[i + 1][c])
        for k in KEYS: P[k] = tuple(out[:len(STAND[k])]); out = out[len(STAND[k]):]
        return P
    return f
def smooth(a, b, x): x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x)
def breath(P, w, depth=.022): b = S(w); return mk(P, sbody=(P['sbody'][0] * (1 + depth * .55 * b), P['sbody'][1], P['sbody'][2] * (1 + depth * b)))
def wag(P, w, turn, lift=0, stiff=2):
    """The tail swings from its root; the tip goes furthest and comes last."""
    return mk(P, tpsi=[p + turn * ((i + 1) / 7) ** stiff * S(w - .5 * i) for i, p in enumerate(P['tpsi'])], teps=[e + lift * (i / 6) ** 2 * S(w - .5 * i + 1) for i, e in enumerate(P['teps'])])

# ---------- Sitting ----------
def sit(t, L=4.0):
    w = TAU * t / L; b = S(2 * w)                       # two breaths
    return mk(SIT, sbody=(1 + .012 * b, 1, 1 + .022 * b), hips=add(SIT['hips'], (.012 * S(w), 0, .006 * b)), chest=add(SIT['chest'], (.8 * b, 0, 0)), head=(1.2 * S(2 * w - .6), 2.5 * S(w), 2.0 * S(w + .8)),
              tpsi=[p + 9 * (i + 1) / 7 * S(w - .55 * i) for i, p in enumerate(SIT['tpsi'])], teps=[e + (i / 6) ** 2 * 15 * S(w - .5 * i + 1.0) for i, e in enumerate(SIT['teps'])], earR=(0, 0, 1.5 * b), earL=(0, 0, -1.5 * b))
def purr(t, L=1.5):                                      # kneads with its front paws, one after the other
    w = TAU * t / L; r, l = max(0, S(w)), max(0, -S(w))
    return mk(SIT, sbody=(1.02, 1, 1.02 + .02 * S(2 * w)), hipr=add(SIT['hipr'], (0, 0, 2.2 * S(w))), chest=add(SIT['chest'], (0, 2 * S(w), -5 * S(w))), head=(6 + 2 * S(2 * w), 3 * S(w), 8 * S(w + .4)), pawR=add(SIT['pawR'], (0, -.05 * r, .16 * r)), pawL=add(SIT['pawL'], (0, -.05 * l, .16 * l)), pawRr=(-22 * r, 0, 0), pawLr=(-22 * l, 0, 0),
              earR=(-4, 0, 7), earL=(-4, 0, -7), tpsi=[p + 14 * (i + 1) / 7 * S(w - .5 * i) for i, p in enumerate(SIT['tpsi'])], teps=[e + (i / 6) ** 2 * 18 * S(w - .5 * i) for i, e in enumerate(SIT['teps'])])
UP = mk(SIT, pawR=hand(.40, -1.10, 1.10), pawRr=(55, 0, -6), chest=(-8, 0, -4))
UPL = mk(SIT, pawL=hand(-.38, -1.06, 1.02, -1), pawLr=(50, 0, 6), chest=(-8, 0, 3))
_talk = track([(0, SIT), (.55, SIT), (.95, UP), (1.25, mk(UP, pawR=hand(.52, -1.12, .98), head=(-3, 4, 4))), (1.55, mk(UP, pawR=hand(.44, -1.16, 1.14), head=(3, 5, 5))), (2.10, SIT), (2.75, mk(SIT, head=(2, -6, -4))), (3.15, mk(UPL, head=(3, -5, -4))), (3.50, mk(UPL, pawL=hand(-.48, -1.10, .92, -1), head=(-3, -5, -4))), (4.05, SIT), (4.8, SIT)], True)
def talk(t): return wag(breath(_talk(t), TAU * t / 1.6), TAU * t / 2.4, 16, 14)
THINK = mk(SIT, head=(8, -10, -9), chest=(-8, 0, -3), pawR=hand(.20, -1.14, 1.42), pawRr=(72, 0, -14), earR=(4, 0, 4), earL=(-6, 0, -8))
def think(t, L=3.6): w = TAU * t / L; return wag(breath(mk(THINK, head=add(THINK['head'], (1.5 * S(w), 2 * S(w + 1), 2.5 * S(w))), pawR=add(THINK['pawR'], (0, 0, .025 * S(2 * w)))), 2 * w), w, 20, 26)
LISTEN = mk(SIT, hipr=(44, 0, 5), chest=(-10, 0, 7), neck=(-24, 0, 4), head=(-2, 10, 17), pawR=hand(1.24, -1.12, 1.98), pawRr=(112, 0, 6), earR=(10, 0, 10), earL=(4, 0, -4))
def listen(t, L=2.8): w = TAU * t / L; return wag(breath(mk(LISTEN, head=add(LISTEN['head'], (1.5 * S(2 * w), 0, 2 * S(w))), pawR=add(LISTEN['pawR'], (.02 * S(w), 0, .03 * S(w)))), 2 * w), 2 * w, 14, 12)
LICK = mk(SIT, chest=(-14, 0, 4), head=(-30, 12, 6), pawR=hand(.16, -1.10, 1.22), pawRr=(95, 0, -10), earR=(-6, 0, 8), earL=(-6, 0, -8)); LICK2 = mk(LICK, head=(-21, 12, 7), pawR=hand(.17, -1.12, 1.16))
RUB = mk(LICK, chest=(-12, 0, 6), head=(-18, 5, 17), pawR=hand(.62, -1.24, 1.70), pawRr=(128, 0, -24), earR=(-24, 0, 22)); RUB2 = mk(RUB, head=(-25, 8, 12), pawR=hand(.44, -1.36, 1.38), pawRr=(108, 0, -14), earR=(-8, 0, 8))
_lick = track([(0, LICK), (.19, LICK2), (.38, LICK), (.57, LICK2), (.76, LICK), (.95, LICK2), (1.25, RUB), (1.52, RUB2), (1.80, RUB), (2.08, RUB2), (2.6, LICK)], True)
def lick(t): return wag(breath(_lick(t), TAU * t / 1.3), TAU * t / 2.6, 16, 14)
BEG = mk(SIT, hips=(0, -.08, -.48), hipr=(54, 0, 0), chest=(-8, 0, 0), neck=(-18, 0, 0), head=(9, 0, 0), pawR=hand(.17, -.98, 1.18), pawL=hand(-.17, -.98, 1.18, -1), pawRr=(-28, 0, -8), pawLr=(-28, 0, 8), earR=(-8, 0, 16), earL=(-8, 0, -16))
def beg(t, L=1.6):
    w = TAU * t / L; b = .09 * S(2 * w); return wag(breath(mk(BEG, head=(9 + 2 * S(2 * w), 0, 7 * S(w)), hipr=add(BEG['hipr'], (0, 0, 2.5 * S(w))), pawR=add(BEG['pawR'], (0, -.04 * S(2 * w), b)), pawL=add(BEG['pawL'], (0, -.04 * S(2 * w), b))), 2 * w), w, 26, 20)
JOY = mk(SIT, hips=(0, -.08, -.46), hipr=(50, 0, 0), head=(8, 0, 0), pawR=hand(.74, -.86, 1.62), pawL=hand(-.74, -.86, 1.62, -1), pawRr=(112, 0, 18), pawLr=(112, 0, -18), earR=(6, 0, 2), earL=(6, 0, -2))
def joy(t, L=1.2):
    w = TAU * t / L; h = abs(S(w)); q = 1 - h; return wag(mk(JOY, hips=add(JOY['hips'], (0, 0, .10 * h - .05 * q * q)), sbody=(1.02 - .05 * h, 1, .97 + .07 * h), head=(8 + 3 * h, 0, 8 * S(w)), pawR=add(JOY['pawR'], (.06 * S(w), 0, .16 * h)), pawL=add(JOY['pawL'], (.06 * S(w), 0, .16 * h)),
                     pawRr=(112, 0, 18 + 14 * S(w)), pawLr=(112, 0, -18 + 14 * S(w))), 2 * w, 24, 22)
SAD = mk(SIT, hips=(0, -.06, -.52), hipr=(35, 0, 0), chest=(-14, 0, 0), neck=(-30, 0, 0), head=(-17, 3, 6), tpsi=[34, 74, 108, 134, 152, 164, 172], teps=[-30, -22, -6, 0, 1, 1, 2], sbody=(1.03, 1, .97))
def sad(t, L=4.6): w = TAU * t / L; sigh = max(0, S(w)) ** 3; return mk(SAD, sbody=(1.03 + .02 * sigh, 1, .97 + .05 * sigh), head=add(SAD['head'], (4 * sigh, 1.5 * S(w), 0)), chest=add(SAD['chest'], (3 * sigh, 0, 0)))

# ---------- On four legs ----------
WALK_L, WALK_A, WALK_B = .62, .36, .58                   # seconds per cycle, half a step, share of it with the paw on the ground
WALK_V = 2 * WALK_A / (WALK_B * WALK_L)                 # units per second: at this speed the paws do not slide
def walk(t, L=WALK_L):
    ph = t / L; P = {}
    for k, o in (('footL', 0), ('pawL', .25), ('footR', .5), ('pawR', .75)):
        p = (ph + o) % 1
        if p < WALK_B: y, z, a = -WALK_A + 2 * WALK_A * p / WALK_B, 0, -26 * max(0, (p / WALK_B - .72) / .28) ** 2
        else: s = (p - WALK_B) / (1 - WALK_B); e = s * s * (3 - 2 * s); y, z, a = WALK_A - 2 * WALK_A * e, .10 * S(math.pi * s ** .85), -26 - 14 * S(math.pi * s) + 36 * e
        P[k] = (-.06 if k[-1] == 'R' else .06, y + (.05 if k[0] == 'f' else 0), z); P[k + 'r'] = (a, 0, 0)
    w = TAU * ph; b = C(2 * w + .5)
    return mk(STAND, hips=(.03 * S(w), 0, -.05 + .035 * b), hipr=(1.6 * S(2 * w), 6 * S(w), 4 * S(w)), spine=(-1, -5 * S(w), -2 * S(w)), chest=(1.5 * S(2 * w + 1), -5 * S(w), -4 * S(w)), neck=(4, 1.5 * S(w), 0),
              head=(-1 + 2.4 * S(2 * w + .4), 0, 2.2 * S(w)), earR=(4 * S(2 * w), 0, 3 * b), earL=(4 * S(2 * w), 0, -3 * b), tpsi=[11 * (i + 1) / 7 * S(w - .5 * i) for i in range(7)], teps=[e + 3 * S(2 * w - .5 * i) for i, e in enumerate((18, 40, 62, 82, 104, 132, 160))], **P)
CR = mk(STAND, hips=(0, .10, -.33), hipr=(-3, 0, 0), chest=(-5, 0, 0), neck=(6, 0, 0), head=(9, 0, 0), pawR=(0, -.02, 0), pawL=(0, -.02, 0), footR=(0, -.12, 0), footL=(0, -.12, 0), sbody=(1.05, .95, 1.03), earR=(-16, 0, 0), earL=(-16, 0, 0), teps=[-4, -6, -4, 2, 8, 12, 14], tpsi=[8, 10, 6, -4, -12, -16, -16])
hop = track([(0, STAND), (.20, CR), (.30, mk(STAND, hips=(0, -.08, .16), hipr=(25, 0, 0), chest=(2, 0, 0), neck=(-8, 0, 0), head=(12, 0, 0), sbody=(.95, 1.10, .96), pawR=(0, -.34, .62), pawL=(0, -.28, .52), pawRr=(-30, 0, 0), pawLr=(-30, 0, 0), footR=(0, .22, .10), footL=(0, .28, .10), footRr=(-55, 0, 0), footLr=(-55, 0, 0), teps=[-14, 0, 18, 38, 58, 76, 92], earR=(-22, 0, 0), earL=(-22, 0, 0))),
             (.46, mk(STAND, hips=(0, 0, .10), hipr=(4, 0, 0), head=(2, 0, 0), pawR=(0, -.42, .42), pawL=(0, -.34, .46), pawRr=(-10, 0, 0), pawLr=(-10, 0, 0), footR=(0, .10, .52), footL=(0, .02, .48), footRr=(-60, 0, 0), footLr=(-60, 0, 0), teps=[26, 44, 62, 80, 98, 114, 128], earR=(6, 0, 0), earL=(6, 0, 0))),
             (.62, mk(STAND, hips=(0, .04, .06), hipr=(-18, 0, 0), chest=(4, 0, 0), neck=(14, 0, 0), head=(-6, 0, 0), sbody=(.97, 1.06, .97), pawR=(0, -.30, .02), pawL=(0, -.20, .06), pawRr=(14, 0, 0), pawLr=(14, 0, 0), footR=(0, .16, .46), footL=(0, .10, .42), footRr=(-40, 0, 0), footLr=(-40, 0, 0), teps=[44, 62, 78, 94, 110, 124, 136])),
             (.76, mk(CR, hips=(0, -.02, -.34), hipr=(-6, 0, 0), head=(-8, 0, 0), sbody=(1.09, .92, 1.05), teps=[34, 52, 68, 84, 98, 110, 120], tpsi=[0] * 7, earR=(-20, 0, 0), earL=(-20, 0, 0))), (.94, mk(STAND, hips=(0, 0, .05), sbody=(.98, 1.02, .99), head=(3, 0, 0))), (1.15, STAND)])
DOG = mk(STAND, hips=(0, .16, .06), hipr=(-30, 0, 0), spine=(-3, 0, 0), chest=(4, 0, 0), neck=(28, 0, 0), head=(14, 0, 0), pawR=(.04, -.62, 0), pawL=(-.04, -.62, 0), footR=(0, .12, 0), footL=(0, .12, 0), teps=[52, 78, 104, 128, 150, 168, 182], earR=(-14, 0, 0), earL=(-14, 0, 0), sbody=(.97, 1.07, .98))
stretch = track([(0, STAND), (.18, mk(STAND, hips=(0, .05, -.10), head=(-4, 0, 0))), (.75, DOG), (1.25, mk(DOG, hips=(0, .24, .10), hipr=(-34, 0, 0), head=(26, 0, 0), neck=(34, 0, 0), teps=[56, 86, 116, 142, 164, 184, 200], sbody=(.95, 1.10, .97))), (1.65, mk(DOG, hips=(0, .22, .09), head=(22, 0, 0))),
                 (2.05, mk(STAND, hips=(0, -.24, .08), hipr=(10, 0, 0), neck=(8, 0, 0), head=(12, 0, 0), footR=(0, .26, .05), footL=(0, .10, 0), footRr=(-34, 0, 0), teps=[12, 24, 38, 52, 66, 80, 92], sbody=(.97, 1.07, .98))), (2.45, mk(STAND, hips=(0, -.02, -.04))), (2.8, STAND)])
EAT = mk(STAND, hips=(0, .22, -.04), hipr=(-14, 0, 0), chest=(-10, 0, 0), neck=(-46, 0, 0), head=(-36, 0, 0), pawR=(.08, .12, 0), pawL=(-.08, .12, 0), footR=(0, .10, 0), footL=(0, .10, 0), earR=(-10, 0, 8), earL=(-10, 0, -8), teps=[6, 14, 26, 40, 56, 72, 86])
def eat(t, L=1.4): w = TAU * t / L; c = S(3 * w); return wag(mk(EAT, head=add(EAT['head'], (4 * c, 3 * S(w), 4 * S(w))), neck=add(EAT['neck'], (2 * c, 0, 0)), chest=add(EAT['chest'], (1.2 * S(w), 0, 0))), w, 24, 14)
CURIO = mk(STAND, hips=(0, -.03, -.02), hipr=(3, 0, 0), neck=(10, 0, 0), head=(4, 6, 16), pawR=(.02, -.16, .34), pawRr=(-36, 0, 0), earR=(8, 0, 4), earL=(-4, 0, -12), teps=[42, 64, 82, 96, 104, 92, 62])
def curious(t, L=3.2): w = TAU * t / L; return wag(breath(mk(CURIO, head=add(CURIO['head'], (2 * S(2 * w), 6 * S(w), 2 * S(w + 1))), pawR=add(CURIO['pawR'], (0, 0, .03 * S(2 * w)))), 2 * w), w, 20, 10, 1)
BOLT = mk(STAND, hips=(0, .06, .13), hipr=(6, 0, 0), neck=(6, 0, 0), head=(7, 0, 0), sbody=(.95, 1.02, 1.07), pawR=(.10, -.10, 0), pawL=(-.10, -.06, 0), footR=(.08, .10, 0), footL=(-.08, .06, 0), earR=(12, 0, 0), earL=(12, 0, 0), teps=[34, 50, 66, 84, 106, 136, 168])
wow = track([(0, STAND), (.10, mk(CR, hips=(0, .06, -.24))), (.26, mk(BOLT, hips=(0, .02, .56), pawR=(.16, -.16, .46), pawL=(-.16, -.10, .42), footR=(.12, .14, .44), footL=(-.12, .10, .40), pawRr=(-24, 0, 0), pawLr=(-24, 0, 0), footRr=(-34, 0, 0), footLr=(-34, 0, 0))), (.44, mk(BOLT, hips=(0, .04, -.16), sbody=(1.07, .97, .95))), (.62, BOLT), (1.0, mk(BOLT, hips=(0, .08, .09), head=(4, 0, 5))), (1.3, mk(BOLT, hips=(0, .06, .11), head=(6, 0, 3)))])

# ---------- Lying ----------
CURL = mk(STAND, hips=(-.88, -1.29, -.46), hipr=(0, 140, 0), spine=(-4, -34, 0), chest=(-20, -33, 0), neck=(-50, -30, 0), head=(-5, 0, 9), pawR=(.52, -.62, 0), pawL=(.66, -.56, 0), pawRr=(0, 12, 0), pawLr=(0, 4, 0), footR=(-1.42, -.95, 0), footL=(.06, -1.35, 0), footRr=(0, 130, 0), footLr=(0, 115, 0), tpsi=[-214, -219, -231, -247, -259, -274, -294], teps=[14, 10, 11, 6, -9, -13, -2], earR=(-6, 0, 6), earL=(-6, 0, -6))
def sleep(t, L=4.4):
    w = TAU * t / L; b = S(w); return mk(CURL, sbody=(1 + .02 * b, 1 + .008 * b, 1 + .045 * b), hips=add(CURL['hips'], (0, 0, .012 * b)), head=add(CURL['head'], (1.4 * S(w - .5), 0, .8 * S(w - .3))), tpsi=[p + (i / 6) ** 3 * 7 * S(w - 1) for i, p in enumerate(CURL['tpsi'])])
LOAF = mk(STAND, hips=(0, -.02, -.58), hipr=(6, 0, 0), neck=(-6, 0, 0), pawR=(-.02, -.30, 0), pawL=(.02, -.30, 0), footR=(.16, -.42, 0), footL=(-.16, -.42, 0), footRr=(0, 12, 0), footLr=(0, -12, 0), tpsi=[40, 78, 112, 140, 164, 184, 200], teps=[-38, -34, -18, -4, 0, 2, 8])
def lie(t, L=9.0):                                       # one front leg goes out to the side and comes back
    w = TAU * 2 * t / L; b = S(1.5 * w); k = smooth(1.3, 2.5, t) - smooth(6.4, 7.5, t); flex = k * max(0, S(TAU * (t - 3.2) / 1.6)) if 3.2 < t < 6.4 else 0
    return mk(LOAF, sbody=(1 + .015 * b, 1, 1 + .035 * b), head=(1.2 * S(1.5 * w - .5), 2 * S(w) + 5 * k, 3 * k), chest=(0, 0, -3 * k), pawR=add(LOAF['pawR'], (.22 * k, -.46 * k, .12 * S(math.pi * k) * (k < 1))), pawRr=(12 * flex, 14 * k, 0),
              teps=[e + (i / 6) ** 3 * 34 * max(0, S(w)) ** 2 for i, e in enumerate(LOAF['teps'])], tpsi=[p + (i / 6) ** 2 * 10 * S(w) for i, p in enumerate(LOAF['tpsi'])])
HIP = Vector((0, .62, 1.06))                             # the body rolls about its hips
def roll(t, L=2.4):                                      # down on its side, over its back with the paws in the air, and up again
    a = 180 * smooth(.28, .95, t) + 180 * smooth(1.45, 2.08, t) + 13 * S(TAU * (t - .95) / .5) * smooth(.90, 1.0, t) * (1 - smooth(1.38, 1.5, t)); k = smooth(0, .40, t) - smooth(1.96, 2.4, t)
    up = 22 * k; ra = math.radians(a); back = (1 - C(ra)) / 2; R = Q(up, 0, a); hips = Vector((0, .10 * k, (-.52 + .10 * S(ra) ** 2 + .27 * back) * k)); kick = S(TAU * t / .36) * back * k; P = {}
    for n, x, y, z, foot in (('pawR', .26, -.94, .66, 0), ('pawL', -.26, -.94, .66, 0), ('footR', .38, .26, .60, 1), ('footL', -.38, .26, .60, 1)):
        side = 1 if x > 0 else -1; rest = Vector((.41 * side, .78, .24) if foot else (.32 * side, -.60, .20)); tuck = Vector((x, y, z - .10 * kick * side)); p = HIP + hips + R @ (tuck - HIP)
        P[n] = tuple((p - rest) * k); P[n + 'r'] = ((up - 58 * C(ra)) * k, 0, a)
    return mk(STAND, hips=tuple(hips), hipr=(up, 0, a), chest=(-14 * k, 0, 0), neck=((-34 - 30 * back) * k, 0, 0), head=(6 * k, 0, a), tpsi=[k * (i + 1) * 5 * S(TAU * t / 1.2 - .5 * i) for i in range(7)],
              teps=[e + (l - e) * k for e, l in zip(STAND['teps'], (-14, -6, 0, 5, 10, 18, 30))], air=a if k > .02 else 0, **P)

CLIPS = dict(sit=(sit, 4.0, 15, 1), walk=(walk, WALK_L, 30, 1), hop=(hop, 1.15, 30, 0), stretch=(stretch, 2.8, 20, 0), purr=(purr, 1.5, 20, 1), sleep=(sleep, 4.4, 10, 1), lie=(lie, 9.0, 10, 1), talk=(talk, 4.8, 15, 1), think=(think, 3.6, 12, 1), listen=(listen, 2.8, 12, 1),
             lick=(lick, 2.6, 24, 1), beg=(beg, 1.6, 20, 1), joy=(joy, 1.2, 30, 1), sad=(sad, 4.6, 8, 1), eat=(eat, 1.4, 24, 1), curious=(curious, 3.2, 12, 1), wow=(wow, 1.3, 30, 0), roll=(roll, 2.4, 30, 0))
