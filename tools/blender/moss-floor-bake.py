"""
Offline Cycles bake of Moss World's top-down forest floor.

Builds a 9-station strip of forest floor from the GeoMoss Pro asset library
(Scatter_g moss carpets on a sculpted ground, mossy rocks, mushrooms, Cladonia
lichen, twigs, fallen leaves and needles) with an iPad Pro lying flat in the
moss at every station, then renders it through a straight-down orthographic
camera in tiles, the same 90° plan view as the desk.

Each tile is rendered twice, denoised: lit only by the sky (`sky`) and only by
the sun (`sun`). The browser shows `sky` as the shade and adds `sun` through a
live, swaying canopy of sunflecks, so the light moves while the materials stay
path traced. Writes into `src/assets/moss-world/`:

  floor-<n>.webp   RGB = sqrt(sky / MAX_SKY), A = sqrt(lum(sun) / lum(sky) / MAX_RATIO)
  screen-<i>.webp  coverage of station i's screen glass (moss fronds in front cut it)
  floor-preview.webp  1/8 scale shade+sun for the moments before a tile arrives
  floor.json       layout, tile and station geometry (read by the renderer)

Usage (~25 min on Apple Silicon GPU):
  blender -b --factory-startup --python tools/blender/moss-floor-bake.py -- \
    [--geomoss "/path/to/GeoMoss Pro"] [--out src/assets/moss-world] \
    [--samples 128] [--preview] [--tiles 0,1] [--cpu]

Needs the GeoMoss Pro library (default ~/Downloads/GeoMoss Pro), the iPad Pro
USDZ used by the previous bake (/tmp/ipad-pro-model/... or the zip in
~/Downloads) and `cwebp` on PATH.
"""

import json
import math
import os
import shutil
import subprocess
import sys
import time
import zipfile
import zlib
import struct

import bpy
import numpy as np
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(flag, default):
    if flag in ARGS:
        idx = ARGS.index(flag)
        if idx + 1 < len(ARGS):
            return ARGS[idx + 1]
    return default


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
GEOMOSS = opt("--geomoss", os.path.expanduser("~/Downloads/GeoMoss Pro"))
OUT_DIR = opt("--out", os.path.join(REPO_ROOT, "src/assets/moss-world"))
TMP_DIR = opt("--tmp", os.path.join(SCRIPT_DIR, ".moss-floor-tmp"))
USDZ_PATH = opt(
    "--usdz",
    "/tmp/ipad-pro-model/source/ipad_pro_12_9in_silver_6gen_magic_keyboard_white_wifi_ios15.usdz",
)
FALLBACK_ZIP = os.path.expanduser("~/Downloads/ipad-pro-pre-2025.zip")
PREVIEW = "--preview" in ARGS
USE_CPU = "--cpu" in ARGS
SAMPLES = int(opt("--samples", "24" if PREVIEW else "96"))
ONLY_TILES = [int(t) for t in opt("--tiles", "").split(",") if t != ""]
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"

# ---------------------------------------------------------------------------
# Layout, in world px (the renderer's unit: 1 world px = 1 CSS px at scale 1).
# +x right, +y down, origin at the strip's top-left.
# ---------------------------------------------------------------------------
M_PER_PX = 0.00036  # 0.36 mm per px: the 280.6 mm iPad is ~780 px wide
WORLD_W = 1800
PITCH = 1000
FIRST_Y = 800
STATIONS = 9
WORLD_H = FIRST_Y * 2 + PITCH * (STATIONS - 1)  # 9600
TEXELS_PER_PX = 0.75 if PREVIEW else 1.5
TILE_H = 1200  # world px per tile -> 8 tiles of 2700 x 1800 texels
TILE_COUNT = WORLD_H // TILE_H
OVERSCAN = 24  # texels rendered past each tile edge, cropped (keeps denoiser seams out)
# Horizontal offset and tilt of each iPad, so the row reads as dropped by hand.
STATION_X = [900 - 40, 900 + 46, 900 - 22, 900 + 58, 900 - 52, 900 + 30, 900 - 36, 900 + 50, 900 - 12]
STATION_ROT_DEG = [-2.4, 1.7, -1.1, 2.5, -1.9, 1.3, -2.7, 2.1, -1.5]

# Light, as a direction toward the sun: from the upper left, like the desk lamp.
SUN_AZIMUTH_DEG = 135.0  # measured from +x (screen right) toward screen up
SUN_ELEVATION_DEG = 56.0
SUN_COLOR = (1.0, 0.93, 0.80)
SUN_STRENGTH = 5.2
SUN_ANGLE_DEG = 0.9
SKY_COLOR = (0.62, 0.74, 0.92)
SKY_STRENGTH = 1.0

MAX_SKY = 1.4  # linear ceiling of the shade layer
MAX_RATIO = 14.0  # ceiling of lum(sun) / lum(sky)

RNG = np.random.default_rng(20261209)


def px_to_m(x_px, y_px):
    return ((x_px - WORLD_W / 2) * M_PER_PX, -(y_px - WORLD_H / 2) * M_PER_PX)


def station_center_px(i):
    return STATION_X[i], FIRST_Y + i * PITCH


# ---------------------------------------------------------------------------
# Utilities
# ---------------------------------------------------------------------------


def log(*a):
    print("[moss-floor]", *a, flush=True)


def write_png(path, arr_u8):
    h, w, c = arr_u8.shape
    color_type = {1: 0, 3: 2, 4: 6}[c]
    raw = b"".join(b"\x00" + arr_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 6))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def webp(png_path, out_path, *flags):
    subprocess.run([CWEBP, "-quiet", *flags, png_path, "-o", out_path], check=True)
    log("wrote", os.path.relpath(out_path, REPO_ROOT), f"{os.path.getsize(out_path) / 1024:.0f} KB")


def load_exr(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1]  # top-down rows


def to_u8(x):
    return np.clip(np.round(x * 255.0), 0, 255).astype(np.uint8)


def fbm2(x, y, scale, octaves=4, seed=0):
    """Smooth value-noise fbm over numpy arrays (deterministic)."""
    total = np.zeros_like(x)
    amp, freq, norm = 1.0, 1.0 / scale, 0.0
    for o in range(octaves):
        xi, yi = x * freq + seed * 17.13 + o * 5.7, y * freq + seed * 9.71 - o * 3.3
        x0, y0 = np.floor(xi), np.floor(yi)
        fx, fy = xi - x0, yi - y0
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)

        def h(ix, iy):
            n = np.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453
            return n - np.floor(n)

        v = (h(x0, y0) * (1 - fx) + h(x0 + 1, y0) * fx) * (1 - fy) + (h(x0, y0 + 1) * (1 - fx) + h(x0 + 1, y0 + 1) * fx) * fy
        total += amp * (v * 2 - 1)
        norm += amp
        amp *= 0.5
        freq *= 2.03
    return total / norm


# ---------------------------------------------------------------------------
# Scene setup
# ---------------------------------------------------------------------------


def configure_cycles(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    scene.cycles.device = "CPU"
    if not USE_CPU:
        for kind in ("METAL", "OPTIX", "CUDA", "HIP"):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                break
    log("device", scene.cycles.device)
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 24
    scene.cycles.volume_bounces = 0
    scene.cycles.blur_glossy = 0.6
    scene.cycles.sample_clamp_indirect = 6.0
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.image_settings.exr_codec = "ZIP"
    scene.view_settings.view_transform = "Standard"
    scene.render.use_persistent_data = True


def append_objects(blend_name, names):
    path = os.path.join(GEOMOSS, blend_name)
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        missing = [n for n in names if n not in src.objects]
        if missing:
            raise RuntimeError(f"{blend_name} lacks {missing}")
        dst.objects = list(names)
    return {o.name.split(".")[0] if o.name not in names else o.name: o for o in dst.objects}


# ---------------------------------------------------------------------------
# Ground
# ---------------------------------------------------------------------------

GROUND_STEP_PX = 7.0  # grid spacing (2.5 mm)
GROUND_MARGIN_PX = 60


def ipad_footprint_mask(xp, yp, shrink_px):
    """True inside any iPad's footprint shrunk by `shrink_px` (world px)."""
    inside = np.zeros_like(xp, dtype=bool)
    for i in range(STATIONS):
        cx, cy = station_center_px(i)
        a = math.radians(STATION_ROT_DEG[i])
        dx, dy = xp - cx, yp - cy
        lx = dx * math.cos(a) + dy * math.sin(a)
        ly = -dx * math.sin(a) + dy * math.cos(a)
        inside |= (np.abs(lx) < IPAD_HALF_PX[0] - shrink_px) & (np.abs(ly) < IPAD_HALF_PX[1] - shrink_px)
    return inside


def ground_height_px(xp, yp):
    """Ground height in world px (+ toward camera): gentle humus undulation."""
    xp = np.asarray(xp, dtype=np.float64)
    yp = np.asarray(yp, dtype=np.float64)
    h = undulation_px(xp, yp)
    # A flat bed where each iPad lies, sunk a little so the moss closes over
    # its rim. Undulating ground under a flat slab pokes through its glass.
    for i in range(STATIONS):
        cx, cy = station_center_px(i)
        a = math.radians(STATION_ROT_DEG[i])
        dx, dy = xp - cx, yp - cy
        lx = np.abs(dx * math.cos(a) + dy * math.sin(a)) - IPAD_HALF_PX[0]
        ly = np.abs(-dx * math.sin(a) + dy * math.cos(a)) - IPAD_HALF_PX[1]
        d = np.sqrt(np.maximum(lx, 0) ** 2 + np.maximum(ly, 0) ** 2) + np.minimum(np.maximum(lx, ly), 0)
        t = np.clip((d - 6.0) / 104.0, 0.0, 1.0)
        w = 1.0 - t * t * (3.0 - 2.0 * t)
        h = h * (1.0 - w) + bed_height_px(i) * w
    return h


def undulation_px(xp, yp):
    return 64.0 * fbm2(xp, yp, 1100.0, 3, seed=1) + 16.0 * fbm2(xp, yp, 260.0, 3, seed=2)


def bed_height_px(i):
    """Flat ground under iPad `i`: the undulation's mean over its footprint, sunk."""
    cx, cy = station_center_px(i)
    a = math.radians(STATION_ROT_DEG[i])
    u, v = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(-1, 1, 7))
    lx, ly = u * IPAD_HALF_PX[0], v * IPAD_HALF_PX[1]
    xp = cx + lx * math.cos(a) - ly * math.sin(a)
    yp = cy + lx * math.sin(a) + ly * math.cos(a)
    return float(np.mean(undulation_px(xp, yp))) - 30.0


GENERATED_MOUNDS = "--mounds" in ARGS

MOSS_KINDS = [
    "Clean Forest Moss Scat.g",  # the carpet
    "Dark Green Moss Scat.g",  # long-stranded tufts
    "Forest Floor Moss Scat.g",  # moss with clover, seedlings and leaf litter
]


def build_ground():
    nx = int((WORLD_W + 2 * GROUND_MARGIN_PX) / GROUND_STEP_PX) + 1
    ny = int((WORLD_H + 2 * GROUND_MARGIN_PX) / GROUND_STEP_PX) + 1
    xs = np.linspace(-GROUND_MARGIN_PX, WORLD_W + GROUND_MARGIN_PX, nx)
    ys = np.linspace(-GROUND_MARGIN_PX, WORLD_H + GROUND_MARGIN_PX, ny)
    XP, YP = np.meshgrid(xs, ys)
    HP = ground_height_px(XP, YP)
    mx, my = px_to_m(XP, YP)
    verts = np.stack([mx, my, HP * M_PER_PX], -1).reshape(-1, 3)

    # Face centres decide the moss kind and whether the face lies under an iPad.
    fx = 0.5 * (XP[:-1, :-1] + XP[1:, 1:])
    fy = 0.5 * (YP[:-1, :-1] + YP[1:, 1:])
    # Moss is cleared only well inside each iPad so its fronds close over the
    # bezel; clearing to the rim left a hard-edged ring of bare soil.
    hidden = ipad_footprint_mask(fx, fy, shrink_px=16.0)
    n1 = fbm2(fx, fy, 520.0, 3, seed=11)
    n2 = fbm2(fx + 300, fy - 700, 340.0, 3, seed=12)
    # Membership per kind; faces near a border belong to both sides so the
    # carpets interleave instead of meeting on a grid line.
    s1 = n1 - 0.22  # bright cushions
    s2 = -0.26 - n1  # fine pale moss
    s3 = np.minimum(n2 - 0.30, 0.22 - n1)  # forest floor with leaves and clover
    s0 = -np.maximum(np.maximum(s1, s2), s3)  # clean forest moss elsewhere
    # The carpet runs everywhere; tufts and litter patches grow through it.
    member = [np.ones_like(s0, dtype=bool), s1 > -0.035, s3 > -0.035]

    j, i = np.mgrid[0 : ny - 1, 0 : nx - 1]
    a = (j * nx + i).ravel()
    quads = np.stack([a, a + 1, a + nx + 1, a + nx], -1)
    keep = ~hidden.ravel()

    objects = {}
    coll = bpy.data.collections.new("ground")
    bpy.context.scene.collection.children.link(coll)
    moss_src = append_objects("Scatter_g assets.blend", MOSS_KINDS)
    for k, name in enumerate(MOSS_KINDS):
        sel = keep & member[k].ravel()
        q = quads[sel]
        used = np.unique(q)
        remap = -np.ones(len(verts), dtype=np.int64)
        remap[used] = np.arange(len(used))
        me = bpy.data.meshes.new(f"ground-{k}")
        me.from_pydata(verts[used].tolist(), [], remap[q].tolist())
        me.update()
        for p in me.polygons:
            p.use_smooth = True
        src = moss_src[name]
        for mat in src.data.materials:
            me.materials.append(mat)
        src.data = me
        src.location = (0, 0, 0)
        src.rotation_euler = (0, 0, 0)
        src.scale = (1, 1, 1)
        src.hide_render = False
        inputs = src.modifiers[0].properties.inputs
        inputs.Socket_9.value = -3.0  # height distribution: moss down into every hollow
        inputs.Socket_4.value = GENERATED_MOUNDS  # volume mounds read as soft blobs this close
        coll.objects.link(src)
        objects[name] = src
        log(f"ground {name}: {len(q)} faces")

    # Dark humus under everything (shows through gaps and beneath the iPads).
    soil = bpy.data.meshes.new("soil")
    soil.from_pydata(verts.tolist(), [], quads.tolist())
    soil.update()
    soil_ob = bpy.data.objects.new("soil", soil)
    soil_ob.location.z = -0.002
    soil_mat = humus_material()
    soil.materials.append(soil_mat)
    coll.objects.link(soil_ob)
    return objects, coll


def humus_material():
    """GeoMoss's 4K forest-floor scan, tiled every ~45 cm, under the moss."""
    m = bpy.data.materials.new("humus")
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / 0.45, 1 / 0.45, 1)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    def tex(fname, non_color):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(os.path.join(GEOMOSS, "textures", fname))
        if non_color:
            t.image.colorspace_settings.name = "Non-Color"
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"])
        return t

    col = tex("ForestFloor-07_COLOR_4k.jpg", False)
    rough = tex("ForestFloor-07_ROUGHNESS_4k.jpg", True)
    nor = tex("ForestFloor-07_NORMAL_4k.jpg", True)
    ao = tex("ForestFloor-07_AO_4k.jpg", True)
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs["Factor"].default_value = 0.8
    nt.links.new(col.outputs["Color"], mul.inputs["A"])
    nt.links.new(ao.outputs["Color"], mul.inputs["B"])
    nt.links.new(mul.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(rough.outputs["Color"], bsdf.inputs["Roughness"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 1.2
    nt.links.new(nor.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def moss_top_px(objects):
    """Measure how far the moss stands above the ground (for placing props)."""
    dg = bpy.context.evaluated_depsgraph_get()
    tops = []
    for ob in objects.values():
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        n = len(me.vertices)
        if n:
            co = np.empty(n * 3, dtype=np.float32)
            me.vertices.foreach_get("co", co)
            co = co.reshape(-1, 3)
            xp = co[:, 0] / M_PER_PX + WORLD_W / 2
            yp = -co[:, 1] / M_PER_PX + WORLD_H / 2
            above = co[:, 2] / M_PER_PX - ground_height_px(xp, yp)
            tops.append(np.percentile(above, 90))
            log(f"moss {ob.name}: {n} verts, 90th pct height {tops[-1]:.1f}px ({tops[-1] * M_PER_PX * 1000:.1f}mm)")
        ev.to_mesh_clear()
    return float(np.median(tops)) if tops else 20.0


# ---------------------------------------------------------------------------
# iPads
# ---------------------------------------------------------------------------

IPAD_HALF_PX = (280.6e-3 / 2 / M_PER_PX, 214.9e-3 / 2 / M_PER_PX)  # outer shell
SCREEN_OBJ = "lINRlMVQacpcRLy"
BEZEL_OBJS = {"CsqdDbKscLBeQFE", "DaWDmGLdiPSnUbV", "cRjFgDcqHNBHOBf", "ghOmMtovfiiDayv", "GqGYcCgmPHmzPDM", "mLVaMuEpZOxzPwm"}
ALU_OBJS = {"advDPwlutjQnSHE", "wHsHHOTaFGImrlA"}
MIRROR_OBJS = {"FyRaSrDeuYIkjJL", "QAWcqwRspDYoCIq", "ZvydWRzSzWuHhsj", "UtyuNUeAgDvRPko"}


def ensure_usdz():
    if os.path.isfile(USDZ_PATH):
        return USDZ_PATH
    if os.path.isfile(FALLBACK_ZIP):
        extract = os.path.join(TMP_DIR, "ipad")
        os.makedirs(extract, exist_ok=True)
        with zipfile.ZipFile(FALLBACK_ZIP) as zf:
            zf.extractall(extract)
        for root, _, files in os.walk(extract):
            for f in files:
                if f.endswith(".usdz"):
                    return os.path.join(root, f)
    raise FileNotFoundError("iPad Pro USDZ not found")


def descendants(ob):
    out = [ob]
    for c in ob.children:
        out += descendants(c)
    return out


def make_material(name, color, metallic, roughness, coat=0.0):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    if coat:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.03
        b.inputs["IOR"].default_value = 1.52
    return m


def import_ipad_template():
    """Imports the tablet, lays it flat (screen up, landscape) centred at the origin."""
    before = set(bpy.data.objects)
    bpy.ops.wm.usd_import(filepath=ensure_usdz())
    root = bpy.data.objects.get("aUIAxSkrLcAdaqB")
    if root is None:
        raise RuntimeError("iPad root 'aUIAxSkrLcAdaqB' missing")
    bpy.context.view_layer.update()
    mw = root.matrix_world.copy()
    keep = set(descendants(root))
    for ob in list(set(bpy.data.objects) - before):
        if ob not in keep:
            bpy.data.objects.remove(ob, do_unlink=True)
    root.parent = None
    root.matrix_world = mw
    bpy.context.view_layer.update()

    screen = bpy.data.objects[SCREEN_OBJ]
    smw = screen.matrix_world
    pts = [smw @ v.co for v in screen.data.vertices]
    centre = sum(pts, Vector()) / len(pts)
    normal = (smw.to_3x3().inverted_safe().transposed() @ screen.data.polygons[0].normal).normalized()
    # Long axis of the screen = landscape right.
    pa = np.array([[p.x, p.y, p.z] for p in pts]) - np.array(centre)
    _, _, vt = np.linalg.svd(pa, full_matrices=False)
    right = Vector(vt[0]).normalized()
    right = (right - normal * right.dot(normal)).normalized()
    up = normal.cross(right).normalized()
    src = Matrix(((right.x, up.x, normal.x), (right.y, up.y, normal.y), (right.z, up.z, normal.z)))
    rot = src.transposed().to_4x4()  # maps screen basis onto x/y/z
    t = Matrix.Translation(-centre)
    root.matrix_world = rot @ t @ root.matrix_world
    bpy.context.view_layer.update()

    meshes = [o for o in descendants(root) if o.type == "MESH"]
    # Make sure the screen faces +Z (toward the camera) and sits under the glass top.
    zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
    if abs(max(zs)) > abs(min(zs)):  # body above the glass: flipped
        root.matrix_world = Matrix.Rotation(math.pi, 4, "X") @ root.matrix_world
        bpy.context.view_layer.update()
    pts = [screen.matrix_world @ v.co for v in screen.data.vertices]
    half_w = (max(p.x for p in pts) - min(p.x for p in pts)) / 2
    half_h = (max(p.y for p in pts) - min(p.y for p in pts)) / 2
    if half_h > half_w:  # portrait: turn it landscape
        root.matrix_world = Matrix.Rotation(math.pi / 2, 4, "Z") @ root.matrix_world
        bpy.context.view_layer.update()
        half_w, half_h = half_h, half_w
    zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
    top = max(zs)
    bottom = min(zs)
    log(f"ipad screen {half_w * 2000:.1f} x {half_h * 2000:.1f} mm, thickness {(top - bottom) * 1000:.1f} mm")

    mats = {
        "screen": make_material("ipad-screen", (0.004, 0.0045, 0.005), 0.0, 0.03, coat=1.0),
        "bezel": make_material("ipad-bezel", (0.006, 0.0065, 0.007), 0.0, 0.05, coat=1.0),
        "alu": make_material("ipad-alu", (0.86, 0.87, 0.885), 1.0, 0.26),
        "mirror": make_material("ipad-mirror", (0.88, 0.89, 0.9), 1.0, 0.05),
        "dark": make_material("ipad-dark", (0.03, 0.032, 0.036), 0.3, 0.4),
    }
    for o in meshes:
        kind = (
            "screen" if o.name == SCREEN_OBJ
            else "bezel" if o.name in BEZEL_OBJS
            else "alu" if o.name in ALU_OBJS
            else "mirror" if o.name in MIRROR_OBJS
            else "dark"
        )
        o.data.materials.clear()
        o.data.materials.append(mats[kind])
        for p in o.data.polygons:
            p.use_smooth = True
    return root, screen, meshes, (half_w / M_PER_PX, half_h / M_PER_PX), (top, bottom)


def place_ipads(template_root, screen, meshes, thickness, moss_top):
    """Places nine copies; returns screen objects per station and the glass height."""
    top, bottom = thickness
    screens = []
    coll = bpy.data.collections.new("ipads")
    bpy.context.scene.collection.children.link(coll)
    for o in descendants(template_root):
        for c in list(o.users_collection):
            c.objects.unlink(o)
    for i in range(STATIONS):
        cx, cy = station_center_px(i)
        x, y = px_to_m(cx, cy)
        ground = bed_height_px(i) * M_PER_PX
        # Glass top sits just above the surrounding moss line, the body sunk into it.
        z = ground + moss_top * M_PER_PX * 0.55 - top + 0.0035
        mapping = {}
        for o in descendants(template_root):
            c = o.copy()
            mapping[o] = c
            coll.objects.link(c)
        for o, c in mapping.items():
            if o.parent in mapping:
                c.parent = mapping[o.parent]
        root = mapping[template_root]
        root.matrix_world = (
            Matrix.Translation((x, y, z))
            @ Matrix.Rotation(-math.radians(STATION_ROT_DEG[i]), 4, "Z")
            @ template_root.matrix_world
        )
        screens.append(mapping[screen])
    bpy.data.objects.remove(template_root, do_unlink=True)
    return coll, screens


# ---------------------------------------------------------------------------
# Props: rocks, mushrooms, lichen, twigs, leaves, needles
# ---------------------------------------------------------------------------

PROPS = [
    # (blend, object, scale range, count, sink as share of moss height, clearance factor)
    ("Assets.blend", "moss_rock", (0.24, 0.38), 5, 0.3, 0.8),
    ("Assets.blend", "White Mushroom (1)", (0.55, 0.8), 5, 0.5, 1.0),
    ("Assets.blend", "Porcini Mushrooms (2)", (0.8, 1.1), 7, 0.5, 1.0),
    ("Assets.blend", "Parasol Mushrooms (3)", (0.6, 0.9), 5, 0.5, 1.0),
    ("Assets.blend", "Cladonia Lichen (7)", (0.7, 1.0), 14, 0.6, 1.0),
    ("Assets.blend", "CoverTwig_A", (0.35, 0.55), 6, 0.7, 0.55),
    ("Assets.blend", "CoverTwig_B", (0.3, 0.45), 4, 0.7, 0.55),
    ("Assets.blend", "Branches_01", (0.22, 0.3), 3, 0.75, 0.5),
    ("Assets.blend", "Leaf_Scatter_01", (0.12, 0.16), 4, 0.85, 0.55),
    ("Assets.blend", "Leaf_Scatter_03", (0.12, 0.16), 4, 0.85, 0.55),
    ("Assets.blend", "Needle_Pile_01", (0.18, 0.24), 4, 0.9, 0.6),
]


SMOOTH_PROPS = ("White Mushroom", "Porcini", "Parasol")


def place_props(moss_top):
    names = sorted({p[1] for p in PROPS})
    src = append_objects("Assets.blend", names)
    coll = bpy.data.collections.new("props")
    bpy.context.scene.collection.children.link(coll)
    placed = []  # (x, y, radius) in px
    for blend, name, (s0, s1), count, sink, clear in PROPS:
        base = src[name]
        for c in list(base.users_collection):
            c.objects.unlink(base)
        radius_px = 0.5 * max(base.dimensions.x, base.dimensions.y) / M_PER_PX
        tries = 0
        made = 0
        while made < count and tries < 4000:
            tries += 1
            s = RNG.uniform(s0, s1)
            r = radius_px * s
            x = RNG.uniform(60, WORLD_W - 60)
            y = RNG.uniform(120, WORLD_H - 120)
            # Keep clear of the iPads (leaves and twigs may touch the rim).
            near = ipad_footprint_mask(np.array([x]), np.array([y]), shrink_px=-(r * clear + 20))[0]
            if near:
                continue
            if any((x - px) ** 2 + (y - py) ** 2 < (r + pr) ** 2 * 0.55 for px, py, pr in placed):
                continue
            ob = base.copy()
            ob.hide_render = False
            if name.startswith(SMOOTH_PROPS) and not any(m.type == "SUBSURF" for m in ob.modifiers):
                # Caps are low-poly; seen straight down their outline shows facets.
                sub = ob.modifiers.new("smooth", "SUBSURF")
                sub.levels = 0
                sub.render_levels = 2
            coll.objects.link(ob)
            ob.scale = (s, s, s)
            ob.rotation_euler = (0, 0, RNG.uniform(0, 2 * math.pi))
            mx, my = px_to_m(x, y)
            ground = float(ground_height_px(np.array([x]), np.array([y]))[0])
            ob.location = (mx, my, (ground + moss_top * (1.0 - sink)) * M_PER_PX - ob.matrix_world.to_3x3()[2][2] * 0)
            placed.append((x, y, r))
            made += 1
        bpy.data.objects.remove(base, do_unlink=True)
        log(f"props {name}: {made}")
    return coll


# ---------------------------------------------------------------------------
# Lights & passes
# ---------------------------------------------------------------------------


def sun_vector():
    az, el = math.radians(SUN_AZIMUTH_DEG), math.radians(SUN_ELEVATION_DEG)
    # Screen up is Blender +Y.
    return Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))).normalized()


def setup_lights(scene):
    world = bpy.data.worlds.new("forest-sky")
    scene.world = world
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*SKY_COLOR, 1)
    bg.inputs[1].default_value = SKY_STRENGTH
    sun_d = bpy.data.lights.new("sun", "SUN")
    sun_d.energy = SUN_STRENGTH
    sun_d.angle = math.radians(SUN_ANGLE_DEG)
    sun_d.color = SUN_COLOR
    sun = bpy.data.objects.new("sun", sun_d)
    sun.rotation_euler = sun_vector().to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    return bg, sun


def setup_camera(scene):
    cam_d = bpy.data.cameras.new("plan")
    cam_d.type = "ORTHO"
    cam_d.clip_start = 0.01
    cam_d.clip_end = 10.0
    cam = bpy.data.objects.new("plan", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def frame_region(scene, cam, x0, y0, x1, y1, texels_per_px):
    """Points the ortho camera at world-px rect [x0,x1] x [y0,y1]."""
    w_px, h_px = x1 - x0, y1 - y0
    scene.render.resolution_x = int(round(w_px * texels_per_px))
    scene.render.resolution_y = int(round(h_px * texels_per_px))
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1
    cam.data.ortho_scale = max(w_px, h_px) * M_PER_PX
    cam.data.sensor_fit = "AUTO"
    mx, my = px_to_m((x0 + x1) / 2, (y0 + y1) / 2)
    cam.location = (mx, my, 1.5)
    cam.rotation_euler = (0, 0, 0)


def render_to(scene, path):
    scene.render.filepath = path
    t = time.time()
    bpy.ops.render.render(write_still=True)
    log(f"rendered {os.path.basename(path)} in {time.time() - t:.0f}s")
    return load_exr(path)


def lum(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def render_tiles(scene, cam, bg, sun):
    tex_w = int(WORLD_W * TEXELS_PER_PX)
    tex_h = int(TILE_H * TEXELS_PER_PX)
    ov = OVERSCAN / TEXELS_PER_PX
    previews = []
    tiles = []
    for t in range(TILE_COUNT):
        y0, y1 = t * TILE_H, (t + 1) * TILE_H
        tiles.append({"file": f"floor-{t}.webp", "y": y0, "height": TILE_H})
        if ONLY_TILES and t not in ONLY_TILES:
            previews.append(None)
            continue
        frame_region(scene, cam, -ov, y0 - ov, WORLD_W + ov, y1 + ov, TEXELS_PER_PX)
        # Shade: sky only.
        sun.hide_render = True
        bg.inputs[1].default_value = SKY_STRENGTH
        sky = render_to(scene, os.path.join(TMP_DIR, f"sky-{t}.exr"))[..., :3]
        # Sun only.
        sun.hide_render = False
        bg.inputs[1].default_value = 0.0
        sunl = render_to(scene, os.path.join(TMP_DIR, f"sun-{t}.exr"))[..., :3]
        bg.inputs[1].default_value = SKY_STRENGTH
        crop = (slice(OVERSCAN, OVERSCAN + tex_h), slice(OVERSCAN, OVERSCAN + tex_w))
        sky, sunl = sky[crop], sunl[crop]
        ratio = lum(sunl) / np.maximum(lum(sky), 1e-4)
        log(
            f"tile {t}: sky lum p50 {np.median(lum(sky)):.3f} p99 {np.percentile(lum(sky), 99):.3f}; "
            f"ratio p50 {np.median(ratio):.2f} p99 {np.percentile(ratio, 99):.2f}"
        )
        rgba = np.concatenate(
            [
                to_u8(np.sqrt(np.clip(sky / MAX_SKY, 0, 1))),
                to_u8(np.sqrt(np.clip(ratio / MAX_RATIO, 0, 1)))[..., None],
            ],
            -1,
        )
        png = os.path.join(TMP_DIR, f"floor-{t}.png")
        write_png(png, rgba)
        webp(png, os.path.join(OUT_DIR, f"floor-{t}.webp"), "-q", "84", "-m", "6", "-sharp_yuv", "-alpha_q", "90", "-alpha_filter", "best", "-exact")
        # Beauty for the low-res preview: shade plus half the sun.
        beauty = sky + 0.5 * sunl
        previews.append(beauty[::8, ::8])
        # A sRGB-ish look file for eyeballing.
        look = to_u8(np.clip(beauty / (1 + beauty), 0, 1) ** (1 / 2.2))
        write_png(os.path.join(TMP_DIR, f"look-{t}.png"), look)
    return tiles, previews


def render_screen_masks(scene, cam, screens, holdout_colls):
    """Coverage of each screen's glass as the camera sees it (fronds in front cut it).

    Every other collection renders as a holdout (alpha 0 but still occluding), the
    screens' own collection does not, so alpha is exactly the visible glass.
    """
    vl = scene.view_layers[0]
    screens_coll = bpy.data.collections.new("screens")
    scene.collection.children.link(screens_coll)
    for s in screens:
        for c in list(s.users_collection):
            c.objects.unlink(s)
        screens_coll.objects.link(s)
    layer_colls = {lc.collection.name: lc for lc in vl.layer_collection.children}
    for c in holdout_colls:
        layer_colls[c.name].holdout = True

    scene.render.film_transparent = True
    scene.cycles.use_denoising = False
    saved_samples = scene.cycles.samples
    scene.cycles.samples = 64
    scene.cycles.use_adaptive_sampling = False
    masks = []
    for i in range(STATIONS):
        cx, cy = station_center_px(i)
        hw, hh = SCREEN_HALF_PX
        a = math.radians(STATION_ROT_DEG[i])
        ex = abs(hw * math.cos(a)) + abs(hh * math.sin(a)) + 8
        ey = abs(hw * math.sin(a)) + abs(hh * math.cos(a)) + 8
        x0, y0, x1, y1 = cx - ex, cy - ey, cx + ex, cy + ey
        frame_region(scene, cam, x0, y0, x1, y1, TEXELS_PER_PX)
        cov = render_to(scene, os.path.join(TMP_DIR, f"mask-{i}.exr"))[..., 3]
        log(f"screen {i}: coverage mean {cov.mean():.3f}")
        masks.append((cov, (x0, y0, x0 + scene.render.resolution_x / TEXELS_PER_PX, y0 + scene.render.resolution_y / TEXELS_PER_PX)))
        png = os.path.join(TMP_DIR, f"screen-{i}.png")
        write_png(png, to_u8(cov)[..., None].repeat(3, -1))
        webp(png, os.path.join(OUT_DIR, f"screen-{i}.webp"), "-lossless", "-exact")
    for c in holdout_colls:
        layer_colls[c.name].holdout = False
    scene.render.film_transparent = False
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.samples = saved_samples
    return masks


SCREEN_HALF_PX = (0.0, 0.0)


def main():
    global SCREEN_HALF_PX
    os.makedirs(TMP_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    configure_cycles(scene)

    root, screen, meshes, screen_half, thickness = import_ipad_template()
    SCREEN_HALF_PX = screen_half
    ground, ground_coll = build_ground()
    moss_top = moss_top_px(ground)
    coll, screens = place_ipads(root, screen, meshes, thickness, moss_top)
    props = place_props(moss_top)
    bg, sun = setup_lights(scene)
    cam = setup_camera(scene)

    tiles, previews = render_tiles(scene, cam, bg, sun)
    masks = [] if PREVIEW or ONLY_TILES else render_screen_masks(scene, cam, screens, [ground_coll, coll, props])

    if all(p is not None for p in previews):
        strip = np.concatenate(previews, 0)
        png = os.path.join(TMP_DIR, "floor-preview.png")
        write_png(png, to_u8(np.sqrt(np.clip(strip / MAX_SKY, 0, 1))))
        webp(png, os.path.join(OUT_DIR, "floor-preview.webp"), "-q", "70", "-m", "6")

    sv = sun_vector()
    manifest = {
        "version": 2,
        "note": "Generated by tools/blender/moss-floor-bake.py; world px, +x right, +y down.",
        "metersPerPx": M_PER_PX,
        "world": {"width": WORLD_W, "height": WORLD_H, "pitch": PITCH, "firstY": FIRST_Y},
        "texelsPerPx": TEXELS_PER_PX,
        "tile": {"height": TILE_H, "texWidth": int(WORLD_W * TEXELS_PER_PX), "texHeight": int(TILE_H * TEXELS_PER_PX)},
        "encoding": {"maxSky": MAX_SKY, "maxRatio": MAX_RATIO, "formula": "linear = sample^2 * max"},
        "sun": {
            "color": SUN_COLOR,
            "skyColor": SKY_COLOR,
            "azimuthDeg": SUN_AZIMUTH_DEG,
            "elevationDeg": SUN_ELEVATION_DEG,
            # Screen-space direction toward the sun (+y down).
            "screenDir": [sv.x / math.hypot(sv.x, sv.y), -sv.y / math.hypot(sv.x, sv.y)],
        },
        "tiles": tiles,
        "stations": [
            {
                "x": station_center_px(i)[0],
                "y": station_center_px(i)[1],
                "rotationDeg": STATION_ROT_DEG[i],
                "screenHalf": [round(SCREEN_HALF_PX[0], 2), round(SCREEN_HALF_PX[1], 2)],
                "bodyHalf": [round(IPAD_HALF_PX[0], 2), round(IPAD_HALF_PX[1], 2)],
                "mask": None
                if not masks
                else {"file": f"screen-{i}.webp", "rect": [round(v, 2) for v in masks[i][1]]},
            }
            for i in range(STATIONS)
        ],
    }
    if not (PREVIEW or ONLY_TILES):
        with open(os.path.join(OUT_DIR, "floor.json"), "w") as f:
            json.dump(manifest, f, indent=2)
            f.write("\n")
        log("wrote floor.json")
    else:
        with open(os.path.join(TMP_DIR, "floor.preview.json"), "w") as f:
            json.dump(manifest, f, indent=2)


main()
