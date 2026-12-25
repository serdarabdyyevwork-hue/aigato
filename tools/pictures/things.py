# The things in the clay pictures: buildings, trees, the ferry. Each function gives a list of objects that stand at the origin; put() moves them.
# They are toys, not models: thick towers and few windows, because on a phone a whole mosque is as wide as a thumbnail.
import math
import numpy as np
from clay import add, ball, box, clay, clean, hull, lathe, put, ring, soft, tube

STONE, CREAM, WHITE, CORAL, GOLD, LEAD, GLASS, DARK = '#EBDDC3', '#FBF1DF', '#FFFBF3', '#E16342', '#F2C14E', '#7FA9B5', '#3F6F7C', '#2F4650'
C, S = math.cos, math.sin
def arc(r, h, z, tip=0, n=12): return [(r * C(a), z + h * S(a) + tip * S(a) ** 12) for a in np.linspace(0, math.pi / 2, n)]
def windows(n, R, z, w, h, mat, z0=0):
    """Small dark slots around a drum."""
    out = []
    for i in range(n): a = i / n * 360 + z0; out += put(box(w, w * .6, h, mat, w * .28), (R * C(math.radians(a)), R * S(math.radians(a)), z), a + 90)
    return out

# ---------- Buildings ----------
def cupola(r, z, mat=None, gold=True, squash=.86):
    out = [lathe(arc(r, r * squash, z, r * .10), mat or clay(LEAD), 0), put(ring(r * .985, r * .055, clay(CREAM)), (0, 0, z))[0]]
    if gold: t = z + r * squash + r * .10; out += [ball(r * .085 + .006, clay(GOLD, .3, 0, .5), z=t + r * .05), lathe([(r * .035 + .003, t), (0, t + r * .42 + .02)], clay(GOLD, .3, 0, .5), 0, 12)]
    return out
def minaret(h, r):
    st, ld = clay(CREAM), clay(LEAD)
    return [lathe([(0, 0), (r * 1.45, 0), (r * 1.45, h * .14), (r, h * .20), (r * .94, h * .60), (r * 1.62, h * .635), (r * 1.62, h * .675), (r * .86, h * .68), (r * .84, h * .80), (0, h * .80)], st, r * .3, 24),
            lathe([(0, h * .795), (r * 1.18, h * .795), (r * .95, h * .83), (0, h)], ld, r * .2, 24), ball(r * .32, clay(GOLD, .3, 0, .5), z=h * 1.01, n=12)]
def mosque(minarets=4, tall=1.32):
    st, gl = clay(STONE), clay(GLASS); out = [box(1.04, 1.04, .26, st, .035), box(.80, .80, .15, st, .035, z=.24), lathe([(0, .38), (.335, .38), (.325, .50), (0, .50)], st, .02)]
    out += cupola(.32, .50); out += windows(14, .33, .415, .034, .06, gl)
    for a in range(4):
        out += put(cupola(.225, .385, gold=False, squash=.70), (.27 * C(a * math.pi / 2), .27 * S(a * math.pi / 2), 0)); x, y = .41 * (1, -1, -1, 1)[a], .41 * (1, 1, -1, -1)[a]; out += put(cupola(.095, .265, gold=False), (x, y, 0))
        for i in range(5): out += put(box(.075, .03, .12, gl, .013), ((i - 2) * .175, -.515, .055)) if a == 0 else put(put(box(.075, .03, .12, gl, .013), ((i - 2) * .175, -.515, .055)), turn=90 * a)
    for i in range(minarets): x, y = (.55, -.55, .55, -.55)[i], (-.55, -.55, .55, .55)[i]; out += put(minaret(tall, .052), (x, y, 0))
    return out
def tower():                                                        # Galata
    st, gl = clay('#E6CFA6'), clay(GLASS)
    out = [lathe([(0, 0), (.205, 0), (.185, .10), (.172, .64), (.215, .68), (.215, .73), (.160, .735), (.156, .86), (0, .86)], st, .015), lathe([(0, .85), (.200, .85), (.175, .885), (.02, 1.27), (0, 1.27)], clay('#5F8794'), .018), ball(.022, clay(GOLD, .3, 0, .5), z=1.285, n=12)]
    return out + windows(9, .163, .765, .034, .058, gl) + windows(6, .176, .47, .03, .055, gl, 12) + windows(6, .184, .24, .03, .055, gl, 40)
def maiden():                                                       # the tower on its own rock in the water
    wh, ro, gl = clay(WHITE), clay(CORAL), clay(GLASS)
    out = [lathe([(0, -.05), (.30, -.05), (.29, .035), (.25, .06), (0, .06)], clay('#D9C9A8', size=.6), .03), box(.27, .20, .13, wh, .018, z=.05), hull([(x * .155, y * .12, .175) for x in (-1, 1) for y in (-1, 1)] + [(-.09, 0, .26), (.09, 0, .26)], ro, .014)]
    out += put([box(.125, .125, .37, wh, .016, .92, .05), box(.165, .165, .028, wh, .01, z=.40), lathe([(0, .42), (.052, .42), (.050, .50), (0, .50)], wh, .008, 20), lathe(arc(.066, .06, .50, .02), clay(LEAD), 0, 20), lathe([(.008, .57), (0, .70)], clay(GOLD, .3, 0, .5), 0, 10)], (-.10, .02, 0))
    return out + [o for x in (0, .075) for o in put(box(.032, .02, .052, gl, .007), (x, -.10, .09))] + put(box(.03, .02, .05, gl, .007), (-.10, -.044, .27))
def house(wall, roof, w=.17, l=.13, h=.11):
    gl = clay(GLASS); out = [box(w, l, h, clay(wall), .012), hull([(x * (w / 2 + .014), y * (l / 2 + .014), h - .004) for x in (-1, 1) for y in (-1, 1)] + [(-w * .24, 0, h + .062), (w * .24, 0, h + .062)], clay(roof), .010)]
    return out + [o for x in (-.27, .27) for o in put(box(.026, .014, .036, gl, .005), (x * w, -l / 2, h * .42))]
def bridge(span, h=.92, rise=.06, fat=1):
    """Two towers with a road hung between them, along X. The road goes on for a little at both ends. fat: of the ropes and the road, for a small picture."""
    wh, ro = clay(WHITE), clay('#DDE6E6'); out, d, z = [], .085, h * .40
    for x in (-span / 2, span / 2):
        for y in (-d, d): out += put(box(.062, .052, h, wh, .012, .80), (x, y, 0))
        for t in (.36, .68, .95): out += put(box(.050, 2 * d, .038, wh, .01), (x, 0, h * t))
    road = [(x, z + rise * (1 - (x / span * 2) ** 2)) for x in np.linspace(-span * .80, span * .80, 25)]
    V = [(x, y, zz + dz) for x, zz in road for y, dz in ((-d * .92, -.014 * fat), (d * .92, -.014 * fat), (d * .92, .014 * fat), (-d * .92, .014 * fat))]
    out.append(add('road', V, [(4 * i + j, 4 * i + (j + 1) % 4, 4 * i + 4 + (j + 1) % 4, 4 * i + 4 + j) for i in range(len(road) - 1) for j in range(4)] + [(3, 2, 1, 0), tuple(4 * len(road) - 4 + j for j in range(4))], ro))
    clean(out[-1], .006, 2); hang = lambda x: z + rise + .03 + (h * .97 - z - rise - .03) * (x / span * 2) ** 2
    for y in (-d, d):
        out.append(tube([(x, y, hang(x)) for x in np.linspace(-span / 2, span / 2, 25)], .011 * fat, wh))
        for s in (-1, 1): out.append(tube([(s * span / 2, y, h * .97), (s * span * .80, y, z - .02)], .011 * fat, wh))
        for x in np.linspace(-span / 2, span / 2, 13 if fat == 1 else 9)[1:-1]: out.append(tube([(x, y, z), (x, y, hang(x))], .0055 * fat, wh))
    return out

# ---------- Green ----------
def tree(leaf, r=.10, seed=0):
    k = np.random.RandomState(seed); out = [lathe([(.018, -.02), (.014, r * .9)], clay('#8A6246'), 0, 10), ball(r, clay(leaf, .7, .8, size=.45), .92, r * 1.55, 24)]
    for i in range(3): a = i * 2.1 + k.rand() * 1.2; out += put(ball(r * (.52 + .16 * k.rand()), clay(leaf, .7, .8, size=.45), .95, 0, 18), (r * .62 * C(a), r * .62 * S(a), r * (1.15 + .75 * k.rand())))
    return out
def cypress(h=.30, leaf='#3E7A62'): return [lathe([(.012, -.02), (.012, .03)], clay('#8A6246'), 0, 8), lathe([(0, .02), (h * .15, h * .14), (h * .165, h * .30), (h * .10, h * .72), (0, h)], clay(leaf, .7, .8, size=.45), h * .1, 20)]

# ---------- On the water ----------
def ferry():
    """The bow points to +X; the water line is at 0."""
    wh, cr, gl, rd, dk = clay(WHITE), clay(CREAM), clay(GLASS, .3, 0, .4), clay(CORAL), clay('#0F5563')
    def outline(k, z, bow=0, n=11):
        P = []
        for i in range(n): t = i / (n - 1); x = .06 + .60 * t; P.append((x, .205 * (1 - t ** 2.3) ** .75, z + bow * t * t))
        P += [(-.30, .205, z), (-.44, .185, z), (-.52, .13, z), (-.55, .05, z)]; return [(x * (.94 + .06 * k), s * y * k, zz) for x, y, zz in P for s in (1, -1)]
    out = [hull(outline(.84, -.09) + outline(1.0, .035), dk, .012), hull(outline(1.02, .028) + outline(1.03, .062, .012), rd, .008), hull(outline(1.0, .055) + outline(1.05, .155, .075), wh, .014)]
    out += [box(.82, .29, .115, cr, .02, z=.145), box(.90, .345, .026, wh, .011, z=.252), box(.58, .25, .105, cr, .02, z=.272), box(.68, .305, .026, wh, .011, z=.372)]
    for s in (-1, 1):
        out += [o for i in range(7) for o in put(box(.062, .016, .056, gl, .008), ((i - 3) * .105, s * .145, .176))]; out += [o for i in range(5) for o in put(box(.062, .016, .052, gl, .008), ((i - 2) * .105, s * .125, .298))]
    out += put([box(.15, .19, .085, wh, .016), box(.19, .23, .022, rd, .009, z=.080)], (.17, 0, .392)); out += [o for y in (-.055, 0, .055) for o in put(box(.014, .042, .042, gl, .006), (.246, y, .415))] + [o for s in (-1, 1) for o in put(box(.085, .014, .042, gl, .006), (.17, s * .095, .415))]
    out += put([lathe([(0, 0), (.066, 0), (.060, .215), (0, .215)], rd, .012, 28), lathe([(.0655, .085), (.0645, .135)], cr, 0, 28), lathe([(0, .195), (.066, .195), (.066, .240), (.045, .240), (.045, .225), (0, .225)], clay(DARK), .006, 28)], (-.10, 0, .385), lean=-6)
    return out + [o for s in (-1, 1) for x in (-.33, .40) for o in put(ring(.030, .012, rd, 20, 8), (x, s * (.176 if x < 0 else .165), .222 if x < 0 else .205), tilt=90)]
def smoke(): return [o for x, z, r in ((-.17, .70, .050), (-.27, .785, .068), (-.40, .86, .084)) for o in put(ball(r, clay('#F3F5F3', .8, .5, size=.6), .9), (x, 0, z))]
def foam():
    """White water along the hull and at its stern."""
    f = clay('#F4FFFD', .7, .5, size=.5); side = lambda s: [(x, s * y, .002) for x, y in ((.72, .0), (.62, .085), (.44, .175), (.22, .215), (-.05, .222), (-.30, .215), (-.50, .17))]
    return [tube(side(s), .022, f) for s in (1, -1)] + [o for x, y, r in ((-.57, .10, .055), (-.60, .0, .070), (-.57, -.10, .055)) for o in put(ball(r, f, .45, 0, 14), (x, y, 0))]
def sailboat(c=WHITE):
    return [hull([(x, y * s, z) for x, y, z in ((.15, 0, .05), (.03, .05, .045), (-.11, .045, .045), (-.02, .03, -.03), (.09, .01, -.02)) for s in (1, -1)], clay(CORAL), .008), tube([(0, 0, .03), (0, 0, .30)], .006, clay('#8A6246')), hull([(.012, -.008, .075), (.012, .008, .075), (.012, 0, .29), (.115, 0, .075)], clay(c), .004), hull([(-.012, -.008, .075), (-.012, .008, .075), (-.012, 0, .255), (-.085, 0, .075)], clay(c), .004)]

# ---------- For the badges ----------
def pin():
    """A map pin; its tip is at the origin."""
    c, r = .46, .21; a = math.asin(r / c); return [lathe([(0, 0)] + [(r * C(t), c + r * S(t)) for t in np.linspace(-a, math.pi / 2, 18)], clay(CORAL), .03)] + put(ball(.095, clay(CREAM), .6), (0, -r * .92, c), tilt=90)
def amphora():
    st, dk, cr = clay('#DB8D61'), clay('#8A4630'), clay(CREAM); P = [(0, 0), (.13, 0), (.12, .05), (.065, .09), (.10, .17), (.26, .42), (.31, .62), (.28, .80), (.14, .93), (.10, 1.06), (.16, 1.13), (.16, 1.18), (0, 1.18)]; wide = lambda z: np.interp(z, [q[1] for q in P[3:10]], [q[0] for q in P[3:10]])
    out = [lathe(P, st, .05)] + [lathe([(0, a)] + [(wide(z) + .008, z) for z in np.linspace(a, b, 9)] + [(0, b)], m, .004) for a, b, m in ((.44, .48, dk), (.51, .69, cr), (.72, .76, dk), (.13, .20, dk))]
    for i in range(12): a = i * math.pi / 6; out += put(ball(.042, dk, .8), (wide(.60) * C(a), wide(.60) * S(a), .60))
    return out + [tube(soft([(s * .10, 0, 1.03), (s * .30, 0, 1.08), (s * .38, 0, .92), (s * .26, 0, .79)], .12, 9), .034, st) for s in (1, -1)]
def judas():                                                        # the pink tree of the Bosphorus in April
    out = [tube(soft(P, .1), r, clay('#8A6246')) for P, r in (([(.02, 0, -.10), (-.02, 0, .20), (.03, 0, .50)], .060), ([(0, 0, .20), (-.20, 0, .42)], .036), ([(0, 0, .16), (.22, 0, .40)], .036))]
    for x, y, z, r, c in ((0, .04, .66, .33, '#E685B2'), (-.31, 0, .50, .23, '#EFA2C4'), (.32, -.02, .49, .24, '#DB74A4'), (-.19, -.06, .84, .21, '#F0A9C8'), (.19, -.05, .84, .22, '#E685B2'), (.02, -.24, .57, .20, '#F0A9C8')): out += put(ball(r, clay(c, .7, .8, size=.6), .94), (x, y, z))
    return out
def flag(w=.80, h=.54, n=4, m=3):
    """The chequered flag of a finish, on its pole; the pole's foot is at the origin."""
    out = [tube([(0, 0, 0), (0, 0, 1.22)], .040, clay('#C98B52')), *put(ball(.070, clay(GOLD, .3, 0, .5)), (0, 0, 1.27))]; y = lambda x: -.07 * S(x / w * 2 * math.pi); up = lambda x: 1.16 - h + .045 * S(x / w * 2 * math.pi)
    for i in range(n):
        for j in range(m):
            X, a, b = np.linspace(i, i + 1, 7) * w / n, j * h / m, (j + 1) * h / m; V = [(x, y(x) + d, up(x) + z) for x in X for d, z in ((-.035, a), (-.035, b), (.035, b), (.035, a))]
            out.append(clean(add('check', V, [(4 * k + q, 4 * k + (q + 1) % 4, 4 * k + 4 + (q + 1) % 4, 4 * k + 4 + q) for k in range(6) for q in range(4)] + [(0, 1, 2, 3), (27, 26, 25, 24)], clay(DARK if (i + j) % 2 else CREAM)), .014, 3))
    return out
def cup():
    g, br = clay(GOLD, .34, .12, .4), clay('#5B3A2E'); bowl = [(0, .20), (.10, .20), (.065, .27), (.065, .36), (.13, .42), (.31, .58), (.365, .82), (.375, 1.06), (.415, 1.08), (.415, 1.13), (.355, 1.13), (.33, 1.05), (0, 1.00)]
    return [box(.50, .44, .13, br, .035), lathe([(0, .12), (.20, .12), (.15, .22), (0, .22)], g, .025), lathe(bowl, g, .03)] + [tube(soft([(s * .33, 0, 1.01), (s * .60, 0, 1.03), (s * .60, 0, .72), (s * .27, 0, .60)], .17, 9), .038, g) for s in (1, -1)]
