"""Build the film-table scene in Blender: models, web export, and the still.

    blender -b --python scripts/film/build_scene.py -- \
        --textures <dir from textures.html> --wood <dir with the CC0 wood maps> \
        --blend <out.blend> [--export] [--render <out.png>] [--samples 256]

Layout, camera and scale come from assets/film/layout.json, which the web page
reads too, so the still and the live page line up. Units are cm, Z up.
"""
import argparse
import json
import math
import os
import random
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "assets", "film")
L = json.load(open(os.path.join(OUT, "layout.json")))

ap = argparse.ArgumentParser()
ap.add_argument("--textures", required=True)
ap.add_argument("--wood", required=True)
ap.add_argument("--blend", required=True)
ap.add_argument("--export", action="store_true")
ap.add_argument("--render")
ap.add_argument("--samples", type=int, default=256)
ap.add_argument("--width", type=int, default=1536)
ap.add_argument("--look", help="x,y,z,tx,ty,tz,fov: render from here instead, for checking a model")
A = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rad = math.radians


sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import models  # noqa: E402  (needs the empty scene)
from models import finish, material  # noqa: E402

WEB = os.path.join(OUT, "textures")
if A.export or not os.path.exists(os.path.join(WEB, "leather_nor.jpg")):
    models.make_maps(WEB)
models.make_materials(A.textures, WEB)
can = models.cassette()
body = can[0]
props = models.props(L["props"])

# ---------------------------------------------------------------- table
TW, TH = 72, 52
me = bpy.data.meshes.new("table")
me.from_pydata([(-TW / 2, -TH / 2, 0), (TW / 2, -TH / 2, 0), (TW / 2, TH / 2, 0), (-TW / 2, TH / 2, 0)], [], [(0, 1, 2, 3)])
uv = me.uv_layers.new(name="UVMap")
for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
    uv.data[i].uv = c
wood = bpy.data.materials.new("table")
wood.use_nodes = True
nt = wood.node_tree
bs = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
co = nt.nodes.new("ShaderNodeTexCoord")
mp = nt.nodes.new("ShaderNodeMapping")
mp.inputs["Scale"].default_value = (1 / 30, 1 / 30, 1)
nt.links.new(co.outputs["Object"], mp.inputs["Vector"])


def wood_tex(k, data):
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(A.wood, f"wood_table_worn_{k}.jpg"))
    if data:
        t.image.colorspace_settings.name = "Non-Color"
    nt.links.new(mp.outputs["Vector"], t.inputs["Vector"])
    return t


hs = nt.nodes.new("ShaderNodeHueSaturation")
hs.inputs["Saturation"].default_value = 0.55
hs.inputs["Value"].default_value = 0.42
nt.links.new(wood_tex("diff", False).outputs["Color"], hs.inputs["Color"])
nt.links.new(hs.outputs["Color"], bs.inputs["Base Color"])
sep = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(wood_tex("arm", True).outputs["Color"], sep.inputs["Color"])
nt.links.new(sep.outputs["Green"], bs.inputs["Roughness"])
nm = nt.nodes.new("ShaderNodeNormalMap")
nm.inputs["Strength"].default_value = 1.4
nt.links.new(wood_tex("nor_gl", True).outputs["Color"], nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"])
table = finish("table", me, wood)

# ---------------------------------------------------------------- render setup
scene.render.engine = "CYCLES"
cy = scene.cycles
try:
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "METAL"
    pr.get_devices()
    for d in pr.devices:
        d.use = True
    cy.device = "GPU"
except Exception as e:  # CPU still works, just slower
    print("GPU unavailable:", e)
world = bpy.data.worlds.new("World")
scene.world = world
world.light_settings.distance = 5


# ---------------------------------------------------------------- bakes + export
def bake_vertex_ao(ob):
    """AO into vertex colours: free at runtime, no extra texture."""
    a = ob.data.color_attributes.new("AO", "BYTE_COLOR", "CORNER")
    ob.data.color_attributes.active_color = a
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")


def bake_plane_ao(size, res, path, visible):
    hidden = [o for o in scene.objects if o.type == "MESH" and o not in visible]
    for o in hidden:
        o.hide_render = True
    m2 = bpy.data.meshes.new("bakeplane")
    w, h = size
    m2.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    u2 = m2.uv_layers.new(name="UVMap")
    for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        u2.data[i].uv = c
    im = bpy.data.images.new("bake", *res, float_buffer=False)
    mt = bpy.data.materials.new("bakemat")
    mt.use_nodes = True
    n = mt.node_tree.nodes.new("ShaderNodeTexImage")
    n.image = im
    mt.node_tree.nodes.active = n
    ob = finish("bakeplane", m2, mt)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="AO", target="IMAGE_TEXTURES", margin=0)
    im.filepath_raw = path
    im.file_format = "PNG"
    im.save()
    bpy.data.objects.remove(ob)
    for o in hidden:
        o.hide_render = False


def compact(path):
    """Shrink normals and AO to bytes (KHR_mesh_quantization); the exporter writes floats."""
    import numpy as np
    d = open(path, "rb").read()
    n = int.from_bytes(d[12:16], "little")
    g, blob = json.loads(d[20:20 + n]), d[28 + n:]
    size = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    kind = {5120: "i1", 5121: "u1", 5123: "u2", 5125: "u4", 5126: "f4"}
    small = {}
    for m in g["meshes"]:
        for p in m["primitives"]:
            small[p["attributes"]["NORMAL"]] = 5120
            if "COLOR_0" in p["attributes"]:
                small[p["attributes"]["COLOR_0"]] = 5121
    out, views = b"", []
    for i, a in enumerate(g["accessors"]):
        v = g["bufferViews"][a["bufferView"]]
        q = np.frombuffer(blob, kind[a["componentType"]], a["count"] * size[a["type"]], v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(a["count"], -1)
        w = {"target": v["target"]} if "target" in v else {}
        if i in small:
            if small[i] == 5120:
                q = np.pad(np.round(q * 127), ((0, 0), (0, 1))).astype("i1")     # padded to 4 bytes
            else:
                q = np.round(q / (65535 if a["componentType"] == 5123 else 255 if a["componentType"] == 5121 else 1) * 255).astype("u1")
            a.update(componentType=small[i], normalized=True)
            w["byteStride"] = 4
        raw = q.tobytes()
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(raw), **w})
        a["bufferView"] = i
        a.pop("byteOffset", None)
        out += raw + b"\0" * (-len(raw) % 4)
    g["bufferViews"], g["buffers"] = views, [{"byteLength": len(out)}]
    for k in ("extensionsUsed", "extensionsRequired"):
        g[k] = g.get(k, []) + ["KHR_mesh_quantization"]
    j = json.dumps(g, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    le = lambda x: x.to_bytes(4, "little")
    with open(path, "wb") as f:
        f.write(b"glTF" + le(2) + le(28 + len(j) + len(out)) + le(len(j)) + b"JSON" + j + le(len(out)) + b"BIN\0" + out)


if A.export:
    cy.samples = 96
    for ob in can + props:
        others = [o for o in can if o is not ob] if ob in can else []
        for o in scene.objects:
            o.hide_render = not (o is ob or o in others)
        bake_vertex_ao(ob)
    for o in scene.objects:
        o.hide_render = False
    cy.samples = 512
    bake_plane_ao((TW, TH), (1440, 1040), os.path.join(A.textures, "table_ao.png"), props)
    for o in can:
        o.location.z = 1.27
    bake_plane_ao((8, 8), (256, 256), os.path.join(A.textures, "can_ao.png"), can)
    for o in can:
        o.location.z = 0
    bpy.ops.object.select_all(action="DESELECT")
    for o in can + props:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, "models", "table.glb"), export_format="GLB", use_selection=True,
        export_yup=False, export_image_format="NONE", export_vertex_color="ACTIVE", export_animations=False)
    compact(os.path.join(OUT, "models", "table.glb"))
    print("EXPORTED", os.path.getsize(os.path.join(OUT, "models", "table.glb")))

# ---------------------------------------------------------------- the still
F = L["film"]


def film_point(s, v):
    """Same curve as filmPoint() in assets/film/strip.js. v is -1..1 across."""
    x = F["lipX"] + s
    y = 0.12 * math.sin(0.2 * s)
    z = 0.24 + 0.30 * math.sin(0.19 * s + 0.4) ** 2 + 0.05 * v * v * min(1, s / 3)
    return Vector((x, y + v * F["width"] / 2, z))


def film_cell(k, s0, lit):
    nx, ny = 24, 24
    vs, uvs, glow, fs = [], [], [], []
    for i in range(nx + 1):
        for j in range(ny + 1):
            u, v = i / nx, j / ny
            s = s0 + u * F["pitch"]
            p = film_point(max(s, 0), v * 2 - 1)
            if s < 0:
                p.x += s
            vs.append(p)
            uvs.append((u, v))
            d = math.hypot(max(0, abs(p.x) - 1.8), max(0, abs(p.y - 0.12) - 1.2))
            glow.append(math.exp(-d * 2.1))
    for i in range(nx):
        for j in range(ny):
            a = i * (ny + 1) + j
            fs.append((a, a + ny + 1, a + ny + 2, a + 1))
    me = bpy.data.meshes.new(f"film_{k}")
    me.from_pydata(vs, [], fs)
    uv = me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        uv.data[lp.index].uv = uvs[lp.vertex_index]
    ca = me.color_attributes.new("glow", "FLOAT_COLOR", "POINT")
    for i, g in enumerate(glow):
        ca.data[i].color = (g, g, g, 1)
    m = bpy.data.materials.new(f"film_{k}")
    m.use_nodes = True
    nt = m.node_tree
    N, K = nt.nodes, nt.links
    b = next(n for n in N if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in N if n.type == "OUTPUT_MATERIAL")
    t = N.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(A.textures, f"cell-{k}.png"))
    K.new(t.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.34
    b.inputs["Specular IOR Level"].default_value = 0.06
    # emission = the frame itself when lit, plus amber light bleeding through the base
    at = N.new("ShaderNodeAttribute")
    at.attribute_name = "glow"
    pw = N.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.inputs[1].default_value = 1.6
    K.new(at.outputs["Fac"], pw.inputs[0])
    amber = N.new("ShaderNodeEmission")
    amber.inputs["Color"].default_value = (1.0, 0.30, 0.045, 1)
    ml = N.new("ShaderNodeMath")
    ml.operation = "MULTIPLY"
    ml.inputs[1].default_value = 0.42
    K.new(pw.outputs[0], ml.inputs[0])
    K.new(ml.outputs[0], amber.inputs["Strength"])
    img = N.new("ShaderNodeEmission")
    K.new(t.outputs["Color"], img.inputs["Color"])
    img.inputs["Strength"].default_value = 1.7 if lit else 0.05
    # inside the picture area?
    geo = N.new("ShaderNodeUVMap")
    sp = N.new("ShaderNodeSeparateXYZ")
    K.new(geo.outputs["UV"], sp.inputs[0])

    def inside(sock, lo, hi):
        a1 = N.new("ShaderNodeMath"); a1.operation = "GREATER_THAN"; a1.inputs[1].default_value = lo
        a2 = N.new("ShaderNodeMath"); a2.operation = "LESS_THAN"; a2.inputs[1].default_value = hi
        a3 = N.new("ShaderNodeMath"); a3.operation = "MULTIPLY"
        K.new(sock, a1.inputs[0]); K.new(sock, a2.inputs[0]); K.new(a1.outputs[0], a3.inputs[0]); K.new(a2.outputs[0], a3.inputs[1])
        return a3.outputs[0]
    msk = N.new("ShaderNodeMath"); msk.operation = "MULTIPLY"
    K.new(inside(sp.outputs[0], 40 / 1520, 1480 / 1520), msk.inputs[0])
    K.new(inside(sp.outputs[1], 220 / 1400, 1180 / 1400), msk.inputs[1])
    mx = N.new("ShaderNodeMixShader")
    K.new(msk.outputs[0], mx.inputs[0]); K.new(amber.outputs[0], mx.inputs[1]); K.new(img.outputs[0], mx.inputs[2])
    add = N.new("ShaderNodeAddShader")
    K.new(b.outputs[0], add.inputs[0]); K.new(mx.outputs[0], add.inputs[1])
    tr = N.new("ShaderNodeBsdfTransparent")
    fin = N.new("ShaderNodeMixShader")
    K.new(t.outputs["Alpha"], fin.inputs[0]); K.new(tr.outputs[0], fin.inputs[1]); K.new(add.outputs[0], fin.inputs[2])
    K.new(fin.outputs[0], out.inputs["Surface"])
    return finish(f"film_{k}", me, m, 180)


centre = -F["lipX"]
for k in range(9):
    s0 = centre - F["pitch"] / 2 + (k - 2) * F["pitch"]
    if s0 + F["pitch"] > 0:
        film_cell(k, s0, k == 2)


def can_instance(slug, loc, rot, roll=0.0):
    e = bpy.data.objects.new(f"roll_{slug}", None)
    scene.collection.objects.link(e)
    e.location = (*loc, 1.27)
    e.rotation_euler = (0, 0, rad(rot))
    lab = material(f"label_{slug}", (1, 1, 1), 0, 0.42, 0.5, os.path.join(A.textures, f"label-{slug}.png"))
    for src in can:
        o = src.copy()
        scene.collection.objects.link(o)
        o.parent = e
        o.rotation_euler = (0, rad(roll), 0)
        if src is body:
            o.data = src.data.copy()
            o.data.materials[0] = lab


random.seed(4)
order = list(L["rolls"])
can_instance(order[0], (L["dock"]["x"], L["dock"]["y"]), 0)
for slug, slot in list(zip(order, L["slots"]))[1:]:
    can_instance(slug, slot["pos"], slot["rot"], random.uniform(-26, 0))
for o in can:
    o.hide_render = o.hide_viewport = True


def area(name, loc, target, size, power, color):
    ld = bpy.data.lights.new(name, "AREA")
    ld.shape = "RECTANGLE"
    ld.size, ld.size_y = size
    ld.energy = power
    ld.color = color
    o = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


area("key", (14, 9, 29), (1, 0, 0), (14, 7), 4600, (1.0, 0.93, 0.84))
area("rim", (-22, 12, 12), (-4, 0, 0), (4, 16), 1100, (0.72, 0.82, 1.0))
area("spill", (0, 0.12, 2.6), (0, 0.12, 0), (3.4, 2.2), 26, (1.0, 0.5, 0.17))
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND") if world.node_tree else None
if bg:
    bg.inputs[0].default_value = (0.02, 0.022, 0.028, 1)
    bg.inputs[1].default_value = 0.6

cd = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cd)
scene.collection.objects.link(cam)
scene.camera = cam
C = L["camera"]
cam.location = C["pos"]
cam.rotation_euler = (Vector(C["target"]) - Vector(C["pos"])).to_track_quat("-Z", "Y").to_euler()
cd.sensor_fit = "VERTICAL"
cd.angle = rad(C["fov"])
cd.dof.use_dof = True
cd.dof.focus_distance = (Vector(C["pos"]) - Vector((0, 0, 0.3))).length
cd.dof.aperture_fstop = 0.045
cd.clip_end = 500
if A.look:
    q = [float(v) for v in A.look.split(",")]
    cam.location = q[:3]
    cam.rotation_euler = (Vector(q[3:6]) - Vector(q[:3])).to_track_quat("-Z", "Y").to_euler()
    cd.angle = rad(q[6])
    cd.dof.use_dof = False

r = scene.render
r.resolution_x = A.width
r.resolution_y = A.width * 2 // 3
r.resolution_percentage = 100
r.image_settings.file_format = "PNG"
cy.samples = A.samples
cy.use_denoising = True
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
for im in bpy.data.images:
    if im.source == "FILE" and im.filepath:
        try:
            im.pack()
        except RuntimeError as e:
            print("pack", im.name, e)
os.makedirs(os.path.dirname(A.blend), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=A.blend, compress=True)
if A.render:
    r.filepath = A.render
    bpy.ops.render.render(write_still=True)
    print("RENDERED", A.render)
