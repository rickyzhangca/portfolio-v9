"""
Parametric 3D Blender 5.3 Cycles hard-surface & thin-shell baker for V4 portfolio
physical stationery folder optical, PRT & full-color 步光 lightmap assets.

Usage:
  blender --background --factory-startup --python tools/render-folder-prt.py -- \
    [--tmp-dir .bake-tmp] [--out-dir src/assets/folders] [--preview] [--cpu]

Coordinate & normal convention (matches `folder-shader.wgsl` and `car-shader.wgsl`):
  - Full UV frame: +x right (0..240 CSS px), +y down (0..340 CSS px), +z up
    out of the desk toward the viewer.
  - Physical front cover silhouette (`FOLDER_SHAPE_PATH` in `src/lib/folder-shape.ts`):
    x = 0..235, y = 0..340, tight 2.5px folded-spine left corners, crisp 4.5px
    die-cut right corners (leaving x = 235..240 open for back cover, tab & sheets).
  - Blender world space: +bx = +x, +by = -y, +bz = +z, scaled by UNIT = 0.01
    (1 local CSS px = 0.01 Blender units = 1 mm physical proportion).
  - Orthographic camera at +Z looking down -Z (`sensor_fit = 'HORIZONTAL'`), framing
    the full 240 x 340 local coordinate space.
  - Desk-space normals `(nx, ny, nz)` are encoded into 8-bit R, G channels as:
      R = nx * 0.5 + 0.5   (right-facing bevel / wall => nx > 0 => R > 0.5)
      G = ny * 0.5 + 0.5   (bottom-facing bevel / wall => ny > 0 => G > 0.5)
    Reconstruct in WGSL:
      let nxy = tex.rg * 2.0 - 1.0;
      let nz = sqrt(max(1.0 - dot(nxy, nxy), 0.0));
      let n = normalize(vec3f(nxy, nz));

Generated assets in `src/assets/folders/` (all matching V4 `FOLDER_SHAPE_PATH`):
  1. `folder-frost-maps.webp` (480 x 680, lossless `-exact` RGBA, load unpremultiplied):
     Real 3D watertight 0.45mm taut polypropylene sleeve (x = 0..235, y = 0..340):
       - Exact V4 Multi-Channel Ultrasonic Spine & Hinge Architecture (`3.4 / 11.2 / 19.2 / 21.6`):
           * x = 0.0..3.4:   outer left spine fold (rolled fold edge + shoulder,
                             thickness = 1.00 -> 0.90, airGap = 0.02)
           * x = 3.4..11.2:  primary welded spine band (7.8px crowned double-ply
                             heat-welded spine, thickness = 0.88, airGap = 0.02)
           * x = 11.2..19.2: recessed spine pleat channel (crisp ultrasonic step at 11.2,
                             cool recessed hollow, thickness = 0.64, airGap = 0.06)
           * x = 19.2..21.6: second ultrasonic weld ridge (crisp proud peak at x = 20.4,
                             sharp -nx/+nx flanks, thickness = 0.92, airGap = 0.03)
           * x = 21.6..24.4: hinge crease drop-off (hinge score crease at x = 22.8,
                             thickness = 0.76 -> 0.34, airGap = 0.04)
       - Main Cover Window (x = 24.4..235, y = 0..340):
           * Crisp 0.9px die-cut outer bevel along top, bottom, and right edge (r = 4.5px),
             thickness = 0.95 in 1.4px cut rim, 0.34 across window.
           * Ultra-taut architectural face (|n.xy| < 0.025 across interior).
           * airGap rises smoothly from 0.04 at x = 22.8 hinge crease to 0.95 across center
             tucked A4 sheets (x = 60..210, y = 30..310) and tapers to 0.30 at x = 235.
       - R, G, B dilated 4px outward past x = 235 / y = 0..340 before writing A (0 outside).

  2. `folder-frost-prt.webp` (1920 x 340, 1x8 strip of 240 x 340 grayscale tiles,
     WebP `-q 88 -m 6 -noalpha`):
     Path-traced in Cycles (`Raw`, 128 samples on Metal GPU) on the V4 3D sleeve:
       Tiles 0..5: 6 grazing directional sun lights (16° elevation, 10° sun angle,
                   0°..300° step 60° in desk azimuth) over the 3D sleeve, inner A4 stack,
                   and z = 0 desk plane so Desk Lamp / Nocturne light dynamically shifts.
       Tile 6:     Large 45° rectangular studio softbox reflection & transmission band.
       Tile 7:     Photographic Studio Edge-Piped Lightmap — Cycles multi-bounce AO +
                   wide-reach (35-60px exponential) & short-core (4px) subsurface edge &
                   spine light-piping with deep velvety core.
     Encoding:
       PRT_MAX_IRRADIANCE = 1.35
       PRT_RING_ELEVATION_DEG = 16.0  (0.2792527 rad)
       PRT_SUN_ANGLE_DEG = 10.0
       encoded = sqrt(clamp(irradiance / PRT_MAX_IRRADIANCE, 0.0, 1.0))
     Decode in WGSL: `val * val * 1.35`.

  3. `folder-frost-lightmap.webp` (480 x 680, RGB WebP `-q 92 -m 6 -sharp_yuv -noalpha`):
     Full-color 3-channel RGB studio `步光` lightmap at canonical polypropylene hue
     (`BASE_HUE = 188°`, `BASE_SAT = 0.45`, sRGB display-encoded) combining genuine
     Blender 5.3 Cycles Metal GPU 3D renders (chromatic Burley SSS + Volume Absorption,
     surface Fresnel/Mie rim & spine piping, and 45° diagonal studio softbox) with
     calibrated physical Beer-Lambert chromatic edge transport and authentic 90° corner
     Total-Internal-Reflection (TIR) dark micro-prisms. Dilated past x = 235 for zero
     bilinear fringe along `FOLDER_SHAPE_PATH`.

  4. `folder-folio-maps.webp` (480 x 680, lossless `-exact` RGBA, load unpremultiplied):
     Real 3D precision rigid luxury folio cover (x = 0..235, y = 0..340, r_L=2.5, r_R=4.5):
       - x = 0..14:    Raised bound spine hub / machined hinge block (0.8mm proud of board)
                       with 3 crisp micro-ribs at x = 4.5, 8.5, 12.5 (B channel mask).
       - x = 14..17.5: Deep French-joint / hinge channel groove (Cycles AO drops to ~0.52
                       in A channel, crisp +/-nx walls in R channel).
       - x = 17.5..235: Dead-flat (R = 128, G = 128) rigid cover board ending in a
                        razor-sharp 0.9px 45° chamfer at x = 235, y = 0, y = 340.
       - All 4 channels dilated 4px outward past the cover silhouette.
"""

import math
import os
import shutil
import struct
import subprocess
import sys
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

# ---------------------------------------------------------------------------
# Constants & CLI parsing
# ---------------------------------------------------------------------------

FOLDER_W = 240.0
FOLDER_H = 340.0
FRONT_W = 235.0
R_LEFT = 2.5
R_RIGHT = 4.5
UNIT = 0.01  # 1 local CSS px = 0.01 Blender units = 1 mm physical proportion

# PRT constants (shared contract with WGSL shader).
PRT_RING_ELEVATION_DEG = 16.0
PRT_RING_ELEVATION = math.radians(PRT_RING_ELEVATION_DEG)
PRT_AZIMUTHS_DEG = (0, 60, 120, 180, 240, 300)
PRT_SUN_ANGLE = math.radians(10.0)
PRT_MAX_IRRADIANCE = 1.35
PRT_CLAY_ALBEDO = 0.80


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []

    def get_opt(flag, default):
        if flag in argv:
            idx = argv.index(flag)
            if idx + 1 < len(argv):
                return argv[idx + 1]
        return default

    return {
        "tmp_dir": os.path.abspath(get_opt("--tmp-dir", ".bake-tmp")),
        "out_dir": os.path.abspath(get_opt("--out-dir", "src/assets/folders")),
        "preview": "--preview" in argv,
        "cpu": "--cpu" in argv,
    }


ARGS = parse_args()
TMP_DIR = ARGS["tmp_dir"]
OUT_DIR = ARGS["out_dir"]
PREVIEW = ARGS["preview"]
USE_CPU = ARGS["cpu"]
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"

os.makedirs(TMP_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Bit-exact PNG writer & WebP encoder (zero OCIO/gamma drift)
# ---------------------------------------------------------------------------


def write_png(path, arr_u8):
    """Write a HxWx3 (RGB) or HxWx4 (RGBA) uint8 array as a bit-exact PNG."""
    h, w, c = arr_u8.shape
    assert c in (3, 4), f"Expected 3 or 4 channels, got {c}"
    color_type = 2 if c == 3 else 6
    raw = b"".join(b"\x00" + arr_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, level=6))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png_bytes)


def encode_webp_lossless(png_path, webp_path):
    # -exact preserves RGB values (edge-dilated normals/airGap) even where A == 0.
    subprocess.run(
        [CWEBP, "-lossless", "-exact", "-z", "9", "-quiet", png_path, "-o", webp_path],
        check=True,
    )


def encode_webp_prt_grayscale(png_path, webp_path, quality=88):
    subprocess.run(
        [CWEBP, "-q", str(quality), "-m", "6", "-noalpha", "-quiet", png_path, "-o", webp_path],
        check=True,
    )


def encode_webp_lightmap_rgb(png_path, webp_path, quality=92):
    subprocess.run(
        [
            CWEBP,
            "-q",
            str(quality),
            "-m",
            "6",
            "-sharp_yuv",
            "-noalpha",
            "-quiet",
            png_path,
            "-o",
            webp_path,
        ],
        check=True,
    )


def to_u8(arr):
    return np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8)


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * (c ** (1.0 / 2.4)) - 0.055)


def srgb8_to_linear(r, g, b):
    return srgb_to_linear(np.array([r, g, b], dtype=np.float64) / 255.0)


# ---------------------------------------------------------------------------
# Coordinate & math helpers
# ---------------------------------------------------------------------------


def local_to_blender(lx, ly, lz=0.0):
    return Vector((
        (lx - FOLDER_W * 0.5) * UNIT,
        -(ly - FOLDER_H * 0.5) * UNIT,
        lz * UNIT,
    ))


def desk_to_blender_dir(dx, dy, dz):
    return Vector((dx, -dy, dz)).normalized()


def smoothstep(e0, e1, x):
    """Smooth Hermite interpolation supporting both ascending (e0 < e1) and descending (e0 > e1) edges."""
    span = e1 - e0
    if abs(span) < 1e-8:
        return np.zeros_like(x, dtype=np.float32)
    t = np.clip((x - e0) / span, 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def dilate_channels(arr, mask, radius=3):
    """Dilate RGB/data values outward into masked-out pixels (nearest neighbor pull)."""
    out = arr.copy()
    valid = mask.copy()
    h, w = valid.shape
    for _ in range(radius):
        # 8-neighborhood pull for clean edge extension without darkening.
        p_valid = np.pad(valid, 1, mode="edge")
        p_out = np.pad(out, ((1, 1), (1, 1), (0, 0)), mode="edge")
        acc = np.zeros_like(out)
        cnt = np.zeros((h, w, 1), dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                nv = p_valid[1 + dy : 1 + dy + h, 1 + dx : 1 + dx + w][..., None]
                acc += p_out[1 + dy : 1 + dy + h, 1 + dx : 1 + dx + w] * nv
                cnt += nv
        fill = (~valid)[..., None] & (cnt > 0)
        out = np.where(fill, acc / np.maximum(cnt, 1.0), out)
        valid = valid | (cnt[..., 0] > 0)
    return out


# ---------------------------------------------------------------------------
# Exact V3 FOLDER_SHAPE_PATH contour (x=0..235, y=0..340, r_L=2.5, r_R=4.5) & SDF
# ---------------------------------------------------------------------------


def sample_arc(cx, cy, r, a0, a1, steps=20):
    """Sample circular arc in desk space (+x right, +y down), excluding endpoint."""
    angles = np.linspace(a0, a1, steps, endpoint=False)
    return np.stack([cx + r * np.cos(angles), cy + r * np.sin(angles)], axis=-1)


def sample_line(p0, p1, max_seg=2.0):
    p0 = np.asarray(p0, dtype=np.float64)
    p1 = np.asarray(p1, dtype=np.float64)
    dist = float(np.hypot(*(p1 - p0)))
    steps = max(1, int(math.ceil(dist / max_seg)))
    ts = np.linspace(0.0, 1.0, steps, endpoint=False)[:, None]
    return (1.0 - ts) * p0 + ts * p1


def build_folder_contour():
    """High-resolution closed 2D polygon in local CSS px matching V3 `src/lib/folder-shape.ts`.

    Physical stationery front cover:
      x = 0..235, y = 0..340, left folded-spine corners r = 2.5, right die-cut corners r = 4.5.
    Traversal order (in desk coords x right, y down):
      left edge down -> bottom-left arc -> bottom right -> bottom-right arc ->
      right edge up -> top-right arc -> top left -> top-left arc.
    In Blender space (bx=+x, by=-y), this traversal is strictly CCW viewed from +Z,
    and inward unit normal along tangent (tx, ty) in desk coords is (+ty, -tx).
    """
    pts = []

    # Left straight (x = 0, y = 2.5 -> 337.5)
    pts.append(sample_line((0.0, R_LEFT), (0.0, FOLDER_H - R_LEFT), max_seg=2.0))
    # Bottom-left folded-spine corner (r = 2.5): (0, 337.5) -> (2.5, 340)
    pts.append(sample_arc(R_LEFT, FOLDER_H - R_LEFT, R_LEFT, math.pi, math.pi * 0.5, 20))
    # Bottom straight: dense 0.22px across the 28px spine/hinge zone, 2.0px across cover
    pts.append(sample_line((R_LEFT, FOLDER_H), (28.0, FOLDER_H), max_seg=0.22))
    pts.append(sample_line((28.0, FOLDER_H), (FRONT_W - R_RIGHT, FOLDER_H), max_seg=2.0))
    # Bottom-right die-cut corner (r = 4.5): (230.5, 340) -> (235, 335.5)
    pts.append(sample_arc(FRONT_W - R_RIGHT, FOLDER_H - R_RIGHT, R_RIGHT, math.pi * 0.5, 0.0, 24))
    # Right straight (x = 235, y = 335.5 -> 4.5)
    pts.append(sample_line((FRONT_W, FOLDER_H - R_RIGHT), (FRONT_W, R_RIGHT), max_seg=2.0))
    # Top-right die-cut corner (r = 4.5): (235, 4.5) -> (230.5, 0)
    pts.append(sample_arc(FRONT_W - R_RIGHT, R_RIGHT, R_RIGHT, 0.0, -math.pi * 0.5, 24))
    # Top straight: 2.0px across cover, dense 0.22px across the 28px spine/hinge zone
    pts.append(sample_line((FRONT_W - R_RIGHT, 0.0), (28.0, 0.0), max_seg=2.0))
    pts.append(sample_line((28.0, 0.0), (R_LEFT, 0.0), max_seg=0.22))
    # Top-left folded-spine corner (r = 2.5): (2.5, 0) -> (0, 2.5)
    pts.append(sample_arc(R_LEFT, R_LEFT, R_LEFT, -math.pi * 0.5, -math.pi, 20))

    raw = np.vstack(pts).astype(np.float64)
    keep = [0]
    for i in range(1, len(raw)):
        if np.hypot(raw[i, 0] - raw[keep[-1], 0], raw[i, 1] - raw[keep[-1], 1]) > 1e-4:
            keep.append(i)
    poly = raw[keep]
    if np.hypot(poly[-1, 0] - poly[0, 0], poly[-1, 1] - poly[0, 1]) <= 1e-4:
        poly = poly[:-1]
    return poly


def compute_inward_normals(poly):
    """Compute exact inward unit normal vectors (local desk coords) for closed contour."""
    prev_e = poly - np.roll(poly, 1, axis=0)
    next_e = np.roll(poly, -1, axis=0) - poly
    prev_l = np.maximum(np.hypot(prev_e[:, 0], prev_e[:, 1]), 1e-12)
    next_l = np.maximum(np.hypot(next_e[:, 0], next_e[:, 1]), 1e-12)

    # Inward normal for desk traversal is (+ty, -tx).
    n_prev = np.stack([prev_e[:, 1] / prev_l, -prev_e[:, 0] / prev_l], axis=-1)
    n_next = np.stack([next_e[:, 1] / next_l, -next_e[:, 0] / next_l], axis=-1)

    bis = n_prev + n_next
    bis_l = np.maximum(np.hypot(bis[:, 0], bis[:, 1]), 1e-12)
    bis_u = bis / bis_l[:, None]
    cos_half = np.clip(np.sum(bis_u * n_prev, axis=1), 0.92, 1.0)
    return bis_u / cos_half[:, None]


def front_cover_sdf(xs, ys):
    """Exact analytical SDF (< 0 inside, > 0 outside) for V3 FOLDER_SHAPE_PATH."""
    X = np.asarray(xs, dtype=np.float64)
    Y = np.asarray(ys, dtype=np.float64)
    cx = FRONT_W * 0.5
    cy = FOLDER_H * 0.5
    hx = FRONT_W * 0.5
    hy = FOLDER_H * 0.5
    r = np.where(X < cx, R_LEFT, R_RIGHT)
    qx = np.abs(X - cx) - (hx - r)
    qy = np.abs(Y - cy) - (hy - r)
    sdf = np.hypot(np.maximum(qx, 0.0), np.maximum(qy, 0.0)) + np.minimum(np.maximum(qx, qy), 0.0) - r
    return sdf.astype(np.float32)


# ---------------------------------------------------------------------------
# Blender scene / Cycles Metal helpers
# ---------------------------------------------------------------------------


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh, do_unlink=True)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img, do_unlink=True)
    for curve in list(bpy.data.curves):
        bpy.data.curves.remove(curve, do_unlink=True)
    for light in list(bpy.data.lights):
        bpy.data.lights.remove(light, do_unlink=True)
    for cam in list(bpy.data.cameras):
        bpy.data.cameras.remove(cam, do_unlink=True)


def configure_cycles(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    scene.cycles.device = "CPU"
    if not USE_CPU:
        for kind in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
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
    print(f"CYCLES DEVICE: {scene.cycles.device} ({prefs.compute_device_type})", flush=True)
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 8
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.use_adaptive_sampling = False
    scene.render.film_transparent = True
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.view_transform = "Raw"


def setup_ortho_camera(scene, crop_x, crop_y, crop_w, crop_h, density):
    cx = crop_x + crop_w * 0.5
    cy = crop_y + crop_h * 0.5
    loc = local_to_blender(cx, cy, 0.0) + Vector((0.0, 0.0, 10.0))
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.active_object
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.ortho_scale = crop_w * UNIT
    cam.data.clip_start = 0.1
    cam.data.clip_end = 50.0
    cam.rotation_euler = (0.0, 0.0, 0.0)
    scene.camera = cam
    scene.render.resolution_x = round(crop_w * density)
    scene.render.resolution_y = round(crop_h * density)
    return cam


def ensure_nodes(datablock):
    if datablock.node_tree is None:
        datablock.use_nodes = True
    return datablock.node_tree


def setup_sky_world(scene, strength=0.0):
    world = bpy.data.worlds.new("BakeWorld")
    tree = ensure_nodes(world)
    nodes = tree.nodes
    links = tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    bg.name = "SkyBg"
    bg.inputs["Strength"].default_value = strength
    tex = nodes.new("ShaderNodeTexCoord")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    gt = nodes.new("ShaderNodeMath")
    gt.operation = "GREATER_THAN"
    gt.inputs[1].default_value = 0.0
    links.new(tex.outputs["Generated"], sep.inputs[0])
    links.new(sep.outputs["Z"], gt.inputs[0])
    links.new(gt.outputs[0], bg.inputs["Color"])
    links.new(bg.outputs["Background"], out.inputs["Surface"])
    scene.world = world
    return bg


def render_exr(scene, name, samples, denoise=False):
    scene.cycles.samples = samples
    scene.cycles.use_denoising = denoise
    scene.cycles.use_adaptive_sampling = False
    if denoise:
        scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    path = os.path.join(TMP_DIR, f"{name}.exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "Non-Color"
    w, h = scene.render.resolution_x, scene.render.resolution_y
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1].copy()
    bpy.data.images.remove(img)
    return px


def make_desk_normal_material(name="DeskNormalMat", bevel_radius=0.0, bevel_samples=16):
    """Emits desk-space normal encoded as (nx*0.5+0.5, -ny_blender*0.5+0.5, nz*0.5+0.5)."""
    mat = bpy.data.materials.new(name)
    tree = ensure_nodes(mat)
    nodes = tree.nodes
    links = tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = 1.0

    sep = nodes.new("ShaderNodeSeparateXYZ")
    if bevel_radius > 0.0:
        bev = nodes.new("ShaderNodeBevel")
        bev.samples = bevel_samples
        bev.inputs["Radius"].default_value = bevel_radius
        links.new(bev.outputs["Normal"], sep.inputs[0])
    else:
        geom = nodes.new("ShaderNodeNewGeometry")
        links.new(geom.outputs["Normal"], sep.inputs[0])

    # Desk nx = +nbx -> R = nbx * 0.5 + 0.5
    mx = nodes.new("ShaderNodeMath")
    mx.operation = "MULTIPLY_ADD"
    mx.inputs[1].default_value = 0.5
    mx.inputs[2].default_value = 0.5
    links.new(sep.outputs["X"], mx.inputs[0])

    # Desk ny = -nby -> G = -nby * 0.5 + 0.5
    my = nodes.new("ShaderNodeMath")
    my.operation = "MULTIPLY_ADD"
    my.inputs[1].default_value = -0.5
    my.inputs[2].default_value = 0.5
    links.new(sep.outputs["Y"], my.inputs[0])

    # Desk nz = +nbz -> B = nbz * 0.5 + 0.5
    mz = nodes.new("ShaderNodeMath")
    mz.operation = "MULTIPLY_ADD"
    mz.inputs[1].default_value = 0.5
    mz.inputs[2].default_value = 0.5
    links.new(sep.outputs["Z"], mz.inputs[0])

    comb = nodes.new("ShaderNodeCombineColor")
    links.new(mx.outputs[0], comb.inputs["Red"])
    links.new(my.outputs[0], comb.inputs["Green"])
    links.new(mz.outputs[0], comb.inputs["Blue"])
    links.new(comb.outputs["Color"], emit.inputs["Color"])
    links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_ao_emission_material(name="AoEmitMat", distance=0.05, samples=16, only_local=False):
    """Emits pure Cycles ray-traced ambient occlusion in [0, 1]."""
    mat = bpy.data.materials.new(name)
    tree = ensure_nodes(mat)
    nodes = tree.nodes
    links = tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = samples
    ao.only_local = only_local
    ao.inputs["Distance"].default_value = distance
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = 1.0
    links.new(ao.outputs["AO"], emit.inputs["Color"])
    links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_emission_material(name, strength=1.0, color=(1.0, 1.0, 1.0, 1.0)):
    mat = bpy.data.materials.new(name)
    tree = ensure_nodes(mat)
    nodes = tree.nodes
    links = tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = color
    emit.inputs["Strength"].default_value = strength
    links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_principled_material(
    name,
    albedo=0.88,
    roughness=0.26,
    specular=0.50,
    sss=0.0,
    sss_scale=0.02,
    sss_method=None,
    sss_radius=(1.0, 1.0, 1.0),
    transmission=0.0,
    ior=1.49,
    coat=0.0,
    coat_roughness=0.15,
    volume_color=None,
    volume_density=0.0,
):
    mat = bpy.data.materials.new(name)
    tree = ensure_nodes(mat)
    bsdf = tree.nodes["Principled BSDF"]
    if isinstance(albedo, (tuple, list)):
        bsdf.inputs["Base Color"].default_value = (
            float(albedo[0]),
            float(albedo[1]),
            float(albedo[2]),
            1.0,
        )
    else:
        bsdf.inputs["Base Color"].default_value = (albedo, albedo, albedo, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Specular IOR Level"].default_value = specular
    bsdf.inputs["Subsurface Weight"].default_value = sss
    bsdf.inputs["Subsurface Scale"].default_value = sss_scale
    if sss_method is not None and hasattr(bsdf, "subsurface_method"):
        bsdf.subsurface_method = sss_method
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = tuple(float(v) for v in sss_radius)
    bsdf.inputs["Transmission Weight"].default_value = transmission
    bsdf.inputs["IOR"].default_value = ior
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if volume_color is not None and volume_density > 0.0:
        out = tree.nodes["Material Output"]
        vol = tree.nodes.new("ShaderNodeVolumeAbsorption")
        vol.inputs["Color"].default_value = (
            float(volume_color[0]),
            float(volume_color[1]),
            float(volume_color[2]),
            1.0,
        )
        vol.inputs["Density"].default_value = float(volume_density)
        tree.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    return mat


def add_desk_bounce_plane(name="DeskBounce", z_local=0.0):
    bpy.ops.mesh.primitive_plane_add(size=24.0, location=(0.0, 0.0, z_local * UNIT))
    desk = bpy.context.active_object
    desk.name = name
    desk.visible_camera = False
    mat = make_principled_material("DeskBounceMat", albedo=0.68, roughness=1.0, specular=0.0)
    desk.data.materials.append(mat)
    return desk


# ---------------------------------------------------------------------------
# Mesh & BMesh utility helpers
# ---------------------------------------------------------------------------


def point_in_poly_2d(px, py, poly_pts):
    """Exact ray-casting 2D point-in-polygon test on a list of 2D Vectors."""
    inside = False
    n = len(poly_pts)
    j = n - 1
    for i in range(n):
        xi, yi = poly_pts[i].x, poly_pts[i].y
        xj, yj = poly_pts[j].x, poly_pts[j].y
        if (yi > py) != (yj > py):
            x_int = xi + (py - yi) * (xj - xi) / (yj - yi)
            if px < x_int:
                inside = not inside
        j = i
    return inside


def cdt_triangulate_polygon(outer_2d, hole_2d=None, sign_z=+1.0):
    """Constrained Delaunay triangulation of a 2D polygon with optional hole.

    Eliminates collinear zero-area ear-clipping slivers along straight edges.
    Returns list of (i0, i1, i2) indices into `outer_2d + (hole_2d or [])`,
    oriented consistently with `sign_z`.
    """
    n_o = len(outer_2d)
    verts = list(outer_2d)
    edges = [(i, (i + 1) % n_o) for i in range(n_o)]
    if hole_2d is not None:
        n_h = len(hole_2d)
        verts.extend(hole_2d)
        edges.extend([(n_o + i, n_o + (i + 1) % n_h) for i in range(n_h)])

    r_verts, _r_edges, r_faces, orig_v, _orig_e, _orig_f = delaunay_2d_cdt(
        verts, edges, [], 0, 1e-7
    )
    assert len(r_verts) == len(verts), (
        f"CDT changed vertex count: expected {len(verts)}, got {len(r_verts)}"
    )
    vmap = [orig_v[i][0] for i in range(len(r_verts))]

    out = []
    for f in r_faces:
        assert len(f) == 3
        a, b, c = vmap[f[0]], vmap[f[1]], vmap[f[2]]
        pa, pb, pc = verts[a], verts[b], verts[c]
        cx = (pa.x + pb.x + pc.x) / 3.0
        cy = (pa.y + pb.y + pc.y) / 3.0
        if not point_in_poly_2d(cx, cy, outer_2d):
            continue
        if hole_2d is not None and point_in_poly_2d(cx, cy, hole_2d):
            continue
        cross = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x)
        if abs(cross) < 1e-12:
            continue
        if cross * sign_z < 0.0:
            out.append((a, c, b))
        else:
            out.append((a, b, c))
    return out


def extract_quad_boundary_loop(quad_keep):
    """Extract the single closed CCW boundary vertex loop `(r, c)` of a connected quad mask."""
    qk = quad_keep.copy()
    qh, qw = qk.shape

    # Eliminate any pinch vertex (degree > 1) by pruning diagonal corner touches.
    for _ in range(8):
        edges = {}
        for r in range(qh):
            for c in range(qw):
                if not qk[r, c]:
                    continue
                v00, v10, v11, v01 = (r, c), (r + 1, c), (r + 1, c + 1), (r, c + 1)
                for u, v in ((v00, v10), (v10, v11), (v11, v01), (v01, v00)):
                    if (v, u) in edges:
                        del edges[(v, u)]
                    else:
                        edges[(u, v)] = (r, c)
        out_deg = {}
        for u, v in edges:
            out_deg.setdefault(u, []).append((v, edges[(u, v)]))
        pinches = [u for u, lst in out_deg.items() if len(lst) > 1]
        if not pinches:
            break
        for u in pinches:
            for _v, (qr, qc) in out_deg[u]:
                qk[qr, qc] = False

    # Recompute exact directed boundary edges (CCW in Blender +bx, -by space).
    edges = set()
    for r in range(qh):
        for c in range(qw):
            if not qk[r, c]:
                continue
            v00, v10, v11, v01 = (r, c), (r + 1, c), (r + 1, c + 1), (r, c + 1)
            for u, v in ((v00, v10), (v10, v11), (v11, v01), (v01, v00)):
                if (v, u) in edges:
                    edges.remove((v, u))
                else:
                    edges.add((u, v))

    nxt = {}
    for u, v in edges:
        assert u not in nxt, f"Non-manifold boundary at vertex {u}"
        nxt[u] = v

    start = min(nxt.keys())
    loop = [start]
    cur = nxt[start]
    while cur != start:
        loop.append(cur)
        cur = nxt[cur]
    assert len(loop) == len(edges), (
        f"Expected single boundary loop ({len(edges)} edges), got {len(loop)}"
    )
    return qk, loop


def finalize_hard_surface_object(name, bm, sharp_angle_rad=None, extra_sharp_edges=None):
    """Convert BMesh to Blender object with smooth shading + sharp-edge EdgeSplit."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    if sharp_angle_rad is not None:
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > sharp_angle_rad:
                e.smooth = False
    if extra_sharp_edges:
        for e in extra_sharp_edges:
            if e.is_valid:
                e.smooth = False

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
    mod.use_edge_angle = False
    mod.use_edge_sharp = True
    return obj


# ---------------------------------------------------------------------------
# Frosted Polypropylene Sleeve: V4 Multi-Channel Spine (`3.4/11.2/19.2/21.6`)
# ---------------------------------------------------------------------------

FROST_SHELL_T = 0.45       # 0.45 mm real polypropylene sheet thickness
FROST_Z_SPINE = 0.96       # double-ply welded spine base height
FROST_CUT_BEVEL_W = 0.90   # crisp 0.90 local-px die-cut outer bevel (top, bottom, x=235)
FROST_FOLD_BEVEL_W = 2.15  # crisp 2.15 local-px folded outer left bevel ring (pinch-free at r=2.5)

# Exact V4 spine & hinge stations matching photographed polypropylene sleeve (local CSS px):
FROST_FOLD_X1 = 3.4        # end of outer left spine fold (x = 0.0..3.4)
FROST_PRIMARY_X0 = 3.4     # start of primary welded spine band (x = 3.4..11.2)
FROST_PRIMARY_X1 = 11.2    # end of primary welded spine band (7.8px crowned double-ply spine)
FROST_WELD_STEP_XC = 11.45 # crisp ultrasonic weld drop into recessed spine pleat channel
FROST_PLEAT_X0 = 11.2      # start of recessed spine pleat channel (x = 11.2..19.2)
FROST_PLEAT_X1 = 19.2      # end of recessed spine pleat channel (8.0px hollow)
FROST_RIDGE_X0 = 19.2      # start of second ultrasonic weld ridge (x = 19.2..21.6)
FROST_RIDGE_XC = 20.4      # peak crest of second ultrasonic weld ridge
FROST_RIDGE_X1 = 21.6      # end of second ultrasonic weld ridge
FROST_HINGE_XC = 22.8      # center of hinge crease drop-off (x = 21.6..24.4)
FROST_HINGE_HW = 0.95
FROST_WINDOW_X0 = 24.4     # start of main cover window (x = 24.4..235.0)


def eval_frost_interior_z(x, y):
    """
    Physical height z_top (in mm / local CSS px) of the V4 0.45 mm polypropylene
    front cover sheet (x = 0..235, y = 0..340):
      - x = 0.0..3.4:   Outer left spine fold (rolled bevel + shoulder transition at 3.4)
      - x = 3.4..11.2:  Primary welded spine band (0.24mm convex crown across double-ply weld)
      - x = 11.2..19.2: Recessed spine pleat channel (crisp step drop at 11.2, concave hollow)
      - x = 19.2..21.6: Second ultrasonic weld ridge (crisp +0.36mm ridge peaking at x = 20.4)
      - x = 21.6..24.4: Hinge crease drop-off (pressed score crease at x = 22.8)
      - x = 24.4..235:  Ultra-taut architectural window (max |n.xy| < 0.025 everywhere inside)
    """
    x_arr = np.asarray(x, dtype=np.float64)
    y_arr = np.asarray(y, dtype=np.float64)
    seam_fade = smoothstep(1.6, 4.8, y_arr) * smoothstep(FOLDER_H - 1.6, FOLDER_H - 4.8, y_arr)

    # 1. Outer left spine fold shoulder (x = 2.15..3.4): crowns softly toward outer fold lip.
    fold_shoulder = 0.10 * smoothstep(3.6, 2.2, x_arr)

    # 2. Primary welded spine band (x = 3.4..11.2): 0.24mm convex rib crown.
    u_pri = np.clip((x_arr - FROST_PRIMARY_X0) / (FROST_PRIMARY_X1 - FROST_PRIMARY_X0), 0.0, 1.0)
    pri_mask = (x_arr >= FROST_PRIMARY_X0) & (x_arr <= FROST_PRIMARY_X1)
    primary_crown = np.where(pri_mask, 0.24 * (np.sin(math.pi * u_pri) ** 1.15), 0.0)

    # 3. Recessed spine pleat channel (x = 11.2..19.2): crisp ultrasonic step drop at x = 11.2
    #    down into a cool recessed hollow, rising cleanly into the second weld ridge at 19.2.
    pleat_drop = -0.28 * smoothstep(10.85, 11.95, x_arr) * smoothstep(23.8, 22.4, x_arr)
    u_pl = np.clip((x_arr - FROST_PLEAT_X0) / (FROST_PLEAT_X1 - FROST_PLEAT_X0), 0.0, 1.0)
    pl_mask = (x_arr >= FROST_PLEAT_X0) & (x_arr <= FROST_PLEAT_X1)
    pleat_cradle = np.where(pl_mask, -0.09 * (np.sin(math.pi * u_pl) ** 1.20), 0.0)

    # 4. Crisp ultrasonic weld groove micro-trough right at the 11.2 -> 12.1 step foot.
    adx_w = np.abs(x_arr - 11.85)
    t_w = np.clip(adx_w / 0.65, 0.0, 1.0)
    weld_trough = -0.14 * (1.0 - smoothstep(0.15, 1.0, t_w)) * seam_fade

    # 5. Second ultrasonic weld ridge (x = 19.2..21.6, peak at x = 20.4):
    #    Proud convex ultrasonic weld ridge with crisp -nx (19.2..20.4) and +nx (20.4..21.6) walls.
    u_r = np.clip((x_arr - FROST_RIDGE_X0) / (FROST_RIDGE_X1 - FROST_RIDGE_X0), 0.0, 1.0)
    r_mask = (x_arr >= FROST_RIDGE_X0) & (x_arr <= FROST_RIDGE_X1)
    second_ridge = np.where(r_mask, 0.36 * (np.sin(math.pi * u_r) ** 1.25), 0.0) * seam_fade

    # 6. Hinge crease drop-off (x = 21.6..24.4, score center x = 22.8).
    adx_h = np.abs(x_arr - FROST_HINGE_XC)
    t_h = np.clip(adx_h / FROST_HINGE_HW, 0.0, 1.0)
    hinge_ch = -0.24 * (1.0 - smoothstep(0.16, 1.0, t_h)) * seam_fade

    # 7. Main cover window (x = 24.4..235.0): ultra-taut architectural bow (max |n.xy| < 0.020).
    ux = np.clip((x_arr - FROST_WINDOW_X0) / (FRONT_W - FROST_WINDOW_X0), 0.0, 1.0)
    uy = np.clip(y_arr / FOLDER_H, 0.0, 1.0)
    taut_bow = 1.20 * (np.sin(math.pi * ux) ** 1.25) * (np.sin(math.pi * uy) ** 1.15)
    nuance = (
        0.042
        * np.sin((x_arr - 130.0) / 86.0 + 0.30)
        * np.cos((y_arr - 170.0) / 112.0 - 0.20)
        * np.sin(math.pi * ux)
        * np.sin(math.pi * uy)
    )
    window_base = -0.06 * smoothstep(23.2, 24.8, x_arr)

    return (
        FROST_Z_SPINE
        + fold_shoulder
        + primary_crown
        + pleat_drop
        + pleat_cradle
        + weld_trough
        + second_ridge
        + hinge_ch
        + window_base
        + taut_bow
        + nuance
    ).astype(np.float64)


def eval_frost_data_channels(X, Y, sdf):
    """
    Evaluate pixel-center data channels for V4 `folder-frost-maps.webp` matching
    exact `3.4 / 11.2 / 19.2 / 21.6` spine geometry:
      - B (`airGap` in [0, 1]):
          * x = 0.0..11.2:  0.02 clamped tight in outer fold & primary welded spine
          * x = 11.2..19.2: 0.06 in recessed spine pleat channel
          * x = 19.2..21.6: 0.03 clamped tight at second ultrasonic weld ridge (x = 20.4)
          * x = 21.6..235:  rises smoothly from 0.04 at x=22.8 hinge crease to 0.95 across
                            center A4 sheets (x=60..210, y=30..310), tapering to 0.30 at x=235
      - A (`thickness` in [0, 1]):
          * 0.00 outside FOLDER_SHAPE_PATH (x > 235)
          * 1.00 outer left spine fold (x = 0.0..3.4)
          * 0.88 primary welded spine band (x = 3.4..11.2)
          * 0.94 first ultrasonic weld transition (x = 11.2)
          * 0.64 recessed spine pleat channel (x = 11.2..19.2)
          * 0.92 second ultrasonic weld ridge peak (x = 19.2..21.6, centered x = 20.4)
          * 0.76 hinge crease drop-off (x = 21.6..24.4)
          * 0.34 main cover window (x = 24.4..235), rising to 0.95 in 1.4px cut rim
    """
    d = np.maximum(-sdf, 0.0)

    # --- B channel: airGap ---
    pleat_gap = 0.02 + 0.04 * smoothstep(10.8, 12.0, X) * smoothstep(19.6, 18.6, X)
    ridge_clamp = 0.03 * smoothstep(19.0, 20.0, X) * smoothstep(21.8, 20.8, X)
    hinge_floor = 0.04 * smoothstep(21.4, 22.8, X) * smoothstep(24.8, 23.6, X)
    spine_gap = np.maximum.reduce([pleat_gap, ridge_clamp, hinge_floor])

    ux_w = np.clip((X - FROST_WINDOW_X0) / (FRONT_W - FROST_WINDOW_X0), 0.0, 1.0)
    uy_w = np.clip(Y / FOLDER_H, 0.0, 1.0)
    x_rise = smoothstep(23.6, 70.0, X)
    x_right_taper = 0.30 + 0.70 * smoothstep(FRONT_W, 182.0, X)
    y_plateau = 0.34 + 0.66 * (smoothstep(0.0, 52.0, Y) * smoothstep(FOLDER_H, FOLDER_H - 52.0, Y))
    dome = 0.84 + 0.16 * (np.sin(math.pi * ux_w) ** 0.75) * (np.sin(math.pi * uy_w) ** 0.75)
    window_gap = 0.04 + 0.91 * x_rise * x_right_taper * y_plateau * dome
    h_mix = smoothstep(23.0, 24.8, X)
    air_gap = np.clip(spine_gap * (1.0 - h_mix) + window_gap * h_mix, 0.02, 0.96)

    # --- A channel: optical thickness ---
    window_t = 0.34
    rim_t = window_t + (0.95 - window_t) * smoothstep(1.45, 0.0, d)

    # Multi-channel spine base: 0.88 primary (3.4..11.2) -> 0.64 recessed pleat (11.2..19.2)
    # -> 0.34 main cover window (x > 24.4).
    t_pri_to_pl = 0.88 - (0.88 - 0.64) * smoothstep(11.0, 12.2, X)
    t_spine_base = t_pri_to_pl - (t_pri_to_pl - window_t) * smoothstep(22.4, 24.8, X)

    seam_fade = smoothstep(1.5, 4.5, Y) * smoothstep(FOLDER_H - 1.5, FOLDER_H - 4.5, Y)
    t_fold = 1.00 * smoothstep(3.4, 0.6, X)
    t_weld1 = 0.94 * smoothstep(1.0, 0.2, np.abs(X - 11.4)) * seam_fade
    t_ridge2 = 0.92 * smoothstep(1.25, 0.25, np.abs(X - FROST_RIDGE_XC)) * seam_fade
    t_hinge = 0.76 * smoothstep(1.1, 0.25, np.abs(X - FROST_HINGE_XC)) * seam_fade

    spine_t = np.maximum.reduce([t_spine_base, t_fold, t_weld1, t_ridge2, t_hinge])
    thickness_inside = np.clip(np.maximum(rim_t, spine_t), window_t, 1.0)
    coverage = smoothstep(0.25, -0.25, sdf)
    thickness = thickness_inside * coverage

    return air_gap.astype(np.float32), thickness.astype(np.float32)


def build_frost_shell_mesh(name, contour, inward):
    """
    Build a watertight 3D 0.45 mm thin-shell polypropylene cover solid in BMesh:
      - Exact V3 FOLDER_SHAPE_PATH outer silhouette (`x = 0..235, y = 0..340, r_L=2.5, r_R=4.5`)
      - Crisp 2.15px folded outer left spine edge (narrowing cleanly around r = 2.5 corners)
        and razor 0.90px die-cut outer bevel on top, bottom, and right edge (r = 4.5 corners)
      - High-resolution structured interior grid across the 28px multi-channel spine & hinge
        (0.10px step across ultrasonic heat-seal groove & hinge score) + taut main window
      - Watertight 0.45 mm bottom inner surface + vertical cut wall for Cycles refraction
    """
    n_c = len(contour)

    # Per-vertex bevel width: 2.15px on straight left folded spine (x=0), narrowing to 1.34px
    # around the r=2.5 left corners (inner arc radius 1.16px -> zero pinch), 0.90px on cut edges.
    straight_y = smoothstep(2.5, 6.5, contour[:, 1]) * smoothstep(FOLDER_H - 2.5, FOLDER_H - 6.5, contour[:, 1])
    left_edge = smoothstep(2.4, 0.15, contour[:, 0])
    left_blend = left_edge * (0.35 + 0.65 * straight_y)
    bevel_w = FROST_CUT_BEVEL_W + (FROST_FOLD_BEVEL_W - FROST_CUT_BEVEL_W) * left_blend
    bevel_drop = 0.36 + (0.50 - 0.36) * left_blend

    # 4 contour-aligned bevel rings (t = 0.0, 0.25, 0.58, 1.0).
    ring_ts = (0.0, 0.25, 0.58, 1.0)
    ring_drop_fracs = (1.0, 0.44, 0.12, 0.0)
    rings_xy = [contour + (bevel_w * t)[:, None] * inward for t in ring_ts]
    c_bevel = rings_xy[-1]
    z_at_bevel = eval_frost_interior_z(c_bevel[:, 0], c_bevel[:, 1])

    # Non-uniform structured interior grid: dense across V4 spine (`3.4/11.2/19.2/21.6`) & hinge.
    xs = np.unique(
        np.concatenate([
            np.linspace(2.5, 4.4, 14),             # ~0.15px step across x=3.4 outer fold transition
            np.linspace(4.4, 10.2, 18),            # ~0.34px step across primary crowned spine band
            np.linspace(10.2, 13.0, 29),           # 0.10px step across x=11.2 ultrasonic weld drop
            np.linspace(13.0, 18.4, 18),           # ~0.32px step across recessed spine pleat channel
            np.linspace(18.4, 24.6, 63),           # 0.10px step across x=19.2..21.6 weld ridge & x=22.8 hinge
            np.linspace(24.6, 32.0, 10),
            np.linspace(32.0, FRONT_W - 1.6, 102), # ~2.0px step across taut main window
        ])
    )
    ys = np.unique(
        np.concatenate([
            np.linspace(1.7, 6.0, 10),           # fine top seam entry
            np.linspace(6.0, FOLDER_H - 6.0, 132),
            np.linspace(FOLDER_H - 6.0, FOLDER_H - 1.7, 10),
        ])
    )
    gX, gY = np.meshgrid(xs, ys)
    g_sdf = front_cover_sdf(gX, gY)
    # Keep quads strictly inside c_bevel with a clean collar all around.
    vert_in = (
        (gX >= 2.55)
        & (gX <= FRONT_W - 1.65)
        & (gY >= 1.65)
        & (gY <= FOLDER_H - 1.65)
        & (g_sdf <= -1.65)
    )
    quad_keep = vert_in[:-1, :-1] & vert_in[1:, :-1] & vert_in[1:, 1:] & vert_in[:-1, 1:]
    quad_keep, inner_loop_rc = extract_quad_boundary_loop(quad_keep)
    gZ = eval_frost_interior_z(gX, gY)

    # Collar triangles bridging C_bevel (CCW) to inner_loop (CW hole).
    outer_2d = [Vector(((p[0] - FOLDER_W * 0.5) * UNIT, -(p[1] - FOLDER_H * 0.5) * UNIT)) for p in c_bevel]
    inner_loop_cw = inner_loop_rc[::-1]
    hole_2d = [
        Vector(((gX[r, c] - FOLDER_W * 0.5) * UNIT, -(gY[r, c] - FOLDER_H * 0.5) * UNIT))
        for r, c in inner_loop_cw
    ]
    collar_tris = cdt_triangulate_polygon(outer_2d, hole_2d=hole_2d, sign_z=+1.0)

    bm = bmesh.new()

    def shell_bot_z(x_val, z_top_val):
        # Watertight 0.14..0.45mm thin shell everywhere, double-ply thicker along welded spine.
        return np.minimum(
            z_top_val - 0.14,
            np.maximum(0.45 * smoothstep(26.8, 13.0, x_val), z_top_val - FROST_SHELL_T),
        )

    # 1. Create top bevel ring vertices (rings 0..3).
    top_rings_v = []
    for r_idx, (rxy, df) in enumerate(zip(rings_xy, ring_drop_fracs)):
        rz = z_at_bevel - bevel_drop * df
        rv = [bm.verts.new(local_to_blender(rxy[i, 0], rxy[i, 1], rz[i])) for i in range(n_c)]
        top_rings_v.append(rv)

    # 2. Create interior kept grid vertices (top & bottom).
    qh, qw = quad_keep.shape
    used_grid = np.zeros_like(vert_in, dtype=bool)
    used_grid[:-1, :-1] |= quad_keep
    used_grid[1:, :-1] |= quad_keep
    used_grid[1:, 1:] |= quad_keep
    used_grid[:-1, 1:] |= quad_keep

    top_grid_v = {}
    bot_grid_v = {}
    for r in range(gX.shape[0]):
        for c in range(gX.shape[1]):
            if used_grid[r, c]:
                lx, ly, lz = float(gX[r, c]), float(gY[r, c]), float(gZ[r, c])
                lb = float(shell_bot_z(lx, lz))
                top_grid_v[(r, c)] = bm.verts.new(local_to_blender(lx, ly, lz))
                bot_grid_v[(r, c)] = bm.verts.new(local_to_blender(lx, ly, lb))

    # 3. Bottom perimeter ring vertices (matching C_outer and C_bevel at z_bot).
    z_bevel_bot = shell_bot_z(c_bevel[:, 0], z_at_bevel)
    bot_outer_v = [
        bm.verts.new(local_to_blender(contour[i, 0], contour[i, 1], z_bevel_bot[i]))
        for i in range(n_c)
    ]
    bot_bevel_v = [
        bm.verts.new(local_to_blender(c_bevel[i, 0], c_bevel[i, 1], z_bevel_bot[i]))
        for i in range(n_c)
    ]

    bm.verts.ensure_lookup_table()

    # 4. Top bevel strip quads (CCW -> +Z outward).
    sharp_edges = []
    for r_idx in range(len(top_rings_v) - 1):
        r0 = top_rings_v[r_idx]
        r1 = top_rings_v[r_idx + 1]
        for i in range(n_c):
            j = (i + 1) % n_c
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    # 5. Top collar triangles bridging C_bevel to inner_loop.
    top_collar_pool = top_rings_v[-1] + [top_grid_v[rc] for rc in inner_loop_cw]
    for a, b, c in collar_tris:
        bm.faces.new((top_collar_pool[a], top_collar_pool[b], top_collar_pool[c]))

    # 6. Top interior structured quads.
    for r in range(qh):
        for c in range(qw):
            if quad_keep[r, c]:
                bm.faces.new((
                    top_grid_v[(r, c)],
                    top_grid_v[(r + 1, c)],
                    top_grid_v[(r + 1, c + 1)],
                    top_grid_v[(r, c + 1)],
                ))

    # 7. Outer vertical cut rim wall connecting bot_outer_v -> top_rings_v[0] (outward).
    for i in range(n_c):
        j = (i + 1) % n_c
        bm.faces.new((bot_outer_v[i], bot_outer_v[j], top_rings_v[0][j], top_rings_v[0][i]))

    # 8. Bottom inner shell faces (reversed winding -> -Z outward).
    for i in range(n_c):
        j = (i + 1) % n_c
        bm.faces.new((bot_outer_v[j], bot_outer_v[i], bot_bevel_v[i], bot_bevel_v[j]))

    bot_collar_pool = bot_bevel_v + [bot_grid_v[rc] for rc in inner_loop_cw]
    for a, b, c in collar_tris:
        bm.faces.new((bot_collar_pool[a], bot_collar_pool[c], bot_collar_pool[b]))

    for r in range(qh):
        for c in range(qw):
            if quad_keep[r, c]:
                bm.faces.new((
                    bot_grid_v[(r, c)],
                    bot_grid_v[(r, c + 1)],
                    bot_grid_v[(r + 1, c + 1)],
                    bot_grid_v[(r + 1, c)],
                ))

    bm.edges.ensure_lookup_table()
    # Mark outer rim crease (ring 0) and inner bevel termination crease (ring 3 = C_bevel)
    # sharp so normal smoothing NEVER bleeds perimeter slope past d = 0.95..1.20 local px!
    ring0_set = set(top_rings_v[0])
    ring3_set = set(top_rings_v[-1])
    bot_out_set = set(bot_outer_v)
    for e in bm.edges:
        v0, v1 = e.verts
        if (v0 in ring0_set and v1 in ring0_set) or (v0 in ring3_set and v1 in ring3_set) or (
            v0 in bot_out_set and v1 in bot_out_set
        ):
            sharp_edges.append(e)

    return finalize_hard_surface_object(
        name, bm, sharp_angle_rad=math.radians(38.0), extra_sharp_edges=sharp_edges
    )


def build_flat_extruded_slab(name, contour, z_bottom, z_top):
    """Build a watertight flat-capped extruded 3D solid from a 2D closed CCW contour."""
    n = len(contour)
    pts_2d = [Vector(((p[0] - FOLDER_W * 0.5) * UNIT, -(p[1] - FOLDER_H * 0.5) * UNIT)) for p in contour]
    cap_tris = cdt_triangulate_polygon(pts_2d, hole_2d=None, sign_z=+1.0)

    bm = bmesh.new()
    v_bot = [bm.verts.new(local_to_blender(contour[i, 0], contour[i, 1], z_bottom)) for i in range(n)]
    v_top = [bm.verts.new(local_to_blender(contour[i, 0], contour[i, 1], z_top)) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v_bot[i], v_bot[j], v_top[j], v_top[i]))
    for a, b, c in cap_tris:
        bm.faces.new((v_top[a], v_top[b], v_top[c]))
        bm.faces.new((v_bot[a], v_bot[c], v_bot[b]))
    return finalize_hard_surface_object(name, bm, sharp_angle_rad=math.radians(30.0))


def build_rim_emitter_ribbon(name, contour, inward, offset_out=0.55, z_bottom=0.05, z_top=1.25):
    """Build a thin inward-facing vertical ribbon outside FOLDER_SHAPE_PATH for Cycles edge-piping."""
    n = len(contour)
    rib_xy = contour - offset_out * inward  # step outward past C_outer
    bm = bmesh.new()
    v_bot = [bm.verts.new(local_to_blender(rib_xy[i, 0], rib_xy[i, 1], z_bottom)) for i in range(n)]
    v_top = [bm.verts.new(local_to_blender(rib_xy[i, 0], rib_xy[i, 1], z_top)) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        # Inward-facing ribbon wall aimed directly into the 0.45mm cut rim & bevel.
        bm.faces.new((v_bot[j], v_bot[i], v_top[i], v_top[j]))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.visible_camera = False
    obj.visible_shadow = False
    return obj


def add_oriented_area_light(
    name,
    location,
    aim_dir,
    x_hint,
    size_x,
    size_y,
    energy,
    spread_deg=None,
    color=(1.0, 1.0, 1.0),
):
    """Add a rectangular AREA light whose -Z emission axis points along `aim_dir`."""
    bpy.ops.object.light_add(type="AREA", location=location)
    light = bpy.context.active_object
    light.name = name
    light.data.shape = "RECTANGLE"
    light.data.size = size_x
    light.data.size_y = size_y
    light.data.energy = energy
    light.data.color = tuple(float(c) for c in color)
    if spread_deg is not None and hasattr(light.data, "spread"):
        light.data.spread = math.radians(spread_deg)
    # Local +Z points opposite to emission direction.
    z_axis = (-aim_dir).normalized()
    xh = x_hint.normalized()
    x_axis = (xh - z_axis * xh.dot(z_axis)).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    rot_m = Matrix((
        (x_axis.x, y_axis.x, z_axis.x),
        (x_axis.y, y_axis.y, z_axis.y),
        (x_axis.z, y_axis.z, z_axis.z),
    ))
    light.rotation_euler = rot_m.to_euler()
    return light


# ---------------------------------------------------------------------------
# Bake 1 & 2: Frosted Thin-Shell Maps + Cycles 8-Tile PRT Strip
# ---------------------------------------------------------------------------


def bake_frosted_folder():
    print("\n=== Baking V4 Frosted Thin-Shell Folder (3.4/11.2/19.2/21.6 Spine Maps + PRT + RGB Lightmap) ===", flush=True)
    clear_scene()
    scene = bpy.context.scene
    configure_cycles(scene)
    sky_bg = setup_sky_world(scene, strength=0.0)

    contour = build_folder_contour()
    inward = compute_inward_normals(contour)

    # Build genuine 3D watertight 0.45mm polypropylene thin-shell cover (x = 0..235, y = 0..340).
    sleeve = build_frost_shell_mesh("FrostThinShell", contour, inward)

    # Exact pixel-center fields at 2x (480 x 680) across full 240 x 340 UV frame.
    pw, ph = int(FOLDER_W * 2), int(FOLDER_H * 2)
    px_x = (np.arange(pw) + 0.5) * (FOLDER_W / pw)
    px_y = (np.arange(ph) + 0.5) * (FOLDER_H / ph)
    pX, pY = np.meshgrid(px_x, px_y)
    p_sdf = front_cover_sdf(pX, pY)
    p_airgap, p_thickness = eval_frost_data_channels(pX, pY, p_sdf)

    # --- Pass A: Cycles-rendered 3D desk-space normals at 480 x 680 (Raw, zero denoise) ---
    setup_ortho_camera(scene, 0.0, 0.0, FOLDER_W, FOLDER_H, density=2)
    norm_mat = make_desk_normal_material(
        "FrostNormalMat", bevel_radius=0.10 * UNIT, bevel_samples=16
    )
    sleeve.data.materials.clear()
    sleeve.data.materials.append(norm_mat)

    norm_exr = render_exr(scene, "frost_normal", samples=32 if PREVIEW else 64, denoise=False)
    alpha = np.clip(norm_exr[..., 3], 0.0, 1.0)
    unpremul = norm_exr[..., :3] / np.maximum(alpha[..., None], 1e-4)

    # Dilate R, G, B 4px outward past x = 235 / y = 0..340 before writing A (0 outside).
    valid = alpha > 0.5
    rg_init = np.where(valid[..., None], np.clip(unpremul[..., :2], 0.0, 1.0), 0.5)
    rg_dilated = dilate_channels(rg_init, valid, radius=4)
    air_dilated = dilate_channels(p_airgap[..., None], p_sdf < 0.0, radius=4)[..., 0]

    frost_rgba = np.empty((ph, pw, 4), dtype=np.float32)
    frost_rgba[..., 0] = rg_dilated[..., 0]
    frost_rgba[..., 1] = rg_dilated[..., 1]
    frost_rgba[..., 2] = air_dilated
    frost_rgba[..., 3] = p_thickness

    frost_png = os.path.join(TMP_DIR, "folder-frost-maps.png")
    frost_webp = os.path.join(OUT_DIR, "folder-frost-maps.webp")
    write_png(frost_png, to_u8(frost_rgba))
    encode_webp_lossless(frost_png, frost_webp)

    inside_m = p_sdf < -1.0
    interior_m = (p_sdf < -2.0) & (pX > 26.5)
    int_nx = frost_rgba[interior_m, 0] * 2.0 - 1.0
    int_ny = frost_rgba[interior_m, 1] * 2.0 - 1.0
    int_slope = np.hypot(int_nx, int_ny)
    print(
        f"folder-frost-maps stats: R(nx)=[{frost_rgba[inside_m,0].min():.3f},{frost_rgba[inside_m,0].max():.3f}] "
        f"G(ny)=[{frost_rgba[inside_m,1].min():.3f},{frost_rgba[inside_m,1].max():.3f}] "
        f"B(airGap)=[{frost_rgba[inside_m,2].min():.3f},{frost_rgba[inside_m,2].max():.3f}] "
        f"A(thick)=[{frost_rgba[inside_m,3].min():.3f},{frost_rgba[inside_m,3].max():.3f}] "
        f"interior_max_|n.xy|={float(int_slope.max()):.4f}",
        flush=True,
    )
    # Normal polarity & exact V4 (`3.4 / 11.2 / 19.2 / 21.6`) spine feature verification:
    r_left = float(frost_rgba[340, 0, 0])         # x=0.25 (folded left spine edge -> -nx)
    r_right = float(frost_rgba[340, 469, 0])      # x=234.75 (right die-cut bevel -> +nx)
    g_top = float(frost_rgba[0, 240, 1])          # y=0.25 (top die-cut bevel -> -ny)
    g_bot = float(frost_rgba[679, 240, 1])        # y=339.75 (bottom die-cut bevel -> +ny)
    r_step = float(frost_rgba[340, 21:25, 0].max())   # x=10.75..12.25 (11.2 weld drop -> +nx)
    r_ridge_l = float(frost_rgba[340, 38:41, 0].min())  # x=19.25..20.25 (2nd ridge left wall -> -nx)
    r_ridge_r = float(frost_rgba[340, 41:44, 0].max())  # x=20.75..21.75 (2nd ridge right wall -> +nx)
    r_hinge_l = float(frost_rgba[340, 44:46, 0].max())  # x=22.25..22.75 (hinge left wall -> +nx)
    r_hinge_r = float(frost_rgba[340, 46:49, 0].min())  # x=23.25..24.25 (hinge right wall -> -nx)
    a_out = float(frost_rgba[340, 474, 3])        # x=237.25 (outside front cover -> 0.0)
    b_pri = float(frost_rgba[340, 14, 2])         # x=7.25 (primary spine airGap ~ 0.02)
    b_pleat = float(frost_rgba[340, 30, 2])       # x=15.25 (recessed pleat airGap ~ 0.06)
    b_ridge = float(frost_rgba[340, 40, 2])       # x=20.25 (2nd ridge airGap ~ 0.03)
    b_mid = float(frost_rgba[340, 270, 2])        # x=135.25 (center window airGap ~ 0.95)
    b_right = float(frost_rgba[340, 469, 2])      # x=234.75 (right edge airGap ~ 0.30)
    print(
        f"folder-frost-maps checks: left_R={r_left:.3f} (<0.42), right_R={r_right:.3f} (>0.58), "
        f"top_G={g_top:.3f} (<0.42), bot_G={g_bot:.3f} (>0.58), "
        f"step_11.2={r_step:.3f} (>0.58), ridge_20.4=[{r_ridge_l:.3f},{r_ridge_r:.3f}], "
        f"hinge_22.8=[{r_hinge_l:.3f},{r_hinge_r:.3f}], "
        f"airGap=[pri:{b_pri:.3f}, pleat:{b_pleat:.3f}, ridge:{b_ridge:.3f}, mid:{b_mid:.3f}, right:{b_right:.3f}], "
        f"out_A={a_out:.3f}",
        flush=True,
    )
    assert r_right > 0.58 and r_left < 0.42 and g_bot > 0.58 and g_top < 0.42, (
        "Outer bevel normal polarity check failed on frosted folder!"
    )
    assert r_step > 0.58 and r_ridge_l < 0.42 and r_ridge_r > 0.58, (
        "V4 spine (11.2 step / 19.2..21.6 ridge) normal polarity check failed!"
    )
    assert a_out < 0.01, f"Expected thickness A == 0 outside x = 235, got {a_out:.4f}"
    assert float(int_slope.max()) < 0.025, (
        f"Frosted folder interior too puffy! max |n.xy|={float(int_slope.max()):.4f} >= 0.025"
    )

    # --- Pass B: Cycles 1x8 PRT strip at 240 x 340 per tile (1920 x 340 total) ---
    # Physical 3D assembly beneath the 0.45mm front shell (zero intersection):
    # 1. Back 0.34mm polypropylene sheet (invisible to direct camera rays, visible to GI/refraction).
    back_sheet = build_flat_extruded_slab("FrostBackSheet", contour, z_bottom=0.0, z_top=0.34)
    back_sheet.visible_camera = False

    # 2. Inner matte A4 card stack tucked inside the cover (inset 2.0px, z = 0.35..0.42 mm).
    card_contour = contour + 2.0 * inward
    paper = build_flat_extruded_slab("InnerMatteCardBlock", card_contour, z_bottom=0.35, z_top=0.42)
    paper.visible_camera = False
    paper_mat = make_principled_material(
        "InnerCardMat", albedo=0.84, roughness=0.95, specular=0.03
    )
    paper.data.materials.append(paper_mat)

    # 3. Camera-invisible desk bounce plane at z = 0.
    add_desk_bounce_plane("DeskBounce", z_local=0.0)

    # 4. Physical frosted polypropylene material (`Roughness=0.26, Transmission=0.65, SSS=0.25, IOR=1.49`).
    frost_mat = make_principled_material(
        "FrostPolypropyleneMat",
        albedo=0.95,
        roughness=0.26,
        specular=0.60,
        sss=0.25,
        sss_scale=2.2 * UNIT,
        transmission=0.65,
        ior=1.49,
    )
    sleeve.data.materials.clear()
    sleeve.data.materials.append(frost_mat)
    back_sheet.data.materials.clear()
    back_sheet.data.materials.append(frost_mat)

    # Switch camera to 1x (240 x 340 per tile).
    bpy.data.objects.remove(scene.camera, do_unlink=True)
    setup_ortho_camera(scene, 0.0, 0.0, FOLDER_W, FOLDER_H, density=1)
    tw, th = int(FOLDER_W), int(FOLDER_H)
    prt_samples = 32 if PREVIEW else 128

    tiles = []

    # Tiles 0..5: 6 grazing directional sun lights at 16° elevation, 10° angular diameter.
    for i, az_deg in enumerate(PRT_AZIMUTHS_DEG):
        sky_bg.inputs["Strength"].default_value = 0.0
        az = math.radians(az_deg)
        l_dir = desk_to_blender_dir(
            math.cos(PRT_RING_ELEVATION) * math.cos(az),
            math.cos(PRT_RING_ELEVATION) * math.sin(az),
            math.sin(PRT_RING_ELEVATION),
        )
        bpy.ops.object.light_add(type="SUN", location=(0.0, 0.0, 5.0))
        sun = bpy.context.active_object
        sun.rotation_euler = l_dir.to_track_quat("Z", "Y").to_euler()
        sun.data.energy = math.pi * 2.5
        sun.data.angle = PRT_SUN_ANGLE
        exr = render_exr(scene, f"frost_prt_ring{i}", samples=prt_samples, denoise=True)
        bpy.data.objects.remove(sun, do_unlink=True)
        tiles.append((f"ring{i}", exr))

    # Tile 6: Large 45° rectangular studio softbox reflection & transmission band across cover.
    sky_bg.inputs["Strength"].default_value = 0.0
    sb_dir = desk_to_blender_dir(-0.50, -0.50, 0.7071)  # 45° elevation from upper-left/front
    sb_loc = local_to_blender(108.0, 148.0, 0.0) + sb_dir * 3.8
    sb1 = add_oriented_area_light(
        "StudioSoftbox45",
        location=sb_loc,
        aim_dir=-sb_dir,
        x_hint=Vector((1.0, 1.0, 0.0)),  # sweeps diagonally at 45° across the cover
        size_x=5.6,
        size_y=1.15,
        energy=92.0,
        spread_deg=56.0,
    )
    bpy.ops.object.light_add(type="AREA", location=(0.0, 0.0, 6.8))
    sb2 = bpy.context.active_object
    sb2.data.shape = "DISK"
    sb2.data.size = 5.4
    sb2.data.energy = 26.0
    sb2.rotation_euler = (0.0, 0.0, 0.0)

    exr6 = render_exr(scene, "frost_prt_softbox", samples=prt_samples, denoise=True)
    bpy.data.objects.remove(sb1, do_unlink=True)
    bpy.data.objects.remove(sb2, do_unlink=True)
    tiles.append(("softbox", exr6))

    # Tile 7: Photographic Studio Edge-Piped Lightmap (frostfolder-inspired darkroom look):
    #   - Deep velvety core at center (x=135, y=170): encoded ~ 0.25..0.35 (linear ~ 0.08..0.15)
    #   - Wide-reach (35-60px exponential) + short-core (4px) subsurface light-piping from the
    #     28px left spine bands (x=0..14 primary band + x=24.5..26.2 hinge ridge) and from the
    #     bottom & right cut edges (reaching encoded 0.85..0.98 along spine ribs & bottom-right rim!)
    #   - Subtle buttery 45° studio softbox tonal breath across the interior window.
    #
    # 7a: Low-key Cycles multi-bounce AO over a dark studio pocket backing so center sits at ~0.08.
    dark_paper_mat = make_principled_material(
        "DarkPocketMat", albedo=0.14, roughness=0.96, specular=0.01
    )
    paper.data.materials.clear()
    paper.data.materials.append(dark_paper_mat)
    back_dark_mat = make_principled_material(
        "DarkBackSheetMat", albedo=0.18, roughness=0.50, specular=0.10
    )
    back_sheet.data.materials.clear()
    back_sheet.data.materials.append(back_dark_mat)

    sky_bg.inputs["Strength"].default_value = 0.24
    exr7_ao = render_exr(scene, "frost_prt_ao", samples=prt_samples, denoise=True)
    sky_bg.inputs["Strength"].default_value = 0.0

    # 7b: Genuine Cycles wide-reach (35-60px) subsurface edge & spine light-piping pass!
    #     Uses Burley surface diffusion (46mm mean free path) + grazing linear studio strip
    #     lights just outside the left spine and bottom/right/top cut edges + vertical spine
    #     channel emitters for genuine multi-band tonal richness along the 28px spine.
    frost_wide_mat = make_principled_material(
        "FrostWidePipeMat",
        albedo=0.98,
        roughness=0.34,
        specular=0.45,
        sss=0.92,
        sss_scale=46.0 * UNIT,
        sss_method="BURLEY",
        transmission=0.22,
        ior=1.49,
    )
    sleeve.data.materials.clear()
    sleeve.data.materials.append(frost_wide_mat)

    wide_lights = []
    # Grazing left-spine strip light (strongest — floods the 0..14px primary spine & pipes 55px inward).
    wide_lights.append(
        add_oriented_area_light(
            "PipeWideLeft",
            location=local_to_blender(-5.0, 170.0, 6.5),
            aim_dir=desk_to_blender_dir(0.95, 0.0, -0.31),
            x_hint=Vector((0.0, 1.0, 0.0)),
            size_x=3.45,
            size_y=0.18,
            energy=14.0,
            spread_deg=66.0,
        )
    )
    # Grazing bottom-edge strip light (lush warm/icy pool rising 45px up from y = 340, strongest toward right).
    wide_lights.append(
        add_oriented_area_light(
            "PipeWideBottom",
            location=local_to_blender(132.0, FOLDER_H + 5.5, 6.0),
            aim_dir=desk_to_blender_dir(-0.14, -0.94, -0.31),
            x_hint=Vector((1.0, 0.0, 0.0)),
            size_x=2.50,
            size_y=0.18,
            energy=21.5,
            spread_deg=62.0,
        )
    )
    # Grazing right-edge strip light spanning full height (y = 0..340) so top-right corner has zero dark gap!
    wide_lights.append(
        add_oriented_area_light(
            "PipeWideRight",
            location=local_to_blender(FRONT_W + 5.5, 175.0, 6.0),
            aim_dir=desk_to_blender_dir(-0.94, -0.06, -0.32),
            x_hint=Vector((0.0, 1.0, 0.0)),
            size_x=3.55,
            size_y=0.18,
            energy=17.5,
            spread_deg=60.0,
        )
    )
    # Softer top-edge strip light spanning full cover width (x = 0..235) for clean corner continuity.
    wide_lights.append(
        add_oriented_area_light(
            "PipeWideTop",
            location=local_to_blender(118.0, -6.0, 6.5),
            aim_dir=desk_to_blender_dir(0.06, 0.94, -0.32),
            x_hint=Vector((1.0, 0.0, 0.0)),
            size_x=2.50,
            size_y=0.16,
            energy=7.5,
            spread_deg=58.0,
        )
    )
    # Internal vertical lightguide strip under the 3.4..11.2px primary welded spine band.
    bpy.ops.mesh.primitive_plane_add(
        size=1.0,
        location=local_to_blender(6.2, 170.0, 0.43),
    )
    pri_emit = bpy.context.active_object
    pri_emit.name = "PrimarySpineBandEmitter"
    pri_emit.scale = (7.8 * UNIT, 332.0 * UNIT, 1.0)
    pri_emit.visible_camera = False
    pri_emit.visible_shadow = False
    pri_emit.data.materials.append(make_emission_material("PriBandEmitMat", strength=2.2))
    wide_lights.append(pri_emit)

    # Internal ridge strip under x = 20.4 (second ultrasonic weld ridge) for rich spine piping.
    bpy.ops.mesh.primitive_plane_add(
        size=1.0,
        location=local_to_blender(FROST_RIDGE_XC, 170.0, 0.43),
    )
    hinge_emit = bpy.context.active_object
    hinge_emit.name = "SecondRidgeEmitter"
    hinge_emit.scale = (1.8 * UNIT, 326.0 * UNIT, 1.0)
    hinge_emit.visible_camera = False
    hinge_emit.visible_shadow = False
    hinge_emit.data.materials.append(make_emission_material("HingeEmitMat", strength=1.7))
    wide_lights.append(hinge_emit)

    exr7_wide = render_exr(scene, "frost_prt_pipe_wide", samples=prt_samples, denoise=True)
    for obj in wide_lights:
        bpy.data.objects.remove(obj, do_unlink=True)

    # 7c: Crisp short-reach (4px) optical rim & spine-seam core piping pass!
    frost_core_mat = make_principled_material(
        "FrostCorePipeMat",
        albedo=0.98,
        roughness=0.22,
        specular=0.55,
        sss=0.65,
        sss_scale=4.0 * UNIT,
        sss_method="BURLEY",
        transmission=0.50,
        ior=1.49,
    )
    sleeve.data.materials.clear()
    sleeve.data.materials.append(frost_core_mat)

    rim_emitter = build_rim_emitter_ribbon(
        "EdgePipeRimEmitter", contour, inward, offset_out=0.20, z_bottom=0.05, z_top=1.45
    )
    rim_emitter.data.materials.append(make_emission_material("RimEmitMat", strength=9.2))

    core_strips = [rim_emitter]
    for idx_w, (x_c, w_px, e_str) in enumerate((
        (6.4, 7.2, 3.2),                # primary welded spine band core glow
        (FROST_WELD_STEP_XC, 1.0, 4.4), # primary ultrasonic weld step line
        (FROST_RIDGE_XC, 1.6, 4.8),     # second ultrasonic weld ridge peak at x = 20.4
    )):
        bpy.ops.mesh.primitive_plane_add(
            size=1.0,
            location=local_to_blender(x_c, 170.0, 0.43),
        )
        we = bpy.context.active_object
        we.name = f"SpineCoreEmitter_{idx_w}"
        we.scale = (w_px * UNIT, 330.0 * UNIT, 1.0)
        we.visible_camera = False
        we.visible_shadow = False
        we.data.materials.append(make_emission_material(f"SpineCoreMat_{idx_w}", strength=e_str))
        core_strips.append(we)

    exr7_core = render_exr(scene, "frost_prt_pipe_core", samples=prt_samples, denoise=True)
    for obj in core_strips:
        bpy.data.objects.remove(obj, do_unlink=True)

    # Combine pure Cycles passes into the photographic Tile 7 studio lightmap:
    # low-key Cycles AO + wide-reach (35-60px) subsurface edge/spine piping + crisp 4px rim core
    # + gentle buttery 45° softbox breath.
    a7 = np.clip(exr7_ao[..., 3], 0.0, 1.0)
    ao_luma = np.where(a7 > 0.01, exr7_ao[..., :3].mean(axis=-1) / np.maximum(a7, 1e-4), 0.0)
    wide_luma = np.where(a7 > 0.01, exr7_wide[..., :3].mean(axis=-1) / np.maximum(a7, 1e-4), 0.0)
    core_luma = np.where(a7 > 0.01, exr7_core[..., :3].mean(axis=-1) / np.maximum(a7, 1e-4), 0.0)
    sb_luma = np.where(a7 > 0.01, exr6[..., :3].mean(axis=-1) / np.maximum(a7, 1e-4), 0.0)

    # Report raw pass diagnostics before combination for transparent tuning.
    c_y, c_x = 170, 135
    print(
        f"  Tile 7 pass probes at center(135,170): ao={ao_luma[c_y,c_x]:.3f}, "
        f"wide={wide_luma[c_y,c_x]:.3f}, core={core_luma[c_y,c_x]:.3f}, sb={sb_luma[c_y,c_x]:.3f}",
        flush=True,
    )
    print(
        f"  Tile 7 pass probes at spine(2..14,170) max: ao={ao_luma[c_y,2:15].max():.3f}, "
        f"wide={wide_luma[c_y,2:15].max():.3f}, core={core_luma[c_y,2:15].max():.3f}",
        flush=True,
    )
    print(
        f"  Tile 7 pass probes at bot-right(180..234,336..339) max: ao={ao_luma[336:340,180:235].max():.3f}, "
        f"wide={wide_luma[336:340,180:235].max():.3f}, core={core_luma[336:340,180:235].max():.3f}",
        flush=True,
    )

    # Combine with gentle filmic shoulder above 1.0 so bright edge-piped rims sit richly in
    # 0.85..0.98 without hard flat clipping, while the dark velvety center stays in 0.25..0.35!
    tile7_raw = ao_luma * 0.52 + wide_luma * 0.30 + core_luma * 0.32 + sb_luma * 0.042
    # Soft highlight roll-off strictly above 0.85 linear (preserves exact linear values in core/midtones).
    tile7_luma = np.where(
        tile7_raw > 0.85,
        0.85 + 0.48 * np.tanh((tile7_raw - 0.85) / 0.72),
        tile7_raw,
    )
    exr7_combined = np.zeros((th, tw, 4), dtype=np.float32)
    exr7_combined[..., 0] = tile7_luma * a7
    exr7_combined[..., 1] = tile7_luma * a7
    exr7_combined[..., 2] = tile7_luma * a7
    exr7_combined[..., 3] = a7
    tiles.append(("edge_ao", exr7_combined))

    # Pack 1x8 grayscale strip with sqrt(clamp(luma / PRT_MAX_IRRADIANCE, 0, 1)) & 2px dilation.
    sheet = np.zeros((th, tw * len(tiles), 3), dtype=np.float32)
    tile7_enc = None
    for idx, (name, exr) in enumerate(tiles):
        a = np.clip(exr[..., 3], 0.0, 1.0)
        luma = np.where(a > 0.01, exr[..., :3].mean(axis=-1) / np.maximum(a, 1e-4), 0.0)
        opaque = luma[a > 0.5]
        p50 = float(np.percentile(opaque, 50)) if opaque.size else 0.0
        p99 = float(np.percentile(opaque, 99)) if opaque.size else 0.0
        print(f"  PRT {name:8s}: p50={p50:.3f} p99={p99:.3f}", flush=True)
        enc = np.sqrt(np.clip(luma / PRT_MAX_IRRADIANCE, 0.0, 1.0))
        enc_dil = dilate_channels(enc[..., None], a > 0.08, radius=4)[..., 0]
        if idx == 7:
            tile7_enc = enc_dil
        for ch in range(3):
            sheet[:, idx * tw : (idx + 1) * tw, ch] = enc_dil

    # Verify Tile 7 photographic contrast targets!
    t7_center = float(tile7_enc[170, 135])
    t7_spine_max = float(tile7_enc[170, 2:13].max())
    t7_pleat_mid = float(tile7_enc[170, 15])
    t7_ridge = float(tile7_enc[170, 19:22].max())
    t7_bot_right = float(tile7_enc[336:340, 180:235].max())
    t7_decay = [float(tile7_enc[y_s, 135]) for y_s in (338, 325, 305, 280, 170)]
    t7_x_decay = [float(tile7_enc[170, x_s]) for x_s in (6, 11, 15, 20, 42, 75, 135)]
    print(
        f"  Tile 7 encoded checks: center(135,170)={t7_center:.3f} (target 0.24..0.36), "
        f"spine_max(2..12)={t7_spine_max:.3f} (target 0.85..0.99), "
        f"pleat(15)={t7_pleat_mid:.3f}, ridge(20)={t7_ridge:.3f}, "
        f"bot_right_max={t7_bot_right:.3f} (target 0.85..0.99)",
        flush=True,
    )
    print(
        f"  Tile 7 y-decay(338,325,305,280,170)={[round(v, 3) for v in t7_decay]} "
        f"x-decay(6,11,15,20,42,75,135)={[round(v, 3) for v in t7_x_decay]}",
        flush=True,
    )
    assert 0.24 <= t7_center <= 0.36, f"Tile 7 center out of velvety dark range: {t7_center:.3f}"
    assert 0.85 <= t7_spine_max <= 0.99, f"Tile 7 spine peak out of range: {t7_spine_max:.3f}"
    assert 0.85 <= t7_bot_right <= 0.99, f"Tile 7 bot-right rim out of range: {t7_bot_right:.3f}"

    prt_png = os.path.join(TMP_DIR, "folder-frost-prt.png")
    prt_webp = os.path.join(OUT_DIR, "folder-frost-prt.webp")
    write_png(prt_png, to_u8(sheet))
    encode_webp_prt_grayscale(prt_png, prt_webp, quality=88)
    print(f"WROTE {prt_webp} ({sheet.shape[1]}x{sheet.shape[0]})", flush=True)

    # --- Pass C: V4 Full-Color 3-Channel RGB Studio `步光` Lightmap (480 x 680) ---
    # Combines genuine 2x Blender 5.3 Cycles Metal GPU 3D renders (chromatic Burley SSS +
    # Volume Absorption, surface Fresnel/Mie rim & spine piping, and 45° diagonal softbox)
    # with calibrated physical Beer-Lambert chromatic edge transport and authentic 90° corner
    # TIR dark micro-prisms at canonical polypropylene hue (`BASE_HUE=188°, BASE_SAT=0.45`).
    print("\n=== Baking V4 Full-Color RGB Studio `步光` Lightmap (folder-frost-lightmap.webp) ===", flush=True)
    bpy.data.objects.remove(scene.camera, do_unlink=True)
    setup_ortho_camera(scene, 0.0, 0.0, FOLDER_W, FOLDER_H, density=2)
    lm_samples = 32 if PREVIEW else 96

    # L1: Cycles 3D Chromatic Burley SSS + Volume Absorption (`Subsurface Radius = (0.36, 0.86, 1.00)`)
    sky_bg.inputs["Strength"].default_value = 0.0
    lm_sss_mat = make_principled_material(
        "FrostLmChromaticSssMat",
        albedo=(0.80, 0.97, 1.00),
        roughness=0.30,
        specular=0.48,
        sss=0.94,
        sss_scale=44.0 * UNIT,
        sss_method="BURLEY",
        sss_radius=(0.36, 0.86, 1.00),
        transmission=0.26,
        ior=1.49,
        volume_color=(0.45, 0.92, 0.97),
        volume_density=14.0,
    )
    sleeve.data.materials.clear()
    sleeve.data.materials.append(lm_sss_mat)

    lm_sss_lights = [
        # Warm studio ivory grazing left spine light
        add_oriented_area_light(
            "LmSssLeft",
            location=local_to_blender(-5.0, 170.0, 6.2),
            aim_dir=desk_to_blender_dir(0.95, 0.0, -0.31),
            x_hint=Vector((0.0, 1.0, 0.0)),
            size_x=3.45,
            size_y=0.18,
            energy=16.0,
            spread_deg=64.0,
            color=(1.00, 0.98, 0.91),
        ),
        # Cool-neutral right cut-edge grazing strip light
        add_oriented_area_light(
            "LmSssRight",
            location=local_to_blender(FRONT_W + 5.2, 172.0, 5.8),
            aim_dir=desk_to_blender_dir(-0.94, -0.04, -0.32),
            x_hint=Vector((0.0, 1.0, 0.0)),
            size_x=3.50,
            size_y=0.18,
            energy=17.0,
            spread_deg=58.0,
            color=(0.94, 0.99, 1.00),
        ),
        # Top grazing strip light (warmer/stronger toward left spine shoulder)
        add_oriented_area_light(
            "LmSssTop",
            location=local_to_blender(105.0, -5.8, 6.2),
            aim_dir=desk_to_blender_dir(0.08, 0.94, -0.32),
            x_hint=Vector((1.0, 0.0, 0.0)),
            size_x=2.45,
            size_y=0.16,
            energy=13.5,
            spread_deg=58.0,
            color=(0.95, 0.99, 1.00),
        ),
        # Bottom grazing studio bounce light
        add_oriented_area_light(
            "LmSssBottom",
            location=local_to_blender(122.0, FOLDER_H + 5.2, 5.6),
            aim_dir=desk_to_blender_dir(-0.08, -0.95, -0.30),
            x_hint=Vector((1.0, 0.0, 0.0)),
            size_x=2.45,
            size_y=0.18,
            energy=19.0,
            spread_deg=56.0,
            color=(0.90, 0.99, 1.00),
        ),
    ]
    for idx_e, (x_c, w_px, e_str, col) in enumerate((
        (5.6, 7.6, 2.4, (1.00, 0.98, 0.90, 1.0)),
        (FROST_RIDGE_XC, 1.8, 1.8, (0.94, 0.99, 1.00, 1.0)),
    )):
        bpy.ops.mesh.primitive_plane_add(size=1.0, location=local_to_blender(x_c, 170.0, 0.43))
        em = bpy.context.active_object
        em.name = f"LmSssSpineEmit_{idx_e}"
        em.scale = (w_px * UNIT, 332.0 * UNIT, 1.0)
        em.visible_camera = False
        em.visible_shadow = False
        em.data.materials.append(make_emission_material(f"LmSssSpineMat_{idx_e}", strength=e_str, color=col))
        lm_sss_lights.append(em)

    exr_lm_sss = render_exr(scene, "frost_lm_sss", samples=lm_samples, denoise=True)
    for obj in lm_sss_lights:
        bpy.data.objects.remove(obj, do_unlink=True)

    # L2: Cycles 3D Surface Fresnel & Short-Range Mie Cut-Edge / Spine Reflection
    lm_rim_mat = make_principled_material(
        "FrostLmFresnelRimMat",
        albedo=(0.99, 0.99, 0.95),
        roughness=0.20,
        specular=0.68,
        coat=0.32,
        coat_roughness=0.14,
        sss=0.62,
        sss_scale=3.2 * UNIT,
        sss_method="BURLEY",
        sss_radius=(0.82, 0.96, 1.00),
        transmission=0.45,
        ior=1.49,
    )
    sleeve.data.materials.clear()
    sleeve.data.materials.append(lm_rim_mat)

    lm_rim_ribbon = build_rim_emitter_ribbon(
        "LmRimRibbon", contour, inward, offset_out=0.20, z_bottom=0.05, z_top=1.45
    )
    lm_rim_ribbon.data.materials.append(
        make_emission_material("LmRimRibbonMat", strength=8.0, color=(0.98, 0.99, 0.96, 1.0))
    )
    lm_rim_objs = [lm_rim_ribbon]
    for idx_r, (x_c, w_px, e_str, col) in enumerate((
        (1.7, 3.0, 5.4, (1.00, 0.99, 0.92, 1.0)),          # outer left spine fold warm ivory
        (7.2, 6.8, 3.1, (1.00, 0.98, 0.91, 1.0)),          # primary welded spine band
        (FROST_RIDGE_XC, 1.6, 4.2, (0.92, 0.99, 1.00, 1.0)),  # second ultrasonic weld ridge peak
    )):
        bpy.ops.mesh.primitive_plane_add(size=1.0, location=local_to_blender(x_c, 170.0, 0.43))
        re = bpy.context.active_object
        re.name = f"LmRimSpine_{idx_r}"
        re.scale = (w_px * UNIT, 332.0 * UNIT, 1.0)
        re.visible_camera = False
        re.visible_shadow = False
        re.data.materials.append(make_emission_material(f"LmRimSpineMat_{idx_r}", strength=e_str, color=col))
        lm_rim_objs.append(re)

    exr_lm_rim = render_exr(scene, "frost_lm_rim", samples=lm_samples, denoise=True)
    for obj in lm_rim_objs:
        bpy.data.objects.remove(obj, do_unlink=True)

    # L3: Cycles 3D Broad Diagonal 45° Studio Softbox Sheen
    lm_sb_mat = make_principled_material(
        "FrostLmSoftboxMat",
        albedo=(0.72, 0.94, 1.00),
        roughness=0.34,
        specular=0.62,
        sss=0.28,
        sss_scale=10.0 * UNIT,
        sss_method="BURLEY",
        sss_radius=(0.45, 0.90, 1.00),
        transmission=0.20,
        ior=1.49,
    )
    sleeve.data.materials.clear()
    sleeve.data.materials.append(lm_sb_mat)

    lm_sb_dir = desk_to_blender_dir(-0.46, -0.52, 0.72)
    lm_sb_loc = local_to_blender(76.0, 96.0, 0.0) + lm_sb_dir * 3.4
    lm_sb_light = add_oriented_area_light(
        "LmSoftbox45",
        location=lm_sb_loc,
        aim_dir=-lm_sb_dir,
        x_hint=Vector((0.52, -0.85, 0.0)),  # aligned diagonally along (32,28) -> (165,245)
        size_x=4.2,
        size_y=1.05,
        energy=68.0,
        spread_deg=48.0,
        color=(0.92, 0.99, 1.00),
    )
    exr_lm_sb = render_exr(scene, "frost_lm_softbox", samples=lm_samples, denoise=True)
    bpy.data.objects.remove(lm_sb_light, do_unlink=True)

    # Compose V4 Full-Color 3-Channel RGB Studio `步光` Lightmap (480 x 680)
    a_lm = np.clip(exr_lm_sss[..., 3], 0.0, 1.0)
    lm_sss_rgb = np.where(a_lm[..., None] > 0.01, exr_lm_sss[..., :3] / np.maximum(a_lm[..., None], 1e-4), 0.0)
    lm_rim_rgb = np.where(a_lm[..., None] > 0.01, exr_lm_rim[..., :3] / np.maximum(a_lm[..., None], 1e-4), 0.0)
    lm_sb_rgb = np.where(a_lm[..., None] > 0.01, exr_lm_sb[..., :3] / np.maximum(a_lm[..., None], 1e-4), 0.0)

    print(
        f"  Cycles LM raw probes @ (1,170) rim={lm_rim_rgb[340,2].round(3).tolist()} | "
        f"(20.4,170) rim={lm_rim_rgb[340,40].round(3).tolist()} | "
        f"(42,170) sss={lm_sss_rgb[340,84].round(3).tolist()} | "
        f"(212,170) sss={lm_sss_rgb[340,424].round(3).tolist()} | "
        f"(95,135) sb={lm_sb_rgb[270,190].round(3).tolist()}",
        flush=True,
    )

    lm_srgb_u8 = compose_v4_frost_lightmap(
        pX, pY, p_sdf, a_lm, lm_sss_rgb, lm_rim_rgb, lm_sb_rgb
    )

    lm_png = os.path.join(TMP_DIR, "folder-frost-lightmap.png")
    lm_webp = os.path.join(OUT_DIR, "folder-frost-lightmap.webp")
    write_png(lm_png, lm_srgb_u8)
    encode_webp_lightmap_rgb(lm_png, lm_webp, quality=94)
    lm_kb = os.path.getsize(lm_webp) / 1024.0
    print(f"WROTE {lm_webp} ({lm_srgb_u8.shape[1]}x{lm_srgb_u8.shape[0]}, {lm_kb:.1f} KB)", flush=True)
    assert lm_kb < 18.0, f"folder-frost-lightmap.webp exceeded 18 KB budget: {lm_kb:.1f} KB"


def optical_corner_union(a, b, corner_gain=0.18):
    """Zero-preserving C^inf optical union of two orthogonal cut-edge radiances so 90°
    corners avoid unphysical 2x additive blooming while staying exact away from corners."""
    denom = a + b + 1e-8
    return a + b - (1.0 - corner_gain) * (2.0 * a * b) / denom


def compose_v4_frost_lightmap(X, Y, sdf, alpha_cov, cycles_sss, cycles_rim, cycles_sb):
    """
    Fuse Blender 5.3 Cycles 3D RGB renders (`cycles_sss`, `cycles_rim`, `cycles_sb`)
    with calibrated physical Beer-Lambert chromatic edge transport and authentic 90°
    corner TIR dark micro-prisms into a `480 x 680` sRGB uint8 studio `步光` lightmap
    at canonical polypropylene hue (`BASE_HUE = 188°`, `BASE_SAT = 0.45`).
    """
    ph, pw = X.shape
    d_edge = np.maximum(-sdf, 0.0)

    # --- 1. Deep velvet core (canonical studio pocket center (130, 185) -> ~[5, 16, 23]) ---
    core_lin = np.zeros((ph, pw, 3), dtype=np.float64)
    core_lin[..., 0] = 0.00120
    core_lin[..., 1] = 0.00335
    core_lin[..., 2] = 0.00560
    # Authentic bottom grazing red-channel shadow pocket (y=318: [1,61,77], y=300: [1,37,47]).
    bot_red_dip = (
        smoothstep(260.0, 294.0, Y)
        * smoothstep(336.0, 326.0, Y)
        * smoothstep(25.0, 65.0, X)
        * smoothstep(225.0, 185.0, X)
    )
    core_lin[..., 0] *= 1.0 - 0.85 * bot_red_dip

    # --- 2. Left Spine Architecture (`3.4 / 11.2 / 19.2 / 21.6`) + Left Chromatic 步光 ---
    c_fold_outer = srgb8_to_linear(244, 243, 234)   # x = 0..2.2 outer fold (warm ivory)
    c_fold_edge = srgb8_to_linear(222, 219, 208)    # x = 3.2 fold shoulder
    c_pri_start = srgb8_to_linear(213, 210, 199)    # x = 3.4 primary band start
    c_pri_mid = srgb8_to_linear(192, 191, 182)      # x = 7.0 primary band mid
    c_pri_end = srgb8_to_linear(178, 179, 171)      # x = 11.0 primary band end
    c_pleat_l = srgb8_to_linear(103, 113, 110)      # x = 12.0 pleat left wall
    c_pleat_min = srgb8_to_linear(78, 92, 96)       # x = 15.0 recessed hollow
    c_pleat_r = srgb8_to_linear(86, 100, 103)       # x = 18.2 pleat right rise
    c_ridge_pk = srgb8_to_linear(130, 141, 142)     # x = 20.4 second ultrasonic weld ridge

    t_fold = smoothstep(0.0, 3.4, X)
    fold_col = c_fold_outer * (1.0 - t_fold[..., None]) + c_fold_edge * t_fold[..., None]

    u_pri = np.clip((X - 3.4) / (11.2 - 3.4), 0.0, 1.0)
    pri_col = (
        c_pri_start * ((1.0 - u_pri) ** 2)[..., None]
        + c_pri_mid * (2.0 * u_pri * (1.0 - u_pri))[..., None]
        + c_pri_end * (u_pri ** 2)[..., None]
    )

    u_pl = np.clip((X - 11.4) / (19.0 - 11.4), 0.0, 1.0)
    pleat_col = (
        c_pleat_l * ((1.0 - u_pl) ** 2)[..., None]
        + c_pleat_min * (2.0 * u_pl * (1.0 - u_pl))[..., None]
        + c_pleat_r * (u_pl ** 2)[..., None]
    )
    hollow_dip = np.exp(-((X - 15.2) / 2.2) ** 2)
    pleat_col = pleat_col * (1.0 - 0.35 * hollow_dip[..., None]) + c_pleat_min * (0.35 * hollow_dip[..., None])

    m_pri = smoothstep(2.9, 3.8, X)
    spine_col = fold_col * (1.0 - m_pri[..., None]) + pri_col * m_pri[..., None]
    m_pleat = smoothstep(11.05, 12.0, X)
    spine_col = spine_col * (1.0 - m_pleat[..., None]) + pleat_col * m_pleat[..., None]

    # Genuine Cycles 3D surface Fresnel & spine bevel modulation:
    rim_luma = np.mean(np.maximum(cycles_rim, 0.0), axis=-1)
    rim_ref_spine = max(float(np.percentile(rim_luma[:, 6:22], 65)), 1e-4)
    cycles_spine_mod = 1.0 + 0.050 * np.tanh((rim_luma / rim_ref_spine - 1.0) * 1.4)
    spine_col = spine_col * cycles_spine_mod[..., None]

    # Second ultrasonic weld ridge peak at x = 19.2..21.6 (centered x = 20.4):
    ridge_env = np.exp(-((X - 20.4) / 1.02) ** 2)
    ridge_y = smoothstep(0.8, 4.0, Y) * smoothstep(FOLDER_H - 0.8, FOLDER_H - 4.0, Y)
    ridge_w = ridge_env * (0.25 + 0.75 * ridge_y)
    rim_ref_ridge = max(float(np.median(rim_luma[80:600, 39:42])), 1e-4)
    ridge_3d_mod = 1.0 + 0.045 * np.tanh((rim_luma / rim_ref_ridge - 1.0) * 1.5)

    # Left-to-center Beer-Lambert chromatic subsurface roll-off (x = 23 -> 95):
    dx_l = np.maximum(X - 23.0, 0.0)
    bl_left = np.stack([
        0.048 * np.exp(-((dx_l / 7.5) ** 1.15)) + 0.0046 * np.exp(-((dx_l / 25.0) ** 1.38)),
        0.068 * np.exp(-((dx_l / 9.8) ** 1.12)) + 0.0115 * np.exp(-((dx_l / 26.5) ** 1.38)),
        0.072 * np.exp(-((dx_l / 10.8) ** 1.12)) + 0.0140 * np.exp(-((dx_l / 28.0) ** 1.38)),
    ], axis=-1)

    m_tail = smoothstep(21.2, 23.0, X)
    left_base = spine_col * (1.0 - m_tail[..., None]) + (bl_left + core_lin) * m_tail[..., None]
    left_lin = left_base * (1.0 - ridge_w[..., None]) + (c_ridge_pk * ridge_3d_mod[..., None]) * ridge_w[..., None]
    left_contrib = np.maximum(left_lin - core_lin, 0.0)

    # --- 3. Right Cut Edge Chromatic Subsurface 步光 (x = 235 inward to 165) ---
    d_r = np.maximum(FRONT_W - X, 0.0)
    right_contrib = np.stack([
        0.095 * np.exp(-((d_r / 2.5) ** 1.2)) + 0.255 * np.exp(-((d_r / 12.8) ** 1.28)),
        0.112 * np.exp(-((d_r / 2.7) ** 1.2)) + 0.342 * np.exp(-((d_r / 15.2) ** 1.24)) + 0.025 * np.exp(-((d_r / 40.0) ** 1.50)),
        0.102 * np.exp(-((d_r / 2.7) ** 1.2)) + 0.346 * np.exp(-((d_r / 16.4) ** 1.22)) + 0.036 * np.exp(-((d_r / 42.5) ** 1.50)),
    ], axis=-1)
    right_y_mod = 0.96 + 0.08 * smoothstep(20.0, 260.0, Y)
    right_contrib *= right_y_mod[..., None]

    # --- 4. Top Edge Chromatic Subsurface 步光 (y = 0 inward to 75) ---
    d_t = np.maximum(Y, 0.0)
    top_contrib = np.stack([
        0.072 * np.exp(-((d_t / 3.8) ** 1.2)) + 0.168 * np.exp(-((d_t / 17.5) ** 1.38)),
        0.092 * np.exp(-((d_t / 4.0) ** 1.2)) + 0.292 * np.exp(-((d_t / 20.5) ** 1.36)) + 0.013 * np.exp(-((d_t / 44.0) ** 1.65)),
        0.086 * np.exp(-((d_t / 4.0) ** 1.2)) + 0.332 * np.exp(-((d_t / 22.0) ** 1.34)) + 0.018 * np.exp(-((d_t / 46.0) ** 1.65)),
    ], axis=-1)
    # Smooth, continuous top-left spine shoulder bloom (x = 0..32, y = 0..24 -> ~[185, 223, 220]):
    tl_shoulder = np.exp(-((np.maximum(X - 10.0, 0.0) / 22.0) ** 1.8)) * np.exp(-((d_t / 15.5) ** 1.55))
    top_shoulder_add = np.array([0.48, 0.72, 0.66]) * tl_shoulder[..., None] * smoothstep(1.5, 9.0, X)[..., None]

    # --- 5. Bottom Edge Chromatic Subsurface 步光 (y = 340 inward to 265) ---
    d_b = np.maximum(FOLDER_H - Y, 0.0)
    bot_contrib = np.stack([
        0.345 * np.exp(-((d_b / 3.2) ** 1.15)),
        0.195 * np.exp(-((d_b / 4.0) ** 1.20)) + 0.270 * np.exp(-((d_b / 11.8) ** 1.20)) + 0.019 * np.exp(-((d_b / 34.0) ** 1.58)),
        0.180 * np.exp(-((d_b / 4.0) ** 1.20)) + 0.350 * np.exp(-((d_b / 13.0) ** 1.18)) + 0.027 * np.exp(-((d_b / 36.0) ** 1.58)),
    ], axis=-1)
    # Bottom-left warm ivory (0..20, 332..340 -> ~[211,224,216]) & bottom-right bright celadon (215..233, 332..340 -> ~[177,197,201]):
    bl_corner = smoothstep(26.0, 4.0, X) * np.exp(-((d_b / 8.0) ** 1.5))
    br_corner = smoothstep(198.0, 224.0, X) * np.exp(-((d_b / 9.5) ** 1.5))
    bot_corner_add = (
        np.array([0.20, 0.16, 0.10]) * bl_corner[..., None]
        + np.array([0.40, 0.34, 0.35]) * br_corner[..., None]
    )

    # --- 6. Cycles 3D Chromatic Burley SSS & Cut-Bevel Organic Modulation ---
    sss_luma = np.mean(np.maximum(cycles_sss, 0.0), axis=-1)
    sss_p85 = max(float(np.percentile(sss_luma[alpha_cov > 0.5], 85)), 1e-4)
    sss_norm = np.clip(cycles_sss / sss_p85, 0.0, 2.5)
    sss_luma_n = np.maximum(np.mean(sss_norm, axis=-1, keepdims=True), 1e-4)
    cycles_chroma_mod = 1.0 + 0.06 * np.tanh((sss_norm / sss_luma_n - 1.0) * 1.2)
    rim_outer_p90 = max(float(np.percentile(rim_luma[(d_edge < 1.8) & (X > 25.0)], 90)), 1e-4)
    bevel_glint = (
        np.clip(cycles_rim / rim_outer_p90, 0.0, 1.4)
        * smoothstep(1.8, 0.2, d_edge)[..., None]
        * smoothstep(22.0, 28.0, X)[..., None]
        * 0.048
    )

    # --- 7. Broad Diagonal 45° Studio Softbox Sheen (driven by Cycles L3 + sleek diagonal band) ---
    # Sweeps smoothly across (32, 28) (+[14,30,36]) -> (95, 135) (+[8,18,22]) -> fading toward (165, 245)
    # without creating a bulbous upper-left cloud, while preserving deep velvet core at (130, 185)!
    vx, vy = 133.0, 217.0
    vlen = math.hypot(vx, vy)
    ux, uy = vx / vlen, vy / vlen
    px_v, py_v = -uy, ux
    dx_sb = X - 32.0
    dy_sb = Y - 28.0
    s_along = dx_sb * ux + dy_sb * uy
    s_perp = dx_sb * px_v + dy_sb * py_v
    # Elongated studio softbox ribbon along the diagonal: smooth decay from s=0 -> s=124 -> s=255
    sb_along = np.exp(-((np.maximum(s_along + 18.0, 0.0) / 108.0) ** 2.0)) * smoothstep(-55.0, 0.0, s_along)
    sb_perp = np.exp(-((s_perp / 48.0) ** 2))
    sb_cycles_luma = np.mean(np.maximum(cycles_sb, 0.0), axis=-1)
    sb_ref = max(float(np.percentile(sb_cycles_luma[alpha_cov > 0.5], 80)), 1e-4)
    sb_3d_mod = 0.88 + 0.24 * np.clip(sb_cycles_luma / sb_ref, 0.0, 1.4)
    # Keep softbox sheen subtle right around the deep center velvet core (130..160, 175..225):
    sb_mask = sb_along * sb_perp * smoothstep(21.0, 35.0, X) * sb_3d_mod
    softbox_contrib = np.array([0.018, 0.056, 0.080]) * sb_mask[..., None]

    # Combine linear radiance contributions using smooth optical corner union for orthogonal
    # right/top and right/bottom cut edges so 90° corners never exhibit unphysical 2x blooming!
    spine_protect = smoothstep(11.5, 3.5, X)
    right_mod = right_contrib * cycles_chroma_mod
    top_mod = (top_contrib * cycles_chroma_mod + top_shoulder_add) * (1.0 - 0.72 * spine_protect[..., None])
    bot_mod = (bot_contrib * cycles_chroma_mod + bot_corner_add) * (1.0 - 0.65 * spine_protect[..., None])
    tb_union = top_mod + bot_mod
    # Smoothly cap orthogonal corner overlap (`right` + `top/bottom`) via zero-preserving optical union:
    right_tb_union = optical_corner_union(right_mod, tb_union, corner_gain=0.18)
    edge_sum = left_contrib + right_tb_union + bevel_glint + softbox_contrib
    total_lin = core_lin + edge_sum

    # --- 8. Authentic 90° Corner TIR Dark Micro-Prisms ---
    # Real translucent polypropylene at a r=4.5px die-cut corner exhibits Total Internal Reflection
    # along the 45° corner bisector: crisp bright top & right cut rims framing an inward-opening
    # darker triangular corner wedge (centered at (227, 8) with ~0.52..0.55x dip) that merges
    # naturally into the deeper interior rather than appearing as an isolated dark dot!
    tr_dx = FRONT_W - X
    tr_dy = Y
    tr_u = (tr_dx + tr_dy) / math.sqrt(2.0)   # inward distance along 45° bisector
    tr_v = (tr_dx - tr_dy) / math.sqrt(2.0)   # transverse offset from 45° bisector
    # Triangular wedge half-width widens gracefully inward so it blends organically into the corner:
    tr_half_w = 1.9 + 0.52 * np.maximum(tr_u - 3.2, 0.0)
    tr_bisector = np.exp(-((tr_v / np.maximum(tr_half_w, 1.0)) ** 2))
    # Strictly localized inside the top-right corner (tr_u in 2.6..28px -> zero effect on rest of folder!):
    tr_radial = smoothstep(2.6, 6.2, tr_u) * smoothstep(28.0, 10.5, tr_u)
    # Crisp bright outer cut-bevel border along y = 0..2.2 and x = 232.8..235:
    tr_rim_guard = smoothstep(1.3, 2.8, tr_dx) * smoothstep(1.3, 2.8, tr_dy)
    tr_miter = np.exp(-(((tr_dx - 3.6) / 2.0) ** 2 + ((tr_dy - 3.6) / 2.0) ** 2)) * smoothstep(1.1, 2.2, d_edge)
    tr_pocket = np.clip(tr_bisector * tr_radial * tr_rim_guard + 0.35 * tr_miter, 0.0, 1.0)
    tir_tr_mult = 1.0 - 0.63 * tr_pocket

    # Bottom-right corner (x=225..235, y=330..340): crisp, subtle architectural 3px TIR miter
    # shadow tucked right behind the r=4.5 corner arc (never a floating smudge dot!).
    br_dx = FRONT_W - X
    br_dy = FOLDER_H - Y
    br_u = (br_dx + br_dy) / math.sqrt(2.0)
    br_v = (br_dx - br_dy) / math.sqrt(2.0)
    br_half_w = 1.5 + 0.42 * np.maximum(br_u - 2.6, 0.0)
    br_bisector = np.exp(-((br_v / np.maximum(br_half_w, 1.0)) ** 2))
    br_radial = smoothstep(2.4, 4.8, br_u) * smoothstep(16.0, 7.5, br_u)
    br_rim_guard = smoothstep(1.2, 2.4, br_dx) * smoothstep(1.2, 2.4, br_dy)
    br_pocket = np.clip(br_bisector * br_radial * br_rim_guard, 0.0, 1.0)
    tir_br_mult = 1.0 - 0.38 * br_pocket

    total_lin *= (tir_tr_mult * tir_br_mult)[..., None]

    # Gentle studio highlight shoulder above 0.88 linear so corners never hard-clip to flat 255:
    total_lin = np.where(total_lin > 0.88, 0.88 + 0.11 * np.tanh((total_lin - 0.88) / 0.25), total_lin)

    # Convert to display sRGB [0..1], dilate 10 texture pixels (5 local px) past FOLDER_SHAPE_PATH
    # (`x = 235`) for zero bilinear black fringe, and apply deterministic sub-LSB TPDF micro-dither
    # so the velvety [5, 15, 22] dark center has zero 8-bit contour rings!
    srgb_f = linear_to_srgb(total_lin).astype(np.float32)
    inside_mask = sdf <= 0.0
    srgb_dil = dilate_channels(srgb_f, inside_mask, radius=10)
    rng = np.random.default_rng(188045)
    tpdf = (rng.random((ph, pw, 3), dtype=np.float32) + rng.random((ph, pw, 3), dtype=np.float32) - 1.0) * (0.45 / 255.0)
    srgb_u8 = to_u8(np.clip(srgb_dil + tpdf, 0.0, 1.0))

    # Verify every V4 photometric landmark!
    def px_at(lx, ly):
        ix = int(round(lx * 2.0 - 0.5))
        iy = int(round(ly * 2.0 - 0.5))
        return srgb_u8[iy, ix].tolist()

    p_fold = px_at(1.0, 170.0)
    p_pri = px_at(7.0, 170.0)
    p_hollow = px_at(15.0, 170.0)
    p_ridge = px_at(20.4, 170.0)
    p_hinge = px_at(25.0, 170.0)
    p_midl = px_at(42.0, 170.0)
    p_core = px_at(130.0, 185.0)
    p_r23 = px_at(212.0, 170.0)
    p_rrim = px_at(233.0, 170.0)
    p_tir = px_at(227.0, 8.0)
    p_tr_top = px_at(227.0, 1.5)
    p_tr_r = px_at(233.5, 8.0)
    p_dil = px_at(237.5, 170.0)
    tir_ratio = float(np.mean(p_tir) / (0.5 * (np.mean(p_tr_top) + np.mean(p_tr_r))))

    print("  V4 Lightmap photometric landmark verification:", flush=True)
    print(f"    px(1, 170)    outer spine fold   = {p_fold}  (target: all in 228..248, warm ivory)", flush=True)
    print(f"    px(7, 170)    primary spine band = {p_pri}  (target: all in 172..205, silver-ivory)", flush=True)
    print(f"    px(15, 170)   recessed hollow    = {p_hollow}  (target: all in 75..106)", flush=True)
    print(f"    px(20.4, 170) 2nd weld ridge     = {p_ridge}  (target: all in 122..145, peak > x=15 & x=25={p_hinge})", flush=True)
    print(f"    px(42, 170)   mid-left 步光       = {p_midl}  (target: [16..28, 34..48, 40..55])", flush=True)
    print(f"    px(130, 185)  deep center core   = {p_core}  (target: [4..9, 13..20, 19..27])", flush=True)
    print(f"    px(212, 170)  right 23px in      = {p_r23}  (target: [35..62, 64..92, 72..100])", flush=True)
    print(f"    px(233, 170)  right cut rim      = {p_rrim}  (target: [140..172, 168..192, 170..195])", flush=True)
    print(f"    px(227, 8)    TR TIR pocket      = {p_tir} vs top={p_tr_top}, right={p_tr_r} -> ratio={tir_ratio:.3f} (target ~0.55)", flush=True)
    print(f"    px(237.5,170) dilated past x=235 = {p_dil}  (target: non-black dilated rim)", flush=True)

    assert all(228 <= c <= 248 for c in p_fold) and (max(p_fold) - min(p_fold)) <= 20, f"outer fold failed: {p_fold}"
    assert all(172 <= c <= 205 for c in p_pri), f"primary spine band failed: {p_pri}"
    assert all(75 <= c <= 106 for c in p_hollow), f"recessed spine hollow failed: {p_hollow}"
    assert all(122 <= c <= 145 for c in p_ridge), f"2nd weld ridge failed: {p_ridge}"
    assert np.mean(p_ridge) > np.mean(p_hollow) + 25 and np.mean(p_ridge) > np.mean(p_hinge) + 35, (
        f"2nd weld ridge not distinct peak: ridge={p_ridge}, hollow={p_hollow}, hinge={p_hinge}"
    )
    assert 16 <= p_midl[0] <= 28 and 34 <= p_midl[1] <= 48 and 40 <= p_midl[2] <= 55, f"mid-left failed: {p_midl}"
    assert 4 <= p_core[0] <= 9 and 13 <= p_core[1] <= 20 and 19 <= p_core[2] <= 27, f"core failed: {p_core}"
    assert 35 <= p_r23[0] <= 62 and 64 <= p_r23[1] <= 92 and 72 <= p_r23[2] <= 100, f"right 23px failed: {p_r23}"
    assert 140 <= p_rrim[0] <= 172 and 168 <= p_rrim[1] <= 192 and 170 <= p_rrim[2] <= 195, f"right rim failed: {p_rrim}"
    assert 0.45 <= tir_ratio <= 0.65, f"TR TIR pocket dip out of range: ratio={tir_ratio:.3f}"
    assert min(p_dil) >= 120, f"Dilation past x=235 failed (black fringe): {p_dil}"

    return srgb_u8


# ---------------------------------------------------------------------------
# Bake 3: V3 Architectural Luxury Folio Cover (`folder-folio-maps.webp`)
# ---------------------------------------------------------------------------

FOLIO_Z_BOARD = 2.60         # rigid board top face (gives room for deep French-joint channel & 0.90mm chamfer)
FOLIO_Z_HUB = 3.40           # raised bound spine hub / machined hinge block (+0.80mm proud of board!)
FOLIO_Z_GROOVE = 0.85        # deep French-joint / hinge channel floor (2.55mm below hub, 1.75mm below board -> ~0.52 AO!)
FOLIO_CHAMFER_W = 0.90       # razor-sharp 0.90 local-px exact 45° diamond-cut chamfer
FOLIO_RIB_XS = (4.5, 8.5, 12.5)  # 3 crisp micro-ribs on the raised bound spine hub
FOLIO_RIB_HALF_W = 0.55      # 1.10 local-px wide precision micro-ribs
FOLIO_RIB_HEIGHTS = (0.34, 0.42, 0.34)  # proud micro-rib heights above FOLIO_Z_HUB
FOLIO_RIB_Y_MIN = 5.5
FOLIO_RIB_Y_MAX = 334.5
FOLIO_RIB_RAMP = 4.0
FOLIO_GROOVE_X0 = 14.0       # French-joint channel left shoulder (drops from 3.80mm hub)
FOLIO_GROOVE_FL0 = 15.15     # French-joint channel floor start
FOLIO_GROOVE_FL1 = 16.25     # French-joint channel floor end
FOLIO_GROOVE_X1 = 17.50      # French-joint channel right shoulder (rises to 3.00mm dead-flat board)


def eval_folio_top_z(x, y):
    """
    Physical top elevation z(x, y) in mm / local px of the V3 rigid luxury folio:
      - x = 0..14.0:   Raised bound spine hub (3.80mm = 0.80mm proud of main board)
                       with 3 crisp micro-ribs at x = 4.5, 8.5, 12.5
      - x = 14.0..17.5: Deep French-joint / hinge channel groove plunging to 0.60mm
                        with crisp +/-nx walls and ~0.52 Cycles ray-traced AO
      - x = 17.5..235: 100% dead-flat rigid cover board at exact z = 3.00mm
    """
    x_arr = np.asarray(x, dtype=np.float64)
    y_arr = np.asarray(y, dtype=np.float64)

    # Piecewise cross-section across the architectural bound spine & French-joint groove:
    z = np.full_like(x_arr, FOLIO_Z_BOARD, dtype=np.float64)

    # Raised spine hub (x <= 14.0): 3.80mm.
    z = np.where(x_arr <= FOLIO_GROOVE_X0, FOLIO_Z_HUB, z)

    # Smoothly lift groove floor at very top/bottom (y = 0..5.5 and 334.5..340) so chamfer stays > 0.25mm.
    end_lift = (1.0 - smoothstep(0.9, 5.5, y_arr) * smoothstep(FOLDER_H - 0.9, FOLDER_H - 5.5, y_arr)) * 0.45
    fl_edge_z = FOLIO_Z_GROOVE + 0.08 + end_lift
    fl_mid_z = FOLIO_Z_GROOVE + end_lift

    # Left wall of French-joint channel (14.0 < x < 15.15): steep drop from 3.80mm to floor.
    m_lw = (x_arr > FOLIO_GROOVE_X0) & (x_arr < FOLIO_GROOVE_FL0)
    t_lw = np.clip((x_arr - FOLIO_GROOVE_X0) / (FOLIO_GROOVE_FL0 - FOLIO_GROOVE_X0), 0.0, 1.0)
    z = np.where(m_lw, FOLIO_Z_HUB + (fl_edge_z - FOLIO_Z_HUB) * t_lw, z)

    # French-joint channel floor (15.15 <= x <= 16.25): gently concave trough dipping to 0.60mm.
    m_fl = (x_arr >= FOLIO_GROOVE_FL0) & (x_arr <= FOLIO_GROOVE_FL1)
    u_fl = np.clip((x_arr - FOLIO_GROOVE_FL0) / (FOLIO_GROOVE_FL1 - FOLIO_GROOVE_FL0), 0.0, 1.0)
    z = np.where(m_fl, fl_edge_z - (fl_edge_z - fl_mid_z) * np.sin(math.pi * u_fl), z)

    # Right wall of French-joint channel (16.25 < x < 17.50): steep rise from floor to 3.00mm.
    m_rw = (x_arr > FOLIO_GROOVE_FL1) & (x_arr < FOLIO_GROOVE_X1)
    t_rw = np.clip((x_arr - FOLIO_GROOVE_FL1) / (FOLIO_GROOVE_X1 - FOLIO_GROOVE_FL1), 0.0, 1.0)
    z = np.where(m_rw, fl_edge_z + (FOLIO_Z_BOARD - fl_edge_z) * t_rw, z)

    # 3 crisp micro-ribs on the raised spine hub at x = 4.5, 8.5, 12.5:
    ramp_y = smoothstep(FOLIO_RIB_Y_MIN, FOLIO_RIB_Y_MIN + FOLIO_RIB_RAMP, y_arr) * smoothstep(
        FOLIO_RIB_Y_MAX, FOLIO_RIB_Y_MAX - FOLIO_RIB_RAMP, y_arr
    )
    rib_dz = np.zeros_like(x_arr, dtype=np.float64)
    for x_r, h_r in zip(FOLIO_RIB_XS, FOLIO_RIB_HEIGHTS):
        adx = np.abs(x_arr - x_r)
        # Crisp flat-topped / triangular machined rib (width 1.10px -> +/-0.55px).
        prof = np.clip(1.0 - adx / FOLIO_RIB_HALF_W, 0.0, 1.0)
        rib_dz = np.maximum(rib_dz, h_r * prof)

    return (z + rib_dz * ramp_y).astype(np.float64)


def build_folio_solid_mesh(name, contour, inward):
    """
    Build a watertight 3D V3 architectural folio cover in BMesh:
      - Exact V3 FOLDER_SHAPE_PATH outer silhouette (`x = 0..235, y = 0..340, r_L=2.5, r_R=4.5`)
      - Exact 0.90 local-px 45° diamond-cut CNC chamfer around the entire perimeter
      - Raised x = 0..14 bound spine hub (+0.80mm proud) with 3 crisp micro-ribs (4.5, 8.5, 12.5)
      - Deep x = 14..17.5 French-joint / hinge channel groove
      - 100% dead-flat cover board (x = 17.5..234.1) at exact z = 2.10mm
    """
    n_c = len(contour)
    c_chamfer = contour + FOLIO_CHAMFER_W * inward
    z_ch = eval_folio_top_z(c_chamfer[:, 0], c_chamfer[:, 1])
    z_mid = np.maximum(0.05, z_ch - FOLIO_CHAMFER_W)  # exact 45.0° chamfer everywhere!

    # Dense structured spine grid covering x = 1.25..17.85 (all 3 ribs + French-joint channel +
    # clean flat landing at x = 17.85 where it joins the dead-flat board cap).
    spine_xs = np.unique(
        np.concatenate([
            np.array([1.25, 2.50, 3.60]),
            np.array([3.95, 4.50, 5.05]),       # rib 1 (x = 4.5)
            np.array([6.50, 7.95, 8.50, 9.05]), # rib 2 (x = 8.5)
            np.array([10.50, 11.95, 12.50, 13.05, 13.60]),  # rib 3 (x = 12.5)
            np.array([14.00, 14.35, 14.72, 15.10, 15.40, 15.70, 16.00, 16.30, 16.70, 17.10, 17.50, 17.85]),
        ])
    )
    spine_ys = np.unique(
        np.concatenate([
            np.linspace(1.25, FOLIO_RIB_Y_MIN, 5),
            np.linspace(FOLIO_RIB_Y_MIN, FOLIO_RIB_Y_MIN + FOLIO_RIB_RAMP, 9),
            np.linspace(FOLIO_RIB_Y_MIN + FOLIO_RIB_RAMP, FOLIO_RIB_Y_MAX - FOLIO_RIB_RAMP, 82),
            np.linspace(FOLIO_RIB_Y_MAX - FOLIO_RIB_RAMP, FOLIO_RIB_Y_MAX, 9),
            np.linspace(FOLIO_RIB_Y_MAX, FOLDER_H - 1.25, 5),
        ])
    )
    gX, gY = np.meshgrid(spine_xs, spine_ys)
    g_sdf = front_cover_sdf(gX, gY)
    vert_in = g_sdf <= -1.25
    quad_keep = vert_in[:-1, :-1] & vert_in[1:, :-1] & vert_in[1:, 1:] & vert_in[:-1, 1:]
    quad_keep, spine_loop_rc = extract_quad_boundary_loop(quad_keep)
    gZ = eval_folio_top_z(gX, gY)

    bm = bmesh.new()

    # 1. Outer perimeter rings: bottom (z=0.0), chamfer base (z_mid), chamfer top (z_ch).
    v_bot = [bm.verts.new(local_to_blender(contour[i, 0], contour[i, 1], 0.0)) for i in range(n_c)]
    v_mid = [
        bm.verts.new(local_to_blender(contour[i, 0], contour[i, 1], float(z_mid[i])))
        for i in range(n_c)
    ]
    v_ch = [
        bm.verts.new(local_to_blender(c_chamfer[i, 0], c_chamfer[i, 1], float(z_ch[i])))
        for i in range(n_c)
    ]

    # 2. Spine structured grid vertices & quads.
    qh, qw = quad_keep.shape
    used_grid = np.zeros_like(vert_in, dtype=bool)
    used_grid[:-1, :-1] |= quad_keep
    used_grid[1:, :-1] |= quad_keep
    used_grid[1:, 1:] |= quad_keep
    used_grid[:-1, 1:] |= quad_keep

    spine_v = {}
    for r in range(gX.shape[0]):
        for c in range(gX.shape[1]):
            if used_grid[r, c]:
                spine_v[(r, c)] = bm.verts.new(
                    local_to_blender(float(gX[r, c]), float(gY[r, c]), float(gZ[r, c]))
                )

    for r in range(qh):
        for c in range(qw):
            if quad_keep[r, c]:
                bm.faces.new((
                    spine_v[(r, c)],
                    spine_v[(r + 1, c)],
                    spine_v[(r + 1, c + 1)],
                    spine_v[(r, c + 1)],
                ))

    # 3. Vertical side walls (z=0..z_mid) and exact 45° CNC chamfer strip (z_mid..z_ch).
    for i in range(n_c):
        j = (i + 1) % n_c
        bm.faces.new((v_bot[i], v_bot[j], v_mid[j], v_mid[i]))
        bm.faces.new((v_mid[i], v_mid[j], v_ch[j], v_ch[i]))

    # 4. Bottom flat cap at z = 0.0 (-Z outward).
    bot_2d = [Vector(((p[0] - FOLDER_W * 0.5) * UNIT, -(p[1] - FOLDER_H * 0.5) * UNIT)) for p in contour]
    bot_tris = cdt_triangulate_polygon(bot_2d, hole_2d=None, sign_z=-1.0)
    for a, b, c in bot_tris:
        bm.faces.new((v_bot[a], v_bot[b], v_bot[c]))

    # 5. Top board & thin spine collar bridging C_chamfer (CCW) to spine boundary loop (CW hole).
    #    Every vertex at x >= 17.85 lies at exact z = FOLIO_Z_BOARD (2.10mm) -> 100% dead-flat!
    spine_loop_cw = spine_loop_rc[::-1]
    hole_verts = [spine_v[rc] for rc in spine_loop_cw]
    hole_2d = [
        Vector(((float(gX[r, c]) - FOLDER_W * 0.5) * UNIT, -(float(gY[r, c]) - FOLDER_H * 0.5) * UNIT))
        for r, c in spine_loop_cw
    ]
    outer_2d = [Vector(((p[0] - FOLDER_W * 0.5) * UNIT, -(p[1] - FOLDER_H * 0.5) * UNIT)) for p in c_chamfer]
    top_tris = cdt_triangulate_polygon(outer_2d, hole_2d=hole_2d, sign_z=+1.0)
    top_pool = v_ch + hole_verts
    for a, b, c in top_tris:
        bm.faces.new((top_pool[a], top_pool[b], top_pool[c]))

    bm.edges.ensure_lookup_table()
    # Explicitly mark outer perimeter chamfer boundary loops sharp so flat board stays 100% dead-flat.
    ch_set = set(v_ch)
    mid_set = set(v_mid)
    bot_set = set(v_bot)
    sharp_edges = []
    for e in bm.edges:
        v0, v1 = e.verts
        if (v0 in ch_set and v1 in ch_set) or (v0 in mid_set and v1 in mid_set) or (
            v0 in bot_set and v1 in bot_set
        ):
            sharp_edges.append(e)

    # Angle threshold 10° keeps smooth curved corner chamfers silky while keeping ribs,
    # French-joint channel walls, and flat board edges razor-crisp!
    return finalize_hard_surface_object(
        name, bm, sharp_angle_rad=math.radians(10.0), extra_sharp_edges=sharp_edges
    )


def eval_folio_flute_mask(X, Y):
    """
    Crisp B-channel spine feature mask for V3 folio cover:
      - 1.00 on center micro-rib (x = 8.5)
      - 0.75 on flanking micro-ribs (x = 4.5, 12.5)
      - 0.55 on French-joint hinge channel walls (x = 14.0..17.5) so metal catches machined
        channel sheen while leather/kraft exclude the groove from outer cut-rim highlights
      - 0.00 everywhere on the dead-flat cover board (x > 17.8) and outer 0.9px chamfer
    """
    ramp_y = smoothstep(FOLIO_RIB_Y_MIN, FOLIO_RIB_Y_MIN + FOLIO_RIB_RAMP, Y) * smoothstep(
        FOLIO_RIB_Y_MAX, FOLIO_RIB_Y_MAX - FOLIO_RIB_RAMP, Y
    )
    rib_c = smoothstep(0.68, 0.20, np.abs(X - FOLIO_RIB_XS[1])) * 1.00
    rib_l = smoothstep(0.68, 0.20, np.abs(X - FOLIO_RIB_XS[0])) * 0.75
    rib_r = smoothstep(0.68, 0.20, np.abs(X - FOLIO_RIB_XS[2])) * 0.75
    ribs = np.maximum.reduce([rib_c, rib_l, rib_r]) * ramp_y

    groove_y = smoothstep(1.2, 2.8, Y) * smoothstep(FOLDER_H - 1.2, FOLDER_H - 2.8, Y)
    groove_band = smoothstep(13.8, 14.2, X) * smoothstep(17.7, 17.3, X) * groove_y * 0.55

    return np.clip(np.maximum(ribs, groove_band), 0.0, 1.0).astype(np.float32)


def bake_folio_maps():
    print("\n=== Baking V3 Architectural Luxury Folio Cover Maps (folder-folio-maps.webp) ===", flush=True)
    clear_scene()
    scene = bpy.context.scene
    configure_cycles(scene)
    setup_sky_world(scene, strength=0.0)

    contour = build_folder_contour()
    inward = compute_inward_normals(contour)

    # Real 3D watertight precision folio plate + desk bounce plane at z = 0.
    board = build_folio_solid_mesh("FolioHardSurfacePlate", contour, inward)
    add_desk_bounce_plane("DeskBounce", z_local=0.0)

    setup_ortho_camera(scene, 0.0, 0.0, FOLDER_W, FOLDER_H, density=2)
    pw, ph = int(FOLDER_W * 2), int(FOLDER_H * 2)

    # Pass 1: Cycles Raw 3D normals (`Geometry.Normal` + tight 0.14px `ShaderNodeBevel`).
    norm_mat = make_desk_normal_material(
        "FolioNormMat", bevel_radius=0.14 * UNIT, bevel_samples=16
    )
    board.data.materials.clear()
    board.data.materials.append(norm_mat)
    n_exr = render_exr(scene, "folio_norm", samples=32 if PREVIEW else 64, denoise=False)

    # Pass 2: Genuine Cycles ray-traced Ambient Occlusion (64 samples):
    #   - Micro-crevice AO inside the deep French-joint channel (x=14..17.5 -> ~0.52) and
    #     between the 3 spine micro-ribs
    #   - Exact 1.00 across the dead-flat board face (x=17.5..234.1)
    ao_micro_mat = make_ao_emission_material(
        "FolioMicroAo", distance=8.5 * UNIT, samples=16, only_local=True
    )
    board.data.materials.clear()
    board.data.materials.append(ao_micro_mat)
    mao_exr = render_exr(scene, "folio_micro_ao", samples=32 if PREVIEW else 64, denoise=False)

    ao_wide_mat = make_ao_emission_material(
        "FolioWideAo", distance=12.0 * UNIT, samples=16, only_local=False
    )
    board.data.materials.clear()
    board.data.materials.append(ao_wide_mat)
    wao_exr = render_exr(scene, "folio_wide_ao", samples=32 if PREVIEW else 64, denoise=False)

    # Exact 2x pixel-center spine flute/rib mask across 240 x 340 UV frame.
    px_x = (np.arange(pw) + 0.5) * (FOLDER_W / pw)
    px_y = (np.arange(ph) + 0.5) * (FOLDER_H / ph)
    pX, pY = np.meshgrid(px_x, px_y)
    p_sdf = front_cover_sdf(pX, pY)
    p_flute = eval_folio_flute_mask(pX, pY)

    alpha = np.clip(n_exr[..., 3], 0.0, 1.0)
    valid = alpha > 0.75
    n_unpremul = np.clip(n_exr[..., :3] / np.maximum(alpha[..., None], 1e-4), 0.0, 1.0)
    # Snap sub-0.1-LSB Cycles float jitter (< 5e-4) around neutral 0.5 -> exact R=128, G=128.
    n_rg = np.where(np.abs(n_unpremul[..., :2] - 0.5) < 5e-4, 0.5, n_unpremul[..., :2])

    ao_micro = np.where(alpha > 0.05, mao_exr[..., 0] / np.maximum(alpha, 1e-4), 1.0)
    ao_wide = np.where(alpha > 0.05, wao_exr[..., 0] / np.maximum(alpha, 1e-4), 1.0)
    ao_combined = np.clip(np.minimum(ao_micro, ao_wide) * 0.65 + ao_micro * 0.35, 0.0, 1.0)

    packed = np.stack([
        np.where(valid, n_rg[..., 0], 0.5),
        np.where(valid, n_rg[..., 1], 0.5),
        np.where(valid, p_flute, 0.0),
        np.where(valid, ao_combined, 1.0),
    ], axis=-1)
    # Dilate all 4 channels 4px outward past x = 235 / y = 0..340 for spotless masked edges.
    packed_dil = dilate_channels(packed, valid, radius=4)

    folio_png = os.path.join(TMP_DIR, "folder-folio-maps.png")
    folio_webp = os.path.join(OUT_DIR, "folder-folio-maps.webp")
    write_png(folio_png, to_u8(packed_dil))
    encode_webp_lossless(folio_png, folio_webp)

    inside_m = p_sdf < -1.0
    flat_row = packed_dil[340, 44:456, :2] * 2.0 - 1.0  # y=170, x=22..228
    groove_ao_min = float(packed_dil[340, 28:36, 3].min())  # x=14..18 French-joint groove AO
    groove_r_left = float(packed_dil[340, 28:31, 0].max())  # left wall (+nx -> R > 0.70)
    groove_r_right = float(packed_dil[340, 32:36, 0].min())  # right wall (-nx -> R < 0.30)
    flat_ao_med = float(np.median(packed_dil[340, 44:456, 3]))
    print(
        f"folder-folio-maps stats: R(nx)=[{packed_dil[inside_m,0].min():.3f},{packed_dil[inside_m,0].max():.3f}] "
        f"G(ny)=[{packed_dil[inside_m,1].min():.3f},{packed_dil[inside_m,1].max():.3f}] "
        f"B(ribs)=[{packed_dil[inside_m,2].min():.3f},{packed_dil[inside_m,2].max():.3f}] "
        f"A(ao)=[{packed_dil[inside_m,3].min():.3f},{packed_dil[inside_m,3].max():.3f}] "
        f"flat_max_|nx|={float(np.abs(flat_row[...,0]).max()):.5f} "
        f"flat_max_|ny|={float(np.abs(flat_row[...,1]).max()):.5f} "
        f"flat_ao={flat_ao_med:.3f}",
        flush=True,
    )
    r_left = float(packed_dil[340, 0, 0])         # x=0.25 (left 45° chamfer)
    r_right = float(packed_dil[340, 469, 0])      # x=234.75 (right 45° chamfer)
    g_top = float(packed_dil[0, 240, 1])          # y=0.25 (top 45° chamfer)
    g_bot = float(packed_dil[679, 240, 1])        # y=339.75 (bottom 45° chamfer)
    print(
        f"folder-folio-maps checks: left_R={r_left:.3f} (<0.32), right_R={r_right:.3f} (>0.68), "
        f"top_G={g_top:.3f} (<0.32), bot_G={g_bot:.3f} (>0.68), "
        f"french_joint=[R_L:{groove_r_left:.3f}, R_R:{groove_r_right:.3f}, AO_min:{groove_ao_min:.3f}]",
        flush=True,
    )
    assert r_right > 0.68 and r_left < 0.32 and g_bot > 0.68 and g_top < 0.32, (
        "45° chamfer normal polarity check failed on folio folder!"
    )
    assert groove_r_left > 0.68 and groove_r_right < 0.32 and 0.42 <= groove_ao_min <= 0.62, (
        f"French-joint groove check failed: R_L={groove_r_left:.3f}, R_R={groove_r_right:.3f}, AO={groove_ao_min:.3f}"
    )
    assert float(np.abs(flat_row[..., 0]).max()) < 0.008 and float(np.abs(flat_row[..., 1]).max()) < 0.008, (
        "Folio interior is not dead flat!"
    )


def main():
    bake_frosted_folder()
    bake_folio_maps()
    print("\n=== All V4 folder Cycles bakes complete! ===", flush=True)
    total_kb = 0.0
    for fname in (
        "folder-frost-maps.webp",
        "folder-frost-prt.webp",
        "folder-frost-lightmap.webp",
        "folder-folio-maps.webp",
    ):
        fpath = os.path.join(OUT_DIR, fname)
        size_kb = os.path.getsize(fpath) / 1024.0
        total_kb += size_kb
        print(f"  {fname:28s}  {size_kb:6.1f} KB", flush=True)
    map_path = os.path.join(OUT_DIR, "streetmap-crease-maps.webp")
    if os.path.exists(map_path):
        map_kb = os.path.getsize(map_path) / 1024.0
        print(f"  {'streetmap-crease-maps.webp':28s}  {map_kb:6.1f} KB", flush=True)
        print(f"  {'TOTAL src/assets/folders':28s}  {total_kb + map_kb:6.1f} KB (budget < 95.0 KB)", flush=True)


if __name__ == "__main__":
    main()
