"""
Offline Cycles bake of Moss World v3: a single Space Gray 12.9" iPad Pro
resting on cool, wet woodland stream basalt boulders nestled with lush,
1:1 millimeter-scale multi-species emerald cushion moss.

Renders two full-RGB physically based light passes through a straight-down 90°
orthographic camera (5760 x 3840 at 2.4 texels/px = 6 texels/mm), plus a
holdout cover-glass mask and low-res preview:

  moss-shade.webp    Overhead forest-canopy + cool woodland skylight (sun OFF)
  moss-sun.webp      Direct 0.53° warm woodland sunlight (sky OFF, full RGB)
  moss-preview.webp  960 x 640 area-downsampled shade + 0.55 * sun preview
  ipad-mask.webp     Lossless holdout coverage of the front cover glass
  floor.json         v3 layout, encoding, sun and measured iPad geometry

Usage:
  # Fast preview (~55s on Metal GPU) + diagnostic images in .moss-floor-tmp/
  blender -b --factory-startup --python tools/blender/moss-floor-bake.py -- --preview

  # High-res 1:1 6K-density macro crops for pixel-level inspection
  blender -b --factory-startup --python tools/blender/moss-floor-bake.py -- --crop

  # Full 5760x3840 512-spp production bake
  blender -b --factory-startup --python tools/blender/moss-floor-bake.py --
"""

import json
import math
import os
import shutil
import struct
import subprocess
import sys
import time
import zipfile
import zlib

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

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
MACRO_CROP = "--crop" in ARGS
USE_CPU = "--cpu" in ARGS
SAMPLES = int(opt("--samples", "96" if PREVIEW else "384"))
ONLY_TILES = [int(t) for t in opt("--tiles", "").split(",") if t != ""]
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"

# ---------------------------------------------------------------------------
# World layout & encoding (world px: +x right, +y down, origin top-left)
# ---------------------------------------------------------------------------
M_PER_PX = 0.0004  # 0.40 mm / world px -> 2400 x 1600 px = 0.960 m x 0.640 m
WORLD_W = 2400
WORLD_H = 1600
TEXELS_PER_PX = 0.6 if PREVIEW else 2.4  # 1440x960 preview | 5760x3840 full

IPAD_X = 1060.0
IPAD_Y = 780.0
IPAD_ROT_DEG = -2.2
SHELF_Z = 0.0  # meters: top of weathered basalt support shelf under iPad

# Light: warm crisp woodland sunlight from upper-left
SUN_AZIMUTH_DEG = 132.0  # from +x toward screen up (+Y in Blender)
SUN_ELEVATION_DEG = 52.0
SUN_ANGLE_DEG = 0.53  # real physical solar angular diameter
SUN_COLOR = (1.0, 0.95, 0.84)
SUN_STRENGTH = 28.0  # calibrated for vivid sunlit woodland emerald & <0.15% clip

MAX_SHADE = 0.90
MAX_SUN = 2.5

# Blend 70% OIDN ACCURATE + 30% firefly-clamped raw pass for razor-sharp 1px botanical grain
RAW_DETAIL_BLEND = 0.30

RNG = np.random.default_rng(20261211)


def log(*a):
    print("[moss-v3]", *a, flush=True)


def px_to_m(x_px, y_px):
    return ((x_px - WORLD_W * 0.5) * M_PER_PX, -(y_px - WORLD_H * 0.5) * M_PER_PX)


def m_to_px(x_m, y_m):
    return (x_m / M_PER_PX + WORLD_W * 0.5, -y_m / M_PER_PX + WORLD_H * 0.5)


def world_to_ipad_local_m(x_m, y_m):
    """Maps world (x_m, y_m) into iPad local coordinates (meters, +x right, +y screen-up)."""
    ix, iy = px_to_m(IPAD_X, IPAD_Y)
    dx = x_m - ix
    dy = y_m - iy
    a = math.radians(-IPAD_ROT_DEG)
    ca, sa = math.cos(a), math.sin(a)
    lx = dx * ca + dy * sa
    ly = -dx * sa + dy * ca
    return lx, ly


def signed_box_dist_m(lx, ly, hx, hy, r=0.016):
    qx = np.abs(lx) - (hx - r)
    qy = np.abs(ly) - (hy - r)
    return np.hypot(np.maximum(qx, 0.0), np.maximum(qy, 0.0)) + np.minimum(np.maximum(qx, qy), 0.0) - r


# ---------------------------------------------------------------------------
# Image I/O & helpers
# ---------------------------------------------------------------------------


def write_png(path, arr_u8):
    h, w, c = arr_u8.shape
    color_type = {1: 0, 3: 2, 4: 6}[c]
    raw = b"".join(b"\x00" + arr_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 1))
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
    return px.reshape(h, w, 4)[::-1]


def to_u8(x):
    return np.clip(np.round(x * 255.0), 0, 255).astype(np.uint8)


def area_downsample(img, out_h, out_w):
    h, w = img.shape[:2]
    if h % out_h == 0 and w % out_w == 0:
        fy, fx = h // out_h, w // out_w
        return img.reshape(out_h, fy, out_w, fx, -1).mean(axis=(1, 3))
    y_idx = np.linspace(0, h, out_h + 1, dtype=np.int32)
    x_idx = np.linspace(0, w, out_w + 1, dtype=np.int32)
    out = np.empty((out_h, out_w, img.shape[2]), dtype=np.float32)
    for j in range(out_h):
        row = img[y_idx[j] : max(y_idx[j] + 1, y_idx[j + 1])]
        for i in range(out_w):
            out[j, i] = row[:, x_idx[i] : max(x_idx[i] + 1, x_idx[i + 1])].mean(axis=(0, 1))
    return out


def agx_tonemap_u8(rgb_linear, exposure=1.0):
    x = np.maximum(rgb_linear * exposure, 0.0)
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    mapped = np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0)
    srgb = np.where(mapped <= 0.0031308, mapped * 12.92, 1.055 * (mapped ** (1.0 / 2.4)) - 0.055)
    return to_u8(srgb)


def fbm2(x, y, scale, octaves=4, seed=0):
    total = np.zeros_like(x, dtype=np.float64)
    amp, freq, norm = 1.0, 1.0 / scale, 0.0
    for o in range(octaves):
        xi = x * freq + seed * 17.13 + o * 5.7
        yi = y * freq + seed * 9.71 - o * 3.3
        x0, y0 = np.floor(xi), np.floor(yi)
        fx, fy = xi - x0, yi - y0
        fx = fx * fx * (3.0 - 2.0 * fx)
        fy = fy * fy * (3.0 - 2.0 * fy)

        def h(ix, iy):
            n = np.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453
            return n - np.floor(n)

        v = (h(x0, y0) * (1.0 - fx) + h(x0 + 1.0, y0) * fx) * (1.0 - fy) + (
            h(x0, y0 + 1.0) * (1.0 - fx) + h(x0 + 1.0, y0 + 1.0) * fx
        ) * fy
        total += amp * (v * 2.0 - 1.0)
        norm += amp
        amp *= 0.5
        freq *= 2.03
    return total / norm


def cellular_pillow_dome(xp, yp, cell_px=135.0, seed=77):
    """Smooth Voronoi-like cushion dome height in [0, 1]: high in the plump
    center of each botanical moss pillow, dipping cleanly into narrow clefts
    between adjacent cushions so colonies read as sculpted 3D pillows!
    """
    xp = np.asarray(xp, dtype=np.float64)
    yp = np.asarray(yp, dtype=np.float64)
    # Gently warp coordinates so pillows look organic, never hexagonal/grid-like
    wx = xp + 38.0 * fbm2(xp, yp, 220.0, 2, seed=seed + 1)
    wy = yp + 38.0 * fbm2(xp + 90.0, yp - 140.0, 220.0, 2, seed=seed + 2)
    gx, gy = wx / cell_px, wy / cell_px
    ix0, iy0 = np.floor(gx), np.floor(gy)
    d1 = np.full_like(xp, 1e9)
    d2 = np.full_like(xp, 1e9)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx = ix0 + dx
            cy = iy0 + dy
            rx = np.sin(cx * 127.1 + cy * 311.7 + seed * 13.7) * 43758.5453
            ry = np.sin(cx * 269.5 + cy * 183.3 + seed * 29.1) * 43758.5453
            px = cx + 0.18 + 0.64 * (rx - np.floor(rx))
            py = cy + 0.18 + 0.64 * (ry - np.floor(ry))
            dist = np.hypot(gx - px, gy - py)
            closer = dist < d1
            d2 = np.where(closer, d1, np.minimum(d2, dist))
            d1 = np.where(closer, dist, d1)
    # Distance to nearest cell border (0 at cleft between cushions, ~0.5 at pillow crown)
    edge = np.clip((d2 - d1) / 0.42, 0.0, 1.0)
    return edge * edge * (3.0 - 2.0 * edge)


# ---------------------------------------------------------------------------
# Cycles configuration & crisp denoised+raw pass extraction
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
    log("device:", scene.cycles.device, "samples:", SAMPLES, "texelsPerPx:", TEXELS_PER_PX)

    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012 if PREVIEW else 0.010
    scene.cycles.use_auto_tile = True
    scene.cycles.tile_size = 1024
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    if hasattr(scene.cycles, "denoising_prefilter"):
        scene.cycles.denoising_prefilter = "ACCURATE"
    if hasattr(scene.cycles, "denoising_use_gpu"):
        scene.cycles.denoising_use_gpu = scene.cycles.device == "GPU"
    scene.view_layers[0].cycles.denoising_store_passes = True

    scene.cycles.pixel_filter_type = "BLACKMAN_HARRIS"
    scene.cycles.filter_width = 1.15

    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.volume_bounces = 0
    scene.cycles.blur_glossy = 0.45
    scene.cycles.sample_clamp_direct = 24.0
    scene.cycles.sample_clamp_indirect = 10.0

    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.image_settings.exr_codec = "ZIP"
    scene.view_settings.view_transform = "Standard"
    scene.render.use_persistent_data = True


def setup_raw_pass_compositor(scene, raw_dir):
    os.makedirs(raw_dir, exist_ok=True)
    ng = bpy.data.node_groups.new("MossComp", "CompositorNodeTree")
    ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    scene.compositing_node_group = ng
    rl = ng.nodes.new("CompositorNodeRLayers")
    out = ng.nodes.new("NodeGroupOutput")
    ng.links.new(rl.outputs["Image"], out.inputs["Image"])

    raw_out = None
    if "Noisy Image" in rl.outputs:
        fo = ng.nodes.new("CompositorNodeOutputFile")
        fo.directory = raw_dir
        fo.file_name = "raw_"
        if hasattr(fo.format, "media_type"):
            fo.format.media_type = "IMAGE"
        fo.format.file_format = "OPEN_EXR"
        fo.format.color_depth = "32"
        fo.format.exr_codec = "ZIP"
        fo.file_output_items.clear()
        fo.file_output_items.new("RGBA", "noisy")
        ng.links.new(rl.outputs["Noisy Image"], fo.inputs["noisy"])
        raw_out = fo
        log("compositor raw pass capture enabled")
    return ng, raw_out


def render_crisp_pass(scene, main_path, raw_out, raw_dir, raw_blend=RAW_DETAIL_BLEND):
    if raw_out is not None:
        raw_out.mute = False
        for f in os.listdir(raw_dir):
            if f.startswith("raw_"):
                os.remove(os.path.join(raw_dir, f))
    scene.render.filepath = main_path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    dt = time.time() - t0
    denoised = load_exr(main_path)[..., :3]
    if raw_out is not None and raw_blend > 0.0:
        raw_files = sorted(f for f in os.listdir(raw_dir) if f.startswith("raw_") and f.endswith(".exr"))
        if raw_files:
            raw = load_exr(os.path.join(raw_dir, raw_files[-1]))[..., :3]
            if raw.shape == denoised.shape:
                raw_safe = np.minimum(raw, denoised * 1.80 + 0.04)
                blended = (1.0 - raw_blend) * denoised + raw_blend * raw_safe
                log(f"rendered {os.path.basename(main_path)} + raw blend ({raw_blend:.0%}) in {dt:.1f}s")
                return blended
    log(f"rendered {os.path.basename(main_path)} in {dt:.1f}s")
    return denoised


def append_objects(blend_name, names):
    path = os.path.join(GEOMOSS, blend_name)
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        missing = [n for n in names if n not in src.objects]
        if missing:
            raise RuntimeError(f"{blend_name} lacks {missing}")
        dst.objects = list(names)
    return {req: ob for req, ob in zip(names, dst.objects) if ob is not None}


# ---------------------------------------------------------------------------
# iPad Pro (Space Gray CNC anodized aluminum + laminated obsidian glass)
# ---------------------------------------------------------------------------

SCREEN_OBJ = "lINRlMVQacpcRLy"
FRONT_BEZEL_OBJS = {"CsqdDbKscLBeQFE", "DaWDmGLdiPSnUbV", "IRhJJSUWmRqMzGD", "mDSmmcFvtcdEoTg"}
FRONT_GLASS_OBJS = {SCREEN_OBJ} | FRONT_BEZEL_OBJS
ALU_OBJS = {"advDPwlutjQnSHE", "wHsHHOTaFGImrlA"}
MIRROR_OBJS = {"FyRaSrDeuYIkjJL", "QAWcqwRspDYoCIq", "ZvydWRzSzWuHhsj", "UtyuNUeAgDvRPko"}
GASKET_OBJS = {"yWnXVyDNXOVGNqp"}


def ensure_usdz():
    if os.path.isfile(USDZ_PATH):
        return USDZ_PATH
    if os.path.isfile(FALLBACK_ZIP):
        extract = os.path.join(TMP_DIR, "ipad-usdz")
        os.makedirs(extract, exist_ok=True)
        with zipfile.ZipFile(FALLBACK_ZIP) as zf:
            zf.extractall(extract)
        for root_dir, _, files in os.walk(extract):
            for f in files:
                if f.endswith(".usdz"):
                    return os.path.join(root_dir, f)
    raise FileNotFoundError("iPad Pro USDZ not found")


def descendants(ob):
    out = [ob]
    for c in ob.children:
        out += descendants(c)
    return out


def make_space_gray_alu_material():
    """Space Gray / Space Black anodized CNC aluminum with crisp diamond-cut
    perimeter chamfer highlight catching cool woodland skylight at 45°.
    """
    m = bpy.data.materials.new("ipad-space-gray-alu")
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    # Highlight angled perimeter CNC bevel (0.14 < N.z < 0.96)
    mr1 = nt.nodes.new("ShaderNodeMapRange")
    mr1.inputs["From Min"].default_value = 0.14
    mr1.inputs["From Max"].default_value = 0.38
    mr1.clamp = True
    nt.links.new(sep_n.outputs["Z"], mr1.inputs["Value"])

    mr2 = nt.nodes.new("ShaderNodeMapRange")
    mr2.inputs["From Min"].default_value = 0.84
    mr2.inputs["From Max"].default_value = 0.97
    mr2.inputs["To Min"].default_value = 1.0
    mr2.inputs["To Max"].default_value = 0.0
    mr2.clamp = True
    nt.links.new(sep_n.outputs["Z"], mr2.inputs["Value"])

    chamfer_mask = nt.nodes.new("ShaderNodeMath")
    chamfer_mask.operation = "MULTIPLY"
    nt.links.new(mr1.outputs["Result"], chamfer_mask.inputs[0])
    nt.links.new(mr2.outputs["Result"], chamfer_mask.inputs[1])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2000.0
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.025
    bump.inputs["Distance"].default_value = 0.0001
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])

    # Space Gray anodized (0.15, 0.16, 0.178) -> CNC diamond chamfer (0.64, 0.68, 0.74)
    col_mix = nt.nodes.new("ShaderNodeMix")
    col_mix.data_type = "RGBA"
    col_mix.inputs["A"].default_value = (0.15, 0.16, 0.178, 1.0)
    col_mix.inputs["B"].default_value = (0.64, 0.68, 0.74, 1.0)
    nt.links.new(chamfer_mask.outputs["Value"], col_mix.inputs["Factor"])

    met_mix = nt.nodes.new("ShaderNodeMapRange")
    met_mix.inputs["To Min"].default_value = 0.98
    met_mix.inputs["To Max"].default_value = 1.0
    nt.links.new(chamfer_mask.outputs["Value"], met_mix.inputs["Value"])

    rgh_mix = nt.nodes.new("ShaderNodeMapRange")
    rgh_mix.inputs["To Min"].default_value = 0.20
    rgh_mix.inputs["To Max"].default_value = 0.06
    nt.links.new(chamfer_mask.outputs["Value"], rgh_mix.inputs["Value"])

    nt.links.new(col_mix.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(met_mix.outputs["Result"], bsdf.inputs["Metallic"])
    nt.links.new(rgh_mix.outputs["Result"], bsdf.inputs["Roughness"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def make_simple_mat(name, color, metallic, roughness, specular=0.5, coat=0.0, coat_rough=0.02, ior=1.5):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    b.inputs["IOR"].default_value = ior
    if "Specular IOR Level" in b.inputs:
        b.inputs["Specular IOR Level"].default_value = specular
    if coat > 0.0:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = coat_rough
    return m


def import_and_place_ipad():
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
    pa = np.array([[p.x, p.y, p.z] for p in pts]) - np.array(centre)
    _, _, vt = np.linalg.svd(pa, full_matrices=False)
    right = Vector(vt[0]).normalized()
    right = (right - normal * right.dot(normal)).normalized()
    up = normal.cross(right).normalized()
    src = Matrix(((right.x, up.x, normal.x), (right.y, up.y, normal.y), (right.z, up.z, normal.z)))
    root.matrix_world = src.transposed().to_4x4() @ Matrix.Translation(-centre) @ root.matrix_world
    bpy.context.view_layer.update()

    meshes = [o for o in descendants(root) if o.type == "MESH"]
    zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
    if abs(max(zs)) > abs(min(zs)):
        root.matrix_world = Matrix.Rotation(math.pi, 4, "X") @ root.matrix_world
        bpy.context.view_layer.update()
    pts = [screen.matrix_world @ v.co for v in screen.data.vertices]
    scr_hw = (max(p.x for p in pts) - min(p.x for p in pts)) * 0.5
    scr_hh = (max(p.y for p in pts) - min(p.y for p in pts)) * 0.5
    if scr_hh > scr_hw:
        root.matrix_world = Matrix.Rotation(math.pi / 2, 4, "Z") @ root.matrix_world
        bpy.context.view_layer.update()
        scr_hw, scr_hh = scr_hh, scr_hw

    glass_pts = [o.matrix_world @ v.co for o in meshes if o.name in FRONT_GLASS_OBJS for v in o.data.vertices]
    glass_hw = max(abs(p.x) for p in glass_pts)
    glass_hh = max(abs(p.y) for p in glass_pts)

    alu_ob = bpy.data.objects["advDPwlutjQnSHE"]
    alu_pts = [alu_ob.matrix_world @ v.co for v in alu_ob.data.vertices]
    body_hw = float(np.percentile([abs(p.x) for p in alu_pts], 99.7))
    body_hh = float(np.percentile([abs(p.y) for p in alu_pts], 99.7))
    all_zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
    top_z = max(all_zs)
    back_z = float(np.percentile([p.z for p in alu_pts], 2.0))

    mats = {
        "glass": make_simple_mat(
            "ipad-obsidian-glass",
            (0.002, 0.0025, 0.003),
            metallic=0.0,
            roughness=0.018,
            specular=0.18,
            coat=0.22,
            coat_rough=0.012,
            ior=1.48,
        ),
        "alu": make_space_gray_alu_material(),
        "mirror": make_simple_mat("ipad-chamfer-mirror", (0.64, 0.68, 0.74), metallic=1.0, roughness=0.06),
        "gasket": make_simple_mat("ipad-gasket", (0.012, 0.013, 0.016), metallic=0.0, roughness=0.58),
        "dark": make_simple_mat("ipad-dark", (0.02, 0.022, 0.026), metallic=0.25, roughness=0.40),
    }

    ipad_body_coll = bpy.data.collections.new("ipad-body")
    ipad_glass_coll = bpy.data.collections.new("ipad-glass")
    bpy.context.scene.collection.children.link(ipad_body_coll)
    bpy.context.scene.collection.children.link(ipad_glass_coll)

    ix, iy = px_to_m(IPAD_X, IPAD_Y)
    iz = SHELF_Z - back_z + 0.0004
    place_xf = Matrix.Translation((ix, iy, iz)) @ Matrix.Rotation(math.radians(-IPAD_ROT_DEG), 4, "Z")
    root.matrix_world = place_xf @ root.matrix_world
    bpy.context.view_layer.update()

    for o in descendants(root):
        for c in list(o.users_collection):
            c.objects.unlink(o)
        if o.type == "MESH":
            if o.name in FRONT_GLASS_OBJS:
                mat = mats["glass"]
                ipad_glass_coll.objects.link(o)
            elif o.name in ALU_OBJS:
                mat = mats["alu"]
                ipad_body_coll.objects.link(o)
            elif o.name in MIRROR_OBJS:
                mat = mats["mirror"]
                ipad_body_coll.objects.link(o)
            elif o.name in GASKET_OBJS:
                mat = mats["gasket"]
                ipad_body_coll.objects.link(o)
            else:
                mat = mats["dark"]
                ipad_body_coll.objects.link(o)
            o.data.materials.clear()
            o.data.materials.append(mat)
            for p in o.data.polygons:
                p.use_smooth = True
        else:
            ipad_body_coll.objects.link(o)

    glass_top_world_z = iz + top_z
    log(
        f"iPad measured: screenHalf=({scr_hw/M_PER_PX:.2f}, {scr_hh/M_PER_PX:.2f})px, "
        f"glassHalf=({glass_hw/M_PER_PX:.2f}, {glass_hh/M_PER_PX:.2f})px, "
        f"bodyHalf=({body_hw/M_PER_PX:.2f}, {body_hh/M_PER_PX:.2f})px, "
        f"glassTopZ={glass_top_world_z*1000:.2f}mm"
    )
    return (
        ipad_body_coll,
        ipad_glass_coll,
        {
            "screen_half_m": (scr_hw, scr_hh),
            "glass_half_m": (glass_hw, glass_hh),
            "body_half_m": (body_hw, body_hh),
            "glass_top_z": glass_top_world_z,
        },
    )


# ---------------------------------------------------------------------------
# Cool Wet Woodland Stream Basalt / Slate Boulders & Fractured Shelf
# ---------------------------------------------------------------------------


def upgrade_rock_material(mat, cool_tint=(0.42, 0.50, 0.60), base_val=0.40, wet_bias=0.0):
    """Upgrades a 4K photogrammetry rock material into authentic, crystalline,
    fractured wet woodland stream basalt/slate: rich matte-damp charcoal stone
    with subtle satin moisture sheen in hollows & mineral veins — zero plastic/chrome glare!
    """
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return

    if bsdf.inputs["Alpha"].is_linked:
        for lnk in list(bsdf.inputs["Alpha"].links):
            nt.links.remove(lnk)
        bsdf.inputs["Alpha"].default_value = 1.0

    color_link = bsdf.inputs["Base Color"].links[0] if bsdf.inputs["Base Color"].is_linked else None
    normal_link = bsdf.inputs["Normal"].links[0] if bsdf.inputs["Normal"].is_linked else None
    rough_link = bsdf.inputs["Roughness"].links[0] if bsdf.inputs["Roughness"].is_linked else None

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_p = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Position"], sep_p.inputs["Vector"])

    # Height-driven dampness: lower hollows & crevices stay wetter; upper crowns matte-damp
    h_wet = nt.nodes.new("ShaderNodeMapRange")
    h_wet.inputs["From Min"].default_value = -0.018
    h_wet.inputs["From Max"].default_value = 0.028
    h_wet.inputs["To Min"].default_value = 0.90
    h_wet.inputs["To Max"].default_value = 0.12
    h_wet.clamp = True
    nt.links.new(sep_p.outputs["Z"], h_wet.inputs["Value"])

    # Macro dampness mottling
    n_macro = nt.nodes.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = 8.0
    n_macro.inputs["Detail"].default_value = 6.0
    n_macro.inputs["Roughness"].default_value = 0.62
    nt.links.new(geom.outputs["Position"], n_macro.inputs["Vector"])

    # Medium crystalline rock grain variation
    n_med = nt.nodes.new("ShaderNodeTexNoise")
    n_med.inputs["Scale"].default_value = 34.0
    n_med.inputs["Detail"].default_value = 10.0
    n_med.inputs["Roughness"].default_value = 0.72
    nt.links.new(geom.outputs["Position"], n_med.inputs["Vector"])

    # Natural sedimentary/basalt bedding strata (stretched anisotropic noise — ZERO synthetic Voronoi!)
    strata_map = nt.nodes.new("ShaderNodeMapping")
    strata_map.inputs["Scale"].default_value = (1.0, 3.2, 2.4)
    strata_map.inputs["Rotation"].default_value = (0.0, 0.0, 0.42)
    nt.links.new(geom.outputs["Position"], strata_map.inputs["Vector"])

    n_strata = nt.nodes.new("ShaderNodeTexNoise")
    n_strata.inputs["Scale"].default_value = 11.0
    n_strata.inputs["Detail"].default_value = 8.0
    n_strata.inputs["Roughness"].default_value = 0.65
    n_strata.inputs["Distortion"].default_value = 0.45
    nt.links.new(strata_map.outputs["Vector"], n_strata.inputs["Vector"])

    w_add = nt.nodes.new("ShaderNodeMath")
    w_add.operation = "ADD"
    nt.links.new(h_wet.outputs["Result"], w_add.inputs[0])

    n_remap = nt.nodes.new("ShaderNodeMapRange")
    n_remap.inputs["From Min"].default_value = 0.28
    n_remap.inputs["From Max"].default_value = 0.72
    n_remap.inputs["To Min"].default_value = -0.30 + wet_bias
    n_remap.inputs["To Max"].default_value = 0.36 + wet_bias
    nt.links.new(n_macro.outputs["Fac"], n_remap.inputs["Value"])
    nt.links.new(n_remap.outputs["Result"], w_add.inputs[1])

    w_clamp = nt.nodes.new("ShaderNodeMapRange")
    w_clamp.inputs["From Min"].default_value = 0.15
    w_clamp.inputs["From Max"].default_value = 0.92
    w_clamp.inputs["To Min"].default_value = 0.05
    w_clamp.inputs["To Max"].default_value = 0.95
    w_clamp.clamp = True
    nt.links.new(w_add.outputs["Value"], w_clamp.inputs["Value"])

    # Albedo: cool weathered dark basalt with mineral speckle & subtle strata banding
    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Hue"].default_value = 0.54
    hsv.inputs["Saturation"].default_value = 0.20
    hsv.inputs["Value"].default_value = base_val * 0.78
    if color_link:
        nt.links.new(color_link.from_socket, hsv.inputs["Color"])
    else:
        hsv.inputs["Color"].default_value = (0.20, 0.20, 0.20, 1.0)

    # Mineral speckle modulation (breaks up any flat grey faces)
    grain_mul = nt.nodes.new("ShaderNodeMapRange")
    grain_mul.inputs["From Min"].default_value = 0.24
    grain_mul.inputs["From Max"].default_value = 0.78
    grain_mul.inputs["To Min"].default_value = 0.66
    grain_mul.inputs["To Max"].default_value = 1.28
    grain_mul.clamp = True
    nt.links.new(n_med.outputs["Fac"], grain_mul.inputs["Value"])

    grain_mix = nt.nodes.new("ShaderNodeMix")
    grain_mix.data_type = "RGBA"
    grain_mix.blend_type = "MULTIPLY"
    grain_mix.inputs["Factor"].default_value = 0.65
    nt.links.new(hsv.outputs["Color"], grain_mix.inputs["A"])
    nt.links.new(grain_mul.outputs["Result"], grain_mix.inputs["B"])

    # Subtle geological strata tonal banding
    strata_val = nt.nodes.new("ShaderNodeMapRange")
    strata_val.inputs["From Min"].default_value = 0.25
    strata_val.inputs["From Max"].default_value = 0.75
    strata_val.inputs["To Min"].default_value = 0.72
    strata_val.inputs["To Max"].default_value = 1.18
    strata_val.clamp = True
    nt.links.new(n_strata.outputs["Fac"], strata_val.inputs["Value"])

    strata_mix = nt.nodes.new("ShaderNodeMix")
    strata_mix.data_type = "RGBA"
    strata_mix.blend_type = "MULTIPLY"
    strata_mix.inputs["Factor"].default_value = 0.50
    nt.links.new(grain_mix.outputs["Result"], strata_mix.inputs["A"])
    nt.links.new(strata_val.outputs["Result"], strata_mix.inputs["B"])

    tint_mul = nt.nodes.new("ShaderNodeMix")
    tint_mul.data_type = "RGBA"
    tint_mul.blend_type = "MULTIPLY"
    tint_mul.inputs["Factor"].default_value = 1.0
    tint_mul.inputs["B"].default_value = (*cool_tint, 1.0)
    nt.links.new(strata_mix.outputs["Result"], tint_mul.inputs["A"])

    # Subtle cool moss-lichen patina in damp hollows
    patina_fac = nt.nodes.new("ShaderNodeMapRange")
    patina_fac.inputs["From Min"].default_value = 0.60
    patina_fac.inputs["From Max"].default_value = 0.95
    patina_fac.inputs["To Min"].default_value = 0.0
    patina_fac.inputs["To Max"].default_value = 0.26
    patina_fac.clamp = True
    nt.links.new(w_clamp.outputs["Result"], patina_fac.inputs["Value"])

    patina_mix = nt.nodes.new("ShaderNodeMix")
    patina_mix.data_type = "RGBA"
    patina_mix.blend_type = "MULTIPLY"
    patina_mix.inputs["B"].default_value = (0.62, 0.88, 0.66, 1.0)
    nt.links.new(patina_fac.outputs["Result"], patina_mix.inputs["Factor"])
    nt.links.new(tint_mul.outputs["Result"], patina_mix.inputs["A"])

    # Porous basalt darkens ~50% where damp/wet
    wet_dark = nt.nodes.new("ShaderNodeMix")
    wet_dark.data_type = "RGBA"
    wet_dark.blend_type = "MULTIPLY"
    wet_dark.inputs["B"].default_value = (0.44, 0.48, 0.53, 1.0)
    nt.links.new(w_clamp.outputs["Result"], wet_dark.inputs["Factor"])
    nt.links.new(patina_mix.outputs["Result"], wet_dark.inputs["A"])
    nt.links.new(wet_dark.outputs["Result"], bsdf.inputs["Base Color"])

    # Authentic mineral basalt roughness: damp stone 0.36..0.74
    r_base = nt.nodes.new("ShaderNodeMapRange")
    r_base.inputs["From Min"].default_value = 0.0
    r_base.inputs["From Max"].default_value = 1.0
    r_base.inputs["To Min"].default_value = 0.74
    r_base.inputs["To Max"].default_value = 0.36
    r_base.clamp = True
    nt.links.new(w_clamp.outputs["Result"], r_base.inputs["Value"])

    r_mod = nt.nodes.new("ShaderNodeMath")
    r_mod.operation = "ADD"
    nt.links.new(r_base.outputs["Result"], r_mod.inputs[0])
    r_jitter = nt.nodes.new("ShaderNodeMapRange")
    r_jitter.inputs["From Min"].default_value = 0.25
    r_jitter.inputs["From Max"].default_value = 0.75
    r_jitter.inputs["To Min"].default_value = -0.08
    r_jitter.inputs["To Max"].default_value = 0.10
    if rough_link:
        nt.links.new(rough_link.from_socket, r_jitter.inputs["Value"])
    else:
        nt.links.new(n_med.outputs["Fac"], r_jitter.inputs["Value"])
    nt.links.new(r_jitter.outputs["Result"], r_mod.inputs[1])

    r_clamp = nt.nodes.new("ShaderNodeClamp")
    r_clamp.inputs["Min"].default_value = 0.28
    r_clamp.inputs["Max"].default_value = 0.85
    nt.links.new(r_mod.outputs["Value"], r_clamp.inputs["Value"])
    nt.links.new(r_clamp.outputs["Result"], bsdf.inputs["Roughness"])
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35

    # Subtle satin-damp water-film sheen ONLY in truly wet pockets
    coat_w = nt.nodes.new("ShaderNodeMapRange")
    coat_w.inputs["From Min"].default_value = 0.45
    coat_w.inputs["From Max"].default_value = 0.95
    coat_w.inputs["To Min"].default_value = 0.0
    coat_w.inputs["To Max"].default_value = 0.36
    coat_w.clamp = True
    nt.links.new(w_clamp.outputs["Result"], coat_w.inputs["Value"])
    nt.links.new(coat_w.outputs["Result"], bsdf.inputs["Coat Weight"])

    coat_r = nt.nodes.new("ShaderNodeMapRange")
    coat_r.inputs["From Min"].default_value = 0.45
    coat_r.inputs["From Max"].default_value = 0.95
    coat_r.inputs["To Min"].default_value = 0.32
    coat_r.inputs["To Max"].default_value = 0.16
    coat_r.clamp = True
    nt.links.new(w_clamp.outputs["Result"], coat_r.inputs["Value"])
    nt.links.new(coat_r.outputs["Result"], bsdf.inputs["Coat Roughness"])
    if "Coat IOR" in bsdf.inputs:
        bsdf.inputs["Coat IOR"].default_value = 1.333

    # Natural multi-scale volcanic basalt normal/bump chain:
    # 1) 4K photogrammetry bump/normal -> 2) Anisotropic slate strata -> 3) Mineral crystal grain
    bump_strata = nt.nodes.new("ShaderNodeBump")
    bump_strata.inputs["Strength"].default_value = 0.22
    bump_strata.inputs["Distance"].default_value = 0.0022
    nt.links.new(n_strata.outputs["Fac"], bump_strata.inputs["Height"])
    if normal_link:
        from_n = normal_link.from_node
        if from_n.type == "BUMP":
            from_n.inputs["Strength"].default_value = 0.58
            from_n.inputs["Distance"].default_value = 0.0045
        nt.links.new(normal_link.from_socket, bump_strata.inputs["Normal"])

    bump_med = nt.nodes.new("ShaderNodeBump")
    bump_med.inputs["Strength"].default_value = 0.28
    bump_med.inputs["Distance"].default_value = 0.0018
    nt.links.new(n_med.outputs["Fac"], bump_med.inputs["Height"])
    nt.links.new(bump_strata.outputs["Normal"], bump_med.inputs["Normal"])

    micro_n = nt.nodes.new("ShaderNodeTexNoise")
    micro_n.inputs["Scale"].default_value = 180.0
    micro_n.inputs["Detail"].default_value = 8.0
    micro_n.inputs["Roughness"].default_value = 0.65
    nt.links.new(geom.outputs["Position"], micro_n.inputs["Vector"])

    bump_fine = nt.nodes.new("ShaderNodeBump")
    bump_fine.inputs["Strength"].default_value = 0.14
    bump_fine.inputs["Distance"].default_value = 0.0004
    nt.links.new(micro_n.outputs["Fac"], bump_fine.inputs["Height"])
    nt.links.new(bump_med.outputs["Normal"], bump_fine.inputs["Normal"])
    nt.links.new(bump_fine.outputs["Normal"], bsdf.inputs["Normal"])


def make_stream_bed_material():
    m = bpy.data.materials.new("wet-stream-bed")
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 16.0
    n1.inputs["Detail"].default_value = 7.0
    nt.links.new(geom.outputs["Position"], n1.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = (0.012, 0.017, 0.022, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.032, 0.040, 0.048, 1.0)
    nt.links.new(n1.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.68
    bsdf.inputs["Coat Weight"].default_value = 0.12
    bsdf.inputs["Coat Roughness"].default_value = 0.32
    if "Coat IOR" in bsdf.inputs:
        bsdf.inputs["Coat IOR"].default_value = 1.333

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.0012
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def build_geology(ipad_metrics):
    coll = bpy.data.collections.new("geology")
    bpy.context.scene.collection.children.link(coll)

    # 1. Dark wet stream-bed beneath all boulders
    nx, ny = 96, 64
    margin_px = 140.0
    xs = np.linspace(-margin_px, WORLD_W + margin_px, nx)
    ys = np.linspace(-margin_px, WORLD_H + margin_px, ny)
    XP, YP = np.meshgrid(xs, ys)
    mx, my = px_to_m(XP, YP)
    bed_z = -0.030 + 0.008 * fbm2(XP, YP, 380.0, 3, seed=3) + 0.003 * fbm2(XP, YP, 95.0, 3, seed=7)
    lx, ly = world_to_ipad_local_m(mx, my)
    ipad_d = signed_box_dist_m(lx, ly, ipad_metrics["body_half_m"][0] + 0.006, ipad_metrics["body_half_m"][1] + 0.006)
    bed_z = np.where(ipad_d < 0.0, np.minimum(bed_z, SHELF_Z - 0.010), bed_z)
    verts = np.stack([mx, my, bed_z], -1).reshape(-1, 3)
    j, i = np.mgrid[0 : ny - 1, 0 : nx - 1]
    a = (j * nx + i).ravel()
    quads = np.stack([a, a + 1, a + nx + 1, a + nx], -1)
    bed_me = bpy.data.meshes.new("stream-bed")
    bed_me.from_pydata(verts.tolist(), [], quads.tolist())
    bed_me.update()
    for p in bed_me.polygons:
        p.use_smooth = True
    bed_me.materials.append(make_stream_bed_material())
    bed_ob = bpy.data.objects.new("stream-bed", bed_me)
    coll.objects.link(bed_ob)

    # 2. Import 4K photogrammetry boulders
    rock_names = [
        "Rock_01",
        "Rock_02",
        "Rock_04",
        "Rock_05",
        "moss_rock",
        "moss_rock02",
        "moss_rock03",
        "CoverStones_E1",
        "CoverStones_.004",
        "CoverStones_.006",
    ]
    src = append_objects("Assets.blend", rock_names)
    for o in src.values():
        for c in list(o.users_collection):
            c.objects.unlink(o)

    upgraded_mats = set()
    tint_by_rock = {
        "Rock_01": ((0.38, 0.47, 0.58), 0.30, 0.14),
        "Rock_02": ((0.40, 0.48, 0.57), 0.32, 0.10),
        "Rock_04": ((0.36, 0.44, 0.55), 0.29, 0.15),
        "Rock_05": ((0.39, 0.47, 0.56), 0.31, 0.10),
        "moss_rock": ((0.40, 0.50, 0.57), 0.40, 0.15),
        "moss_rock02": ((0.42, 0.52, 0.58), 0.42, 0.13),
        "moss_rock03": ((0.40, 0.48, 0.56), 0.39, 0.16),
        "CoverStones_E1": ((0.37, 0.46, 0.56), 0.32, 0.16),
        "CoverStones_.004": ((0.39, 0.47, 0.57), 0.32, 0.16),
        "CoverStones_.006": ((0.37, 0.45, 0.55), 0.31, 0.16),
    }
    for rname, ob in src.items():
        tint, val, wbias = tint_by_rock[rname]
        for mat in ob.data.materials:
            if mat and mat.name not in upgraded_mats:
                upgrade_rock_material(mat, cool_tint=tint, base_val=val, wet_bias=wbias)
                upgraded_mats.add(mat.name)

    # Sculpted geological composition: ~45% exposed dark wet basalt slabs + crevices!
    boulder_specs = [
        # --- Broad weathered dark basalt support shelf visibly framing the iPad! ---
        ("Rock_02", (980, 800), 0.004, (0.72, 0.62, 0.21), (1.5, -2.0, -16.0)),
        ("Rock_05", (1230, 740), 0.002, (0.56, 0.54, 0.21), (-2.0, 2.5, 36.0)),
        ("Rock_01", (1020, 960), 0.006, (0.48, 0.46, 0.19), (2.5, -1.5, 12.0)),
        # --- Upper-Left dramatic diagonal basalt boulder catching 132° sun ---
        ("Rock_01", (360, 290), 0.032, (0.64, 0.60, 0.26), (5.0, -7.0, -24.0)),
        ("moss_rock02", (960, 175), 0.025, (1.28, 1.15, 0.72), (4.0, 3.0, 18.0)),
        # --- Upper-Right stepped wet slate terrace ---
        ("Rock_04", (1880, 300), 0.031, (0.68, 0.62, 0.26), (-5.0, 6.0, 22.0)),
        ("moss_rock", (1410, 220), 0.022, (1.18, 1.08, 0.72), (3.0, -5.0, -35.0)),
        ("Rock_01", (2310, 520), 0.028, (0.52, 0.54, 0.24), (-4.0, 7.0, 62.0)),
        # --- Left & Bottom-Left wet boulder shoulder ---
        ("Rock_05", (240, 920), 0.027, (0.58, 0.56, 0.26), (6.0, -5.0, 14.0)),
        ("Rock_02", (470, 1420), 0.028, (0.62, 0.56, 0.24), (-4.0, 6.0, -18.0)),
        ("moss_rock03", (1060, 1460), 0.022, (1.30, 1.18, 0.75), (4.0, -4.0, 32.0)),
        # --- Bottom-Right LIQUID GLASS HUD SHOWCASE (x=1350..2220, y=850..1480) ---
        # Prominent sweeping dark wet basalt slab diagonally framing emerald cushion ridge!
        ("Rock_01", (1710, 1080), 0.025, (0.64, 0.56, 0.23), (3.5, -5.0, -24.0)),
        ("Rock_04", (2220, 1340), 0.029, (0.56, 0.54, 0.24), (-6.0, 5.0, 34.0)),
        ("moss_rock02", (1510, 1490), 0.023, (1.18, 1.10, 0.68), (5.0, 4.0, -12.0)),
        ("Rock_05", (2240, 820), 0.025, (0.46, 0.46, 0.22), (-4.0, -5.0, 74.0)),
        # --- Small wet slate chips in crevices ---
        ("CoverStones_.004", (580, 540), 0.015, (0.54, 0.50, 0.36), (6.0, -8.0, 28.0)),
        ("CoverStones_E1", (1530, 620), 0.014, (0.68, 0.65, 0.48), (-5.0, 7.0, -42.0)),
        ("CoverStones_.006", (1340, 1210), 0.014, (0.50, 0.52, 0.36), (4.0, -6.0, 65.0)),
        ("CoverStones_E1", (740, 1240), 0.014, (0.62, 0.60, 0.45), (-6.0, 4.0, 112.0)),
    ]

    bhx, bhy = ipad_metrics["body_half_m"]
    rock_objects = [bed_ob]

    for idx, (rname, (px, py), target_top_z, sc, rot_deg) in enumerate(boulder_specs):
        base = src[rname]
        me = base.data.copy()
        ob = bpy.data.objects.new(f"rock-{idx:02d}-{rname}", me)
        coll.objects.link(ob)

        sx, sy, sz = (base.scale.x * sc[0], base.scale.y * sc[1], base.scale.z * sc[2])
        ob.scale = (sx, sy, sz)
        ob.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        mx, my = px_to_m(px, py)
        ob.location = (mx, my, 0.0)
        bpy.context.view_layer.update()

        wverts = [ob.matrix_world @ v.co for v in me.vertices]
        cur_top = max(v.z for v in wverts)
        ob.location.z += target_top_z - cur_top
        bpy.context.view_layer.update()

        # Clamp any vertex inside/near iPad footprint cleanly to <= SHELF_Z
        mw = ob.matrix_world.copy()
        mw_inv = mw.inverted()
        n_verts = len(me.vertices)
        co_arr = np.empty(n_verts * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co_arr)
        co_arr = co_arr.reshape(-1, 3)

        m_np = np.array(mw, dtype=np.float64)
        w_co = co_arr @ m_np[:3, :3].T + m_np[:3, 3]
        lx, ly = world_to_ipad_local_m(w_co[:, 0], w_co[:, 1])
        d_ipad = signed_box_dist_m(lx, ly, bhx + 0.005, bhy + 0.005, r=0.018)

        near_mask = d_ipad < 0.026
        if np.any(near_mask):
            t = np.clip(d_ipad[near_mask] / 0.026, 0.0, 1.0)
            s = t * t * (3.0 - 2.0 * t)
            ceil_z = SHELF_Z - 0.0003 * (1.0 - s) + 0.055 * s
            over = w_co[near_mask, 2] > ceil_z
            if np.any(over):
                idxs = np.where(near_mask)[0][over]
                w_co[idxs, 2] = ceil_z[over]
                mi_np = np.array(mw_inv, dtype=np.float64)
                local_new = w_co[idxs] @ mi_np[:3, :3].T + mi_np[:3, 3]
                co_arr[idxs] = local_new.astype(np.float32)
                me.vertices.foreach_set("co", co_arr.ravel())
                me.update()

        for p in me.polygons:
            p.use_smooth = True

        sub = ob.modifiers.new("Subsurf", "SUBSURF")
        sub.levels = 0
        sub.render_levels = 1 if len(me.polygons) > 12000 else 2
        rock_objects.append(ob)

    for ob in src.values():
        bpy.data.objects.remove(ob, do_unlink=True)

    bpy.context.view_layer.update()
    log(f"geology built: {len(rock_objects) - 1} sculpted boulders + wet stream bed")
    return coll, rock_objects


# ---------------------------------------------------------------------------
# Terrain height/normal sampling via Cycles depsgraph raycast
# ---------------------------------------------------------------------------


def sample_geology_surface(scene, geology_coll, ipad_body_coll, ipad_glass_coll):
    ipad_body_coll.hide_viewport = True
    ipad_glass_coll.hide_viewport = True
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()

    gx_n, gy_n = 240, 160
    xs = np.linspace(0, WORLD_W, gx_n)
    ys = np.linspace(0, WORLD_H, gy_n)
    z_grid = np.empty((gy_n, gx_n), dtype=np.float32)
    nz_grid = np.empty((gy_n, gx_n), dtype=np.float32)
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            mx, my = px_to_m(x, y)
            hit, loc, norm, _, _, _ = scene.ray_cast(deps, Vector((mx, my, 0.5)), Vector((0.0, 0.0, -1.0)))
            z_grid[j, i] = loc.z if hit else -0.025
            nz_grid[j, i] = norm.normalized().z if hit else 1.0

    ipad_body_coll.hide_viewport = False
    ipad_glass_coll.hide_viewport = False
    bpy.context.view_layer.update()
    log(f"geology raycast grid {gx_n}x{gy_n}: z in [{z_grid.min()*1000:.1f}, {z_grid.max()*1000:.1f}]mm")
    return z_grid, nz_grid


# ---------------------------------------------------------------------------
# Multi-species 1:1 Millimeter-Scale 3D Botanical Cushion Moss
# ---------------------------------------------------------------------------


def build_fresh_moss_material(
    name,
    albedo_img,
    normal_img=None,
    alpha_img=None,
    use_albedo_alpha=False,
    hue_shift=0.556,
    sat=1.18,
    val=0.82,
    translucency=0.30,
    translucent_tint=(0.48, 0.94, 0.22),
    roughness=0.44,
    coat=0.16,
):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.36
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.20

    transl = nt.nodes.new("ShaderNodeBsdfTranslucent")

    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    mix_sh.inputs["Fac"].default_value = translucency
    nt.links.new(bsdf.outputs["BSDF"], mix_sh.inputs[1])
    nt.links.new(transl.outputs["BSDF"], mix_sh.inputs[2])

    tex_col = nt.nodes.new("ShaderNodeTexImage")
    tex_col.image = albedo_img

    obj_info = nt.nodes.new("ShaderNodeObjectInfo")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    # Organic cushion pillow brightness modulation (bright spring-emerald crowns, deep pine hollows!)
    macro_n = nt.nodes.new("ShaderNodeTexNoise")
    macro_n.inputs["Scale"].default_value = 13.0
    macro_n.inputs["Detail"].default_value = 4.0
    nt.links.new(geom.outputs["Position"], macro_n.inputs["Vector"])

    hue_mr = nt.nodes.new("ShaderNodeMapRange")
    hue_mr.inputs["To Min"].default_value = hue_shift - 0.016
    hue_mr.inputs["To Max"].default_value = hue_shift + 0.016
    nt.links.new(obj_info.outputs["Random"], hue_mr.inputs["Value"])

    val_mix = nt.nodes.new("ShaderNodeMath")
    val_mix.operation = "MULTIPLY_ADD"
    val_mix.inputs[1].default_value = 0.45
    val_mix.inputs[2].default_value = val * 0.72
    nt.links.new(macro_n.outputs["Fac"], val_mix.inputs[0])

    # Vertical gradient: sunlit top shoots brighter fresh emerald, bases deeper pine shadow
    sep_p = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Position"], sep_p.inputs["Vector"])
    tip_boost = nt.nodes.new("ShaderNodeMapRange")
    tip_boost.inputs["From Min"].default_value = -0.008
    tip_boost.inputs["From Max"].default_value = 0.036
    tip_boost.inputs["To Min"].default_value = 0.76
    tip_boost.inputs["To Max"].default_value = 1.24
    tip_boost.clamp = True
    nt.links.new(sep_p.outputs["Z"], tip_boost.inputs["Value"])

    val_final = nt.nodes.new("ShaderNodeMath")
    val_final.operation = "MULTIPLY"
    nt.links.new(val_mix.outputs["Value"], val_final.inputs[0])
    nt.links.new(tip_boost.outputs["Result"], val_final.inputs[1])

    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Saturation"].default_value = sat
    nt.links.new(hue_mr.outputs["Result"], hsv.inputs["Hue"])
    nt.links.new(val_final.outputs["Value"], hsv.inputs["Value"])
    nt.links.new(tex_col.outputs["Color"], hsv.inputs["Color"])

    # Cool forest-emerald chlorophyll filter (strips muddy olive-yellow)
    cool_mul = nt.nodes.new("ShaderNodeMix")
    cool_mul.data_type = "RGBA"
    cool_mul.blend_type = "MULTIPLY"
    cool_mul.inputs["Factor"].default_value = 1.0
    cool_mul.inputs["B"].default_value = (0.72, 1.0, 0.76, 1.0)
    nt.links.new(hsv.outputs["Color"], cool_mul.inputs["A"])
    nt.links.new(cool_mul.outputs["Result"], bsdf.inputs["Base Color"])

    tr_mul = nt.nodes.new("ShaderNodeMix")
    tr_mul.data_type = "RGBA"
    tr_mul.blend_type = "MULTIPLY"
    tr_mul.inputs["Factor"].default_value = 1.0
    tr_mul.inputs["B"].default_value = (*translucent_tint, 1.0)
    nt.links.new(hsv.outputs["Color"], tr_mul.inputs["A"])
    nt.links.new(tr_mul.outputs["Result"], transl.inputs["Color"])

    if normal_img is not None:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = normal_img
        tex_n.image.colorspace_settings.name = "Non-Color"
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.85
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        nt.links.new(nmap.outputs["Normal"], transl.inputs["Normal"])

    if use_albedo_alpha or alpha_img is not None:
        transp = nt.nodes.new("ShaderNodeBsdfTransparent")
        cut_mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(transp.outputs["BSDF"], cut_mix.inputs[1])
        nt.links.new(mix_sh.outputs["Shader"], cut_mix.inputs[2])
        if alpha_img is not None:
            tex_a = nt.nodes.new("ShaderNodeTexImage")
            tex_a.image = alpha_img
            tex_a.image.colorspace_settings.name = "Non-Color"
            nt.links.new(tex_a.outputs["Color"], cut_mix.inputs["Fac"])
        else:
            nt.links.new(tex_col.outputs["Alpha"], cut_mix.inputs["Fac"])
        nt.links.new(cut_mix.outputs["Shader"], out.inputs["Surface"])
    else:
        nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])

    return m


def make_cushion_peat_material():
    """Deep shadowed moss interior peat — strictly tucked deep inside dense cushions."""
    m = bpy.data.materials.new("moss-cushion-peat")
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 65.0
    n1.inputs["Detail"].default_value = 8.0
    nt.links.new(geom.outputs["Position"], n1.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.008, 0.022, 0.009, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.022, 0.056, 0.016, 1.0)
    nt.links.new(n1.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.82

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.40
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def colony_density_field(xp, yp, z_grid, nz_grid):
    """Sculpts ~52-55% lush multi-species emerald cushion moss vs ~45-48%
    exposed cool wet dark basalt boulders! Leaves the weathered basalt shelf
    cleanly visible along 2+ sides of the iPad so the tablet clearly rests on
    wet natural stone rather than inside a cut-out green hole.
    """
    xp = np.asarray(xp, dtype=np.float64)
    yp = np.asarray(yp, dtype=np.float64)

    gx = np.clip(xp / WORLD_W * (z_grid.shape[1] - 1), 0, z_grid.shape[1] - 1.001)
    gy = np.clip(yp / WORLD_H * (z_grid.shape[0] - 1), 0, z_grid.shape[0] - 1.001)
    ix = gx.astype(np.int32)
    iy = gy.astype(np.int32)
    z = z_grid[iy, ix]

    # Organic colony shape
    blob1 = fbm2(xp, yp, 440.0, 3, seed=21)
    blob2 = fbm2(xp + 180.0, yp - 240.0, 175.0, 3, seed=29)
    field = 0.36 + 0.48 * blob1 + 0.24 * blob2

    # Moss prefers crevices & low stone shoulders; recedes off raised basalt crowns
    crevice_bonus = np.clip((0.012 - z) / 0.032, -0.38, 0.36)
    field = field + crevice_bonus

    # Art-directed composition: balanced ~45% exposed dark wet rock / ~55% emerald cushions
    accents = [
        # --- Expose the dark wet basalt shelf clearly along iPad's left, bottom-left & right-lower edges! ---
        (680, 810, 210, 210, -8, -0.72),   # clean dark wet stone shelf to left of iPad
        (1060, 1110, 250, 140, 4, -0.58),  # wet basalt lip visible under iPad bottom
        (1460, 880, 220, 170, -18, -0.68), # wet basalt connecting iPad right toward bottom-right HUD slab!
        # --- Organic moss cushions framing the iPad's corners & top crevice ---
        (640, 460, 220, 185, -18, +0.76),  # plump cushion upper-left of iPad
        (1140, 410, 265, 145, -6, +0.74),  # cushion ridge above iPad
        (1505, 580, 200, 175, -14, +0.72), # plump cushion upper-right of iPad
        (1320, 1170, 210, 145, 12, +0.62), # mossy shoulder bottom-right of iPad
        # --- Bottom-Right LIQUID GLASS HUD SHOWCASE (x=1350..2200, y=850..1480) ---
        # Diagonal wet dark basalt slab (cleanly exposed!) contrasting with bold emerald cushion ridge!
        (1680, 1050, 240, 145, -25, -0.82), # sleek dark wet basalt slab
        (1970, 1235, 310, 185, -24, +0.92), # plump sunlit emerald cushion ridge behind HUD!
        (1670, 1410, 250, 155, -14, +0.74), # emerald moss pocket lower-right
        (2260, 1410, 195, 155, 22, -0.70),  # wet dark basalt corner peeking bottom-right
        # --- Upper-Left & Upper-Right exposed boulders vs moss crevices ---
        (340, 280, 285, 185, -24, -0.86),   # dramatic bare wet upper-left basalt boulder!
        (210, 680, 260, 220, 10, +0.80),    # rich cushion on far-left crevice
        (1890, 285, 290, 175, 20, -0.86),   # bare wet upper-right basalt terrace!
        (1470, 255, 210, 170, -28, +0.78),  # emerald moss pouring out of top-right seam
        (2200, 660, 240, 190, -10, +0.74),  # lush right-mid cushion
        # --- Bottom-Left rock/moss balance ---
        (465, 1405, 285, 175, -18, -0.84),  # bare wet dark basalt slab bottom-left!
        (145, 1220, 220, 210, 8, +0.78),    # emerald cushion far bottom-left
        (900, 1455, 240, 165, 6, +0.72),    # lush bottom-center cushion
    ]
    for cx, cy, rx, ry, ang, w in accents:
        a = math.radians(ang)
        dx, dy = xp - cx, yp - cy
        u = (dx * math.cos(a) + dy * math.sin(a)) / rx
        v = (-dx * math.sin(a) + dy * math.cos(a)) / ry
        field = field + w * np.exp(-1.5 * (u * u + v * v))

    # Crisp natural pillow boundary against bare wet stone
    density = np.clip((field - 0.56) / 0.30, 0.0, 1.0)
    return density * density * (3.0 - 2.0 * density)


def prepare_moss_species():
    species_defs = {
        "lush": [
            "Lush Green Moss (15 Clump)",
            "Lush Green Moss (15 Clump).001",
            "Lush Green Moss (15 Clump).002",
            "Lush Green Moss (15 Clump).003",
        ],
        "leucobryum": [
            "Leucobryum Moss (21).001",
            "Leucobryum Moss (21).002",
            "Leucobryum Moss (21).004",
            "Leucobryum Moss (21).005",
            "Leucobryum Moss (21).006",
        ],
        "hypnum": [
            "Hypnum Moss Cluster (22).001",
            "Hypnum Moss Cluster (22).002",
            "Hypnum Moss Cluster (22).003",
        ],
        "fern": [
            "Fern Moss (23).001",
            "Fern Moss (23).003",
            "Fern Moss (23).005",
        ],
    }
    all_names = [n for lst in species_defs.values() for n in lst]
    src = append_objects("Assets.blend", all_names)
    for o in src.values():
        for c in list(o.users_collection):
            c.objects.unlink(o)

    def find_tex(ob, substr):
        for m in ob.data.materials:
            if not m or not m.node_tree:
                continue
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image and substr.lower() in n.image.name.lower():
                    return n.image
        return None

    lush_ref = src[species_defs["lush"][0]]
    lush_mat = build_fresh_moss_material(
        "moss-lush-emerald",
        albedo_img=find_tex(lush_ref, "stem_3 01"),
        normal_img=find_tex(lush_ref, "stem_3_normal"),
        use_albedo_alpha=False,
        hue_shift=0.562,
        sat=1.02,
        val=0.72,
        translucency=0.26,
        translucent_tint=(0.40, 0.86, 0.24),
        roughness=0.46,
        coat=0.10,
    )

    leuco_ref = src[species_defs["leucobryum"][0]]
    leuco_mat = build_fresh_moss_material(
        "moss-leucobryum-jade",
        albedo_img=find_tex(leuco_ref, "moss_albedo"),
        normal_img=find_tex(leuco_ref, "normalmap"),
        use_albedo_alpha=True,
        hue_shift=0.574,  # cool glaucous woodland jade-emerald cushion dome
        sat=0.96,
        val=0.86,
        translucency=0.30,
        translucent_tint=(0.46, 0.88, 0.34),
        roughness=0.44,
        coat=0.12,
    )

    hypnum_ref = src[species_defs["hypnum"][0]]
    hypnum_mat = build_fresh_moss_material(
        "moss-hypnum-emerald",
        albedo_img=find_tex(hypnum_ref, "moss_albedo"),
        normal_img=find_tex(hypnum_ref, "normalmap"),
        use_albedo_alpha=True,
        hue_shift=0.556,
        sat=1.02,
        val=0.74,
        translucency=0.26,
        translucent_tint=(0.42, 0.84, 0.24),
        roughness=0.46,
        coat=0.12,
    )

    fern_ref = src[species_defs["fern"][0]]
    fern_mat = build_fresh_moss_material(
        "moss-fern-delicate",
        albedo_img=find_tex(fern_ref, "moss_albedo"),
        normal_img=find_tex(fern_ref, "normalmap"),
        use_albedo_alpha=True,
        hue_shift=0.554,
        sat=0.98,
        val=0.68,
        translucency=0.28,
        translucent_tint=(0.42, 0.82, 0.26),
        roughness=0.46,
        coat=0.10,
    )

    mat_by_species = {
        "lush": lush_mat,
        "leucobryum": leuco_mat,
        "hypnum": hypnum_mat,
        "fern": fern_mat,
    }

    meshes = {k: [] for k in species_defs}
    for sp, names in species_defs.items():
        for n in names:
            ob = src[n]
            me = ob.data
            nv = len(me.vertices)
            co = np.empty(nv * 3, dtype=np.float32)
            me.vertices.foreach_get("co", co)
            co = co.reshape(-1, 3)
            co[:, 0] *= ob.scale.x
            co[:, 1] *= ob.scale.y
            co[:, 2] *= ob.scale.z
            cx, cy = float(co[:, 0].mean()), float(co[:, 1].mean())
            z0 = float(np.percentile(co[:, 2], 4.0))
            co[:, 0] -= cx
            co[:, 1] -= cy
            co[:, 2] -= z0
            me.vertices.foreach_set("co", co.ravel())
            me.update()
            for p in me.polygons:
                p.use_smooth = True
            me.materials.clear()
            me.materials.append(mat_by_species[sp])
            meshes[sp].append(me)
            bpy.data.objects.remove(ob, do_unlink=True)

    return meshes


def build_moss_colonies(scene, geology_coll, ipad_body_coll, ipad_glass_coll, ipad_metrics, z_grid, nz_grid):
    moss_coll = bpy.data.collections.new("moss")
    bpy.context.scene.collection.children.link(moss_coll)

    meshes = prepare_moss_species()
    bhx, bhy = ipad_metrics["body_half_m"]

    ipad_body_coll.hide_viewport = True
    ipad_glass_coll.hide_viewport = True
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()

    # 1. Under-cushion peat ONLY deep inside thick pillow cores (d > 0.45, >24mm from iPad!)
    # Never peeks out as a smooth green edge!
    pnx, pny = 192, 128
    xs = np.linspace(-60, WORLD_W + 60, pnx)
    ys = np.linspace(-60, WORLD_H + 60, pny)
    XP, YP = np.meshgrid(xs, ys)
    dens_grid = colony_density_field(XP, YP, z_grid, nz_grid)
    pillow_grid = cellular_pillow_dome(XP, YP, cell_px=130.0, seed=77)
    mx_g, my_g = px_to_m(XP, YP)
    lx_g, ly_g = world_to_ipad_local_m(mx_g, my_g)
    d_ipad_g = signed_box_dist_m(lx_g, ly_g, bhx, bhy, r=0.017)
    dens_grid = np.where(d_ipad_g < 0.024, 0.0, dens_grid)

    peat_z = np.empty((pny, pnx), dtype=np.float32)
    for j in range(pny):
        for i in range(pnx):
            hit, loc, _, _, _, _ = scene.ray_cast(
                deps, Vector((float(mx_g[j, i]), float(my_g[j, i]), 0.5)), Vector((0.0, 0.0, -1.0))
            )
            rz = loc.z if hit else -0.025
            d = float(dens_grid[j, i])
            p_dome = float(pillow_grid[j, i])
            lift = (0.0085 * (0.45 + 0.55 * p_dome)) * max(0.0, (d - 0.42) / 0.58) - 0.006 * (
                1.0 - min(1.0, d / 0.45)
            )
            peat_z[j, i] = rz + lift

    d_face = 0.25 * (dens_grid[:-1, :-1] + dens_grid[:-1, 1:] + dens_grid[1:, :-1] + dens_grid[1:, 1:])
    j_idx, i_idx = np.mgrid[0 : pny - 1, 0 : pnx - 1]
    a = (j_idx * pnx + i_idx).ravel()
    quads = np.stack([a, a + 1, a + pnx + 1, a + pnx], -1)
    sel_q = quads[d_face.ravel() > 0.44]
    if len(sel_q):
        used = np.unique(sel_q)
        remap = -np.ones(pnx * pny, dtype=np.int64)
        remap[used] = np.arange(len(used))
        verts = np.stack([mx_g, my_g, peat_z], -1).reshape(-1, 3)
        peat_me = bpy.data.meshes.new("moss-peat-pillows")
        peat_me.from_pydata(verts[used].tolist(), [], remap[sel_q].tolist())
        peat_me.update()
        for p in peat_me.polygons:
            p.use_smooth = True
        peat_me.materials.append(make_cushion_peat_material())
        peat_ob = bpy.data.objects.new("moss-peat-pillows", peat_me)
        moss_coll.objects.link(peat_ob)

    counts = {"lush": 0, "leucobryum": 0, "hypnum": 0, "fern": 0}

    def add_instance(species, mx, my, scale_xy, scale_z, sink_m, align_normal=0.38, z_override=None, yaw=None):
        hit, loc, norm, _, _, _ = scene.ray_cast(deps, Vector((mx, my, 0.5)), Vector((0.0, 0.0, -1.0)))
        if not hit:
            return False
        me_list = meshes[species]
        me = me_list[int(RNG.integers(0, len(me_list)))]
        ob = bpy.data.objects.new(f"m-{species[0]}-{counts[species]:04d}", me)
        moss_coll.objects.link(ob)

        up = (norm * align_normal + Vector((0.0, 0.0, 1.0 - align_normal))).normalized()
        q_up = Vector((0.0, 0.0, 1.0)).rotation_difference(up)
        ang_z = float(RNG.uniform(0.0, 2.0 * math.pi)) if yaw is None else yaw
        tilt_x = float(RNG.uniform(-0.10, 0.10))
        tilt_y = float(RNG.uniform(-0.10, 0.10))
        q = q_up @ Euler((tilt_x, tilt_y, ang_z), "XYZ").to_quaternion()

        ob.rotation_mode = "QUATERNION"
        ob.rotation_quaternion = q
        ob.scale = (scale_xy, scale_xy, scale_z)
        z_base = loc.z if z_override is None else z_override
        ob.location = (mx, my, z_base - sink_m)
        counts[species] += 1
        return True

    # 2. Layer A: Primary velvety 3D leafy cushion body (`Lush Green Moss (15 Clump)`)
    # True 1:1 millimeter scale: scale_xy 0.092..0.135 -> 42..62mm wide cushions, 14..24mm sculpted pillows!
    step_a = 48.0  # 19.2 mm spacing -> tight velvety coverage with organic pillow domes!
    xs_a = np.arange(-40, WORLD_W + 60, step_a)
    ys_a = np.arange(-40, WORLD_H + 60, step_a * 0.866)
    for row_i, y0 in enumerate(ys_a):
        x_off = (step_a * 0.5) if (row_i % 2) else 0.0
        for x0 in xs_a:
            xp = x0 + x_off + float(RNG.uniform(-step_a * 0.36, step_a * 0.36))
            yp = y0 + float(RNG.uniform(-step_a * 0.34, step_a * 0.34))
            d = float(colony_density_field(xp, yp, z_grid, nz_grid))
            if d < 0.20:
                continue
            mx, my = px_to_m(xp, yp)
            lx, ly = world_to_ipad_local_m(mx, my)
            d_ipad = float(signed_box_dist_m(lx, ly, bhx, bhy, r=0.017))
            # Keep clump radius (~24-30mm) cleanly outside iPad body
            if d_ipad < 0.025:
                continue
            pillow = float(cellular_pillow_dome(np.array([xp]), np.array([yp]), cell_px=130.0, seed=77)[0])
            # Sculpted pillow height: plump crowns (20-26mm), natural clefts between pillows (10-14mm)
            dome_h = (0.48 + 0.52 * pillow) * (0.55 + 0.45 * d)
            s_xy = float(RNG.uniform(0.092, 0.132)) * (0.76 + 0.28 * d)
            s_z = float(RNG.uniform(0.072, 0.108)) * dome_h
            # Raise pillow crowns 0..8mm above rock; tuck clefts & borders flush to rock
            lift = 0.0085 * pillow * d - 0.0045
            add_instance("lush", mx, my, s_xy, s_z, sink_m=-lift, align_normal=0.38)

    # 3. Layer B: Fine-scale `Leucobryum` glaucous jade pincushion crowns!
    # Scaled down to genuine 11-17mm star tufts (scale_xy 0.082..0.122) — velvety, NEVER spiky/oversized!
    step_b = 34.0  # 13.6 mm spacing
    xs_b = np.arange(-20, WORLD_W + 40, step_b)
    ys_b = np.arange(-20, WORLD_H + 40, step_b * 0.866)
    for row_i, y0 in enumerate(ys_b):
        x_off = (step_b * 0.5) if (row_i % 2) else 0.0
        for x0 in xs_b:
            xp = x0 + x_off + float(RNG.uniform(-step_b * 0.38, step_b * 0.38))
            yp = y0 + float(RNG.uniform(-step_b * 0.36, step_b * 0.36))
            d = float(colony_density_field(xp, yp, z_grid, nz_grid))
            if d < 0.34:
                continue
            patch = float(fbm2(np.array([xp]), np.array([yp]), 185.0, 2, seed=41)[0])
            if patch < -0.05:
                continue
            mx, my = px_to_m(xp, yp)
            lx, ly = world_to_ipad_local_m(mx, my)
            d_ipad = float(signed_box_dist_m(lx, ly, bhx, bhy, r=0.017))
            if d_ipad < 0.016:
                continue
            pillow = float(cellular_pillow_dome(np.array([xp]), np.array([yp]), cell_px=130.0, seed=77)[0])
            s_xy = float(RNG.uniform(0.082, 0.122)) * (0.80 + 0.25 * pillow)
            s_z = float(RNG.uniform(0.062, 0.094)) * (0.55 + 0.50 * pillow)
            lift = 0.010 * pillow * d - 0.002
            add_instance("leucobryum", mx, my, s_xy, s_z, sink_m=-lift, align_normal=0.42)

    # 4. Layer C: Delicate fine `Hypnum` creeping margins feathering smoothly onto wet basalt
    step_c = 34.0
    xs_c = np.arange(-20, WORLD_W + 40, step_c)
    ys_c = np.arange(-20, WORLD_H + 40, step_c * 0.866)
    for row_i, y0 in enumerate(ys_c):
        x_off = (step_c * 0.5) if (row_i % 2) else 0.0
        for x0 in xs_c:
            xp = x0 + x_off + float(RNG.uniform(-step_c * 0.4, step_c * 0.4))
            yp = y0 + float(RNG.uniform(-step_c * 0.38, step_c * 0.38))
            d = float(colony_density_field(xp, yp, z_grid, nz_grid))
            if d < 0.16 or d > 0.58:
                continue
            if RNG.random() > 0.78:
                continue
            mx, my = px_to_m(xp, yp)
            lx, ly = world_to_ipad_local_m(mx, my)
            d_ipad = float(signed_box_dist_m(lx, ly, bhx, bhy, r=0.017))
            if d_ipad < 0.014:
                continue
            s_xy = float(RNG.uniform(0.105, 0.155))
            s_z = float(RNG.uniform(0.052, 0.082))
            add_instance("hypnum", mx, my, s_xy, s_z, sink_m=0.0015, align_normal=0.62)

    # 5. Layer D: Subtle miniature `Fern Moss (23)` accents tucked cleanly inside cushions
    for _ in range(360):
        xp = float(RNG.uniform(20, WORLD_W - 20))
        yp = float(RNG.uniform(20, WORLD_H - 20))
        d = float(colony_density_field(xp, yp, z_grid, nz_grid))
        if d < 0.36 or d > 0.76:
            continue
        mx, my = px_to_m(xp, yp)
        lx, ly = world_to_ipad_local_m(mx, my)
        d_ipad = float(signed_box_dist_m(lx, ly, bhx, bhy, r=0.017))
        if d_ipad < 0.028:
            continue
        s_xy = float(RNG.uniform(0.11, 0.16))
        s_z = float(RNG.uniform(0.075, 0.105))
        add_instance("fern", mx, my, s_xy, s_z, sink_m=0.001, align_normal=0.50)

    # 6. Delicate iPad perimeter touch: 2 tiny wispy tips lightly kissing the outer 1-2mm aluminum/bezel
    # while leaving the Space Gray CNC frame razor-clean & 0.0000% overlap on screenHalf!
    ix_m, iy_m = px_to_m(IPAD_X, IPAD_Y)
    ang_r = math.radians(-IPAD_ROT_DEG)
    ca, sa = math.cos(ang_r), math.sin(ang_r)

    def ipad_local_to_world_m(lx, ly):
        return (ix_m + lx * ca - ly * sa, iy_m + lx * sa + ly * ca)

    # Cushion edge creeping up near top-left & top-right stone corners (16-22mm clear of body!)
    cradle_spots = [
        (-bhx + 0.024, bhy + 0.018, "leucobryum", 0.11, 0.075),
        (-bhx + 0.050, bhy + 0.019, "hypnum", 0.13, 0.068),
        (bhx + 0.018, bhy - 0.032, "leucobryum", 0.11, 0.075),
        (bhx + 0.020, bhy - 0.056, "hypnum", 0.13, 0.068),
    ]
    for lx, ly, sp, sxy, sz in cradle_spots:
        mx, my = ipad_local_to_world_m(lx, ly)
        add_instance(sp, mx, my, sxy, sz, sink_m=0.001, align_normal=0.25)

    # 2 ultra-delicate miniature tips barely grazing the outer aluminum chamfer / outer 2mm bezel
    glass_top_z = ipad_metrics["glass_top_z"]
    kiss_tips = [
        (-bhx + 0.036, bhy + 0.006, "hypnum", 0.068, 0.048, 0.6),
        (bhx + 0.006, bhy - 0.044, "leucobryum", 0.065, 0.050, 2.3),
    ]
    for lx, ly, sp, sxy, sz, yaw in kiss_tips:
        mx, my = ipad_local_to_world_m(lx, ly)
        add_instance(sp, mx, my, sxy, sz, sink_m=0.0, align_normal=0.10, z_override=glass_top_z - 0.0038, yaw=yaw)

    ipad_body_coll.hide_viewport = False
    ipad_glass_coll.hide_viewport = False
    bpy.context.view_layer.update()
    total_inst = sum(counts.values())
    log(f"moss colonies built: {total_inst} instanced 3D clumps {counts}")
    return moss_coll


# ---------------------------------------------------------------------------
# Overhead Forest Canopy World Shader + 0.53° Sun
# ---------------------------------------------------------------------------


def sun_vector():
    az = math.radians(SUN_AZIMUTH_DEG)
    el = math.radians(SUN_ELEVATION_DEG)
    return Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))).normalized()


def setup_lights(scene):
    """Calibrated Overhead Forest Canopy World Shader for `moss-shade`:
    - Near-zenith (ray.z > 0.86, reflected by flat 90° iPad glass!) is DARK
      forest foliage canopy (~[0.012, 0.028, 0.018]) so glass stays obsidian-black.
    - Mid-sky (0.26 < ray.z < 0.86, seen by wet basalt, moss cushions and the
      45° Space Gray CNC chamfer!) is bright cool misty woodland skylight
      calibrated so `moss-shade.webp` hits rich linear dynamic range (p50~0.16, p99~0.80).
    """
    world = bpy.data.worlds.new("woodland-canopy")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.0
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Dark overhead forest foliage canopy near zenith
    leaf_n = nt.nodes.new("ShaderNodeTexNoise")
    leaf_n.inputs["Scale"].default_value = 9.0
    leaf_n.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Generated"], leaf_n.inputs["Vector"])

    canopy_col = nt.nodes.new("ShaderNodeMix")
    canopy_col.data_type = "RGBA"
    canopy_col.inputs["A"].default_value = (0.012, 0.026, 0.018, 1.0)
    canopy_col.inputs["B"].default_value = (0.032, 0.060, 0.044, 1.0)
    nt.links.new(leaf_n.outputs["Fac"], canopy_col.inputs["Factor"])

    # Directional cool woodland skylight (stronger from upper-left to rake across CNC bevel & stone!)
    dot_ul = nt.nodes.new("ShaderNodeVectorMath")
    dot_ul.operation = "DOT_PRODUCT"
    dot_ul.inputs[1].default_value = (-0.67, 0.74, 0.0)
    nt.links.new(tc.outputs["Generated"], dot_ul.inputs[0])

    dir_boost = nt.nodes.new("ShaderNodeMapRange")
    dir_boost.inputs["From Min"].default_value = -0.85
    dir_boost.inputs["From Max"].default_value = 0.85
    dir_boost.inputs["To Min"].default_value = 0.72
    dir_boost.inputs["To Max"].default_value = 1.48
    dir_boost.clamp = True
    nt.links.new(dot_ul.outputs["Value"], dir_boost.inputs["Value"])

    # Calibrated cool misty woodland sky radiance (~6.6x base: full 8-bit dynamic range, rich obsidian glass!)
    sky_mul = nt.nodes.new("ShaderNodeVectorMath")
    sky_mul.operation = "SCALE"
    sky_mul.inputs[0].default_value = (0.54 * 6.6, 0.74 * 6.6, 0.88 * 6.6)
    nt.links.new(dir_boost.outputs["Result"], sky_mul.inputs["Scale"])

    hor_fac = nt.nodes.new("ShaderNodeMapRange")
    hor_fac.inputs["From Min"].default_value = 0.06
    hor_fac.inputs["From Max"].default_value = 0.30
    hor_fac.clamp = True
    nt.links.new(sep.outputs["Z"], hor_fac.inputs["Value"])

    low_to_mid = nt.nodes.new("ShaderNodeMix")
    low_to_mid.data_type = "RGBA"
    low_to_mid.inputs["A"].default_value = (0.24, 0.44, 0.34, 1.0)
    nt.links.new(hor_fac.outputs["Result"], low_to_mid.inputs["Factor"])
    nt.links.new(sky_mul.outputs["Vector"], low_to_mid.inputs["B"])

    zenith_fac = nt.nodes.new("ShaderNodeMapRange")
    zenith_fac.inputs["From Min"].default_value = 0.84
    zenith_fac.inputs["From Max"].default_value = 0.93
    zenith_fac.clamp = True
    nt.links.new(sep.outputs["Z"], zenith_fac.inputs["Value"])

    final_sky = nt.nodes.new("ShaderNodeMix")
    final_sky.data_type = "RGBA"
    nt.links.new(zenith_fac.outputs["Result"], final_sky.inputs["Factor"])
    nt.links.new(low_to_mid.outputs["Result"], final_sky.inputs["A"])
    nt.links.new(canopy_col.outputs["Result"], final_sky.inputs["B"])

    nt.links.new(final_sky.outputs["Result"], bg.inputs["Color"])

    sun_d = bpy.data.lights.new("woodland-sun", "SUN")
    sun_d.energy = SUN_STRENGTH
    sun_d.angle = math.radians(SUN_ANGLE_DEG)
    sun_d.color = SUN_COLOR
    sun = bpy.data.objects.new("woodland-sun", sun_d)
    sun.rotation_euler = sun_vector().to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    return bg, sun


def setup_camera(scene):
    cam_d = bpy.data.cameras.new("plan-ortho")
    cam_d.type = "ORTHO"
    cam_d.clip_start = 0.01
    cam_d.clip_end = 10.0
    cam = bpy.data.objects.new("plan-ortho", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def frame_region(scene, cam, x0, y0, x1, y1, texels_per_px):
    w_px, h_px = x1 - x0, y1 - y0
    scene.render.resolution_x = int(round(w_px * texels_per_px))
    scene.render.resolution_y = int(round(h_px * texels_per_px))
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1
    cam.data.ortho_scale = max(w_px, h_px) * M_PER_PX
    cam.data.sensor_fit = "AUTO"
    mx, my = px_to_m((x0 + x1) * 0.5, (y0 + y1) * 0.5)
    cam.location = (mx, my, 1.5)
    cam.rotation_euler = (0.0, 0.0, 0.0)


# ---------------------------------------------------------------------------
# Holdout cover-glass mask (`ipad-mask.webp`) & screen overlap check
# ---------------------------------------------------------------------------


def render_ipad_mask(scene, cam, raw_out, holdout_colls, ipad_metrics):
    vl = scene.view_layers[0]
    layer_colls = {lc.collection.name: lc for lc in vl.layer_collection.children}
    for c in holdout_colls:
        layer_colls[c.name].holdout = True

    if raw_out is not None:
        raw_out.mute = True
    scene.render.film_transparent = True
    scene.cycles.use_denoising = False
    saved_samples = scene.cycles.samples
    saved_adapt = scene.cycles.use_adaptive_sampling
    scene.cycles.samples = 64
    scene.cycles.use_adaptive_sampling = False

    ghx_px = ipad_metrics["glass_half_m"][0] / M_PER_PX
    ghy_px = ipad_metrics["glass_half_m"][1] / M_PER_PX
    a = math.radians(IPAD_ROT_DEG)
    ex = abs(ghx_px * math.cos(a)) + abs(ghy_px * math.sin(a)) + 14.0
    ey = abs(ghx_px * math.sin(a)) + abs(ghy_px * math.cos(a)) + 14.0
    x0 = math.floor(IPAD_X - ex)
    y0 = math.floor(IPAD_Y - ey)
    x1 = math.ceil(IPAD_X + ex)
    y1 = math.ceil(IPAD_Y + ey)

    mask_tpp = TEXELS_PER_PX
    frame_region(scene, cam, x0, y0, x1, y1, mask_tpp)
    actual_x1 = x0 + scene.render.resolution_x / mask_tpp
    actual_y1 = y0 + scene.render.resolution_y / mask_tpp

    mask_exr = os.path.join(TMP_DIR, "ipad-mask.exr")
    scene.render.filepath = mask_exr
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    cov = load_exr(mask_exr)[..., 3]
    log(f"rendered ipad-mask ({cov.shape[1]}x{cov.shape[0]}) in {time.time() - t0:.1f}s, mean cov={cov.mean():.4f}")

    # Verify active screenHalf has 0.0000% moss occlusion
    h_m, w_m = cov.shape
    yy, xx = np.mgrid[0:h_m, 0:w_m]
    wx = x0 + (xx + 0.5) / mask_tpp
    wy = y0 + (yy + 0.5) / mask_tpp
    dx, dy = wx - IPAD_X, wy - IPAD_Y
    ca, sa = math.cos(a), math.sin(a)
    lx = dx * ca + dy * sa
    ly = -dx * sa + dy * ca
    shx_px = ipad_metrics["screen_half_m"][0] / M_PER_PX
    shy_px = ipad_metrics["screen_half_m"][1] / M_PER_PX
    in_screen = (np.abs(lx) < shx_px - 3.0) & (np.abs(ly) < shy_px - 3.0)
    in_screen &= (np.abs(lx) < shx_px - 18.0) | (np.abs(ly) < shy_px - 18.0)
    scr_cov = cov[in_screen]
    occluded_frac = float((scr_cov < 0.99).mean())
    log(f"active screenHalf min_cov={scr_cov.min():.4f}, occluded_frac={occluded_frac*100:.4f}% (target: 0.0000%)")

    for c in holdout_colls:
        layer_colls[c.name].holdout = False
    scene.render.film_transparent = False
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = saved_adapt
    scene.cycles.samples = saved_samples

    png_path = os.path.join(TMP_DIR, "ipad-mask.png")
    write_png(png_path, to_u8(cov)[..., None].repeat(3, -1))
    if not PREVIEW:
        webp(png_path, os.path.join(OUT_DIR, "ipad-mask.webp"), "-lossless", "-exact")
    return [round(float(x0), 2), round(float(y0), 2), round(float(actual_x1), 2), round(float(actual_y1), 2)], cov


# ---------------------------------------------------------------------------
# Main render pipeline
# ---------------------------------------------------------------------------


def main():
    os.makedirs(TMP_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    raw_dir = os.path.join(TMP_DIR, "raw")
    os.makedirs(raw_dir, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    configure_cycles(scene)
    _, raw_out = setup_raw_pass_compositor(scene, raw_dir)

    ipad_body_coll, ipad_glass_coll, ipad_metrics = import_and_place_ipad()
    geology_coll, _ = build_geology(ipad_metrics)
    z_grid, nz_grid = sample_geology_surface(scene, geology_coll, ipad_body_coll, ipad_glass_coll)
    moss_coll = build_moss_colonies(
        scene, geology_coll, ipad_body_coll, ipad_glass_coll, ipad_metrics, z_grid, nz_grid
    )
    bg, sun = setup_lights(scene)
    cam = setup_camera(scene)

    if MACRO_CROP:
        crop_tpp = 2.4
        crops = [
            ("crop-ipad-corner", 620, 420, 1020, 820),
            ("crop-hud-moss-rock", 1560, 960, 1980, 1380),
        ]
        for cname, x0, y0, x1, y1 in crops:
            frame_region(scene, cam, x0, y0, x1, y1, crop_tpp)
            sun.hide_render = True
            bg.inputs["Strength"].default_value = 1.0
            sh = render_crisp_pass(scene, os.path.join(TMP_DIR, f"{cname}-shade.exr"), raw_out, raw_dir)
            sun.hide_render = False
            bg.inputs["Strength"].default_value = 0.0
            su = render_crisp_pass(scene, os.path.join(TMP_DIR, f"{cname}-sun.exr"), raw_out, raw_dir)
            bg.inputs["Strength"].default_value = 1.0
            write_png(os.path.join(TMP_DIR, f"{cname}.png"), agx_tonemap_u8(sh + 0.55 * su, exposure=0.85))
            log(f"wrote diagnostic {cname}.png")
        return

    # Render full world: single shot in --preview, or 4x2 tiles with 32px overscan at 6K
    # (prevents 6K OIDN unified-memory OOM and logs per-tile progress while keeping zero seams).
    tex_w = int(round(WORLD_W * TEXELS_PER_PX))
    tex_h = int(round(WORLD_H * TEXELS_PER_PX))
    if PREVIEW:
        frame_region(scene, cam, 0.0, 0.0, float(WORLD_W), float(WORLD_H), TEXELS_PER_PX)
        sun.hide_render = True
        bg.inputs["Strength"].default_value = 1.0
        shade = render_crisp_pass(scene, os.path.join(TMP_DIR, "shade.exr"), raw_out, raw_dir)
        sun.hide_render = False
        bg.inputs["Strength"].default_value = 0.0
        sunl = render_crisp_pass(scene, os.path.join(TMP_DIR, "sun.exr"), raw_out, raw_dir)
        bg.inputs["Strength"].default_value = 1.0
    else:
        cols, rows = 4, 2
        tile_w_px = WORLD_W / cols  # 600 world px -> 1440 texels
        tile_h_px = WORLD_H / rows  # 800 world px -> 1920 texels
        tile_tw = tex_w // cols
        tile_th = tex_h // rows
        ov_tex = 32  # texels of overscan on each side for seamless OIDN
        ov_px = ov_tex / TEXELS_PER_PX
        tiles_dir = os.path.join(TMP_DIR, "tiles")
        os.makedirs(tiles_dir, exist_ok=True)

        t_all = time.time()
        total_tiles = cols * rows
        target_tiles = set(ONLY_TILES) if ONLY_TILES else set(range(total_tiles))
        for r in range(rows):
            for c in range(cols):
                t_idx = r * cols + c
                if t_idx not in target_tiles:
                    continue
                sh_cache = os.path.join(tiles_dir, f"shade-t{t_idx}.npy")
                su_cache = os.path.join(tiles_dir, f"sun-t{t_idx}.npy")
                if os.path.isfile(sh_cache) and os.path.isfile(su_cache):
                    log(f"tile {t_idx + 1}/{total_tiles} already cached; skipping")
                    continue
                x0, x1 = c * tile_w_px, (c + 1) * tile_w_px
                y0, y1 = r * tile_h_px, (r + 1) * tile_h_px
                frame_region(
                    scene, cam, x0 - ov_px, y0 - ov_px, x1 + ov_px, y1 + ov_px, TEXELS_PER_PX
                )
                sun.hide_render = True
                bg.inputs["Strength"].default_value = 1.0
                sh_t = render_crisp_pass(
                    scene, os.path.join(TMP_DIR, f"shade-t{t_idx}.exr"), raw_out, raw_dir
                )
                sun.hide_render = False
                bg.inputs["Strength"].default_value = 0.0
                su_t = render_crisp_pass(
                    scene, os.path.join(TMP_DIR, f"sun-t{t_idx}.exr"), raw_out, raw_dir
                )
                bg.inputs["Strength"].default_value = 1.0

                crop = (slice(ov_tex, ov_tex + tile_th), slice(ov_tex, ov_tex + tile_tw))
                np.save(sh_cache, sh_t[crop].astype(np.float16))
                np.save(su_cache, su_t[crop].astype(np.float16))
                for fn in (f"shade-t{t_idx}.exr", f"sun-t{t_idx}.exr"):
                    fp = os.path.join(TMP_DIR, fn)
                    if os.path.isfile(fp):
                        os.remove(fp)
                log(
                    f"completed tile {t_idx + 1}/{total_tiles} (r={r}, c={c}) — "
                    f"elapsed {(time.time() - t_all) / 60:.1f} min"
                )

        # Check whether all tiles exist on disk before assembling final 6K assets
        missing = [
            i
            for i in range(total_tiles)
            if not (
                os.path.isfile(os.path.join(tiles_dir, f"shade-t{i}.npy"))
                and os.path.isfile(os.path.join(tiles_dir, f"sun-t{i}.npy"))
            )
        ]
        if missing:
            log(f"partial tile batch finished; remaining tiles: {missing}")
            return

        shade = np.empty((tex_h, tex_w, 3), dtype=np.float32)
        sunl = np.empty((tex_h, tex_w, 3), dtype=np.float32)
        for r in range(rows):
            for c in range(cols):
                t_idx = r * cols + c
                shade[r * tile_th : (r + 1) * tile_th, c * tile_tw : (c + 1) * tile_tw] = np.load(
                    os.path.join(tiles_dir, f"shade-t{t_idx}.npy")
                ).astype(np.float32)
                sunl[r * tile_th : (r + 1) * tile_th, c * tile_tw : (c + 1) * tile_tw] = np.load(
                    os.path.join(tiles_dir, f"sun-t{t_idx}.npy")
                ).astype(np.float32)
        log("assembled all 8 tiles into 5760x3840 full-res shade & sun arrays")

    shade_max_c = shade.max(axis=-1)
    sun_max_c = sunl.max(axis=-1)
    log(
        f"shade RGB max-ch: p50={np.percentile(shade_max_c, 50):.3f}, "
        f"p99={np.percentile(shade_max_c, 99):.3f}, p99.8={np.percentile(shade_max_c, 99.8):.3f} "
        f"(MAX_SHADE={MAX_SHADE}, clip={(shade_max_c > MAX_SHADE).mean()*100:.3f}%)"
    )
    log(
        f"sun   RGB max-ch: p50={np.percentile(sun_max_c, 50):.3f}, "
        f"p99={np.percentile(sun_max_c, 99):.3f}, p99.8={np.percentile(sun_max_c, 99.8):.3f} "
        f"(MAX_SUN={MAX_SUN}, clip={(sun_max_c > MAX_SUN).mean()*100:.3f}%)"
    )

    # Diagnostic look-preview PNG (calibrated at exposure 0.85 representing sunlit woodland)
    beauty_lin = shade + 0.55 * sunl
    look_png = os.path.join(TMP_DIR, "look-preview.png")
    if tex_w > 1920:
        write_png(look_png, agx_tonemap_u8(area_downsample(beauty_lin, 960, 1440), exposure=0.85))
        # Save 1:1 native 6K pixel crop around upper-left iPad CNC corner + emerald moss + wet stone
        c_y0, c_x0 = int(420 * TEXELS_PER_PX), int(580 * TEXELS_PER_PX)
        write_png(
            os.path.join(TMP_DIR, "look-6k-crop.png"),
            agx_tonemap_u8(beauty_lin[c_y0 : c_y0 + 760, c_x0 : c_x0 + 1080], exposure=0.85),
        )
    else:
        write_png(look_png, agx_tonemap_u8(beauty_lin, exposure=0.85))
    write_png(
        os.path.join(TMP_DIR, "look-shade.png"),
        agx_tonemap_u8(area_downsample(shade, 640, 960), exposure=1.0),
    )
    write_png(
        os.path.join(TMP_DIR, "look-sun.png"),
        agx_tonemap_u8(area_downsample(sunl, 640, 960), exposure=0.45),
    )
    log("wrote look-preview.png, look-shade.png, look-sun.png in .moss-floor-tmp/")

    # Pass 3: Holdout cover-glass mask
    mask_rect, _ = render_ipad_mask(
        scene, cam, raw_out, [geology_coll, moss_coll, ipad_body_coll], ipad_metrics
    )

    if not PREVIEW:
        shade_png = os.path.join(TMP_DIR, "moss-shade.png")
        write_png(shade_png, to_u8(np.sqrt(np.clip(shade / MAX_SHADE, 0.0, 1.0))))
        webp(shade_png, os.path.join(OUT_DIR, "moss-shade.webp"), "-q", "91", "-m", "6", "-sharp_yuv")

        sun_png = os.path.join(TMP_DIR, "moss-sun.png")
        write_png(sun_png, to_u8(np.sqrt(np.clip(sunl / MAX_SUN, 0.0, 1.0))))
        webp(sun_png, os.path.join(OUT_DIR, "moss-sun.webp"), "-q", "89", "-m", "6", "-sharp_yuv")

        prev_lin = area_downsample(shade + 0.55 * sunl, 640, 960)
        prev_png = os.path.join(TMP_DIR, "moss-preview.png")
        write_png(prev_png, to_u8(np.sqrt(np.clip(prev_lin / MAX_SHADE, 0.0, 1.0))))
        webp(prev_png, os.path.join(OUT_DIR, "moss-preview.webp"), "-q", "82", "-m", "6", "-sharp_yuv")

        sv = sun_vector()
        horiz = math.hypot(sv.x, sv.y)
        manifest = {
            "version": 3,
            "note": "Generated by tools/blender/moss-floor-bake.py; world px, +x right, +y down.",
            "metersPerPx": M_PER_PX,
            "texelsPerPx": TEXELS_PER_PX,
            "world": {
                "width": WORLD_W,
                "height": WORLD_H,
            },
            "textures": {
                "shade": "moss-shade.webp",
                "sun": "moss-sun.webp",
                "preview": "moss-preview.webp",
                "texWidth": tex_w,
                "texHeight": tex_h,
            },
            "encoding": {
                "maxShade": MAX_SHADE,
                "maxSun": MAX_SUN,
                "formula": "linear = sample^2 * max",
            },
            "sun": {
                "color": list(SUN_COLOR),
                "azimuthDeg": SUN_AZIMUTH_DEG,
                "elevationDeg": SUN_ELEVATION_DEG,
                "solarAngleDeg": SUN_ANGLE_DEG,
                "screenDir": [round(sv.x / horiz, 7), round(-sv.y / horiz, 7)],
            },
            "ipad": {
                "x": IPAD_X,
                "y": IPAD_Y,
                "rotationDeg": IPAD_ROT_DEG,
                "screenHalf": [
                    round(ipad_metrics["screen_half_m"][0] / M_PER_PX, 2),
                    round(ipad_metrics["screen_half_m"][1] / M_PER_PX, 2),
                ],
                "glassHalf": [
                    round(ipad_metrics["glass_half_m"][0] / M_PER_PX, 2),
                    round(ipad_metrics["glass_half_m"][1] / M_PER_PX, 2),
                ],
                "bodyHalf": [
                    round(ipad_metrics["body_half_m"][0] / M_PER_PX, 2),
                    round(ipad_metrics["body_half_m"][1] / M_PER_PX, 2),
                ],
                "screenCornerPx": 12.0,  # measured from ipad-pro.webp (see ipad-pro-bake.py)
                "glassCornerPx": 40.5,
                "mask": {
                    "file": "ipad-mask.webp",
                    "rect": mask_rect,
                },
            },
        }
        with open(os.path.join(OUT_DIR, "floor.json"), "w") as f:
            json.dump(manifest, f, indent=2)
            f.write("\n")
        log("wrote src/assets/moss-world/floor.json")


if __name__ == "__main__":
    main()
