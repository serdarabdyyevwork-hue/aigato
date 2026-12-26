# Makes the app's clay pictures (data/pictures) with Blender 5.3 or later: the welcome screen, its ferry, and a coin for each badge.
#   blender -b --factory-startup --python tools/pictures/build.py                    all of them
#   blender -b --factory-startup --python tools/pictures/build.py -- boat ferry      only these
# "welcome" also prints the places of the five stops: they are PIER in app.js.
import json, math, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree
import clay as K, things as T
from clay import add, again, ball, clay, lathe, lin, put, ring, slab, soft, tube

OUT = os.path.join(HERE, '..', '..', 'data', 'pictures')
W, H, SHARP = 390, 240, 3                                           # the frame of the welcome picture, as in data/sketch.json, and its dots for each unit
def shoot(name, w, h, samples, quality=82, crop=None): os.makedirs(OUT, exist_ok=True); K.shoot(os.path.join(OUT, name + '.webp'), w, h, samples, quality, crop)
def at(x, y, z=0): return ((x - 195) / 40, (120 - y) / 40, z)       # a place on the map (coast.json, north is up) to a place on the table
def mix(a, b, t): t = np.asarray(t)[..., None]; return np.asarray(a) * (1 - t) + np.asarray(b) * t
def ease(a, b, x): x = np.clip((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)
def bend(y): return -.10 * np.maximum((80 - np.asarray(y)) / 40, 0) ** 2          # the world curves away to the north: a near skyline, so the phone's status bar lies on calm sky

# ---------- The land: the real coast, with the strait made a little wider so the ferry fits ----------
class Coast:
    X, Y, WIDER = np.arange(-140, 560, 1.0), np.arange(-240, 380, 1.0), 4.5
    def __init__(s):
        X, Y = s.X, s.Y; N = np.zeros((len(Y), len(X) + 1), int)
        for r in json.load(open(os.path.join(HERE, 'coast.json')))['water']:
            for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
                if y1 == y2: continue
                rows = np.nonzero((Y >= min(y1, y2)) & (Y < max(y1, y2)))[0]; np.add.at(N, (rows, np.searchsorted(X, x1 + (Y[rows] - y1) * (x2 - x1) / (y2 - y1))), 1 if y2 > y1 else -1)
        water = (np.cumsum(N, 1)[:, :-1] != 0).astype(float); g = np.exp(-np.arange(-9, 10) ** 2 / 18.0); g /= g.sum()          # small streams go, the shore gets soft
        for ax in (0, 1): water = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 9, 'edge'), g, 'valid'), ax, water)
        m = water > .5; a, b = np.nonzero(m[:, 1:] != m[:, :-1]); c, d = np.nonzero(m[1:] != m[:-1]); shore = [(X[i] + .5, Y[j], 0) for j, i in zip(a, b)] + [(X[i], Y[j] + .5, 0) for j, i in zip(c, d)]
        t = KDTree(len(shore)); [t.insert(p, i) for i, p in enumerate(shore)]; t.balance(); m = m[::2, ::2]
        far = np.array([t.find((x, y, 0))[2] for y in Y[::2] for x in X[::2]]).reshape(m.shape); s.d = np.where(m, -far, far) - s.WIDER   # how far inland; minus: on the water
    def far(s, x, y):
        i, j = np.clip((np.asarray(x) - s.X[0]) / 2, 0, s.d.shape[1] - 1.001), np.clip((np.asarray(y) - s.Y[0]) / 2, 0, s.d.shape[0] - 1.001); a, b = i.astype(int), j.astype(int); u, v = i - a, j - b
        return (s.d[b, a] * (1 - u) + s.d[b, a + 1] * u) * (1 - v) + (s.d[b + 1, a] * (1 - u) + s.d[b + 1, a + 1] * u) * v
    @staticmethod
    def wave(x, y, k=1): return (np.sin(x * .031 * k + 1.3 + 1.7 * np.sin(y * .023 * k)) + np.sin(y * .037 * k + 4.1 + 1.4 * np.sin(x * .027 * k + 2))) / 2
    def high(s, x, y):
        """The ground: a slab with a round edge, and hills behind it."""
        d = s.far(x, y); t = np.clip(d / 5, 0, 1); return np.where(d > 0, .17 * np.sqrt(1 - (1 - t) ** 2), np.maximum(d * .06, -.15)) + .42 * ease(12, 80, d) * (.55 + .45 * s.wave(x, y)) + bend(y)

def ground(c, x0, x1, y0, y1, step=1.1):
    X, Y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step)); n, m = X.shape; q = np.arange(n * m).reshape(n, m); F = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)
    d, w = c.far(X, Y), c.wave(X, Y, 3); lay = lambda z: np.stack([(X - 195) / 40, (120 - Y) / 40, z], -1).reshape(-1, 3)
    col = mix(lin('#F3DDB3'), mix(lin('#B9D78F'), lin('#8CC084'), ease(-.6, .8, c.wave(X, Y, 1.7))), ease(4, 13, d + 3 * w)); add('land', lay(c.high(X, Y)), F, clay(None, .75, .5, size=1.6), col.reshape(-1, 3))
    sea = mix(lin('#A9E3E0'), lin('#3FB0BF'), ease(0, 22, -d)); sea = mix(sea, lin('#2F9FB4'), ease(20, 70, -d)); r = .012 * np.sin(Y * .55 + 2.2 * np.sin(X * .05) + X * .10) * ease(3, 14, -d)
    add('sea', lay(r + bend(Y)), F, clay(None, .32, .12, .35, 2), sea.reshape(-1, 3))

# ---------- The welcome screen: up the Bosphorus from the Marmara ----------
STOPS = [(149, 207), (154, 175), (177, 147), (211, 121), (249, 98)]   # one for each step of the tour
def view():
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = W, H; return K.camera((*at(168, 434)[:2], 6.0), at(184, 125), 38)
def seen(p): q = world_to_camera_view(bpy.context.scene, bpy.context.scene.camera, Vector(p)); return q.x * W, (1 - q.y) * H, q.z     # where a place of the table is in the frame, and how far away
def daylight(): K.sun((-.80, -.42, .85), 3.0, 16, '#FFF1DC'); K.sun((.7, -.5, .5), .35, 60, '#DDEBFF')
def welcome():
    t = time.time(); K.HAZE[:] = 9.0, 13.5, .32, '#D3EAEF'; view(); daylight(); c = Coast(); print('coast', round(time.time() - t, 1)); ground(c, -70, 430, -70, 300); busy = []; print('ground', round(time.time() - t, 1))
    def set_down(obs, x, y, size=1.0, turn=0, r=0, dz=-.012): put(obs, at(x, y, float(c.high(x, y)) + dz), turn, size); busy.append((x, y, r)); return obs
    set_down(T.mosque(), 93, 217, .96, -12, 29); set_down(T.tower(), 101, 146, 1.08, 0, 13); set_down(T.mosque(2), 259, 164, .66, 14, 21); put(T.maiden(), at(188, 199), 12, 1.2)
    a, b = np.array([262, 54.0]), np.array([327, 60.0]); mid, v = (a + b) / 2, b - a; put(T.bridge(np.linalg.norm(v) / 40, .98), at(*mid, float(bend(mid[1])) + .02), -math.degrees(math.atan2(v[1], v[0]))); busy += [(*a, 12), (*b, 12)]
    for x, y, turn in ((296, 78, 20), (62, 166, -30), (188, 244, 35)): put(T.sailboat(), at(x, y, float(bend(y))), turn, 1.15)
    k = np.random.RandomState(5); homes = [T.house(w, r) for w, r in ((T.WHITE, T.CORAL), ('#F8DDB8', '#D9694A'), ('#F6E7CF', '#C95B45'), ('#CFE3E2', T.CORAL), ('#F5C9B0', '#B9503F'))]
    greens = [T.tree('#6FB07A', .10, 1), T.tree('#8CC46B', .11, 2), T.tree('#4F9A72', .095, 3), T.tree('#EE9DBB', .10, 4)]; cyp = T.cypress()
    for g in homes + greens + [cyp]: put(g, (0, 0, -50))                 # the patterns themselves stay under the table
    def one(g): return put(again(g), (0, 0, 50))
    for _ in range(4200):
        x, y = k.uniform(-60, 420), k.uniform(-60, 290); d = float(c.far(x, y)); q = seen(at(x, y, float(c.high(x, y))))
        if d < 9 or not (-14 < q[0] < W + 14 and 20 < q[1] < H + 16): continue
        town = d < 34 + 18 * k.rand() and k.rand() < .75; r = (7.6 if town else 6.8) * (1 if q[2] < 10.8 else 1.35)
        if not town and c.wave(x, y, 2.6) < .10: continue                # groves, with meadows between them
        if any((x - p) ** 2 + (y - q) ** 2 < (r + s) ** 2 for p, q, s in busy): continue
        if town: set_down(one(homes[k.randint(len(homes))]), x, y, k.uniform(1.3, 1.75), k.choice([0, 90]) + k.uniform(-18, 18) - 15, 6.2)
        elif k.rand() < .14: set_down(one(cyp), x, y, k.uniform(1.1, 1.5), 0, 4)
        else: set_down(one(greens[k.choice(4, p=[.36, .30, .24, .10])]), x, y, k.uniform(1.2, 1.9), k.uniform(0, 360), 5)
    print('things', len(busy), round(time.time() - t, 1)); P = [seen(at(x, y, float(bend(y)))) for x, y in STOPS]; stops = [[round(x, 1), round(y, 1), round(P[0][2] / z, 3)] for x, y, z in P]
    print('stops', json.dumps(stops)); shoot('welcome', W * SHARP, H * SHARP, 96, 72); print('done', round(time.time() - t, 1))
BOAT = (30, 28, 36, 14)                                             # the ferry's own picture: this much of the frame to the left, above, to the right and below its place on the water (its <image> in drawHero, app.js)
def boat():
    """The ferry alone, seen as at the first stop, with its shadow on the water; the app moves it from stop to stop."""
    view(); daylight(); x, y, _ = seen(at(*STOPS[0])); s = add('water', [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)], clay('#3FB0BF', .4, 0)); s.is_shadow_catcher = True
    put(T.ferry() + T.smoke() + T.foam(), at(*STOPS[0]), 24, .85); l, u, r, d = BOAT; raw = os.path.join(bpy.app.tempdir, 'boat.png'); K.shoot(raw, W * SHARP, H * SHARP, 96, crop=((x - l) / W, 1 - (y + d) / H, (x + r) / W, 1 - (y - u) / H))
    i = bpy.data.images.load(raw); p = np.empty(len(i.pixels), np.float32); i.pixels.foreach_get(p); p[3::4] = np.clip((p[3::4] - .04) / .96, 0, 1); i.pixels.foreach_set(p)          # the faintest shadow reaches the edge of the picture and would show as a box on the water
    i.file_format = 'WEBP'; i.save(filepath=os.path.join(OUT, 'boat.webp'), quality=82)

# ---------- Badges: a thick coin in the badge's own colour (BADGES in app.js) with one thing on it ----------
def coin(color): put(lathe([(0, 0), (1.0, 0), (1.0, .27), (.85, .27), (.82, .19), (0, .19)], clay(color), .05, 80), tilt=90)       # it stands up and faces the camera
def on(r, color, x, y, flat=.5, long=1.0, turn=0): o = ball(r, clay(color), flat); o.scale = (1, long, 1); put(o, (0, 0, 0), turn); put(o, (x, y, .19)); put(o, tilt=90)      # a lump on its face; x to the right and y up, from the middle
def swell(z, front, color, top, R=.80):
    """A cut-out that fills the lower part of the coin, up to z at its ends. top: how much higher it is from its left end (-1) to its right end (1); nothing at the ends, so its corners stay round."""
    e = math.asin(-z / R); c = R * math.cos(e); edge = lambda x: (x, z + top(x / c)); bend_in = lambda a, b, c: [tuple(p) for p in soft([a, b, c], 1, 7)[1:-1]]
    up, down = [edge(x) for x in np.linspace(.12 - c, c - .12, 70)], [(R * math.cos(t), -R * math.sin(t)) for t in np.linspace(e + .17, math.pi - e - .17, 40)]
    slab(up + bend_in(up[-1], edge(c), down[0]) + down + bend_in(down[-1], edge(-c), up[0]), -.17, -front, clay(color), .025)
def waves(n): return lambda x: (.040 if n % 2 else -.040) * math.cos((n - .5) * math.pi * x)
def hill(x): return .23 * math.cos(math.pi / 2 * x)
def shores(x): return -.54 * (1 - float(ease(.44, .76, abs(x))))
def relief(obs, flat):
    """Presses things against the coin, as on a medal. The points themselves are moved: an object cannot keep a slanted scale."""
    for o in obs: o.data.transform(Matrix.Translation((0, -.19, 0)) @ Matrix.Diagonal((1, flat, 1, 1)) @ o.matrix_basis); o.matrix_basis = Matrix()
CREAM = '#FFF3E0'
def first():                                                        # the first step: the cat's paw
    coin('#1D9E75')
    for r, x, y, l, t in ((.30, 0, -.20, .86, 0), (.20, -.20, -.33, .9, 20), (.20, .20, -.33, .9, -20), (.145, -.47, .10, 1.25, 24), (.155, -.17, .36, 1.3, 8), (.155, .17, .36, 1.3, -8), (.145, .47, .10, 1.25, -24)): on(r, CREAM, x, y, .55, l, t)
def five():                                                         # a winding way with five stops, and the pin on the last one
    coin('#185FA5'); way = lambda t: (.49 * math.sin(2 * math.pi * t), -.62 + .74 * t); relief([tube([(x, 0, z) for x, z in map(way, np.linspace(0, 1, 60))], .060, clay(CREAM))], 1)
    for i in range(5): on(.130, T.CORAL, *way(i / 4), .6)
    relief(put(T.pin(), (0, -.14, .14), 0, .92), .5)
def ten():                                                          # ten stops around one pin
    coin('#534AB7'); relief(put(ring(.60, .050, clay(CREAM), 60), tilt=90), 1)
    for i in range(10): a = math.radians(90 + 36 * i); on(.118, T.GOLD, .60 * math.cos(a), .60 * math.sin(a), .6)
    relief(put(T.pin(), (0, 0, -.42), 0, 1.20), .5)
def history(): coin('#7B3FA0'); relief(put(T.amphora(), (0, 0, -.66), 0, 1.12), .5)
def domes(): coin('#0F7A6C'); relief(put(T.mosque(2, 1.10), (0, 0, -.50), 0, .98), .5)
def nature(): coin('#2E8B3A'); relief(put(T.judas(), (0, 0, -.42), 0, 1.02), .5); swell(-.50, .52, '#B9DC7C', hill)
def ferry(): coin('#0E6BA8'); relief(put(T.ferry() + T.smoke(), (.05, -.24, -.25), 14, 1.16), .5); swell(-.30, .60, '#5CC3D6', waves(3)); swell(-.47, .66, '#E9FBFA', waves(4))
def continents():                                                   # the bridge between two shores
    coin('#C77D1E'); relief(put(T.bridge(.86, .94, .05, 2.6), (0, -.10, -.42)), .5); swell(-.08, .42, '#8CC46B', shores); swell(-.42, .52, '#5CC3D6', waves(3))
def route(): coin('#B8325A'); relief(put(T.flag(), (-.38, -.16, -.62)), .5); swell(-.56, .48, '#8CC46B', hill)
def allroutes():
    coin('#993C1D'); relief(put(T.cup(), (0, 0, -.62), 0, 1.06), .5); P = [(r * math.sin(i * math.pi / 5), .27 + r * math.cos(i * math.pi / 5)) for i, r in enumerate([.17, .080] * 5)]; slab([tuple(q) for q in soft([(np.array(P[-1]) + P[0]) / 2] + P + [(np.array(P[-1]) + P[0]) / 2], .03, 5)[:-1]], -.30, -.42, clay(CREAM), .012)

# ---------- What was asked for, or everything ----------
BADGES = 'first five ten history domes nature ferry continents route allroutes'.split(); ASKED = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['welcome', 'boat'] + BADGES
for name in ASKED:
    K.start(); globals()[name]()
    if name in BADGES: K.camera((0, -9, 1.5), (0, -.15, .011), 155); K.sun((-.70, -.75, .85), 2.8, 18, '#FFF1DC'); K.sun((.8, -.5, .3), .5, 60, '#DDEBFF'); shoot(name, 180, 180, 200)          # 60 px in the app
