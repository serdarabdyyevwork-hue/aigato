# Shapes, paint, light and camera for the app's clay pictures. Used by build.py.
# Everything is a lump with soft edges, like the 3D cat: same light from the upper left, same warm and matt surface, no sharp corner anywhere.
import math
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

# ---------- Paint ----------
def lin(h):
    """A web colour as the linear numbers Blender wants."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return tuple(((x + .055) / 1.055) ** 2.4 if x > .04045 else x / 12.92 for x in c)
PAINT = {}
HAZE = []                                # (where it starts, where it is full, how thick, colour): far things of a landscape get pale, as in warm air
def clay(color, rough=.58, dents=.35, wet=0, size=1.0):
    """color: a web colour, or None for the colours painted on the points ('paint'). dents: how uneven the hand left it. wet: a glaze, for water, eyes and metal. size: of the dents."""
    key = (color, rough, dents, wet, size)
    if key not in PAINT:
        m = bpy.data.materials.new(color or 'painted'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']; I = b.inputs
        if color: I['Base Color'].default_value = (*lin(color), 1)
        else: a = N.new('ShaderNodeVertexColor'); a.layer_name = 'paint'; L.new(a.outputs['Color'], I['Base Color'])
        I['Roughness'].default_value = rough; I['Specular IOR Level'].default_value = .35; I['Sheen Weight'].default_value = .18; I['Sheen Roughness'].default_value = .45; I['Coat Weight'].default_value = wet; I['Coat Roughness'].default_value = .12
        if dents:
            g = N.new('ShaderNodeNewGeometry'); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 9 / size; n.inputs['Detail'].default_value = 2; L.new(g.outputs['Position'], n.inputs['Vector'])
            u = N.new('ShaderNodeBump'); u.inputs['Strength'].default_value = dents; u.inputs['Distance'].default_value = .03 * size; L.new(n.outputs['Fac'], u.inputs['Height']); L.new(u.outputs['Normal'], I['Normal'])
        if HAZE:
            a, z, much, c = HAZE; d = N.new('ShaderNodeCameraData'); f = N.new('ShaderNodeMapRange'); e = N.new('ShaderNodeEmission'); x = N.new('ShaderNodeMixShader'); f.interpolation_type = 'SMOOTHSTEP'; e.inputs[0].default_value = (*lin(c), 1)
            for i, v in zip(range(1, 5), (a, z, 0, much)): f.inputs[i].default_value = v
            L.new(d.outputs['View Distance'], f.inputs[0]); L.new(f.outputs[0], x.inputs[0]); L.new(b.outputs[0], x.inputs[1]); L.new(e.outputs[0], x.inputs[2]); L.new(x.outputs[0], N['Material Output'].inputs[0])
        PAINT[key] = m
    return PAINT[key]

# ---------- Shapes: each gives one object, standing at the origin ----------
def add(name, V, F, mat, colors=None):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(V, float).tolist(), [], F.tolist() if isinstance(F, np.ndarray) else F); me.materials.append(mat); me.shade_smooth()
    if colors is not None: a = me.color_attributes.new('paint', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.column_stack([colors, np.ones(len(colors))]).astype(np.float32).ravel())
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob
def soft(P, r, k=5):
    """An outline with its corners rounded off by at most r."""
    P = [np.array(p, float) for p in P]; out = [P[0]]
    for a, b, c in zip(P, P[1:], P[2:]):
        u, v = a - b, c - b; lu, lv = np.linalg.norm(u), np.linalg.norm(v); d = min(r, lu * .49, lv * .49); p, q = b + u / lu * d, b + v / lv * d
        out += [p * (1 - t) ** 2 + 2 * b * t * (1 - t) + q * t * t for t in np.linspace(0, 1, k)]
    return out + [P[-1]]
def lathe(P, mat, r=.02, n=40):
    """A round thing: the outline (radius, height) turned about its axis."""
    P = soft(P, r) if r else P; m = len(P); V = [(p[0] * math.cos(a), p[0] * math.sin(a), p[1]) for a in np.arange(n) / n * 2 * math.pi for p in P]
    ob = add('round', V, [(i * m + j, (i + 1) % n * m + j, (i + 1) % n * m + j + 1, i * m + j + 1) for i in range(n) for j in range(m - 1)], mat); return clean(ob)
def clean(ob, r=0, seg=4):
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if r: bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(9) > .35], offset=r, segments=seg, profile=.5, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free(); ob.data.shade_smooth(); return ob
def hull(P, mat, r=.02, seg=4):
    """The smallest lump around some points, edges rounded by r."""
    me = bpy.data.meshes.new('lump'); bm = bmesh.new(); [bm.verts.new(p) for p in P]; bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.dissolve_limit(bm, angle_limit=.02, verts=bm.verts, edges=bm.edges)
    bm.to_mesh(me); bm.free(); me.materials.append(mat); ob = bpy.data.objects.new('lump', me); bpy.context.scene.collection.objects.link(ob); return clean(ob, r, seg)
def box(w, l, h, mat, r=.02, top=1.0, z=0):
    """w, l, h: size; it stands at height z. top: how wide its top is, against its foot."""
    return hull([(x * w / 2 * k, y * l / 2 * k, z + t * h) for t, k in ((0, 1), (1, top)) for x in (-1, 1) for y in (-1, 1)], mat, r)
def ball(r, mat, squash=1.0, z=0, n=32): return lathe([(r * math.sin(a), z - r * squash * math.cos(a)) for a in np.linspace(0, math.pi, 17)], mat, 0, n)
def tube(P, r, mat):
    """A roll of clay along some points, round at both ends."""
    P = [np.array(p, float) for p in P]; tip = lambda a, b: [(a + (a - b) / np.linalg.norm(a - b) * r * math.cos(t), math.sin(t)) for t in (0, .4, .8, 1.2)]
    Q = tip(P[0], P[1]) + [(p, 1) for p in P] + tip(P[-1], P[-2])[::-1]
    cu = bpy.data.curves.new('roll', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 4; s = cu.splines.new('POLY'); s.points.add(len(Q) - 1)
    for q, (p, k) in zip(s.points, Q): q.co = (*p, 1); q.radius = k
    s.use_smooth = True; ob = bpy.data.objects.new('roll', cu); bpy.context.scene.collection.objects.link(ob); cu.materials.append(mat); return ob
def slab(P, y0, y1, mat, r=.03):
    """A flat piece, cut along the outline (x, z), from y0 at its back to y1 at its front, edges rounded by r."""
    n = len(P); ob = add('slab', [(x, y, z) for y in (y0, y1) for x, z in P], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], mat); bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > .6], offset=r, segments=4, profile=.5, affect='EDGES', clamp_overlap=True)
    for f in bm.faces: f.smooth = len(f.verts) < 9                         # only the rounded edge; a big flat face drawn smooth gets dark streaks
    bm.to_mesh(ob.data); bm.free(); me = ob.data; me.calc_loop_triangles(); assert abs(sum(t.area for t in me.loop_triangles) - sum(f.area for f in me.polygons)) < 1e-3, 'a corner of the outline is tighter than r: the face crosses itself and gets a hole'
    return ob
def ring(R, r, mat, n=40, m=12):
    V = [((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)) for a in np.arange(n) / n * 2 * math.pi for b in np.arange(m) / m * 2 * math.pi]
    return clean(add('ring', V, [(i * m + j, (i + 1) % n * m + j, (i + 1) % n * m + (j + 1) % m, i * m + (j + 1) % m) for i in range(n) for j in range(m)], mat))
def put(obs, at=(0, 0, 0), turn=0, size=1.0, tilt=0, lean=0):
    """Moves things: leaning about Y, tilted about X, turned about Z (degrees), in this order."""
    obs = obs if isinstance(obs, list) else [obs]                         # none of them has a parent, so matrix_basis is enough; matrix_world would need an update of the whole scene each time
    M = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, 'X') @ Matrix.Rotation(math.radians(lean), 4, 'Y') @ Matrix.Scale(size, 4)
    for o in obs: o.matrix_basis = M @ o.matrix_basis
    return obs
def again(obs):
    """The same things once more, to put them somewhere else."""
    out = []
    for o in obs: c = o.copy(); bpy.context.scene.collection.objects.link(c); out.append(c)
    return out

# ---------- Light, camera, picture ----------
def start(): bpy.ops.wm.read_factory_settings(use_empty=True); PAINT.clear(); HAZE.clear(); studio()
def studio():
    s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('ONEAPI', 'OPTIX', 'CUDA', 'HIP', 'METAL'):              # the graphics chip, whichever this computer has; without one the processor does it
        try: p.compute_device_type = kind
        except TypeError: continue
        p.get_devices(); gpu = [d for d in p.devices if d.type == kind]
        if gpu:
            for d in p.devices: d.use = d in gpu
            s.cycles.device = 'GPU'; break
    s.view_settings.view_transform = 'Khronos PBR Neutral'                # keeps the colours as they are painted
    s.cycles.use_denoising = True; s.cycles.max_bounces = 6; s.cycles.seed = 1; s.render.film_transparent = True
    w = bpy.data.worlds.new('air'); w.use_nodes = True; b = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); b.inputs[0].default_value = (.80, .90, 1.0, 1); b.inputs[1].default_value = .55; s.world = w
    o = w.node_tree.nodes.get('World Output') or w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(b.outputs[0], o.inputs[0])
def camera(at, look, lens):
    d = bpy.data.cameras.new('eye'); d.lens = lens; d.clip_end = 200; o = bpy.data.objects.new('eye', d); o.location = at; o.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera = o; bpy.context.view_layer.update(); return o
def shoot(path, w, h, samples, quality=82, crop=None):
    """crop: only this part of the frame, as (left, bottom, right, top) from 0 to 1."""
    s = bpy.context.scene; r = s.render; r.resolution_x = w; r.resolution_y = h; r.resolution_percentage = 100; s.cycles.samples = samples; r.use_border = r.use_crop_to_border = bool(crop)
    if crop: r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = crop
    i = r.image_settings; i.file_format = 'WEBP' if path.endswith('.webp') else 'PNG'; i.color_mode = 'RGBA'; i.quality = quality; r.filepath = path; bpy.ops.render.render(write_still=True)
def sun(come, strength, spread, color='#FFFFFF'):
    """Even light over a whole landscape. come: where it comes from; spread: how soft its shadows are (degrees)."""
    d = bpy.data.lights.new('sun', 'SUN'); d.energy = strength; d.angle = math.radians(spread); d.color = lin(color); o = bpy.data.objects.new('sun', d); o.rotation_euler = Vector(come).to_track_quat('Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); return o
