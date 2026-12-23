"""Models for the film table, in cm, Z up. Imported by build_scene.py.

The camera is modelled on the proportions of a Nikon F3HP with a 50mm lens
(148.5 x 101.5 mm body), the canisters on a standard 135 cassette. Lettering is
our own, drawn by assets/film/labels.js; ATLAS below mirrors its regions.
"""
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

scene = bpy.context.scene
rad = math.radians
TILE = 4.0        # cm covered by one repeat of the leather and grime maps
AW, AH = 2048, 1024
ATLAS = {         # x, y, w, h in canvas pixels: keep in step with printAtlas()
    "name": (0, 0, 1024, 256), "mark": (1024, 0, 256, 256),
    "dial": (1280, 0, 384, 384), "comp": (1664, 0, 384, 384),
    "aperture": (0, 384, 2048, 96), "distance": (0, 480, 2048, 128),
    "ring": (0, 608, 2048, 64), "cap": (0, 672, 352, 352),
    "loupe": (352, 672, 1696, 64), "dof": (352, 736, 1696, 64),
    "count": (352, 800, 128, 128),
}


def region(k):
    """Atlas region as Blender UVs (v up): u0, v0, u1, v1."""
    x, y, w, h = ATLAS[k]
    return x / AW, 1 - (y + h) / AH, (x + w) / AW, 1 - y / AH


# ---------------------------------------------------------------- materials
M = {}


def material(name, color, metal=0.0, rough=0.5, coat=0.0, image=None, alpha=False, leather=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.16
    if image:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(image, check_existing=True)
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
        if alpha:
            nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
    if leather:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(leather, check_existing=True)
        t.image.colorspace_settings.name = "Non-Color"
        n = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(t.outputs["Color"], n.inputs["Color"])
        nt.links.new(n.outputs["Normal"], b.inputs["Normal"])
    return m


def make_materials(tex, web):
    M.update({
        "label": material("label", (0.7, 0.6, 0.4), 0.0, 0.42, 0.5),
        "enamel": material("enamel", (0.006, 0.006, 0.0065), 0.0, 0.2, 0.6),
        "plastic": material("plastic", (0.01, 0.01, 0.011), 0.0, 0.36),
        "felt": material("felt", (0.006, 0.006, 0.007), 0.0, 1.0),
        "tin": material("tin", (0.36, 0.355, 0.345), 1.0, 0.34),
        "tin_in": material("tin_in", (0.2, 0.195, 0.19), 1.0, 0.5),
        "card": material("card", (0.8, 0.5, 0.1), 0.0, 0.55, image=os.path.join(tex, "box.png")),
        "leather": material("leather", (0.012, 0.0115, 0.0115), 0.0, 0.5, leather=os.path.join(web, "leather_nor.jpg")),
        "paint": material("paint", (0.011, 0.011, 0.012), 0.0, 0.3, 0.3),
        "chrome": material("chrome", (0.55, 0.54, 0.53), 1.0, 0.24),
        "rubber": material("rubber", (0.009, 0.009, 0.0095), 0.0, 0.55),
        "white": material("white", (0.75, 0.73, 0.68), 0.0, 0.5),
        "red": material("red", (0.42, 0.02, 0.012), 0.0, 0.4),
        "print": material("print", (1, 1, 1), 0.0, 0.5, image=os.path.join(tex, "atlas.png"), alpha=True),
        "satin": material("satin", (0.007, 0.007, 0.0075), 0.0, 0.42),
        "matte": material("matte", (0.005, 0.005, 0.0055), 0.0, 0.62),
        "grain": material("grain", (0.01, 0.01, 0.0105), 0.0, 0.48, leather=os.path.join(web, "leather_nor.jpg")),
        "led": material("led", (0.05, 0.006, 0.006), 0.0, 0.08, 1.0),
        "clear": material("clear", (0.3, 0.29, 0.27), 0.0, 0.12, 1.0),
        "coat": material("coat", (0.03, 0.012, 0.035), 0.0, 0.04, 1.0),
        "glass": material("glass", (1, 1, 1), 0.0, 0.0),
    })
    g = next(n for n in M["glass"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    g.inputs["Transmission Weight"].default_value = 1.0
    g.inputs["IOR"].default_value = 1.2


def make_maps(web):
    """Tileable leatherette normal map and a grime map (r = roughness), drawn once with numpy."""
    import numpy as np
    n = 512
    rng = np.random.default_rng(7)
    yy, xx = np.mgrid[0:n, 0:n] / n
    k = 40                                        # pebbles per tile: about a millimetre each
    jit = rng.random((k, k, 2))
    lift = rng.random((k, k))
    wob = lambda a, b, ph: 0.006 * np.sin(math.tau * (a * xx + b * yy) + ph)
    wx = xx + wob(3, 7, 0) + wob(-8, 5, 2) * 0.6
    wy = yy + wob(6, -4, 1) + wob(5, 9, 4) * 0.6
    f1, f2, top = np.full((n, n), 9.0), np.full((n, n), 9.0), np.zeros((n, n))
    cx, cy = np.floor(wx * k).astype(int), np.floor(wy * k).astype(int)
    for dx in (-2, -1, 0, 1, 2):
        for dy in (-2, -1, 0, 1, 2):
            i = (cy + dy) % k, (cx + dx) % k
            d = np.hypot((cx + dx + jit[i][..., 0] - wx * k) * 0.82, cy + dy + jit[i][..., 1] - wy * k)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            f1, top = np.where(near, d, f1), np.where(near, lift[i], top)
    e = np.clip((f2 - f1) / 0.55, 0, 1)
    h = e * e * (3 - 2 * e) * (0.75 + 0.35 * top) + 0.25 * np.clip(1 - f1, 0, 1)
    fq = np.fft.fftfreq(n)
    h = np.real(np.fft.ifft2(np.fft.fft2(h) * np.exp(-2 * (math.pi * 1.7) ** 2 * (fq[None] ** 2 + fq[:, None] ** 2))))
    gx, gy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
    v = np.dstack([-gx * 1.8, -gy * 1.8, np.ones_like(h)])
    v /= np.linalg.norm(v, axis=2, keepdims=True)

    def fbm(ax, ay, octs, seed):
        r = np.random.default_rng(seed)
        fx, fy = np.fft.fftfreq(n)[None] * n, np.fft.fftfreq(n)[:, None] * n
        amp = 1 / np.maximum(1, np.hypot(fx * ax, fy * ay)) ** octs
        s = np.real(np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) * amp))
        return (s - s.min()) / (s.max() - s.min())
    g = 0.55 * fbm(1, 1, 1.7, 1) + 0.25 * fbm(1, 9, 1.5, 2) + 0.2 * fbm(1, 1, 0.8, 3)
    for _ in range(46):                           # hairline scratches
        x, y, a, ln = rng.random() * n, rng.random() * n, rng.random() * math.tau, rng.integers(20, 150)
        t = np.arange(ln)
        g[(y + np.sin(a) * t).astype(int) % n, (x + np.cos(a) * t).astype(int) % n] += 0.16

    def save(name, rgb):
        im = bpy.data.images.new(name, n, n)
        im.colorspace_settings.name = "Non-Color"
        im.pixels.foreach_set(np.dstack([rgb, np.ones((n, n))]).astype("f4").ravel())
        im.filepath_raw, im.file_format = os.path.join(web, name + ".jpg"), "JPEG"
        im.save()
    save("leather_nor", v * 0.5 + 0.5)
    save("grime", np.repeat((0.74 + 0.26 * np.clip(g, 0, 1))[..., None], 3, 2))


# ---------------------------------------------------------------- mesh helpers
def finish(name, me, mat, sharp=32):
    me.materials.append(mat)
    me.validate()
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=rad(sharp))
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def lathe(name, profile, mat, segs=72, axis="z", ripple=None, sharp=32, reg=None, at=None, facing=None):
    """Spin (radius, height) points. axis='y' puts u=.5 at +Z with u rising towards
    +X, so a strip whose heights rise reads correctly from above with +Y up.
    ripple = (depth, count, profile indices, duty). reg maps UVs into the atlas.
    facing: "in" for a bore, or +1/-1 to point an open cone along the axis."""
    vs, fs, uvs = [], [], []
    n = len(profile)
    run = [0.0]
    for (r0, h0), (r1, h1) in zip(profile, profile[1:]):
        run.append(run[-1] + math.hypot(r1 - r0, h1 - h0))
    around = max(1, round(math.tau * max(r for r, _ in profile) / TILE))
    for i in range(segs + 1):
        t = i / segs
        for j, (r, h) in enumerate(profile):
            if ripple and j in ripple[2]:
                duty = ripple[3] if len(ripple) > 3 else 0.5
                r += ripple[0] * (1 if (t * ripple[1] + 0.001) % 1 < duty else -1)
            th = (t - 0.5) * math.tau
            vs.append((r * math.sin(th), h, r * math.cos(th)) if axis == "y"
                      else (r * math.cos(th), r * math.sin(th), h))
            if reg:
                uvs.append((reg[0] + (reg[2] - reg[0]) * t, reg[1] + (reg[3] - reg[1]) * run[j] / run[-1]))
            else:
                uvs.append((t * around, run[j] / TILE))
    for i in range(segs):
        for j in range(n - 1):
            a, b = i * n + j, (i + 1) * n + j
            fs.append((a, b, b + 1, a + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    uv = me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        uv.data[lp.index].uv = uvs[lp.vertex_index]
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # An open shell can come out inside-out: Cycles doesn't care, WebGL culls it.
    k = 1 if axis == "y" else 2
    mid = sum(v.co[k] for v in bm.verts) / len(bm.verts)
    out = 0.0
    for f in bm.faces:
        c = f.calc_center_median()
        c[k] -= mid
        if facing == "in":
            c[k] = 0
            c.negate()
        elif facing:
            c = Vector((0, facing, 0) if axis == "y" else (0, 0, facing))
        out += f.normal.dot(c) * f.calc_area()
    if out < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    if at:
        bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    bm.to_mesh(me)
    bm.free()
    return finish(name, me, mat, sharp)


def cm_uv(bm):
    """Box-projected UVs in tile units, so grain is the same size everywhere."""
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")   # one name, or join() splits them
    for f in bm.faces:
        a = [abs(c) for c in f.normal]
        for lp in f.loops:
            x, y, z = lp.vert.co
            lp[uv].uv = ((x, z) if a[1] >= a[0] and a[1] >= a[2] else (y, z) if a[0] >= a[2] else (x, y))
            lp[uv].uv /= TILE


def rbox(name, size, mat, bevel=0.1, segs=3, loc=(0, 0, 0), sharp=40, cuts=0, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, profile=0.5, affect="EDGES")
    if cuts:
        big = [e for e in bm.edges if e.calc_length() > 1]
        bmesh.ops.subdivide_edges(bm, edges=big, cuts=cuts, use_grid_fill=True)
    if rot:
        bmesh.ops.rotate(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    bm.normal_update()
    cm_uv(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return finish(name, me, mat, sharp)


def hull(name, pts, mat, bevel=0.1, segs=3, cuts=0, sharp=40):
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    r = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=list({g for g in r["geom_unused"] + r["geom_interior"] if isinstance(g, bmesh.types.BMVert)}), context="VERTS")
    bmesh.ops.dissolve_limit(bm, angle_limit=rad(2), verts=bm.verts, edges=bm.edges)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)
    if cuts:
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 1], cuts=cuts, use_grid_fill=True)
    bm.normal_update()
    cm_uv(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return finish(name, me, mat, sharp)


def loft(name, w, d, r, profile, mat, loc=(0, 0), per=7, step=0.8, sharp=32):
    """Rounded-rectangle solid: profile is (inset, z) from the bottom up."""
    def ring(i):
        hw, hd, rr = w / 2 - i, d / 2 - i, max(0.02, r - i)
        pts = []
        for q, (sx, sy) in enumerate([(1, -1), (1, 1), (-1, 1), (-1, -1)]):
            c = (sx * (hw - rr), sy * (hd - rr))
            for a in range(per + 1):
                t = rad(-90 + 90 * q + 90 * a / per)
                pts.append((c[0] + rr * math.cos(t), c[1] + rr * math.sin(t)))
        return pts
    # the straight runs need points too, or per-vertex shading smears along them
    base = ring(profile[0][0])
    extra = [max(0, int(math.dist(base[k], base[(k + 1) % len(base)]) / step) - 1) for k in range(len(base))]
    loops = []
    for i, _ in profile:
        p, full = ring(i), []
        for k, a in enumerate(p):
            b = p[(k + 1) % len(p)]
            for e in range(extra[k] + 1):
                t = e / (extra[k] + 1)
                full.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        loops.append(full)
    bm = bmesh.new()
    rows = [[bm.verts.new((x + loc[0], y + loc[1], z)) for x, y in lp] for lp, (_, z) in zip(loops, profile)]
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(rows[-1])
    bm.faces.new(rows[0][::-1])
    bm.normal_update()
    cm_uv(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return finish(name, me, mat, sharp)


def from_bm(name, bm, mat, sharp=32, out=None, scale=1.0):
    """Finish a bmesh; `out` is a direction the faces should broadly look towards."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if out and sum(f.normal.dot(Vector(out)) * f.calc_area() for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.normal_update()
    cm_uv(bm)
    if scale != 1:
        uv = bm.loops.layers.uv["UVMap"]
        for f in bm.faces:
            for lp in f.loops:
                lp[uv].uv *= scale
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return finish(name, me, mat, sharp)


def sheet(name, fn, ns, rows, mat, out):
    """A skin: fn(s, row) -> point, s running 0..1."""
    bm = bmesh.new()
    g = [[bm.verts.new(fn(i / ns, r)) for i in range(ns + 1)] for r in rows]
    for a, b in zip(g, g[1:]):
        for i in range(ns):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    return from_bm(name, bm, mat, 40, out)


def curve(pts, t):
    """Catmull-Rom through pts, by point index."""
    x = t * (len(pts) - 1)
    i = min(int(x), len(pts) - 2)
    f = x - i
    q = [Vector(pts[max(0, min(len(pts) - 1, i + k))]) for k in (-1, 0, 1, 2)]
    return 0.5 * (2 * q[1] + (q[2] - q[0]) * f + (2 * q[0] - 5 * q[1] + 4 * q[2] - q[3]) * f * f + (3 * q[1] - q[0] - 3 * q[2] + q[3]) * f ** 3)


def outline(poly, n=120, rounds=3):
    """Closed 2D outline with rounded corners and evenly spaced points."""
    p = [Vector(q) for q in poly]
    for k in range(rounds):
        c = 0.25 if k else 0.2
        p = [v for i, a in enumerate(p) for v in (a.lerp(p[(i + 1) % len(p)], c), a.lerp(p[(i + 1) % len(p)], 1 - c))]
    d = [0.0]
    for i, a in enumerate(p):
        d.append(d[-1] + (p[(i + 1) % len(p)] - a).length)
    out, i = [], 0
    for k in range(n):
        t = d[-1] * k / n
        while d[i + 1] < t:
            i += 1
        out.append(p[i].lerp(p[(i + 1) % len(p)], (t - d[i]) / max(1e-9, d[i + 1] - d[i])))
    if sum(a.x * b.y - b.x * a.y for a, b in zip(out, out[1:] + out[:1])) < 0:
        out.reverse()
    return out


def inset(pts, d):
    n = len(pts)
    out = []
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
        out.append(p + Vector((-t.y, t.x)) * d)
    return out


def stack(name, pts, steps, mat, sharp=32, scale=1.0):
    """Slab with a moulded edge: steps are (inset, z) from the outside in, then capped."""
    bm = bmesh.new()
    rows = [[bm.verts.new((*q, z)) for q in inset(pts, d)] for d, z in steps]
    n = len(pts)
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.triangulate(bm, faces=[bm.faces.new(rows[-1])])
    return from_bm(name, bm, mat, sharp, (0, 0, 1), scale)


def tube(name, pts, r, mat, k=10):
    """Bent wire along a closed loop of points."""
    bm, n, rows = bmesh.new(), len(pts), []
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
        a = t.cross(Vector((0.13, 0.97, 0.2))).normalized()
        b = t.cross(a)
        rows.append([bm.verts.new(p + (a * math.cos(math.tau * j / k) + b * math.sin(math.tau * j / k)) * r) for j in range(k)])
    for i in range(n):
        a, b = rows[i], rows[(i + 1) % n]
        for j in range(k):
            bm.faces.new((a[j], a[(j + 1) % k], b[(j + 1) % k], b[j]))
    return from_bm(name, bm, mat, 60)


def taper(name, p0, r0, p1, r1, z0, z1, mat, bevel=0.06):
    """A lever: the hull of two circles, extruded."""
    pts = []
    for (x, y), r in ((p0, r0), (p1, r1)):
        for i in range(20):
            a = math.tau * i / 20
            pts += [(x + r * math.cos(a), y + r * math.sin(a), z) for z in (z0, z1)]
    return hull(name, pts, mat, bevel, 2)


def decal(name, corners, reg, shift=(0, 0, 0)):
    """A printed quad: corners are bottom-left, bottom-right, top-right, top-left."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(c) + Vector(shift) for c in corners], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name="UVMap")
    u0, v0, u1, v1 = region(reg)
    for i, c in enumerate([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
        uv.data[i].uv = c
    return finish(name, me, M["print"])


def flat(name, x, y, z, r, reg, rot=0):
    c, s = r * math.cos(rad(rot)), r * math.sin(rad(rot))
    return decal(name, [(x - c + s, y - s - c, z), (x + c + s, y + s - c, z), (x + c - s, y + s + c, z), (x - c - s, y - s + c, z)], reg)


def join(name, obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].name = obs[0].data.name = name
    return obs[0]


def split(name, obs):
    """Join the parts, keeping the lettering apart: baked together it would shade what it sits on."""
    ink = [o for o in obs if o.data.materials[0] is M["print"]]
    return [join(name, [o for o in obs if o not in ink]), join(name + "_print", ink)]


def place(ob, spec, z=0.0):
    ob.location = (*spec["pos"], z)
    ob.rotation_euler = (0, 0, rad(spec["rot"]))
    return ob


# ---------------------------------------------------------------- 135 cassette
def cassette():
    R = 1.205
    # Cross-section of the shell: one sheet wrapped round, both ends running out
    # together as the lips. th is measured from +Z towards +X.
    path = [(1.50, -1.05, None), (1.2, -1.065, None), (0.9, -1.085, None), (0.6, -1.115, None)]
    steps = 84
    for i in range(steps + 1):
        th = rad(-196 + (112 + 196) * i / steps)
        path.append((R * math.sin(th), R * math.cos(th), 0.5 + th / math.tau))
    path += [(1.075, -0.60, None), (1.07, -0.70, None), (1.095, -0.80, None), (1.155, -0.87, None),
             (1.25, -0.905, None), (1.38, -0.915, None), (1.50, -0.92, None)]
    us = [p[2] for p in path]
    first, last = next(i for i, u in enumerate(us) if u is not None), max(i for i, u in enumerate(us) if u is not None)
    for i in range(first - 1, -1, -1):
        us[i] = us[i + 1] - math.dist(path[i][:2], path[i + 1][:2]) / (math.tau * R)
    for i in range(last + 1, len(path)):
        us[i] = us[i - 1] + math.dist(path[i][:2], path[i - 1][:2]) / (math.tau * R)
    E = 1.86
    ys = [-E, -1.80, -1.785, -1.7] + [-1.5 + 3.0 * i / 10 for i in range(11)] + [1.7, 1.785, 1.80, E]
    n = len(ys)
    vs, fs, uv_of = [], [], []
    for (x, z, _), u in zip(path, us):
        for y in ys:
            vs.append((x, y, z))
            uv_of.append((u, (y + E) / (2 * E)))
    for i in range(len(path) - 1):
        for j in range(n - 1):
            a, b = i * n + j, (i + 1) * n + j
            fs.append((a, a + 1, b + 1, b))
    me = bpy.data.meshes.new("can_body")
    me.from_pydata(vs, [], fs)
    uv = me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        uv.data[lp.index].uv = uv_of[lp.vertex_index]
    top = max(me.polygons, key=lambda p: p.center.z)
    if top.normal.z < 0:
        me.flip_normals()
    body = finish("can_body", me, M["label"], 50)

    cap = [(1.20, 1.79), (1.245, 1.795), (1.268, 1.82), (1.275, 1.87), (1.275, 2.03), (1.265, 2.085), (1.235, 2.12),
           (1.195, 2.13), (1.155, 2.115), (1.13, 2.08), (1.12, 2.02), (1.08, 1.985), (0.86, 1.975), (0.83, 1.985),
           (0.80, 2.03), (0.76, 2.05), (0.67, 2.05), (0.64, 2.03), (0.63, 1.95)]
    parts = [lathe("cap_top", cap, M["enamel"], 72, "y"), lathe("cap_bot", [(r, -h) for r, h in cap], M["enamel"], 72, "y")]
    # Light-trap felt: a fuzzy edge that peeks past the metal on three sides.
    random.seed(11)
    bm = bmesh.new()
    rows, m = [], 90
    for i in range(m + 1):
        y = -1.83 + 3.66 * i / m
        j = lambda k: random.uniform(-k, k)
        rows.append([bm.verts.new(p) for p in ((1.2, y, -0.95), (1.50 + j(.012), y, -0.94 + j(.01)), (1.555 + j(.03), y, -0.95 + j(.016)),
                                               (1.555 + j(.03), y, -1.02 + j(.016)), (1.50 + j(.012), y, -1.035 + j(.01)), (1.2, y, -1.035))])
    for a, b in zip(rows, rows[1:]):
        for k in range(5):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cm_uv(bm)
    me = bpy.data.meshes.new("felt")
    bm.to_mesh(me); bm.free()
    parts.append(finish("felt", me, M["felt"], 180))
    caps = join("can_caps", parts)

    def tube(h, r, bore, deep):
        return [(r, 1.9), (r, h - 0.05), (r - 0.015, h - 0.015), (r - 0.05, h), (bore + 0.04, h), (bore + 0.012, h - 0.015),
                (bore, h - 0.05), (bore, deep), (0.0, deep)]
    spool = join("can_spool", [
        lathe("hub", tube(2.66, 0.575, 0.44, 2.0), M["plastic"], 56, "y", facing=1),
        lathe("hub_b", [(r, -h) for r, h in tube(2.17, 0.64, 0.42, 1.8)], M["plastic"], 56, "y", facing=-1),
        rbox("key", (0.86, 0.42, 0.13), M["plastic"], 0.02, 2, (0, 2.2, 0)),
        rbox("key_b", (0.82, 0.24, 0.13), M["plastic"], 0.02, 2, (0, -1.95, 0)),
    ])
    return [body, caps, spool]


# ---------------------------------------------------------------- the SLR
def barrel(y0, axis_x, axis_z, glass_name):
    """50mm lens pointing -Y from the mount plane y0. Profiles are (radius, distance out)."""
    at = (axis_x, y0, axis_z)

    def ring(name, prof, mat, segs=96, **kw):
        return lathe(name, [(r, -d * 0.74) for r, d in prof], M[mat], segs, "y", at=at, **kw)
    p = [
        ring("mount", [(3.2, -0.05), (3.2, 0.1), (3.17, 0.15), (3.08, 0.16), (3.05, 0.17), (3.05, 0.2), (2.7, 0.2)], "chrome"),
        # aperture ring: scalloped grip, then the engraved band
        ring("ap", [(2.7, 0.2), (3.02, 0.2), (3.1, 0.24), (3.1, 0.52), (3.05, 0.56), (3.0, 0.58), (3.0, 1.0), (2.96, 1.02), (2.9, 1.03)],
             "paint", 144, ripple=(0.045, 24, (2, 3), 0.62)),
        ring("dofb", [(2.9, 1.03), (3.0, 1.04), (3.03, 1.06), (3.03, 1.42), (3.0, 1.45), (2.95, 1.46)], "chrome"),
        ring("dist", [(2.95, 1.46), (3.04, 1.47), (3.06, 1.5), (3.06, 2.06), (3.1, 2.12), (3.16, 2.14)], "paint"),
        # focus ring: rubber blocks
        ring("fo", [(3.1, 2.12), (3.2, 2.14), (3.24, 2.18), (3.24, 2.62), (3.17, 2.64), (3.17, 2.7), (3.24, 2.72), (3.24, 3.16),
                    (3.17, 3.18), (3.17, 3.24), (3.24, 3.26), (3.24, 3.6), (3.2, 3.64), (3.1, 3.66)],
             "rubber", 216, ripple=(0.03, 54, (2, 3, 6, 7, 10, 11), 0.62)),
        # front rim, filter thread, engraved ring, then the stepped baffle down to the glass
        ring("fr", [(3.1, 3.64), (3.12, 3.7), (3.12, 4.0), (3.1, 4.08), (3.05, 4.12), (2.97, 4.12), (2.93, 4.09), (2.92, 4.03)], "paint", 144),
        ring("ft", [(2.92 - 0.035 * (i % 2), 4.04 - 0.032 * i) for i in range(13)], "satin", 120, facing="in"),
        ring("nr", [(2.9, 3.66), (2.84, 3.63), (2.36, 3.6), (2.33, 3.57), (2.33, 3.5), (2.27, 3.49), (2.26, 3.42), (2.2, 3.41), (2.19, 3.34), (2.13, 3.33), (2.12, 3.26), (2.06, 3.25), (2.04, 3.18)], "matte", 120, facing=-1),
        ring("gr", [(2.07, 3.25), (2.055, 3.29), (2.02, 3.29), (2.0, 3.24)], "satin", 96, facing=-1),
        ring("in", [(2.03, 3.2), (1.92, 2.8), (1.78, 2.78), (1.72, 2.3), (1.55, 2.27), (1.5, 1.6), (1.3, 1.55), (1.2, 0.9), (0, 0.8)], "matte", 96, facing=-1),
    ]
    prints = [
        ring("p1", [(3.006, 0.96), (3.006, 0.62)], "print", 96, reg=region("aperture")),
        ring("p2", [(3.036, 1.40), (3.036, 1.08)], "print", 96, reg=region("dof")),
        ring("p3", [(3.066, 2.03), (3.066, 1.53)], "print", 96, reg=region("distance")),
        ring("p4", [(2.38, 3.607), (2.82, 3.634)], "print", 96, reg=region("ring"), facing=-1),
    ]
    # Three coated surfaces at different depths give the lens its layered reflections.
    dome = lambda r, d, bulge, k=9: [(r * i / k, d + bulge * (1 - (i / k) ** 2)) for i in range(k, -1, -1)]
    inner = [ring("c1", dome(1.5, 1.62, 0.22), "coat", 64, facing=-1)]
    # the claw that couples the aperture ring to the meter
    ear = outline([(-0.62, 0), (-0.62, 0.5), (-0.22, 0.5), (-0.14, 0.22), (0.14, 0.22), (0.22, 0.5), (0.62, 0.5), (0.62, 0)], 64)
    claw = stack("ears", ear, [(0, 0), (0, 0.1), (0.03, 0.13)], M["chrome"])
    claw.data.transform(Matrix.Translation((axis_x, y0 - 0.36, axis_z + 2.98)) @ Matrix.Rotation(rad(90), 4, "X"))
    inner.append(claw)
    blades = []
    for i in range(7):                               # the iris, almost wide open
        a, b, o, q = math.tau * i / 7, math.tau * (i + 1) / 7, 1.56, 1.2
        pts = [(o * math.sin(a), o * math.cos(a)), (o * math.sin(b), o * math.cos(b)), (q * math.sin(b + .3), q * math.cos(b + .3)), (q * math.sin(a + .3), q * math.cos(a + .3))]
        me = bpy.data.meshes.new("blade")
        me.from_pydata([(x + at[0], y0 - 1.44 - 0.012 * i, z + at[2]) for x, z in pts], [], [(3, 2, 1, 0)])
        me.uv_layers.new(name="UVMap")
        blades.append(finish("blade", me, M["felt"]))
        if blades[-1].data.polygons[0].normal.y > 0:
            blades[-1].data.flip_normals()
    front = ring(glass_name, dome(2.03, 3.24, 0.4, 14), "glass", 72, facing=-1)
    return p + prints + inner + blades, front


def slr():
    P, LX, LZ = [], 1.45, 3.07         # lens axis
    add = P.append
    knob = lambda n, prof, mat, x, y, segs=72, **kw: lathe(n, prof, M[mat], segs, at=(x, y, 0), **kw)
    stud = lambda n, prof, mat, x, z, y, segs=48, **kw: lathe(n, [(r, -h) for r, h in prof], M[mat], segs, "y", at=(x, y, z), **kw)

    # ---- body: base plate, leatherette, top plate
    add(loft("base", 14.3, 3.6, 1.5, [(0.14, 0.0), (0.04, 0.04), (0, 0.12), (0, 0.6), (0.03, 0.66), (0.1, 0.68)], M["paint"]))
    add(loft("skin", 14.12, 3.42, 1.42, [(0, 0.6)] + [(0, 0.8 + 4.4 * i / 9) for i in range(10)] + [(0, 5.42)], M["leather"]))
    add(loft("topp", 14.3, 3.6, 1.5, [(0.1, 5.34), (0.02, 5.37), (0, 5.42), (0, 6.12), (0.05, 6.24), (0.26, 6.42), (0.36, 6.46), (0.9, 6.47), (1.5, 6.47)], M["paint"]))
    # ---- hand grip: a moulded swell that the top and base plates flow out over
    swell = [(-4.98, -1.74), (-5.2, -1.82), (-5.45, -1.96), (-5.7, -2.16), (-5.98, -2.33), (-6.35, -2.4), (-6.74, -2.36), (-7.04, -2.14), (-7.18, -1.75), (-7.2, -1.0), (-7.17, -0.3)]
    flush = [(-4.98, -1.8), (-5.25, -1.8), (-5.5, -1.8), (-5.75, -1.8), (-6.02, -1.75), (-6.32, -1.65), (-6.62, -1.46), (-6.88, -1.18), (-7.04, -0.88), (-7.13, -0.58), (-7.15, -0.3)]
    ease = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (v - a) / (b - a))))

    hem = lambda s: 5.36 - 0.5 * ease(0.1, 0.4, s)             # lower edge of the shoulder
    lip = lambda s: 0.7 + 0.2 * ease(0.1, 0.45, s)             # upper edge of the foot

    def skin(s, z, k, off):
        """Between the plate outline (k=0) and the grip (k=1), pushed out by off."""
        q = curve(flush, s).lerp(curve(swell, s), k)
        t = curve(flush, min(1, s + .01)).lerp(curve(swell, min(1, s + .01)), k) - curve(flush, max(0, s - .01)).lerp(curve(swell, max(0, s - .01)), k)
        t.normalize()
        off = off * ease(0, 0.1, s) - 0.045 * (1 - ease(0.02, 0.2, s))      # melts into the plate by the red line
        return (q.x + t.y * off, q.y - t.x * off, z)
    add(sheet("grip", lambda s, t: skin(s, lip(s) - 0.1 + (hem(s) + 0.2 - lip(s)) * t, 1, 0), 44, [i / 13 for i in range(14)], M["satin"], (-0.5, -1, 0)))
    sh = [(0, 0, -0.04), (0, 0, 0.03), (0.012, 0, 0.06), (0.03, 0, 0.075)] + [(v, ease(1.0, 0.2, v), 0.09 - 0.125 * v) for v in (0.12, 0.25, 0.36, 0.47, 0.58, 0.69, 0.8, 0.9, 1.0)]
    add(sheet("shld", lambda s, r: skin(s, hem(s) + (6.16 - hem(s)) * r[0], r[1] if r[0] > 0.2 else 1, r[2]), 90, sh, M["paint"], (-0.5, -1, 0)))
    add(sheet("foot", lambda s, r: skin(s, lip(s) + (0.12 - lip(s)) * r[0], r[1] if r[0] > 0.2 else 1, r[2]), 90, sh, M["paint"], (-0.5, -1, 0)))
    add(rbox("line", (0.11, 0.1, 4.66), M["red"], 0.025, 2, (-4.93, -1.72, 3.02)))
    # ---- mirror box: shoulders taper in towards the prism
    pts = []
    for y, g in ((-2.5, 0.13), (-2.3, 0.0), (-1.0, 0.0)):
        for w, z in ((3.05, 0.34 + g), (3.24, 0.7 + g), (3.24, 5.0), (2.72, 6.92 - g)):
            pts += [(LX - w + g, y, z), (LX + w - g, y, z)]
    add(hull("mbox", pts, M["paint"], 0.07, 3, cuts=2, sharp=45))
    add(stud("idx", [(0.1, 0), (0.1, 0.03), (0.07, 0.05), (0, 0.05)], "white", LX + 2.86, 4.72, -2.45, 24))

    # ---- high-eyepoint prism: lower tier with the illuminator window, then the nameplate
    f, b = -2.95, 2.55
    x = lambda v: (LX - v, LX + v)
    pts = [(q, f + 0.06, z) for q in x(2.46) for z in (6.5, 7.36)] + [(q, -1.2, z) for q in x(2.52) for z in (6.5, 7.36)]
    add(hull("tier", pts, M["paint"], 0.05, 2, cuts=2))
    add(rbox("sill", (4.86, 0.5, 0.05), M["matte"], 0.015, 1, (LX, f + 0.3, 7.385)))
    pts = [(q, f - 0.02, 7.42) for q in x(2.44)] + [(q, f + 0.04, 8.5) for q in x(2.36)] + [(q, f + 0.1, 9.14) for q in x(1.92)]
    pts += [(q, -1.75, 10.1) for q in x(1.5)] + [(q, 2.05, 10.12) for q in x(1.5)] + [(q, b, 9.4) for q in x(1.75)]
    pts += [(q, b, 6.6) for q in x(2.3)] + [(q, -1.0, 6.6) for q in x(2.42)]
    add(hull("prism", pts, M["paint"], 0.075, 3, cuts=2))
    add(rbox("slot", (0.52, 0.06, 0.62), M["matte"], 0.02, 1, (LX - 0.05, f + 0.05, 6.92)))
    add(rbox("ilf", (1.12, 0.07, 0.56), M["matte"], 0.03, 2, (LX + 0.95, f + 0.05, 6.93)))
    add(rbox("ill", (0.98, 0.06, 0.42), M["clear"], 0.03, 2, (LX + 0.95, f + 0.035, 6.93)))
    for q in x(2.44):                                  # screws in the cheeks
        add(lathe("scr", [(0.11, 0), (0.11, 0.02), (0.08, 0.035), (0.0, 0.03)], M["chrome"], 20))
        P[-1].data.transform(Matrix.Translation((q, -2.3, 7.9)) @ Matrix.Rotation(rad(90 if q > LX else -90), 4, "Y"))
    add(rbox("eyeb", (3.5, 0.6, 2.7), M["paint"], 0.16, 3, (LX, 2.7, 8.1)))
    add(stud("eye", [(0.95, -0.0), (1.28, 0), (1.32, -0.05), (1.32, -0.24), (1.25, -0.3), (1.02, -0.3), (0.98, -0.22), (0.9, -0.1), (0, -0.1)], "rubber", LX, 8.15, 2.98))
    add(rbox("plev", (0.36, 0.9, 0.62), M["plastic"], 0.07, 2, (LX - 2.68, -1.6, 7.1)))
    add(rbox("pdot", (0.2, 0.24, 0.3), M["red"], 0.04, 2, (LX - 2.56, f + 0.32, 6.76)))
    slope = lambda v, z: (LX + v, f - 0.033 + 0.06 * (z - 7.42) / 1.08, z)
    add(decal("nm", [slope(-1.66, 7.62), slope(1.66, 7.62), slope(1.66, 8.45), slope(-1.66, 8.45)], "name"))

    # ---- release, frame counter and advance lever
    sx, sy = -4.5, -0.15
    add(taper("lev", (sx, sy), 0.98, (-6.75, 1.35), 0.34, 6.62, 6.86, M["paint"], 0.07))
    add(taper("levt", (-6.35, 1.12), 0.36, (-7.05, 1.62), 0.3, 6.56, 6.98, M["plastic"], 0.1))
    add(knob("rel", [(1.12, 6.44), (1.14, 6.5), (1.14, 6.6), (1.06, 6.64), (1.02, 6.86), (1.05, 6.9), (1.05, 7.2), (0.98, 7.3), (0.78, 7.34), (0.72, 7.3),
                     (0.62, 7.27), (0.46, 7.27), (0.42, 7.24)], "paint", sx, sy, 96))
    add(knob("relb", [(0.43, 7.24), (0.42, 7.36), (0.38, 7.4), (0.24, 7.38), (0.13, 7.33), (0.11, 7.2), (0, 7.2)], "chrome", sx, sy))
    add(rbox("lock", (0.7, 0.3, 0.16), M["plastic"], 0.05, 2, (sx - 0.15, sy - 1.18, 6.55), rot=Matrix.Rotation(rad(8), 3, "Z")))
    add(knob("st", [(0.2, 6.45), (0.2, 6.62), (0.16, 6.67), (0, 6.67)], "plastic", sx - 1.5, sy - 0.85, 32))
    add(flat("cnt", sx - 1.62, sy + 0.1, 6.478, 0.36, "count", -35))

    # ---- shutter speed dial
    dx, dy = -2.05, 0.1
    add(knob("sb", [(1.12, 6.44), (1.12, 6.7), (1.06, 6.76), (0.98, 6.78)], "paint", dx, dy, 96))
    add(knob("sd", [(0.98, 6.78), (1.04, 6.8), (1.07, 6.84), (1.07, 7.4), (1.03, 7.46), (0.96, 7.5), (0.9, 7.51), (0.3, 7.51)],
             "paint", dx, dy, 120, ripple=(0.028, 30, (1, 2, 3, 4), 0.6)))
    add(knob("sc", [(0.3, 7.5), (0.3, 7.6), (0.26, 7.64), (0, 7.65)], "chrome", dx, dy, 48))
    add(flat("sp", dx, dy, 7.516, 0.94, "dial"))
    add(rbox("mlt", (0.55, 0.3, 0.18), M["plastic"], 0.05, 2, (dx + 0.1, dy - 1.2, 6.56)))

    # ---- rewind crank over the film speed and compensation dial
    rx, ry = 5.5, 0.05
    add(knob("cb", [(1.18, 6.44), (1.2, 6.5), (1.2, 6.82), (1.16, 6.88), (0.8, 6.9)], "paint", rx, ry, 120, ripple=(0.025, 30, (1, 2), 0.6)))
    add(flat("cd", rx, ry, 6.905, 1.12, "comp"))
    add(knob("ck", [(0.72, 6.88), (0.74, 6.94), (0.74, 7.34), (0.68, 7.42), (0.6, 7.43), (0.58, 7.38), (0, 7.38)], "paint", rx, ry, 96, ripple=(0.012, 32, (1, 2))))
    add(taper("arm", (rx - 0.32, ry), 0.17, (rx + 0.5, ry), 0.2, 7.38, 7.52, M["chrome"], 0.03))
    add(knob("ak", [(0.2, 7.5), (0.21, 7.56), (0.21, 7.78), (0.17, 7.83), (0, 7.83)], "plastic", rx + 0.5, ry, 32))

    # ---- front controls
    y = -1.7
    add(decal("mk", [(-4.72, -1.812, 5.5), (-3.8, -1.812, 5.5), (-3.8, -1.812, 6.12), (-4.72, -1.812, 6.12)], "mark"))
    # self-timer lamp: two dark red prisms in a frame
    add(rbox("win", (0.88, 0.14, 0.98), M["satin"], 0.05, 3, (-4.24, y - 0.03, 4.52)))
    for q in (-0.2, 0.2):
        add(rbox("led", (0.62, 0.1, 0.34), M["led"], 0.04, 2, (-4.24, y - 0.075, 4.52 + q), rot=Matrix.Rotation(rad(9 if q > 0 else -9), 3, "X")))
    # memory lock: a silver button through a teardrop lever
    drop = lambda n, cx, cz, r, ex, ez, er, y0, y1, mat: hull(n, [(px + pr * math.cos(math.tau * i / 28), yy, pz + pr * math.sin(math.tau * i / 28))
                                                                for px, pz, pr in ((cx, cz, r), (ex, ez, er)) for i in range(28) for yy in (y0, y1)], M[mat], 0.05, 2)
    add(stud("m1b", [(0.7, 0), (0.7, 0.08), (0.66, 0.12), (0.5, 0.12)], "satin", -2.62, 4.5, y))
    add(drop("m1", -2.62, 4.5, 0.6, -2.72, 5.22, 0.27, y - 0.1, y - 0.42, "paint"))
    add(stud("m1c", [(0.43, 0.4), (0.43, 0.46), (0.39, 0.47), (0.375, 0.44), (0.37, 0.9), (0.34, 0.95), (0.3, 0.965), (0, 0.965)], "chrome", -2.62, 4.5, y, 64))
    # depth-of-field preview: a domed black button in a ring, with the mirror lock lever
    add(rbox("m2l", (0.32, 0.26, 1.0), M["paint"], 0.07, 3, (-2.22, y - 0.12, 2.42)))
    add(stud("m2", [(0.54, 0), (0.54, 0.24), (0.5, 0.3), (0.45, 0.3), (0.42, 0.2)], "paint", -2.6, 1.8, y, 64))
    add(stud("m2c", [(0.4, 0.15), (0.4, 0.42)] + [(0.4 * math.cos(rad(a)), 0.42 + 0.16 * math.sin(rad(a))) for a in range(12, 91, 13)], "enamel", -2.6, 1.8, y, 64))
    # lens release, with its guard on the mirror box side
    add(rbox("m3g", (0.5, 0.34, 0.92), M["paint"], 0.08, 3, (4.86, y - 0.12, 3.1)))
    add(stud("m3b", [(0.45, 0), (0.45, 0.1), (0.41, 0.13), (0.36, 0.13)], "satin", 5.16, 3.1, y, 64))
    add(stud("m3", [(0.365, 0.05), (0.365, 0.56), (0.335, 0.61), (0.3, 0.625), (0, 0.625)], "chrome", 5.16, 3.1, y, 64))
    # flash sync socket: threaded collar, dark bore, centre pin
    add(stud("pc", [(0.46, 0), (0.47, 0.06), (0.47, 0.2), (0.43, 0.26), (0.36, 0.27), (0.33, 0.24)], "chrome", 5.82, 5.42, y - 0.08, 64))
    add(stud("pcb", [(0.34, 0.25), (0.28, 0.19), (0.27, 0.15), (0.24, 0.15), (0.23, 0.11), (0.0, 0.1)], "matte", 5.82, 5.42, y - 0.08, 48))
    add(stud("pcp", [(0.13, 0.1), (0.13, 0.2), (0.1, 0.21), (0.08, 0.16), (0.04, 0.16), (0.03, 0.2), (0, 0.2)], "chrome", 5.82, 5.42, y - 0.08, 32))
    # ---- strap lugs with triangular split rings
    for s in (-1, 1):
        add(lathe("lug", [(0.36, 0), (0.36, 0.1), (0.31, 0.17), (0.2, 0.2), (0.17, 0.24), (0.17, 0.42), (0.27, 0.46), (0.28, 0.54), (0.2, 0.6), (0, 0.62)], M["chrome"], 40))
        P[-1].data.transform(Matrix.Translation((s * 7.1, -0.55, 5.45)) @ Matrix.Rotation(rad(90 * s), 4, "Y"))
        tri = outline([(-0.16, 0.2), (0.16, 0.2), (0.58, -1.02), (-0.58, -1.02)], 72)
        for k in (0, 1):                               # two turns of wire
            m = Matrix.Translation((s * (7.43 + 0.0 * k), -0.6 - 0.105 * k, 5.4)) @ Matrix.Rotation(rad(-s * 16), 4, "Y") @ Matrix.Rotation(rad(14 + 3 * k), 4, "X")
            add(tube("ring", [m @ Vector((q.x + s * 0.22, 0, q.y)) for q in tri], 0.056, M["chrome"]))
    # ---- lens
    lens, front = barrel(-2.5, LX, LZ, "camera_glass")
    return split("camera", P + lens) + [front]


def lay_back(obs, tilt):
    """Lay the camera on its back, resting on the eyepiece and the base plate."""
    m = Matrix.Rotation(rad(-90 + tilt), 4, "X")
    for o in obs:
        o.data.transform(m)
    low = min(v.co.z for v in obs[0].data.vertices)
    mid = sum((Vector(c) for c in obs[0].bound_box), Vector()) / 8
    for o in obs:
        o.data.transform(Matrix.Translation((0, -4.6, -low)))


# ---------------------------------------------------------------- small props
def lens_cap():
    """52 mm centre-pinch cap: grained name plate between two sprung, hollowed grips."""
    rim = [(2.74, 0.0), (2.78, 0.03), (2.78, 0.16), (2.86, 0.19), (2.88, 0.23), (2.88, 0.46), (2.85, 0.53), (2.78, 0.57), (2.7, 0.58), (2.66, 0.565), (2.64, 0.54), (2.6, 0.53)]
    parts = [lathe("cap", rim, M["satin"], 240, ripple=(0.016, 120, (4, 5), 0.55)),
             lathe("capf", [(2.6, 0.53), (2.2, 0.55), (1.6, 0.56), (0.8, 0.565), (0, 0.566)], M["satin"], 96, facing=1)]
    arc = lambda r, a0, a1, k: [(r * math.sin(rad(a0 + (a1 - a0) * i / k)), r * math.cos(rad(a0 + (a1 - a0) * i / k))) for i in range(k + 1)]
    grip = [(-1.27, 1.12)] + arc(2.6, -42, 42, 12) + [(1.27, 1.12), (0.6, 1.06), (0, 1.045), (-0.6, 1.06)]
    pocket = [(-0.98, 1.4)] + arc(2.34, -33, 33, 10) + [(0.98, 1.4), (0.45, 1.36), (0, 1.35), (-0.45, 1.36)]
    for s in (1, -1):
        o, q = ([(x * s, y * s) for x, y in k] for k in (grip, pocket))
        o, q = outline(o, 160, 4), outline(q, 160, 4)
        near = min(range(160), key=lambda i: (q[i] - o[0]).length)      # line the two outlines up
        q = q[near:] + q[:near]
        parts.append(stack("gap", o, [(-0.06, 0.55), (-0.05, 0.572), (0.05, 0.572)], M["felt"]))
        bm = bmesh.new()
        rows = [[bm.verts.new((*v, z)) for v in pts] for pts, z in (
            (o, 0.54), (o, 0.665), (inset(o, 0.015), 0.695), (inset(o, 0.05), 0.71), (inset(q, -0.05), 0.70), (inset(q, -0.015), 0.685), (q, 0.655), (inset(q, 0.03), 0.4), (inset(q, 0.09), 0.36))]
        for a, b in zip(rows, rows[1:]):
            for i in range(160):
                bm.faces.new((a[i], a[(i + 1) % 160], b[(i + 1) % 160], b[i]))
        parts.append(from_bm("grip", bm, M["satin"], 38, (0, 0, 1)))
        parts.append(stack("floor", q, [(0.0, 0.575), (0.03, 0.5752)], M["matte"]))
        for k in range(4):                                               # ridges for the fingertips
            y = s * (1.56 + 0.17 * k)
            parts.append(rbox("rib", (1.75 + 0.2 * k, 0.055, 0.07), M["satin"], 0.02, 2, (0, y, 0.6)))
    side = arc(1.88, 60, 120, 4)
    plate = outline([(x, y) for x, y in side] + [(-x, -y) for x, y in side], 160, 4)
    parts.append(stack("plate", plate, [(0, 0.55), (0, 0.66), (0.015, 0.685), (0.045, 0.695), (0.1, 0.695), (0.125, 0.685), (0.14, 0.665)], M["satin"]))
    parts.append(stack("field", inset(plate, 0.135), [(0, 0.6), (0, 0.672), (0.02, 0.674)], M["grain"], scale=2.6))
    parts.append(flat("capt", 0, 0, 0.679, 1.72, "cap"))
    return split("lid", parts)


def film_tin():
    """Aluminium screw-top film can, lid off."""
    p = [(2.19, 0.03), (2.235, 0.08), (2.24, 0.16), (2.24, 2.84), (2.225, 2.92), (2.17, 2.98), (2.1, 3.0), (2.075, 3.04), (2.07, 3.16)]
    for i in range(3):                     # rolled thread
        z = 3.2 + i * 0.2
        p += [(2.07, z), (2.105, z + 0.035), (2.12, z + 0.075), (2.105, z + 0.115), (2.07, z + 0.15)]
    p += [(2.07, 3.86), (2.085, 3.9), (2.085, 3.96), (2.06, 4.0), (2.02, 4.01), (1.985, 3.99), (1.975, 3.94)]
    q = [(1.977, 3.95), (1.97, 3.2), (1.97, 2.0), (1.97, 0.9), (1.96, 0.3), (1.9, 0.18), (1.75, 0.13), (0.9, 0.13), (0.85, 0.16), (0, 0.16)]
    return join("tin", [lathe("tin", p, M["tin"], 96), lathe("tin2", q, M["tin_in"], 96, facing="in")])


def loupe():
    b = [(1.3, 0.0), (1.52, 0.0), (1.56, 0.04), (1.56, 0.2), (1.52, 0.25), (1.38, 0.28), (1.34, 0.34), (1.34, 0.9), (1.36, 0.96), (1.6, 1.12), (1.66, 1.2),
         (1.68, 1.26), (1.68, 1.86), (1.65, 1.92), (1.6, 1.94), (1.6, 2.26), (1.57, 2.33), (1.5, 2.36), (1.42, 2.34), (1.36, 2.24), (1.28, 2.16)]
    body = split("loupe", [
        lathe("lp1", b, M["rubber"], 128, ripple=(0.022, 32, (11, 12), 0.6)),
        lathe("lpr", [(1.29, 2.2), (1.26, 2.23), (1.2, 2.21), (1.18, 2.12)], M["chrome"], 96),
        lathe("lpi", [(1.2, 2.14), (1.1, 1.5), (1.02, 0.6)], M["paint"], 64, facing="in"),
        lathe("lpp", [(1.606, 1.98), (1.606, 2.22)], M["print"], 96, reg=region("loupe")),
        lathe("lpc", [(1.05, 0.7)] + [(1.05 * i / 6, 0.7 + 0.2 * (1 - (i / 6) ** 2)) for i in range(5, -1, -1)], M["coat"], 48),
    ])
    glass = lathe("loupe_glass", [(1.2 * i / 10, 2.1 + 0.26 * (1 - (i / 10) ** 2)) for i in range(10, -1, -1)], M["glass"], 64)
    return body + [glass]


def carton():
    """Film carton on its side, printed face up. Atlas: face left half, side right half, end flap bottom right."""
    w, d, h = 3.75, 5.7, 3.75
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.045, segments=2, profile=0.6, affect="EDGES")
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 1], cuts=7, use_grid_fill=True)
    random.seed(5)
    for v in bm.verts:                     # card is never quite flat
        x, y, z = v.co.x / w * 2, v.co.y / d * 2, v.co.z / h * 2
        puff = 0.045 * max(0, 1 - y * y) * max(0, 1 - x * x) + random.uniform(-.004, .004)
        v.co.z += puff if z > 0.9 else 0
        if abs(y) > 0.9:                   # end flaps sag inwards
            v.co.y -= math.copysign(0.06 * max(0, 1 - x * x) * max(0, 1 - z * z), y)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    bm.normal_update()
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        for lp in f.loops:
            x, y, z = lp.vert.co.x / w + 0.5, lp.vert.co.y / d + 0.5, lp.vert.co.z / h
            if abs(n.z) >= max(abs(n.x), abs(n.y)):
                u, v = x * 0.5, 0.25 + y * 0.75
            elif abs(n.x) >= abs(n.y):
                u, v = 0.5 + (1 - z if n.x > 0 else z) * 0.5, 0.25 + y * 0.75
            else:
                u, v = x * 0.25, z * 0.25
            lp[uv].uv = (min(max(u, 0.001), 0.999), min(max(v, 0.001), 0.999))
    me = bpy.data.meshes.new("box")
    bm.to_mesh(me)
    bm.free()
    return finish("box", me, M["card"], 40)


def props(P):
    """Everything on the table that isn't a roll, placed from layout.json."""
    cam = slr()
    lay_back(cam, P["camera"]["tilt"])
    out = {"tin": [film_tin()], "lid": lens_cap(), "box": [carton()], "loupe": loupe(), "camera": cam}
    for k, obs in out.items():
        for o in obs:
            place(o, P[k])
    return [o for obs in out.values() for o in obs]
