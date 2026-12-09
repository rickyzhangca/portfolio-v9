"""
Offline Blender 5.2 Cycles baking pipeline for the "Moss World" feature.

Imports the unpacked 12.9-inch Silver iPad Pro USDZ (stripping the Magic Keyboard
branch `FHGjtyDuBEfGhTR` and keeping `aUIAxSkrLcAdaqB`), sculpts a photorealistic
wet forest volcanic basalt cradle boulder with flanking cobbles and organic forest
humus skirt, pre-samples 45,000 botanical cushion moss spawn points, bakes five
Cycles Metal GPU maps (albedo/roughness, WebGPU world-space normals, dappled sun
GI, forest sky GI, and iPad screen emission transfer), writes the WebGPU binary
bundle + manifest into `src/assets/moss-world/`, and renders a 1440x900 58mm f/2.0
Cycles beauty reference shot.

Usage:
  /opt/homebrew/bin/blender -b --factory-startup --python tools/blender/moss-world-bake.py -- \
    [--usdz /tmp/ipad-pro-model/source/ipad_pro_12_9in_silver_6gen_magic_keyboard_white_wifi_ios15.usdz] \
    [--out src/assets/moss-world] \
    [--reference tools/blender/moss-cycles-reference.png] \
    [--samples 64] [--gi-samples 96] [--beauty-samples 96] [--cpu]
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

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(flag, default):
    if flag in ARGS:
        idx = ARGS.index(flag)
        if idx + 1 < len(ARGS):
            return ARGS[idx + 1]
    return default


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))

DEFAULT_USDZ = "/tmp/ipad-pro-model/source/ipad_pro_12_9in_silver_6gen_magic_keyboard_white_wifi_ios15.usdz"
FALLBACK_ZIP = "/Users/rickyzhangca/Downloads/ipad-pro-pre-2025.zip"
SCREEN_IMAGE_PATH = os.path.join(REPO_ROOT, "src/assets/fun-projects/content/fpsr.webp")

USDZ_PATH = opt("--usdz", DEFAULT_USDZ)
OUT_DIR = opt("--out", os.path.join(REPO_ROOT, "src/assets/moss-world"))
TMP_DIR = opt("--tmp", os.path.join(SCRIPT_DIR, ".moss-bake-tmp"))
REFERENCE_PATH = opt("--reference", os.path.join(SCRIPT_DIR, "moss-cycles-reference.png"))
KEEP_TMP = "--keep-tmp" in ARGS
USE_CPU = "--cpu" in ARGS
SKIP_BEAUTY = "--skip-beauty" in ARGS

ALBEDO_SAMPLES = int(opt("--samples", "16"))
GI_SAMPLES = int(opt("--gi-samples", "96"))
BEAUTY_SAMPLES = int(opt("--beauty-samples", "96"))

CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"

# Radiance encoding ceilings (decoded in WebGPU as: pow(sample, 2.0) * MAX_*_RADIANCE)
MAX_SUN_RADIANCE = 3.5
MAX_SKY_RADIANCE = 1.5
MAX_SCREEN_RADIANCE = 1.5

MOSS_SPAWN_COUNT = 45_000
RNG_SEED = 20260409

# iPad Pro target pose in WebGPU Right-Handed Y-Up space (+X right, +Y up, +Z toward viewer)
IPAD_SCREEN_CENTER_WG = Vector((0.0, 0.135, 0.020))
IPAD_TILT_BACK_DEG = 28.0
IPAD_YAW_DEG = -4.0  # slight turn so normal ~ (-0.0616, 0.4695, 0.8808)

# Sun direction in WebGPU Y-Up space (vector pointing FROM scene TOWARD sun)
SUN_DIR_WG = Vector((-0.58, 0.72, -0.38)).normalized()
SUN_COLOR = (1.0, 0.93, 0.78)
SUN_ANGLE_DEG = 2.2
SUN_STRENGTH = 4.8

# Hero 58mm camera in WebGPU Y-Up space (frames iPad slightly left of center ~40% x)
HERO_CAM_POS_WG = Vector((-0.042, 0.345, 0.935))
HERO_CAM_TARGET_WG = Vector((0.068, 0.125, 0.010))
HERO_CAM_LENS_MM = 58.0
HERO_CAM_SENSOR_W_MM = 36.0
HERO_CAM_FSTOP = 2.0

# ---------------------------------------------------------------------------
# Coordinate conversion helpers
# Blender: +X right, -Y toward camera, +Z up
# WebGPU:  +X right, +Y up, +Z toward camera
# Det([[1,0,0],[0,0,1],[0,-1,0]]) = +1 -> right-handed, preserves triangle winding
# ---------------------------------------------------------------------------


def b2w_vec(v):
    return Vector((float(v[0]), float(v[2]), float(-v[1])))


def w2b_vec(v):
    return Vector((float(v[0]), float(-v[2]), float(v[1])))


def b2w_np(arr):
    out = np.empty_like(arr)
    out[..., 0] = arr[..., 0]
    out[..., 1] = arr[..., 2]
    out[..., 2] = -arr[..., 1]
    return out


def w2b_np(arr):
    out = np.empty_like(arr)
    out[..., 0] = arr[..., 0]
    out[..., 1] = -arr[..., 2]
    out[..., 2] = arr[..., 1]
    return out


# ---------------------------------------------------------------------------
# PNG / WebP & image encoding utilities
# ---------------------------------------------------------------------------


def write_png(path, arr_u8):
    h, w, c = arr_u8.shape
    color_type = {1: 0, 3: 2, 4: 6}[c]
    raw = b"".join(b"\x00" + arr_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(raw, 6))
            + chunk(b"IEND", b"")
        )


def encode_webp(png_path, webp_path, *flags):
    subprocess.run([CWEBP, *flags, "-quiet", png_path, "-o", webp_path], check=True)


def linear_to_srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-12), 1.0 / 2.4) - 0.055)


def to_u8(x):
    return np.clip(np.rint(x * 255.0), 0.0, 255.0).astype(np.uint8)


def image_to_np_top_down(bl_img):
    """Read a Blender Image into a float32 (H, W, 4) array flipped to top-down row order."""
    w, h = bl_img.size[0], bl_img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    bl_img.pixels.foreach_get(buf)
    arr = buf.reshape((h, w, 4))
    return np.ascontiguousarray(arr[::-1])


# ---------------------------------------------------------------------------
# Fast vectorized 3D deterministic value/gradient noise & fBm (NumPy)
# ---------------------------------------------------------------------------


def _hash3(ix, iy, iz, seed=0):
    h = (
        ix * np.int64(374761393)
        + iy * np.int64(668265263)
        + iz * np.int64(2147483647)
        + np.int64(seed * 1274126177)
    )
    h = (h ^ (h >> np.int64(13))) * np.int64(1274126177)
    h = h ^ (h >> np.int64(16))
    return (h & np.int64(0xFFFFFF)).astype(np.float64) / float(0x1000000)


def value_noise_3d(pts, scale=1.0, seed=0):
    p = pts * scale
    i = np.floor(p).astype(np.int64)
    f = p - i
    u = f * f * (3.0 - 2.0 * f)
    ix, iy, iz = i[..., 0], i[..., 1], i[..., 2]
    ux, uy, uz = u[..., 0], u[..., 1], u[..., 2]

    c000 = _hash3(ix, iy, iz, seed)
    c100 = _hash3(ix + 1, iy, iz, seed)
    c010 = _hash3(ix, iy + 1, iz, seed)
    c110 = _hash3(ix + 1, iy + 1, iz, seed)
    c001 = _hash3(ix, iy, iz + 1, seed)
    c101 = _hash3(ix + 1, iy, iz + 1, seed)
    c011 = _hash3(ix, iy + 1, iz + 1, seed)
    c111 = _hash3(ix + 1, iy + 1, iz + 1, seed)

    c00 = c000 + (c100 - c000) * ux
    c10 = c010 + (c110 - c010) * ux
    c01 = c001 + (c101 - c001) * ux
    c11 = c011 + (c111 - c011) * ux
    c0 = c00 + (c10 - c00) * uy
    c1 = c01 + (c11 - c01) * uy
    return c0 + (c1 - c0) * uz


def fbm_3d(pts, base_scale=4.0, octaves=4, lacunarity=2.05, gain=0.5, seed=0):
    total = np.zeros(pts.shape[:-1], dtype=np.float64)
    amp = 1.0
    norm = 0.0
    freq = base_scale
    for o in range(octaves):
        total += (value_noise_3d(pts, freq, seed + o * 17) * 2.0 - 1.0) * amp
        norm += amp
        amp *= gain
        freq *= lacunarity
    return total / norm


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# Cycles & scene configuration
# ---------------------------------------------------------------------------


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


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
    print(f"[cycles] device={scene.cycles.device}", flush=True)
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Punchy"
    except TypeError:
        scene.view_settings.look = "None"


# ---------------------------------------------------------------------------
# Step 1: Import & position iPad Pro 12.9-inch assembly
# ---------------------------------------------------------------------------


def ensure_usdz_path():
    if os.path.isfile(USDZ_PATH):
        return USDZ_PATH
    if os.path.isfile(FALLBACK_ZIP):
        extract_dir = os.path.join(TMP_DIR, "ipad-pro-model")
        os.makedirs(extract_dir, exist_ok=True)
        print(f"[ipad] extracting {FALLBACK_ZIP} -> {extract_dir}", flush=True)
        with zipfile.ZipFile(FALLBACK_ZIP, "r") as zf:
            zf.extractall(extract_dir)
        for root_dir, _, files in os.walk(extract_dir):
            for fname in files:
                if fname.endswith(".usdz"):
                    return os.path.join(root_dir, fname)
    raise FileNotFoundError(f"USDZ not found at {USDZ_PATH} and fallback {FALLBACK_ZIP} unavailable")


def collect_descendants(obj):
    out = [obj]
    for child in obj.children:
        out.extend(collect_descendants(child))
    return out


def import_and_place_ipad():
    usdz_file = ensure_usdz_path()
    print(f"[ipad] importing USDZ: {usdz_file}", flush=True)
    bpy.ops.wm.usd_import(filepath=usdz_file)

    # Remove Magic Keyboard branch and anything outside the iPad tablet branch `aUIAxSkrLcAdaqB`
    ipad_root = bpy.data.objects.get("aUIAxSkrLcAdaqB")
    if ipad_root is None:
        raise RuntimeError("Expected iPad root object 'aUIAxSkrLcAdaqB' not found in USDZ")

    # Capture world transform BEFORE removing parent (which carries the USD 0.01 cm->m scale)
    bpy.context.view_layer.update()
    saved_root_mw = ipad_root.matrix_world.copy()

    keep_objs = set(collect_descendants(ipad_root))
    removed = 0
    for obj in list(bpy.data.objects):
        if obj not in keep_objs:
            bpy.data.objects.remove(obj, do_unlink=True)
            removed += 1
    ipad_root.parent = None
    ipad_root.matrix_world = saved_root_mw
    print(f"[ipad] removed {removed} non-tablet objects (including Magic Keyboard FHGjtyDuBEfGhTR)", flush=True)

    bpy.context.view_layer.update()

    screen_obj = bpy.data.objects.get("lINRlMVQacpcRLy")
    if screen_obj is None:
        raise RuntimeError("Expected active screen mesh 'lINRlMVQacpcRLy' not found")

    # Measure current screen basis in Blender world space
    mw_s = screen_obj.matrix_world.copy()
    s_pts = [mw_s @ v.co for v in screen_obj.data.vertices]
    s_center0 = Vector((
        0.5 * (min(p.x for p in s_pts) + max(p.x for p in s_pts)),
        0.5 * (min(p.y for p in s_pts) + max(p.y for p in s_pts)),
        0.5 * (min(p.z for p in s_pts) + max(p.z for p in s_pts)),
    ))
    n0 = (mw_s.to_3x3().inverted_safe().transposed() @ screen_obj.data.polygons[0].normal).normalized()
    # Screen right is along +X in current orientation; orthogonalize cleanly
    r0 = Vector((1.0, 0.0, 0.0))
    r0 = (r0 - n0 * r0.dot(n0)).normalized()
    u0 = n0.cross(r0).normalized()
    if u0.z < 0:
        u0 = -u0
        r0 = u0.cross(n0).normalized()

    # Target screen basis in WebGPU Y-Up space:
    # Unrotated landscape screen faces +Z with normal (0, sin(tilt), cos(tilt))
    tilt = math.radians(IPAD_TILT_BACK_DEG)
    yaw = math.radians(IPAD_YAW_DEG)
    # Rotation around WebGPU +Y by yaw
    cy, sy = math.cos(yaw), math.sin(yaw)

    def rot_y_wg(v):
        return Vector((cy * v.x + sy * v.z, v.y, -sy * v.x + cy * v.z))

    n_t_wg = rot_y_wg(Vector((0.0, math.sin(tilt), math.cos(tilt)))).normalized()
    r_t_wg = rot_y_wg(Vector((1.0, 0.0, 0.0))).normalized()
    u_t_wg = n_t_wg.cross(r_t_wg).normalized()
    if u_t_wg.y < 0:
        u_t_wg = -u_t_wg

    # Convert target basis to Blender space
    n_t_bl = w2b_vec(n_t_wg).normalized()
    r_t_bl = w2b_vec(r_t_wg).normalized()
    u_t_bl = w2b_vec(u_t_wg).normalized()
    c_t_bl = w2b_vec(IPAD_SCREEN_CENTER_WG)

    # Rigid delta transform M_delta: R_delta = B_target @ B_src^T
    b_src = Matrix((
        (r0.x, u0.x, n0.x),
        (r0.y, u0.y, n0.y),
        (r0.z, u0.z, n0.z),
    ))
    b_dst = Matrix((
        (r_t_bl.x, u_t_bl.x, n_t_bl.x),
        (r_t_bl.y, u_t_bl.y, n_t_bl.y),
        (r_t_bl.z, u_t_bl.z, n_t_bl.z),
    ))
    r_delta = b_dst @ b_src.transposed()
    t_delta = c_t_bl - (r_delta @ s_center0)
    m_delta = r_delta.to_4x4()
    m_delta.translation = t_delta

    ipad_root.matrix_world = m_delta @ ipad_root.matrix_world
    bpy.context.view_layer.update()

    # Re-measure exact screen basis and dimensions in WebGPU space after transform
    mw_s = screen_obj.matrix_world.copy()
    s_pts_wg = [b2w_vec(mw_s @ v.co) for v in screen_obj.data.vertices]
    s_center_wg = Vector((
        0.5 * (min(p.x for p in s_pts_wg) + max(p.x for p in s_pts_wg)),
        0.5 * (min(p.y for p in s_pts_wg) + max(p.y for p in s_pts_wg)),
        0.5 * (min(p.z for p in s_pts_wg) + max(p.z for p in s_pts_wg)),
    ))
    lxs = [(p - s_center_wg).dot(r_t_wg) for p in s_pts_wg]
    lys = [(p - s_center_wg).dot(u_t_wg) for p in s_pts_wg]
    screen_half_w = 0.5 * (max(lxs) - min(lxs))
    screen_half_h = 0.5 * (max(lys) - min(lys))

    # Measure full outer aluminum shell dimensions in iPad local frame
    ipad_meshes = [o for o in collect_descendants(ipad_root) if o.type == "MESH"]
    all_lx, all_ly, all_lz = [], [], []
    for o in ipad_meshes:
        mw = o.matrix_world
        for v in o.data.vertices:
            pw = b2w_vec(mw @ v.co) - s_center_wg
            all_lx.append(pw.dot(r_t_wg))
            all_ly.append(pw.dot(u_t_wg))
            all_lz.append(pw.dot(n_t_wg))
    outer_min = Vector((min(all_lx), min(all_ly), min(all_lz)))
    outer_max = Vector((max(all_lx), max(all_ly), max(all_lz)))

    # Normalize & fix screen UVs ('st') directly from world projection:
    # In Blender UV space: u=0..1 left-to-right (+screenRight), v_blender=0..1 bottom-to-top (+screenUp)
    # When exported to WebGPU with v_webgpu = 1.0 - v_blender:
    # u=0..1 strictly left-to-right, v_webgpu=0..1 strictly top-to-bottom!
    uv_layer = screen_obj.data.uv_layers.get("st") or screen_obj.data.uv_layers.new(name="st")
    min_lx, max_lx = min(lxs), max(lxs)
    min_ly, max_ly = min(lys), max(lys)
    for poly in screen_obj.data.polygons:
        for li in poly.loop_indices:
            vi = screen_obj.data.loops[li].vertex_index
            pw = b2w_vec(mw_s @ screen_obj.data.vertices[vi].co) - s_center_wg
            u_val = (pw.dot(r_t_wg) - min_lx) / (max_lx - min_lx)
            v_bl = (pw.dot(u_t_wg) - min_ly) / (max_ly - min_ly)
            uv_layer.data[li].uv = (float(np.clip(u_val, 0.0, 1.0)), float(np.clip(v_bl, 0.0, 1.0)))

    screen_frame = {
        "center": s_center_wg,
        "right": r_t_wg,
        "up": u_t_wg,
        "normal": n_t_wg,
        "half_w": float(screen_half_w),
        "half_h": float(screen_half_h),
        "outer_min": outer_min,
        "outer_max": outer_max,
    }
    print(
        f"[ipad] placed center_wg={tuple(round(x,4) for x in s_center_wg)} "
        f"normal_wg={tuple(round(x,4) for x in n_t_wg)} "
        f"screen={screen_half_w*2000:.1f}x{screen_half_h*2000:.1f}mm "
        f"outer={(outer_max.x-outer_min.x)*1000:.1f}x{(outer_max.y-outer_min.y)*1000:.1f}x{(outer_max.z-outer_min.z)*1000:.1f}mm",
        flush=True,
    )
    return ipad_root, screen_obj, ipad_meshes, screen_frame


# ---------------------------------------------------------------------------
# Step 2: Clean PBR materials for the iPad Pro (Cycles + WebGPU metadata)
# ---------------------------------------------------------------------------

IPAD_MATERIALS = [
    {"id": 0, "name": "screen", "baseColor": [0.012, 0.013, 0.015], "metallic": 0.0, "roughness": 0.035},
    {"id": 1, "name": "bezel", "baseColor": [0.010, 0.011, 0.013], "metallic": 0.0, "roughness": 0.045},
    {"id": 2, "name": "aluminum", "baseColor": [0.855, 0.865, 0.880], "metallic": 0.96, "roughness": 0.24},
    {"id": 3, "name": "mirrorMetal", "baseColor": [0.86, 0.87, 0.89], "metallic": 1.0, "roughness": 0.04},
    {"id": 4, "name": "antenna", "baseColor": [0.76, 0.77, 0.78], "metallic": 0.05, "roughness": 0.42},
    {"id": 5, "name": "darkHardware", "baseColor": [0.035, 0.038, 0.045], "metallic": 0.35, "roughness": 0.38},
]

# Skip tiny hidden internal lens elements and micro-text decals to stay crisp at ~15k-18k tris
IPAD_SKIP_MESHES = {
    # 10 tiny 2mm circular internal camera lens glass discs (2368 tris, mostly rear-facing)
    "dBPwXkQxupTERku",
    "DLUSVhlXgeXAAJV",
    "GsfqPianiVlzFMx",
    "LFmDqKFdxroPsQS",
    "lhKvyQflwPAEKqC",
    "NERAdLkeOBXBSqD",
    "nqsFsgnVgNoWqkG",
    "suPuejUbLJSwzkM",
    "tpZdvfXBAaQFfJt",
    "YaFUWwcdKQqKvuV",
    # Rear FCC micro-text & connector pins (1696 tris, hidden against boulder)
    "VYzTpdUYwWOxEYx",
    # Internal deep speaker tube liners (4319 tris; outer openings remain on MgsjWRhvAemtiEW)
    "TIJzryhsYxTWWgb",
}


def classify_ipad_mesh(name):
    if name == "lINRlMVQacpcRLy":
        return 0  # screen
    if name in {"CsqdDbKscLBeQFE", "DaWDmGLdiPSnUbV", "cRjFgDcqHNBHOBf", "ghOmMtovfiiDayv", "GqGYcCgmPHmzPDM", "mLVaMuEpZOxzPwm"}:
        return 1  # bezel / glass
    if name in {"advDPwlutjQnSHE", "wHsHHOTaFGImrlA"}:
        return 2  # CNC silver aluminum
    if name in {"FyRaSrDeuYIkjJL", "QAWcqwRspDYoCIq", "ZvydWRzSzWuHhsj", "UtyuNUeAgDvRPko"}:
        return 3  # mirror metal / Apple logo
    if name == "xIOBrSKzoWmYkes":
        return 4  # antenna strips
    return 5  # dark hardware / ports / sensors


def assign_ipad_materials(ipad_meshes):
    bl_mats = {}
    for spec in IPAD_MATERIALS:
        m = bpy.data.materials.new(f"iPad_{spec['name']}")
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bc = spec["baseColor"]
        bsdf.inputs["Base Color"].default_value = (bc[0], bc[1], bc[2], 1.0)
        bsdf.inputs["Metallic"].default_value = spec["metallic"]
        bsdf.inputs["Roughness"].default_value = spec["roughness"]
        if spec["id"] in (0, 1):
            bsdf.inputs["IOR"].default_value = 1.52
            if "Coat Weight" in bsdf.inputs:
                bsdf.inputs["Coat Weight"].default_value = 0.85
                bsdf.inputs["Coat Roughness"].default_value = 0.02
        bl_mats[spec["id"]] = m

    for obj in ipad_meshes:
        mid = classify_ipad_mesh(obj.name)
        obj.data.materials.clear()
        obj.data.materials.append(bl_mats[mid])
        # Keep smooth shading on curved CNC edges
        for p in obj.data.polygons:
            p.use_smooth = True
    return bl_mats


# ---------------------------------------------------------------------------
# Step 3: Sculpt photorealistic wet volcanic basalt boulder, cobbles & skirt
# ---------------------------------------------------------------------------


def make_icosphere_np(subdivisions=5):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    verts = np.array([[v.co.x, v.co.y, v.co.z] for v in bm.verts], dtype=np.float64)
    tris = np.array([[v.index for v in f.verts] for f in bm.faces], dtype=np.int32)
    bm.free()
    return verts, tris


def voronoi_cleavage_3d(pts, centers):
    """Return F1, F2, and (F2-F1) edge distance for 3D Voronoi cells."""
    # pts: (N, 3), centers: (K, 3)
    diff = pts[:, None, :] - centers[None, :, :]
    d2 = np.sum(diff * diff, axis=-1)
    part = np.partition(d2, 1, axis=1)
    f1 = np.sqrt(np.maximum(part[:, 0], 1e-12))
    f2 = np.sqrt(np.maximum(part[:, 1], 1e-12))
    return f1, f2, f2 - f1


def sculpt_hero_boulder(sf):
    """Build the asymmetric ~0.76m x 0.58m x 0.26m fractured basalt cradle boulder."""
    rng = np.random.default_rng(RNG_SEED + 101)
    unit_v, tris = make_icosphere_np(subdivisions=6)  # 20,480 tris

    # Base asymmetric ellipsoid in WebGPU Y-Up coords:
    # Wider on +X for balanced composition, taller basalt shoulder behind iPad (-Z)
    # and a natural lower stepped terrace in front (+Z) where the iPad bottom edge seats
    pts = np.empty_like(unit_v)
    pts[:, 0] = unit_v[:, 0] * 0.40 + 0.04
    pts[:, 2] = unit_v[:, 2] * 0.30 - 0.03
    # Natural amphitheater slope: higher in back (-Z ~ 0.22m), lower front terrace (+Z ~ 0.07m)
    back_slope = smoothstep(0.16, -0.18, pts[:, 2])
    y_raw = unit_v[:, 1]
    top_scale = 0.095 + 0.140 * back_slope
    pts[:, 1] = np.where(y_raw >= 0.0, y_raw * top_scale, y_raw * 0.065) + 0.012

    # Sculpt bold back basalt shoulder behind the iPad's upper-left back + right flanking shelf
    shoulder = np.exp(-(((pts[:, 0] + 0.07) / 0.23) ** 2 + ((pts[:, 2] + 0.14) / 0.14) ** 2))
    right_shelf = np.exp(-(((pts[:, 0] - 0.25) / 0.21) ** 2 + ((pts[:, 2] + 0.01) / 0.19) ** 2))
    front_lip = np.exp(-(((pts[:, 0] + 0.00) / 0.22) ** 2 + ((pts[:, 2] - 0.13) / 0.10) ** 2))
    above = smoothstep(-0.02, 0.05, pts[:, 1])
    pts[:, 1] += above * (0.072 * shoulder + 0.058 * right_shelf + 0.012 * front_lip)

    # Geological strata shelves: crisper fractured volcanic basalt bedding planes
    strata_coord = (pts[:, 1] + 0.09 * pts[:, 0] - 0.06 * pts[:, 2]) * 20.0
    strata_frac = strata_coord - np.floor(strata_coord)
    strata_step = np.floor(strata_coord) + smoothstep(0.12, 0.72, strata_frac)
    strata_delta = (strata_step - strata_coord) / 20.0
    pts[:, 1] += above * strata_delta * 0.78

    # Voronoi cleavage planes for crisp fractured basalt facets and deep mossy crevices
    v_centers = rng.uniform([-0.48, -0.05, -0.36], [0.52, 0.30, 0.34], size=(28, 3))
    f1, f2, edge = voronoi_cleavage_3d(pts, v_centers)
    crevice = 1.0 - smoothstep(0.0, 0.032, edge)
    facet_push = (f1 - 0.13) * 0.125 - crevice * 0.032
    radial_dir = unit_v / np.maximum(np.linalg.norm(unit_v, axis=1, keepdims=True), 1e-6)
    pts += radial_dir * (facet_push[:, None] * (0.45 + 0.55 * above[:, None]))

    # Multi-scale 3D fBm weathered volcanic stone relief
    n_macro = fbm_3d(pts, base_scale=4.5, octaves=4, seed=11)
    n_med = fbm_3d(pts, base_scale=12.5, octaves=3, seed=37)
    n_fine = fbm_3d(pts, base_scale=28.0, octaves=2, seed=71)
    pts += radial_dir * (n_macro * 0.026 + n_med * 0.010 + n_fine * 0.0030)[:, None]

    # Gently depress the immediate foreground zone in front of the iPad screen so
    # foreground moss & stone frame the lower bezel without ever blocking the screen
    fg_clear = (
        (1.0 - smoothstep(0.11, 0.22, np.abs(pts[:, 0] - 0.01)))
        * smoothstep(0.06, 0.13, pts[:, 2])
        * (1.0 - smoothstep(0.22, 0.34, pts[:, 2]))
    )
    pts[:, 1] -= fg_clear * 0.024

    # Ground underside neatly below y = -0.035
    pts[:, 1] = np.maximum(pts[:, 1], -0.035)

    # Sculpt physical iPad cradle backrest + seat + strict front-glass clearance!
    pts = apply_ipad_cradle_and_clearance(pts, sf, sculpt_cradle=True, tris=tris)
    return pts, tris


def sculpt_cobble(center_wg, radii_wg, seed_offset):
    rng = np.random.default_rng(RNG_SEED + seed_offset)
    unit_v, tris = make_icosphere_np(subdivisions=4)  # 1,280 tris
    pts = unit_v * np.array(radii_wg, dtype=np.float64)[None, :]
    pts[:, 1] = np.where(pts[:, 1] < 0, pts[:, 1] * 0.45, pts[:, 1])
    pts += np.array(center_wg, dtype=np.float64)[None, :]

    v_centers = rng.uniform(
        np.array(center_wg) - np.array(radii_wg) * 1.4,
        np.array(center_wg) + np.array(radii_wg) * 1.4,
        size=(10, 3),
    )
    f1, _, edge = voronoi_cleavage_3d(pts, v_centers)
    crevice = 1.0 - smoothstep(0.0, 0.028, edge)
    n1 = fbm_3d(pts, base_scale=8.5, octaves=3, seed=seed_offset + 5)
    n2 = fbm_3d(pts, base_scale=22.0, octaves=2, seed=seed_offset + 19)
    radial = unit_v
    pts += radial * ((f1 - 0.11) * 0.06 - crevice * 0.012 + n1 * 0.012 + n2 * 0.003)[:, None]
    pts[:, 1] = np.maximum(pts[:, 1], -0.045)
    return pts, tris


def sculpt_forest_skirt(n_rings=36, n_seg=56, max_r=1.22):
    """Undulating radial forest humus & stone bed with zero rectangular edges (~3,900 tris)."""
    # Non-uniform radial spacing: denser near hero boulder, wider on outer skirt
    t = np.linspace(0.0, 1.0, n_rings)
    rs = max_r * (0.20 * t + 0.80 * (t ** 1.55))
    angles = np.linspace(0.0, 2.0 * math.pi, n_seg, endpoint=False)

    verts = [[0.0, 0.0, 0.0]]
    for r in rs[1:]:
        for a in angles:
            verts.append([r * math.cos(a), 0.0, r * math.sin(a)])
    pts = np.array(verts, dtype=np.float64)

    # Undulating organic forest floor rolling gently down toward perimeter
    r_dist = np.hypot(pts[:, 0], pts[:, 2])
    n_big = fbm_3d(pts, base_scale=1.9, octaves=4, seed=211)
    n_small = fbm_3d(pts, base_scale=7.5, octaves=3, seed=313)
    rim_drop = -0.115 * smoothstep(0.55, max_r, r_dist) ** 1.4
    mound_rise = 0.025 * (1.0 - smoothstep(0.18, 0.68, r_dist))
    pts[:, 1] = -0.008 + mound_rise + rim_drop + n_big * 0.032 + n_small * 0.008

    tris = []
    # Center fan
    for s in range(n_seg):
        s_next = (s + 1) % n_seg
        tris.append((0, 1 + s_next, 1 + s))
    # Concentric quads -> tris (outward +Y normal)
    for ri in range(1, n_rings - 1):
        base0 = 1 + (ri - 1) * n_seg
        base1 = 1 + ri * n_seg
        for s in range(n_seg):
            s_next = (s + 1) % n_seg
            a0, a1 = base0 + s, base0 + s_next
            b0, b1 = base1 + s, base1 + s_next
            tris.append((a0, a1, b1))
            tris.append((a0, b1, b0))
    return pts, np.array(tris, dtype=np.int32)


def apply_ipad_cradle_and_clearance(pts, sf, sculpt_cradle=False, tris=None):
    """
    Shape the natural basalt cradle pocket behind & beneath the iPad AND strictly
    guarantee zero rock geometry protrudes in front of the iPad's front glass/bezel.
    """
    c = np.array(sf["center"], dtype=np.float64)
    r_ax = np.array(sf["right"], dtype=np.float64)
    u_ax = np.array(sf["up"], dtype=np.float64)
    n_ax = np.array(sf["normal"], dtype=np.float64)

    rel = pts - c[None, :]
    lx = rel @ r_ax
    ly = rel @ u_ax
    lz = rel @ n_ax

    hw = float(max(abs(sf["outer_min"].x), abs(sf["outer_max"].x)))  # ~0.140m
    y_bot = float(sf["outer_min"].y)  # ~-0.107m
    y_top = float(sf["outer_max"].y)  # ~+0.107m
    z_back = float(sf["outer_min"].z)  # ~-0.0088m

    if sculpt_cradle:
        # 1. Natural basalt backrest rising smoothly behind the lower 60% of the iPad
        #    so the tablet visibly rests against solid fractured stone (kissing z_back - 1.8mm)
        in_x = 1.0 - smoothstep(hw * 0.72, hw * 1.18, np.abs(lx))
        in_back_y = smoothstep(y_bot - 0.055, y_bot - 0.008, ly) * (1.0 - smoothstep(0.015, 0.085, ly))
        back_zone = (lz < z_back + 0.012) & (lz > -0.14)
        w_back = in_x * in_back_y * smoothstep(-0.14, -0.025, lz)
        target_lz = z_back - 0.0020
        delta_lz = np.where(back_zone & (lz < target_lz), (target_lz - lz) * (0.72 * w_back), 0.0)
        lz = lz + delta_lz

        # 2. Firm basalt cradle seat directly under the bottom aluminum edge
        seat_x = 1.0 - smoothstep(hw * 0.85, hw * 1.25, np.abs(lx))
        seat_z = np.exp(-(((lz - (z_back * 0.5)) / 0.055) ** 2))
        seat_y_band = (ly < y_bot + 0.002) & (ly > y_bot - 0.075)
        target_seat_y = y_bot - 0.0020
        delta_ly = np.where(
            seat_y_band & (ly < target_seat_y),
            (target_seat_y - ly) * (0.78 * seat_x * seat_z),
            0.0,
        )
        ly = ly + delta_ly

        # 3. Low organic mossy basalt front lip just below the bottom aluminum edge
        lip_x = 1.0 - smoothstep(hw * 0.80, hw * 1.22, np.abs(lx))
        lip_z = smoothstep(0.002, 0.022, lz) * (1.0 - smoothstep(0.045, 0.11, lz))
        lip_y_band = (ly < y_bot - 0.004) & (ly > y_bot - 0.075)
        lip_target_y = y_bot - 0.010 + 0.0035 * np.sin(lx * 24.0 + 0.7)
        delta_lip = np.where(
            lip_y_band & (ly < lip_target_y),
            (lip_target_y - ly) * (0.65 * lip_x * lip_z),
            0.0,
        )
        ly = ly + delta_lip

    # 4. STRICT FRONT-GLASS & TABLET-BODY CLEARANCE CARVE:
    #    Keep the entire front terrace strictly below y_bot - 5mm and backrest strictly behind z_back - 2.5mm.
    pad_x = hw + 0.014
    min_back_z = z_back - 0.0025
    front_floor_y = y_bot - 0.0055

    inside = (np.abs(lx) < pad_x) & (ly > front_floor_y) & (ly < y_top + 0.16) & (lz > min_back_z)
    if np.any(inside):
        # Smooth corner partition: front-bottom vertices go cleanly down below the bottom edge;
        # anything further back or higher up goes cleanly behind the aluminum back face.
        push_down = inside & (lz > 0.002) & (ly < y_bot + 0.018)
        push_back = inside & (~push_down)
        ly = np.where(push_down, np.minimum(ly, front_floor_y - 0.003 * smoothstep(0.0, 0.05, lz)), ly)
        lz = np.where(push_back, np.minimum(lz, min_back_z - 0.002), lz)

    # Also resolve any chord-straddling triangles bridging the lower-front step
    if tris is not None:
        for _ in range(8):
            tri_lx = lx[tris].mean(axis=1)
            tri_ly = ly[tris].mean(axis=1)
            tri_lz = lz[tris].mean(axis=1)
            # Check both centroid and edge midpoints across the screen front plane
            bad = (
                (np.abs(tri_lx) < hw + 0.008)
                & (tri_ly > y_bot - 0.001)
                & (tri_ly < y_top + 0.025)
                & (tri_lz > -0.0020)
            )
            if not np.any(bad):
                break
            bad_verts = np.unique(tris[bad].ravel())
            # Pull straddling vertices cleanly below the front terrace OR behind z_back
            in_front = bad_verts[lz[bad_verts] > min_back_z]
            behind = bad_verts[lz[bad_verts] <= min_back_z]
            if len(in_front) > 0:
                # Gently tuck front straddling vertices closer to the underside under the iPad
                lz[in_front] = np.minimum(lz[in_front], min_back_z - 0.002)
            if len(behind) > 0:
                lz[behind] = np.minimum(lz[behind], min_back_z - 0.006)

    out = c[None, :] + lx[:, None] * r_ax[None, :] + ly[:, None] * u_ax[None, :] + lz[:, None] * n_ax[None, :]
    return out


def verify_rock_front_clearance(pts_wg, tris, sf):
    """Assert ZERO rock triangles protrude into the iPad front glass clearance volume."""
    c = np.array(sf["center"], dtype=np.float64)
    r_ax = np.array(sf["right"], dtype=np.float64)
    u_ax = np.array(sf["up"], dtype=np.float64)
    n_ax = np.array(sf["normal"], dtype=np.float64)
    hw = sf["half_w"] + 0.004  # full active screen + 4mm inner bezel margin
    hh = sf["half_h"] + 0.004

    rel = pts_wg - c[None, :]
    lx = rel @ r_ax
    ly = rel @ u_ax
    lz = rel @ n_ax

    # Check both vertices and triangle centroids against the front-glass volume
    bad_v = (np.abs(lx) < hw) & (np.abs(ly) < hh) & (lz > -0.0005)
    tri_lx = lx[tris].mean(axis=1)
    tri_ly = ly[tris].mean(axis=1)
    tri_lz = lz[tris].mean(axis=1)
    bad_t = (np.abs(tri_lx) < hw) & (np.abs(tri_ly) < hh) & (tri_lz > -0.0005)

    n_bad_v = int(np.sum(bad_v))
    n_bad_t = int(np.sum(bad_t))
    print(f"[rock] front-glass clearance check: bad_verts={n_bad_v}, bad_tris={n_bad_t}", flush=True)
    if n_bad_v > 0 or n_bad_t > 0:
        raise RuntimeError(f"Rock protrudes in front of iPad glass! bad_verts={n_bad_v}, bad_tris={n_bad_t}")


def build_rock_mesh(sf):
    """Assemble hero boulder, 4 flanking basalt cobbles, and forest skirt into one UV-unwrapped mesh."""
    parts = []
    parts.append(("hero", *sculpt_hero_boulder(sf)))

    # 4 flanking mossy river/basalt cobbles around the hero boulder (clear of screen sightline)
    cobble_specs = [
        ("cobble_right_hero", (0.415, 0.028, 0.135), (0.190, 0.082, 0.155), 401),
        ("cobble_left_fg", (-0.345, 0.024, 0.215), (0.145, 0.068, 0.125), 503),
        ("cobble_back_right", (0.315, 0.072, -0.220), (0.185, 0.118, 0.155), 607),
        ("cobble_front_left", (-0.185, 0.006, 0.355), (0.115, 0.044, 0.098), 709),
    ]
    for name, ctr, rad, seed in cobble_specs:
        cv, ct = sculpt_cobble(ctr, rad, seed)
        cv = apply_ipad_cradle_and_clearance(cv, sf, sculpt_cradle=False, tris=ct)
        parts.append((name, cv, ct))

    sv, st = sculpt_forest_skirt()
    sv = apply_ipad_cradle_and_clearance(sv, sf, sculpt_cradle=False, tris=st)
    parts.append(("skirt", sv, st))

    all_v = []
    all_t = []
    is_hero_v = []
    v_off = 0
    for name, v, t in parts:
        all_v.append(v)
        all_t.append(t + v_off)
        # Mark hero boulder & cobbles for higher UV texel density than outer skirt
        if name == "skirt":
            r = np.hypot(v[:, 0], v[:, 2])
            is_hero_v.append(r < 0.56)
        else:
            is_hero_v.append(np.ones(len(v), dtype=bool))
        v_off += len(v)

    verts_wg = np.concatenate(all_v, axis=0)
    tris = np.concatenate(all_t, axis=0)
    hero_mask = np.concatenate(is_hero_v, axis=0)

    verify_rock_front_clearance(verts_wg, tris, sf)

    # Convert to Blender coordinates and create Blender object (identity world matrix!)
    verts_bl = w2b_np(verts_wg)
    mesh = bpy.data.meshes.new("MossWorldRockMesh")
    mesh.from_pydata(verts_bl.tolist(), [], tris.tolist())
    mesh.update()

    # Smooth normals on rock mesh (procedural micro-bump supplies sharp mineral facets)
    for p in mesh.polygons:
        p.use_smooth = True

    rock_obj = bpy.data.objects.new("MossWorldRock", mesh)
    bpy.context.collection.objects.link(rock_obj)
    rock_obj.matrix_world = Matrix.Identity(4)

    # Ensure outward normals via BMesh recalculate
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    # Clean non-overlapping UV unwrap concentrated on hero boulder
    bpy.ops.object.select_all(action="DESELECT")
    rock_obj.select_set(True)
    bpy.context.view_layer.objects.active = rock_obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(78.0),
        island_margin=0.005,
        area_weight=0.1,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    # Shrink outer-skirt UV islands by 0.42x so the hero boulder & cobbles claim
    # high texel density, repack tightly, then uniformly expand to fill [0.006..0.994]
    uv_layer = mesh.uv_layers.active
    for poly in mesh.polygons:
        if not any(hero_mask[vi] for vi in poly.vertices):
            for li in poly.loop_indices:
                uv = uv_layer.data[li].uv
                uv.x *= 0.42
                uv.y *= 0.42

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True, scale=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Re-fetch active UV layer after Edit->Object mode transition, then uniformly
    # scale packed UVs to fill [0.006, 0.994] while keeping aspect ratio intact
    uv_layer = mesh.uv_layers.active
    n_uv = len(uv_layer.data)
    uv_flat = np.empty(n_uv * 2, dtype=np.float32)
    uv_layer.data.foreach_get("uv", uv_flat)
    uv_2d = uv_flat.reshape((n_uv, 2))
    min_u, max_u = float(uv_2d[:, 0].min()), float(uv_2d[:, 0].max())
    min_v, max_v = float(uv_2d[:, 1].min()), float(uv_2d[:, 1].max())
    span = max(max_u - min_u, max_v - min_v, 1e-6)
    scale_fill = 0.988 / span
    pad_u = 0.006 + 0.5 * (0.988 - (max_u - min_u) * scale_fill)
    pad_v = 0.006 + 0.5 * (0.988 - (max_v - min_v) * scale_fill)
    uv_2d[:, 0] = (uv_2d[:, 0] - min_u) * scale_fill + pad_u
    uv_2d[:, 1] = (uv_2d[:, 1] - min_v) * scale_fill + pad_v
    uv_layer.data.foreach_set("uv", uv_2d.ravel())
    mesh.update()

    print(
        f"[rock] sculpted & unwrapped: verts={len(mesh.vertices)}, tris={len(mesh.polygons)}",
        flush=True,
    )
    return rock_obj


# ---------------------------------------------------------------------------
# Step 4: Botanical moss cushion field + 45,000 pre-sampled moss spawn points
# ---------------------------------------------------------------------------


def canopy_gobo_transmission(pts_wg, sun_dir_wg):
    """
    Analytical forest canopy leaf-gobo transmission in [0..1] along the sun ray.
    Matches the 3D Blender canopy shader positioned at y = 2.8m so WebGPU's
    `sunExposure` per moss spawn aligns with Cycles' baked `rock-gi-sun.webp`!
    """
    # Intersect ray P + t * sun_dir with plane y = 2.8m
    sy = max(float(sun_dir_wg.y), 0.15)
    t = (2.8 - pts_wg[:, 1]) / sy
    hit_x = pts_wg[:, 0] + t * float(sun_dir_wg.x)
    hit_z = pts_wg[:, 2] + t * float(sun_dir_wg.z)
    canopy_pts = np.stack([hit_x, np.zeros_like(hit_x), hit_z], axis=-1)

    # Organic overlapping leaf canopy clusters + sunlit clearings
    # Keep a warm sunlit clearing angled right over the iPad & hero boulder shoulder!
    hero_clearing = np.exp(-(((hit_x + 1.85) / 0.85) ** 2 + ((hit_z + 1.25) / 0.72) ** 2))
    secondary_pool = np.exp(-(((hit_x + 1.15) / 0.55) ** 2 + ((hit_z + 0.85) / 0.50) ** 2))
    dapple = fbm_3d(canopy_pts, base_scale=1.65, octaves=4, seed=909)
    leaf_fine = fbm_3d(canopy_pts, base_scale=5.2, octaves=2, seed=941)
    opening = 0.42 + 0.55 * hero_clearing + 0.35 * secondary_pool + 0.48 * dapple + 0.18 * leaf_fine
    return smoothstep(0.32, 0.68, opening)


def evaluate_moss_cushion_field(pts_wg, norms_wg, sf):
    """
    Evaluate botanical cushion moss probability, cushionDome [0..1], and height [8mm..28mm]
    at arbitrary rock surface points in WebGPU Y-Up meters.
    Targets ~55-65% plump Leucobryum/Polytrichum cushion coverage with dramatic bare wet basalt ridges.
    """
    ny = norms_wg[:, 1]
    up_bias = smoothstep(0.24, 0.62, ny)

    # Multi-scale colony clumping + rounded pillow cells
    colony = fbm_3d(pts_wg, base_scale=5.4, octaves=4, seed=511)
    pillow = value_noise_3d(pts_wg, scale=14.5, seed=613)
    # Plump dome profile peaking at cushion centers and tapering cleanly at colony edges
    raw_density = colony * 0.65 + (pillow - 0.5) * 0.52 + 0.12

    # Boost lush moss near lower-mid rock crevices and around the iPad's lower cradle lip
    c = np.array(sf["center"], dtype=np.float64)
    r_ax = np.array(sf["right"], dtype=np.float64)
    u_ax = np.array(sf["up"], dtype=np.float64)
    n_ax = np.array(sf["normal"], dtype=np.float64)
    rel = pts_wg - c[None, :]
    lx = rel @ r_ax
    ly = rel @ u_ax
    lz = rel @ n_ax

    hw = float(max(abs(sf["outer_min"].x), abs(sf["outer_max"].x)))
    y_bot = float(sf["outer_min"].y)

    # Extra-lush mossy nestling cushion right along the bottom edge of the iPad!
    lip_boost = (
        (1.0 - smoothstep(hw * 0.85, hw * 1.35, np.abs(lx)))
        * np.exp(-(((ly - (y_bot - 0.015)) / 0.028) ** 2))
        * smoothstep(-0.01, 0.015, lz)
        * (1.0 - smoothstep(0.055, 0.12, lz))
    )

    # Slight extra rock exposure on high sharp basalt ridges so wet stone contrasts dramatically
    ridge_bare = smoothstep(0.18, 0.25, pts_wg[:, 1]) * smoothstep(0.05, 0.45, fbm_3d(pts_wg, base_scale=9.0, octaves=2, seed=777))

    score = (raw_density + 0.36 * lip_boost - 0.22 * ridge_bare) * up_bias
    coverage = smoothstep(0.04, 0.42, score)
    cushion_dome = np.clip(0.15 + 0.85 * smoothstep(0.05, 0.52, score + 0.18 * pillow), 0.15, 1.0)

    # Height: 8mm at fringes up to 28mm in plush pillow centers
    height_m = 0.008 + 0.020 * (cushion_dome ** 1.15)
    return coverage, cushion_dome, height_m, lx, ly, lz


def paint_rock_moss_vertex_mask(rock_obj, sf):
    """Store a `moss_mask` float vertex attribute on the rock mesh for GI emerald bounce."""
    mesh = rock_obj.data
    verts_bl = np.array([[v.co.x, v.co.y, v.co.z] for v in mesh.vertices], dtype=np.float64)
    norms_bl = np.array([[v.normal.x, v.normal.y, v.normal.z] for v in mesh.vertices], dtype=np.float64)
    pts_wg = b2w_np(verts_bl)
    norms_wg = b2w_np(norms_bl)
    coverage, _, _, _, _, _ = evaluate_moss_cushion_field(pts_wg, norms_wg, sf)

    attr = mesh.attributes.get("moss_mask") or mesh.attributes.new(name="moss_mask", type="FLOAT", domain="POINT")
    attr.data.foreach_set("value", coverage.astype(np.float32))
    print(f"[moss] painted rock moss_mask attribute: mean coverage={coverage.mean():.3f}", flush=True)


def sample_moss_spawns(rock_obj, ipad_meshes, sf):
    """
    Pre-sample 45,000 botanical cushion moss spawn points across the rock boulder,
    cobbles, and forest floor, with zero screen obstruction and organic lower-bezel nestling.
    Returns float32 array of shape (45000, 12):
      pos.xyz, norm.xyz, uv.xy (top-left origin), heightMeters, cushionDome, sunExposure, randomSeed
    """
    rng = np.random.default_rng(RNG_SEED + 888)
    mesh = rock_obj.data
    uv_layer = mesh.uv_layers.active

    # Extract triangulated rock faces, vertex positions/normals, and loop UVs in WebGPU space
    n_polys = len(mesh.polygons)
    v_co_bl = np.array([[v.co.x, v.co.y, v.co.z] for v in mesh.vertices], dtype=np.float64)
    v_no_bl = np.array([[v.normal.x, v.normal.y, v.normal.z] for v in mesh.vertices], dtype=np.float64)
    v_co_wg = b2w_np(v_co_bl)
    v_no_wg = b2w_np(v_no_bl)

    tri_v = np.empty((n_polys, 3), dtype=np.int32)
    tri_uv = np.empty((n_polys, 3, 2), dtype=np.float64)
    for i, poly in enumerate(mesh.polygons):
        loops = poly.loop_indices
        for k in range(3):
            li = loops[k]
            tri_v[i, k] = mesh.loops[li].vertex_index
            u_b, v_b = uv_layer.data[li].uv
            tri_uv[i, k, 0] = u_b
            tri_uv[i, k, 1] = 1.0 - v_b  # top-left image convention

    p0 = v_co_wg[tri_v[:, 0]]
    p1 = v_co_wg[tri_v[:, 1]]
    p2 = v_co_wg[tri_v[:, 2]]
    e1 = p1 - p0
    e2 = p2 - p0
    cross = np.cross(e1, e2)
    areas = 0.5 * np.linalg.norm(cross, axis=1)
    face_n = cross / np.maximum(2.0 * areas[:, None], 1e-12)

    # Weight candidate triangle sampling toward hero zone + upward-facing triangles
    tri_ctr = (p0 + p1 + p2) / 3.0
    r_ctr = np.hypot(tri_ctr[:, 0], tri_ctr[:, 2])
    hero_weight = np.where(r_ctr < 0.55, 2.8, np.where(r_ctr < 0.85, 1.15, 0.35))
    up_weight = np.clip((face_n[:, 1] - 0.18) / 0.82, 0.0, 1.0)
    tri_weights = areas * hero_weight * up_weight
    tri_cdf = np.cumsum(tri_weights)
    tri_cdf /= tri_cdf[-1]

    # Oversample 260,000 candidates to carve exact botanical cushion colonies + bezel rules
    n_cand = 260_000
    tri_idx = np.searchsorted(tri_cdf, rng.random(n_cand))
    tri_idx = np.minimum(tri_idx, n_polys - 1)

    r1 = np.sqrt(rng.random(n_cand))
    r2 = rng.random(n_cand)
    b0 = 1.0 - r1
    b1 = r1 * (1.0 - r2)
    b2 = r1 * r2

    vi0, vi1, vi2 = tri_v[tri_idx, 0], tri_v[tri_idx, 1], tri_v[tri_idx, 2]
    pts = b0[:, None] * v_co_wg[vi0] + b1[:, None] * v_co_wg[vi1] + b2[:, None] * v_co_wg[vi2]
    nrm = b0[:, None] * v_no_wg[vi0] + b1[:, None] * v_no_wg[vi1] + b2[:, None] * v_no_wg[vi2]
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-8)
    uvs = b0[:, None] * tri_uv[tri_idx, 0] + b1[:, None] * tri_uv[tri_idx, 1] + b2[:, None] * tri_uv[tri_idx, 2]

    coverage, cushion_dome, height_m, lx, ly, lz = evaluate_moss_cushion_field(pts, nrm, sf)

    # Hard radial cutoff inside skirt perimeter so no shoots sit on the outer drop-off rim
    r_pt = np.hypot(pts[:, 0], pts[:, 2])
    radial_fade = 1.0 - smoothstep(0.88, 1.12, r_pt)
    coverage *= radial_fade

    # Strict iPad footprint exclusion + organic lower-bezel nestling
    hw_outer = float(max(abs(sf["outer_min"].x), abs(sf["outer_max"].x)))  # ~0.140m
    y_bot_outer = float(sf["outer_min"].y)  # ~-0.107m
    y_top_outer = float(sf["outer_max"].y)  # ~+0.107m
    z_back_outer = float(sf["outer_min"].z)  # ~-0.0088m
    screen_hw = sf["half_w"]  # ~0.1305m
    screen_hh = sf["half_h"]  # ~0.0987m

    # Exclude points inside/directly behind the iPad body slab
    in_ipad_body = (
        (np.abs(lx) < hw_outer + 0.004)
        & (ly > y_bot_outer - 0.002)
        & (ly < y_top_outer + 0.008)
        & (lz > z_back_outer - 0.018)
        & (lz < 0.025)
    )

    # Compute shoot tip in iPad local frame to guarantee ZERO active OLED overlap!
    n_ax = np.array(sf["normal"], dtype=np.float64)
    r_ax = np.array(sf["right"], dtype=np.float64)
    u_ax = np.array(sf["up"], dtype=np.float64)
    c_wg = np.array(sf["center"], dtype=np.float64)

    # Allow lush shoots along the lower bezel corners to climb 3-7mm up in front of the
    # outer aluminum edge / black bezel border, NEVER reaching the active OLED screen!
    tip_pts = pts + nrm * height_m[:, None]
    tip_rel = tip_pts - c_wg[None, :]
    tip_lx = tip_rel @ r_ax
    tip_ly = tip_rel @ u_ax
    tip_lz = tip_rel @ n_ax

    # Clamp heights along the bottom lip so shoots hug the bottom aluminum / lower bezel border
    # gracefully (max tip_ly <= -screen_hh - 0.0015, i.e., >=1.5mm strictly below active OLED!)
    near_front_lip = (np.abs(lx) < hw_outer + 0.012) & (ly < y_bot_outer + 0.002) & (ly > y_bot_outer - 0.036) & (lz > -0.006) & (lz < 0.045)
    near_bottom_corner = near_front_lip & (np.abs(lx) > 0.088)
    # Near bottom corners allow ~20% to reach up to -screen_hh - 0.002 (3-7mm past outer bottom edge!)
    corner_reach_ok = near_bottom_corner & (rng.random(n_cand) < 0.22)
    max_tip_y = np.where(corner_reach_ok, -screen_hh - 0.0020, y_bot_outer + 0.0015)

    # Trim height_m smoothly if a front-lip shoot would exceed max_tip_y
    nrm_u = nrm @ u_ax
    overshoot = np.where(near_front_lip & (tip_ly > max_tip_y) & (nrm_u > 0.05), tip_ly - max_tip_y, 0.0)
    height_m = np.where(overshoot > 0.0, np.maximum(0.008, height_m - overshoot / np.maximum(nrm_u, 0.15)), height_m)

    # Recompute tip after trimming and strictly reject anything overlapping active OLED
    # OR crossing the hero camera's sightline to the active OLED display!
    tip_pts = pts + nrm * height_m[:, None]
    tip_rel = tip_pts - c_wg[None, :]
    tip_lx = tip_rel @ r_ax
    tip_ly = tip_rel @ u_ax
    tip_lz = tip_rel @ n_ax

    hits_active_oled = (np.abs(tip_lx) < screen_hw + 0.001) & (tip_ly > -screen_hh - 0.001) & (tip_ly < screen_hh + 0.005) & (tip_lz > -0.008)

    # Project each foreground shoot tip from HERO_CAM_POS_WG onto the iPad screen plane
    cam_wg = np.array(HERO_CAM_POS_WG, dtype=np.float64)
    ray_d = tip_pts - cam_wg[None, :]
    denom = ray_d @ n_ax
    cam_to_plane = float((c_wg - cam_wg) @ n_ax)
    t_plane = cam_to_plane / np.where(np.abs(denom) > 1e-6, denom, 1e-6)
    # t_plane > 1.0 means the tip is strictly IN FRONT of the screen plane between camera and screen
    hit_p = cam_wg[None, :] + ray_d * t_plane[:, None]
    hit_rel = hit_p - c_wg[None, :]
    hit_lx = hit_rel @ r_ax
    hit_ly = hit_rel @ u_ax
    blocks_camera_oled = (
        (t_plane > 1.001)
        & (t_plane < 3.5)
        & (np.abs(hit_lx) < screen_hw + 0.004)
        & (np.abs(hit_ly) < screen_hh + 0.004)
    )

    valid = (~in_ipad_body) & (~hits_active_oled) & (~blocks_camera_oled) & (nrm[:, 1] > 0.25) & (coverage > 0.08)

    valid_idx = np.nonzero(valid)[0]
    if len(valid_idx) < MOSS_SPAWN_COUNT:
        raise RuntimeError(f"Only {len(valid_idx)} valid moss candidates; need {MOSS_SPAWN_COUNT}")

    # Weighted selection without replacement using Gumbel-max trick for exact proportional sampling
    probs = coverage[valid_idx]
    probs /= probs.sum()
    chosen_local = rng.choice(len(valid_idx), size=MOSS_SPAWN_COUNT, replace=False, p=probs)
    sel = valid_idx[chosen_local]

    sel_pts = pts[sel]
    sel_nrm = nrm[sel]
    sel_uv = uvs[sel]
    sel_h = np.clip(height_m[sel], 0.008, 0.028)
    sel_dome = cushion_dome[sel]
    sel_seed = rng.random(MOSS_SPAWN_COUNT)

    # Build combined BVHTree (rock + iPad in Blender space) for accurate sun shadow raycasting
    bm_occ = bmesh.new()
    bm_occ.from_mesh(rock_obj.data)
    for o in ipad_meshes:
        bm_tmp = bmesh.new()
        bm_tmp.from_mesh(o.data)
        bmesh.ops.transform(bm_tmp, matrix=o.matrix_world, verts=bm_tmp.verts[:])
        # Copy into bm_occ
        v_map = [bm_occ.verts.new(v.co) for v in bm_tmp.verts]
        for f in bm_tmp.faces:
            try:
                bm_occ.faces.new([v_map[v.index] for v in f.verts])
            except ValueError:
                pass
        bm_tmp.free()
    bmesh.ops.triangulate(bm_occ, faces=bm_occ.faces[:])
    bvh = BVHTree.FromBMesh(bm_occ)
    bm_occ.free()

    sun_dir_bl = w2b_vec(SUN_DIR_WG).normalized()
    gobo_trans = canopy_gobo_transmission(sel_pts, SUN_DIR_WG)
    sel_pts_bl = w2b_np(sel_pts)
    sel_nrm_bl = w2b_np(sel_nrm)

    sun_vis = np.empty(MOSS_SPAWN_COUNT, dtype=np.float64)
    for i in range(MOSS_SPAWN_COUNT):
        origin = Vector((
            float(sel_pts_bl[i, 0] + sel_nrm_bl[i, 0] * 0.004),
            float(sel_pts_bl[i, 1] + sel_nrm_bl[i, 1] * 0.004),
            float(sel_pts_bl[i, 2] + sel_nrm_bl[i, 2] * 0.004),
        ))
        hit_loc, _, _, _ = bvh.ray_cast(origin, sun_dir_bl, 3.0)
        if hit_loc is not None:
            sun_vis[i] = 0.0
        else:
            ndotl = max(0.0, float(sel_nrm[i, 0] * SUN_DIR_WG.x + sel_nrm[i, 1] * SUN_DIR_WG.y + sel_nrm[i, 2] * SUN_DIR_WG.z))
            sun_vis[i] = float(gobo_trans[i]) * (0.25 + 0.75 * smoothstep(0.0, 0.35, ndotl))

    spawns = np.empty((MOSS_SPAWN_COUNT, 12), dtype=np.float32)
    spawns[:, 0:3] = sel_pts.astype(np.float32)
    spawns[:, 3:6] = sel_nrm.astype(np.float32)
    spawns[:, 6:8] = sel_uv.astype(np.float32)
    spawns[:, 8] = sel_h.astype(np.float32)
    spawns[:, 9] = sel_dome.astype(np.float32)
    spawns[:, 10] = np.clip(sun_vis, 0.0, 1.0).astype(np.float32)
    spawns[:, 11] = sel_seed.astype(np.float32)

    # Final assertion: verify zero shoots protrude over the active OLED display
    t_pts = spawns[:, 0:3] + spawns[:, 3:6] * spawns[:, 8:9]
    t_rel = t_pts - c_wg[None, :]
    t_lx = t_rel @ r_ax
    t_ly = t_rel @ u_ax
    t_lz = t_rel @ n_ax
    oled_hits = int(np.sum((np.abs(t_lx) < screen_hw) & (t_ly > -screen_hh) & (t_ly < screen_hh) & (t_lz > -0.005)))
    print(
        f"[moss] sampled {MOSS_SPAWN_COUNT} spawns: "
        f"h=[{spawns[:,8].min()*1000:.1f}..{spawns[:,8].max()*1000:.1f}]mm, "
        f"sun_mean={spawns[:,10].mean():.3f}, oled_overlap={oled_hits}",
        flush=True,
    )
    if oled_hits > 0:
        raise RuntimeError(f"Moss spawns overlap active OLED screen ({oled_hits} shoots)!")

    return spawns


# ---------------------------------------------------------------------------
# Step 5: Rich Cycles Wet Volcanic Basalt Shader & Canopy Gobo Lighting
# ---------------------------------------------------------------------------


def build_rock_material(rock_obj):
    """
    Rich procedural Cycles shader for wet volcanic basalt / forest slate:
    - Deep charcoal-slate (0.035-0.075 linear)
    - Warm oxidized iron-rust mineral veins in fractures
    - Pale grey-green crustose lichen flecks on dry upper ridges
    - Dark rich wet forest humus in deep crevices and outer skirt
    - Damp glossy hollows (roughness 0.08-0.18) vs matte weathered stone (0.55-0.75)
    - Multi-scale procedural crystalline bump/micro-normals
    - Optional GI moss-bounce mixer controlled by `MossBounceFactor` Value node
    """
    mat = bpy.data.materials.new("WetBasaltRock")
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nodes.new("ShaderNodeTexCoord")
    geo = nodes.new("ShaderNodeNewGeometry")
    sep_norm = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geo.outputs["Normal"], sep_norm.inputs["Vector"])
    sep_pos = nodes.new("ShaderNodeSeparateXYZ")
    links.new(tex_coord.outputs["Object"], sep_pos.inputs["Vector"])

    # Ambient occlusion for crevice humus & moisture trapping
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 6
    ao.inputs["Distance"].default_value = 0.09
    ao_ramp = nodes.new("ShaderNodeValToRGB")
    ao_ramp.color_ramp.elements[0].position = 0.35
    ao_ramp.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)  # deep crevice = 1
    ao_ramp.color_ramp.elements[1].position = 0.85
    ao_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)  # exposed = 0
    links.new(ao.outputs["AO"], ao_ramp.inputs["Fac"])

    # Macro basalt color variation
    n_macro = nodes.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = 7.5
    n_macro.inputs["Detail"].default_value = 10.0
    n_macro.inputs["Roughness"].default_value = 0.62
    links.new(tex_coord.outputs["Object"], n_macro.inputs["Vector"])

    basalt_ramp = nodes.new("ShaderNodeValToRGB")
    basalt_ramp.color_ramp.elements[0].position = 0.25
    basalt_ramp.color_ramp.elements[0].color = (0.034, 0.038, 0.042, 1.0)
    basalt_ramp.color_ramp.elements[1].position = 0.78
    basalt_ramp.color_ramp.elements[1].color = (0.072, 0.076, 0.080, 1.0)
    links.new(n_macro.outputs["Fac"], basalt_ramp.inputs["Fac"])

    # Voronoi fracture veins (warm oxidized iron-rust)
    vor_vein = nodes.new("ShaderNodeTexVoronoi")
    vor_vein.feature = "DISTANCE_TO_EDGE"
    vor_vein.inputs["Scale"].default_value = 12.0
    links.new(tex_coord.outputs["Object"], vor_vein.inputs["Vector"])

    vein_ramp = nodes.new("ShaderNodeValToRGB")
    vein_ramp.color_ramp.elements[0].position = 0.0
    vein_ramp.color_ramp.elements[0].color = (0.65, 0.65, 0.65, 1.0)
    vein_ramp.color_ramp.elements[1].position = 0.065
    vein_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    links.new(vor_vein.outputs["Distance"], vein_ramp.inputs["Fac"])

    mix_vein = nodes.new("ShaderNodeMix")
    mix_vein.data_type = "RGBA"
    mix_vein.inputs["B"].default_value = (0.115, 0.058, 0.028, 1.0)
    links.new(vein_ramp.outputs["Color"], mix_vein.inputs["Factor"])
    links.new(basalt_ramp.outputs["Color"], mix_vein.inputs["A"])

    # Pale grey-green crustose lichen flecks on dry exposed upper ridges
    n_lichen = nodes.new("ShaderNodeTexNoise")
    n_lichen.inputs["Scale"].default_value = 26.0
    n_lichen.inputs["Detail"].default_value = 8.0
    n_lichen.inputs["Roughness"].default_value = 0.7
    links.new(tex_coord.outputs["Object"], n_lichen.inputs["Vector"])

    lichen_ramp = nodes.new("ShaderNodeValToRGB")
    lichen_ramp.color_ramp.elements[0].position = 0.66
    lichen_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    lichen_ramp.color_ramp.elements[1].position = 0.74
    lichen_ramp.color_ramp.elements[1].color = (0.65, 0.65, 0.65, 1.0)
    links.new(n_lichen.outputs["Fac"], lichen_ramp.inputs["Fac"])

    # Upward mask (Blender normal Z > 0.62) & height mask (upper rock Z > 0.04)
    up_mask = nodes.new("ShaderNodeMapRange")
    up_mask.inputs["From Min"].default_value = 0.58
    up_mask.inputs["From Max"].default_value = 0.85
    links.new(sep_norm.outputs["Z"], up_mask.inputs["Value"])

    z_high = nodes.new("ShaderNodeMapRange")
    z_high.inputs["From Min"].default_value = 0.04
    z_high.inputs["From Max"].default_value = 0.14
    links.new(sep_pos.outputs["Z"], z_high.inputs["Value"])

    lichen_mul1 = nodes.new("ShaderNodeMath")
    lichen_mul1.operation = "MULTIPLY"
    links.new(lichen_ramp.outputs["Color"], lichen_mul1.inputs[0])
    links.new(up_mask.outputs["Result"], lichen_mul1.inputs[1])

    lichen_mul2 = nodes.new("ShaderNodeMath")
    lichen_mul2.operation = "MULTIPLY"
    links.new(lichen_mul1.outputs["Value"], lichen_mul2.inputs[0])
    links.new(z_high.outputs["Result"], lichen_mul2.inputs[1])

    mix_lichen = nodes.new("ShaderNodeMix")
    mix_lichen.data_type = "RGBA"
    mix_lichen.inputs["B"].default_value = (0.19, 0.23, 0.17, 1.0)
    links.new(lichen_mul2.outputs["Value"], mix_lichen.inputs["Factor"])
    links.new(mix_vein.outputs["Result"], mix_lichen.inputs["A"])

    # Dark wet forest humus in deep crevices & low skirt
    z_low = nodes.new("ShaderNodeMapRange")
    z_low.inputs["From Min"].default_value = 0.035
    z_low.inputs["From Max"].default_value = -0.015
    links.new(sep_pos.outputs["Z"], z_low.inputs["Value"])

    humus_fac = nodes.new("ShaderNodeMath")
    humus_fac.operation = "MAXIMUM"
    links.new(ao_ramp.outputs["Color"], humus_fac.inputs[0])
    links.new(z_low.outputs["Result"], humus_fac.inputs[1])

    mix_humus = nodes.new("ShaderNodeMix")
    mix_humus.data_type = "RGBA"
    mix_humus.inputs["B"].default_value = (0.022, 0.018, 0.013, 1.0)
    links.new(humus_fac.outputs["Value"], mix_humus.inputs["Factor"])
    links.new(mix_lichen.outputs["Result"], mix_humus.inputs["A"])

    # Temporary GI emerald moss bounce tint (switched ON only during GI passes, 0 during Albedo bake!)
    moss_attr = nodes.new("ShaderNodeAttribute")
    moss_attr.attribute_name = "moss_mask"
    gi_bounce_val = nodes.new("ShaderNodeValue")
    gi_bounce_val.name = "MossBounceFactor"
    gi_bounce_val.outputs[0].default_value = 0.0

    gi_moss_fac = nodes.new("ShaderNodeMath")
    gi_moss_fac.operation = "MULTIPLY"
    links.new(moss_attr.outputs["Fac"], gi_moss_fac.inputs[0])
    links.new(gi_bounce_val.outputs[0], gi_moss_fac.inputs[1])

    mix_gi_moss = nodes.new("ShaderNodeMix")
    mix_gi_moss.data_type = "RGBA"
    mix_gi_moss.inputs["B"].default_value = (0.085, 0.215, 0.036, 1.0)  # lush emerald bounce
    links.new(gi_moss_fac.outputs["Value"], mix_gi_moss.inputs["Factor"])
    links.new(mix_humus.outputs["Result"], mix_gi_moss.inputs["A"])
    links.new(mix_gi_moss.outputs["Result"], bsdf.inputs["Base Color"])

    # Wetness & Roughness: glossy damp hollows (0.09-0.18), matte weathered dry stone (0.55-0.75)
    n_wet = nodes.new("ShaderNodeTexNoise")
    n_wet.inputs["Scale"].default_value = 6.0
    n_wet.inputs["Detail"].default_value = 6.0
    links.new(tex_coord.outputs["Object"], n_wet.inputs["Vector"])

    # Combine crevice wetness + noise moisture patches
    wet_comb = nodes.new("ShaderNodeMath")
    wet_comb.operation = "ADD"
    links.new(ao_ramp.outputs["Color"], wet_comb.inputs[0])
    links.new(n_wet.outputs["Fac"], wet_comb.inputs[1])

    rough_ramp = nodes.new("ShaderNodeValToRGB")
    rough_ramp.color_ramp.elements[0].position = 0.28
    rough_ramp.color_ramp.elements[0].color = (0.68, 0.68, 0.68, 1.0)  # dry basalt facets
    e_mid = rough_ramp.color_ramp.elements.new(0.62)
    e_mid.color = (0.34, 0.34, 0.34, 1.0)  # damp stone
    rough_ramp.color_ramp.elements[2].position = 0.88
    rough_ramp.color_ramp.elements[2].color = (0.11, 0.11, 0.11, 1.0)  # glossy wet film
    links.new(wet_comb.outputs["Value"], rough_ramp.inputs["Fac"])
    links.new(rough_ramp.outputs["Color"], bsdf.inputs["Roughness"])

    # Multi-scale procedural rock micro-bump (crisp volcanic basalt facets, smooth outer skirt)
    dist_len = nodes.new("ShaderNodeVectorMath")
    dist_len.operation = "LENGTH"
    links.new(tex_coord.outputs["Object"], dist_len.inputs[0])

    hero_bump_fade = nodes.new("ShaderNodeMapRange")
    hero_bump_fade.inputs["From Min"].default_value = 0.58
    hero_bump_fade.inputs["From Max"].default_value = 0.92
    hero_bump_fade.inputs["To Min"].default_value = 1.0
    hero_bump_fade.inputs["To Max"].default_value = 0.15
    links.new(dist_len.outputs["Value"], hero_bump_fade.inputs["Value"])

    n_bump_med = nodes.new("ShaderNodeTexNoise")
    n_bump_med.inputs["Scale"].default_value = 15.0
    n_bump_med.inputs["Detail"].default_value = 5.0
    n_bump_med.inputs["Roughness"].default_value = 0.55
    links.new(tex_coord.outputs["Object"], n_bump_med.inputs["Vector"])

    vor_grain = nodes.new("ShaderNodeTexVoronoi")
    vor_grain.inputs["Scale"].default_value = 34.0
    links.new(tex_coord.outputs["Object"], vor_grain.inputs["Vector"])

    b1_str = nodes.new("ShaderNodeMath")
    b1_str.operation = "MULTIPLY"
    b1_str.inputs[1].default_value = 0.44
    links.new(hero_bump_fade.outputs["Result"], b1_str.inputs[0])

    b2_str = nodes.new("ShaderNodeMath")
    b2_str.operation = "MULTIPLY"
    b2_str.inputs[1].default_value = 0.18
    links.new(hero_bump_fade.outputs["Result"], b2_str.inputs[0])

    bump1 = nodes.new("ShaderNodeBump")
    bump1.inputs["Distance"].default_value = 0.009
    links.new(b1_str.outputs["Value"], bump1.inputs["Strength"])
    links.new(n_bump_med.outputs["Fac"], bump1.inputs["Height"])

    bump2 = nodes.new("ShaderNodeBump")
    bump2.inputs["Distance"].default_value = 0.0035
    links.new(b2_str.outputs["Value"], bump2.inputs["Strength"])
    links.new(vor_grain.outputs["Distance"], bump2.inputs["Height"])
    links.new(bump1.outputs["Normal"], bump2.inputs["Normal"])
    links.new(bump2.outputs["Normal"], bsdf.inputs["Normal"])

    # Active Bake Target Image Texture node (swapped per bake pass)
    bake_tex = nodes.new("ShaderNodeTexImage")
    bake_tex.name = "BakeTarget"
    bake_tex.select = True
    nodes.active = bake_tex

    rock_obj.data.materials.clear()
    rock_obj.data.materials.append(mat)
    return mat, bake_tex, gi_bounce_val


def setup_world_sky(scene, enabled=True, strength=1.05):
    world = scene.world or bpy.data.worlds.new("ForestWorld")
    scene.world = world
    nt = world.node_tree
    nodes, links = nt.nodes, nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    links.new(bg.outputs["Background"], out.inputs["Surface"])

    if not enabled:
        bg.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        bg.inputs["Strength"].default_value = 0.0
        return

    tex_coord = nodes.new("ShaderNodeTexCoord")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])

    # Smooth hemispherical lush forest sky:
    # ground (-1) -> deep moss shadow (0.025, 0.045, 0.025)
    # horizon (0) -> deep pine (0.10, 0.22, 0.14)
    # zenith (+1) -> misty cyan-emerald (0.38, 0.58, 0.55)
    map_z = nodes.new("ShaderNodeMapRange")
    map_z.inputs["From Min"].default_value = -0.15
    map_z.inputs["From Max"].default_value = 0.85
    links.new(sep.outputs["Z"], map_z.inputs["Value"])

    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.025, 0.045, 0.025, 1.0)
    e1 = ramp.color_ramp.elements.new(0.22)
    e1.color = (0.10, 0.22, 0.14, 1.0)
    ramp.color_ramp.elements[2].position = 1.0
    ramp.color_ramp.elements[2].color = (0.38, 0.58, 0.55, 1.0)
    links.new(map_z.outputs["Result"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength


def create_sun_and_canopy_gobo():
    """
    Create the warm forest directional Sun light plus a 3D canopy leaf-gobo plane
    high overhead (z_blender = 2.8m) casting organic dappled sunbeams.
    """
    sun_data = bpy.data.lights.new("ForestSun", type="SUN")
    sun_data.energy = SUN_STRENGTH
    sun_data.color = SUN_COLOR
    sun_data.angle = math.radians(SUN_ANGLE_DEG)
    sun_obj = bpy.data.objects.new("ForestSun", sun_data)
    bpy.context.collection.objects.link(sun_obj)

    # Point sun light FROM SUN_DIR toward origin: local -Z of light points along -SUN_DIR
    sun_dir_bl = w2b_vec(SUN_DIR_WG).normalized()
    sun_obj.rotation_euler = (-sun_dir_bl).to_track_quat("-Z", "Y").to_euler()
    sun_obj.location = sun_dir_bl * 4.0

    # 3D Canopy leaf-gobo mesh at z_blender = 2.8m (matching WebGPU y = 2.8m)
    # Build a 140x140 subdivided canopy plane with vertex alpha/geometry cutouts matching
    # `canopy_gobo_transmission` so Cycles and WebGPU share the exact same dappled light pattern!
    n_grid = 120
    size = 8.0
    # Center canopy directly along the sun ray from origin at y_wg = 2.8
    t_canopy = 2.8 / max(float(SUN_DIR_WG.y), 0.15)
    cx_wg = float(SUN_DIR_WG.x) * t_canopy
    cz_wg = float(SUN_DIR_WG.z) * t_canopy

    xs = np.linspace(cx_wg - size * 0.5, cx_wg + size * 0.5, n_grid)
    zs = np.linspace(cz_wg - size * 0.5, cz_wg + size * 0.5, n_grid)
    gx, gz = np.meshgrid(xs, zs)
    c_pts_wg = np.stack([gx.ravel(), np.full(gx.size, 2.8), gz.ravel()], axis=-1)
    trans = canopy_gobo_transmission(c_pts_wg, SUN_DIR_WG)

    # Keep only opaque leaf-canopy quads where transmission < 0.52 (with tiny vertical flutter)
    c_pts_wg[:, 1] += 0.18 * fbm_3d(c_pts_wg, base_scale=2.2, octaves=2, seed=997)
    c_pts_bl = w2b_np(c_pts_wg)
    trans_grid = trans.reshape((n_grid, n_grid))

    faces = []
    for j in range(n_grid - 1):
        for i in range(n_grid - 1):
            t_avg = 0.25 * (
                trans_grid[j, i] + trans_grid[j, i + 1] + trans_grid[j + 1, i + 1] + trans_grid[j + 1, i]
            )
            if t_avg < 0.52:
                v0 = j * n_grid + i
                faces.append((v0, v0 + 1, v0 + n_grid + 1, v0 + n_grid))

    gobo_mesh = bpy.data.meshes.new("CanopyGoboMesh")
    gobo_mesh.from_pydata(c_pts_bl.tolist(), [], faces)
    gobo_mesh.update()
    gobo_obj = bpy.data.objects.new("CanopyGobo", gobo_mesh)
    bpy.context.collection.objects.link(gobo_obj)
    # Invisible to camera & sky bounce, casts crisp dappled sun shadows!
    gobo_obj.visible_camera = False
    gobo_obj.visible_diffuse = False
    gobo_obj.visible_glossy = False
    gobo_obj.visible_shadow = True

    gobo_mat = bpy.data.materials.new("CanopyGoboMat")
    bsdf = gobo_mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.04, 0.12, 0.03, 1.0)
    gobo_obj.data.materials.append(gobo_mat)

    print(f"[lights] created ForestSun + CanopyGobo ({len(faces)} leaf quads)", flush=True)
    return sun_obj, gobo_obj


# ---------------------------------------------------------------------------
# Step 6: Cycles Decoupled Light-Group Baking
# ---------------------------------------------------------------------------


def run_bake(scene, rock_obj, bake_tex, width, height, bake_type, samples, **kwargs):
    t0 = time.time()
    img = bpy.data.images.new(f"Bake_{bake_type}_{width}", width=width, height=height, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    bake_tex.image = img
    rock_obj.data.materials[0].node_tree.nodes.active = bake_tex

    bpy.ops.object.select_all(action="DESELECT")
    rock_obj.select_set(True)
    bpy.context.view_layer.objects.active = rock_obj

    scene.cycles.samples = samples
    scene.render.bake.margin = 8
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.use_clear = True
    scene.render.bake.normal_space = kwargs.pop("normal_space", "OBJECT")
    scene.render.bake.use_pass_direct = kwargs.pop("use_pass_direct", False)
    scene.render.bake.use_pass_indirect = kwargs.pop("use_pass_indirect", False)
    scene.render.bake.use_pass_color = kwargs.pop("use_pass_color", False)

    bpy.ops.object.bake(type=bake_type)
    arr = image_to_np_top_down(img)
    bpy.data.images.remove(img)
    print(f"[bake] {bake_type} {width}x{height} ({samples} spp) took {time.time() - t0:.1f}s", flush=True)
    return arr


def bake_all_textures(scene, rock_obj, screen_obj, ipad_mats, bake_tex, gi_bounce_val, sun_obj, gobo_obj):
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(TMP_DIR, exist_ok=True)

    # 1. Albedo (sRGB RGB) + Roughness (linear A) @ 2048x2048
    gi_bounce_val.outputs[0].default_value = 0.0
    albedo_lin = run_bake(
        scene, rock_obj, bake_tex, 2048, 2048, "DIFFUSE", ALBEDO_SAMPLES,
        use_pass_color=True, use_pass_direct=False, use_pass_indirect=False,
    )
    rough_lin = run_bake(scene, rock_obj, bake_tex, 2048, 2048, "ROUGHNESS", ALBEDO_SAMPLES)
    albedo_srgb = linear_to_srgb(albedo_lin[..., :3])
    rgba = np.empty((2048, 2048, 4), dtype=np.uint8)
    rgba[..., :3] = to_u8(albedo_srgb)
    rgba[..., 3] = to_u8(np.clip(rough_lin[..., 0], 0.0, 1.0))
    png_albedo = os.path.join(TMP_DIR, "rock-albedo-rough.png")
    webp_albedo = os.path.join(OUT_DIR, "rock-albedo-rough.webp")
    write_png(png_albedo, rgba)
    encode_webp(png_albedo, webp_albedo, "-q", "92", "-sharp_yuv", "-alpha_q", "95")

    # 2. World-space Normal in WebGPU Y-Up coordinates @ 2048x2048 (lossless WebP)
    norm_bl_enc = run_bake(
        scene, rock_obj, bake_tex, 2048, 2048, "NORMAL", ALBEDO_SAMPLES,
        normal_space="OBJECT",
    )
    n_bl = norm_bl_enc[..., :3] * 2.0 - 1.0
    n_len = np.linalg.norm(n_bl, axis=-1, keepdims=True)
    # Fallback default up normal (0,0,1) in unmapped gutter pixels
    n_bl = np.where(n_len > 1e-4, n_bl / np.maximum(n_len, 1e-6), np.array([0.0, 0.0, 1.0], dtype=np.float32))
    n_wg = b2w_np(n_bl)
    n_wg_u8 = to_u8(np.clip(n_wg * 0.5 + 0.5, 0.0, 1.0))
    png_norm = os.path.join(TMP_DIR, "rock-normal.png")
    webp_norm = os.path.join(OUT_DIR, "rock-normal.webp")
    write_png(png_norm, n_wg_u8)
    encode_webp(png_norm, webp_norm, "-lossless", "-exact", "-z", "6")

    # Enable lush emerald moss indirect bounce on rock during all GI passes!
    gi_bounce_val.outputs[0].default_value = 0.88

    # 3. Light Group 1: Dappled Forest Sunbeams + Multi-Bounce GI @ 1024x1024
    #    (Sun ON + Canopy Gobo ON, Sky OFF, Screen OFF)
    setup_world_sky(scene, enabled=False)
    sun_obj.hide_render = False
    gobo_obj.hide_render = False
    sun_gi = run_bake(
        scene, rock_obj, bake_tex, 1024, 1024, "DIFFUSE", GI_SAMPLES,
        use_pass_direct=True, use_pass_indirect=True, use_pass_color=False,
    )
    print(f"[bake] sun_gi linear max={sun_gi[...,:3].max():.3f}, p95={np.percentile(sun_gi[...,:3], 95):.3f}", flush=True)
    sun_enc = to_u8(np.sqrt(np.clip(sun_gi[..., :3] / MAX_SUN_RADIANCE, 0.0, 1.0)))
    png_sun = os.path.join(TMP_DIR, "rock-gi-sun.png")
    webp_sun = os.path.join(OUT_DIR, "rock-gi-sun.webp")
    write_png(png_sun, sun_enc)
    encode_webp(png_sun, webp_sun, "-q", "90", "-sharp_yuv")

    # 4. Light Group 2: Forest Canopy Hemispherical Sky + Deep Contact AO @ 1024x1024
    #    (Sun OFF, Sky ON, Screen OFF)
    sun_obj.hide_render = True
    gobo_obj.hide_render = True
    setup_world_sky(scene, enabled=True, strength=1.85)
    sky_gi = run_bake(
        scene, rock_obj, bake_tex, 1024, 1024, "DIFFUSE", GI_SAMPLES,
        use_pass_direct=True, use_pass_indirect=True, use_pass_color=False,
    )
    print(f"[bake] sky_gi linear max={sky_gi[...,:3].max():.3f}, mean={sky_gi[...,:3].mean():.3f}", flush=True)
    sky_enc = to_u8(np.sqrt(np.clip(sky_gi[..., :3] / MAX_SKY_RADIANCE, 0.0, 1.0)))
    png_sky = os.path.join(TMP_DIR, "rock-gi-sky.png")
    webp_sky = os.path.join(OUT_DIR, "rock-gi-sky.webp")
    write_png(png_sky, sky_enc)
    encode_webp(png_sky, webp_sky, "-q", "90", "-sharp_yuv")

    # 5. Light Group 3: iPad Screen Emission Radiance Transfer @ 1024x1024
    #    (Sun OFF, Sky OFF, Screen pure white Emission strength=2.0)
    setup_world_sky(scene, enabled=False)
    emit_mat = bpy.data.materials.new("ScreenBakeEmit")
    nt = emit_mat.node_tree
    nt.nodes.clear()
    m_out = nt.nodes.new("ShaderNodeOutputMaterial")
    m_emit = nt.nodes.new("ShaderNodeEmission")
    m_emit.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    m_emit.inputs["Strength"].default_value = 2.0
    nt.links.new(m_emit.outputs[0], m_out.inputs["Surface"])
    screen_obj.data.materials.clear()
    screen_obj.data.materials.append(emit_mat)

    scr_gi = run_bake(
        scene, rock_obj, bake_tex, 1024, 1024, "DIFFUSE", GI_SAMPLES,
        use_pass_direct=True, use_pass_indirect=True, use_pass_color=False,
    )
    print(f"[bake] screen_gi linear max={scr_gi[...,:3].max():.3f}, p99={np.percentile(scr_gi[...,:3], 99):.3f}", flush=True)
    scr_enc = to_u8(np.sqrt(np.clip(scr_gi[..., :3] / MAX_SCREEN_RADIANCE, 0.0, 1.0)))
    png_scr = os.path.join(TMP_DIR, "rock-gi-screen.png")
    webp_scr = os.path.join(OUT_DIR, "rock-gi-screen.webp")
    write_png(png_scr, scr_enc)
    encode_webp(png_scr, webp_scr, "-q", "88")

    # Restore original screen material & turn off temporary GI bounce tint
    screen_obj.data.materials.clear()
    screen_obj.data.materials.append(ipad_mats[0])
    gi_bounce_val.outputs[0].default_value = 0.0


# ---------------------------------------------------------------------------
# Step 7: Export WebGPU binary bundle (`moss-pedestal.bin` + `manifest.json`)
# ---------------------------------------------------------------------------


# Gentle collapse ratios ONLY for dense iPad meshes during WebGPU binary export
# (keeps outer CNC bevels, bezel, screen, Apple logo, and antenna bands razor-sharp at ~15k tris)
IPAD_EXPORT_DECIMATE = {
    "advDPwlutjQnSHE": 0.42,  # 22k tris -> ~9.3k tris (CNC aluminum shell)
    "mLVaMuEpZOxzPwm": 0.22,  # rear camera bump glass
    "ApfCNyUqlGrodqF": 0.35,  # side pencil strip / buttons
    "MgsjWRhvAemtiEW": 0.40,  # speaker openings
    "yWnXVyDNXOVGNqp": 0.45,  # dark frame rim
}


def extract_mesh_buffers(mesh_obj, include_mat_id=None, decimate_ratio=None):
    """
    Extract triangulated vertex & index buffers in WebGPU Y-Up space with top-left UVs.
    Splits vertices where loop UVs or loop normals differ so UV seams never stretch.
    """
    tmp_mesh = mesh_obj.data.copy()
    tmp_obj = bpy.data.objects.new(f"TmpObj_{mesh_obj.name}", tmp_mesh)
    bpy.context.collection.objects.link(tmp_obj)
    tmp_obj.matrix_world = mesh_obj.matrix_world.copy()

    if decimate_ratio is not None and decimate_ratio < 0.99:
        mod = tmp_obj.modifiers.new("ExportDecimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = decimate_ratio
        mod.use_collapse_triangulate = True

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = tmp_obj.evaluated_get(depsgraph)
    eval_mesh = eval_obj.to_mesh()

    bm = bmesh.new()
    bm.from_mesh(eval_mesh)
    bmesh.ops.transform(bm, matrix=mesh_obj.matrix_world, verts=bm.verts[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    eval_obj.to_mesh_clear()
    bpy.data.objects.remove(tmp_obj, do_unlink=True)
    bpy.data.meshes.remove(tmp_mesh)

    tri_mesh = bpy.data.meshes.new(f"TmpExport_{mesh_obj.name}")
    bm.to_mesh(tri_mesh)
    bm.free()
    tri_mesh.update()

    uv_layer = tri_mesh.uv_layers.active
    vert_map = {}
    verts_out = []
    indices_out = []

    for poly in tri_mesh.polygons:
        if len(poly.loop_indices) != 3:
            continue
        p_no = poly.normal
        for li in poly.loop_indices:
            vi = tri_mesh.loops[li].vertex_index
            v = tri_mesh.vertices[vi]
            co = b2w_vec(v.co)
            no_src = v.normal if poly.use_smooth else p_no
            no = b2w_vec(no_src).normalized()
            if uv_layer is not None:
                u_b, v_b = uv_layer.data[li].uv
                u_w, v_w = float(u_b), float(1.0 - v_b)
            else:
                u_w, v_w = 0.0, 0.0

            key = (
                vi,
                round(no.x, 4),
                round(no.y, 4),
                round(no.z, 4),
                round(u_w, 5),
                round(v_w, 5),
            )
            idx = vert_map.get(key)
            if idx is None:
                idx = len(verts_out)
                vert_map[key] = idx
                if include_mat_id is not None:
                    verts_out.append((co.x, co.y, co.z, no.x, no.y, no.z, u_w, v_w, float(include_mat_id)))
                else:
                    verts_out.append((co.x, co.y, co.z, no.x, no.y, no.z, u_w, v_w))
            indices_out.append(idx)

    bpy.data.meshes.remove(tri_mesh)
    return np.array(verts_out, dtype=np.float32), np.array(indices_out, dtype=np.uint32)


def export_binary_and_manifest(rock_obj, ipad_meshes, spawns, sf):
    rock_v, rock_i = extract_mesh_buffers(rock_obj, include_mat_id=None)

    # Group iPad meshes by materialId so indices are contiguous per material AND each vertex carries matId
    by_mat = {spec["id"]: [] for spec in IPAD_MATERIALS}
    for o in ipad_meshes:
        if o.name in IPAD_SKIP_MESHES:
            continue
        by_mat[classify_ipad_mesh(o.name)].append(o)

    ipad_v_chunks = []
    ipad_i_chunks = []
    ipad_submeshes = []
    v_offset = 0
    i_offset = 0
    for spec in IPAD_MATERIALS:
        mid = spec["id"]
        sub_i_start = i_offset
        for o in by_mat[mid]:
            ratio = IPAD_EXPORT_DECIMATE.get(o.name)
            ov, oi = extract_mesh_buffers(o, include_mat_id=mid, decimate_ratio=ratio)
            if len(oi) == 0:
                continue
            ipad_v_chunks.append(ov)
            ipad_i_chunks.append(oi + np.uint32(v_offset))
            v_offset += len(ov)
            i_offset += len(oi)
        if i_offset > sub_i_start:
            ipad_submeshes.append({
                "name": spec["name"],
                "materialId": mid,
                "indexOffset": int(sub_i_start),
                "indexCount": int(i_offset - sub_i_start),
                "baseColor": spec["baseColor"],
                "metallic": spec["metallic"],
                "roughness": spec["roughness"],
            })

    ipad_v = np.concatenate(ipad_v_chunks, axis=0)
    ipad_i = np.concatenate(ipad_i_chunks, axis=0)

    # Verify screen UV orientation in exported ipad_v (materialId == 0)
    scr_mask = ipad_v[:, 8] == 0.0
    scr_pts = ipad_v[scr_mask, 0:3]
    scr_uvs = ipad_v[scr_mask, 6:8]
    c_np = np.array(sf["center"], dtype=np.float32)
    r_np = np.array(sf["right"], dtype=np.float32)
    u_np = np.array(sf["up"], dtype=np.float32)
    proj_r = (scr_pts - c_np) @ r_np
    proj_u = (scr_pts - c_np) @ u_np
    corr_u = float(np.corrcoef(proj_r, scr_uvs[:, 0])[0, 1])
    corr_v = float(np.corrcoef(proj_u, scr_uvs[:, 1])[0, 1])
    print(f"[export] screen UV correlation: corr(+right, u)={corr_u:+.4f}, corr(+up, v)={corr_v:+.4f}", flush=True)
    if corr_u < 0.99 or corr_v > -0.99:
        raise RuntimeError(f"Screen UVs are misaligned! corr_u={corr_u}, corr_v={corr_v}")

    # Compact uint16 indices whenever vertex counts fit safely below 65535
    rock_idx_fmt = "uint16" if len(rock_v) < 65535 else "uint32"
    ipad_idx_fmt = "uint16" if len(ipad_v) < 65535 else "uint32"
    rock_i_out = rock_i.astype(np.uint16) if rock_idx_fmt == "uint16" else rock_i
    ipad_i_out = ipad_i.astype(np.uint16) if ipad_idx_fmt == "uint16" else ipad_i

    # Pack 16-byte-aligned binary sections
    sections = {}
    blob = bytearray()

    def append_section(name, arr, stride_bytes, fmt):
        nonlocal blob
        pad = (16 - (len(blob) % 16)) % 16
        if pad:
            blob.extend(b"\x00" * pad)
        offset = len(blob)
        raw = arr.astype(arr.dtype.newbyteorder("<"), copy=False).tobytes()
        blob.extend(raw)
        sections[name] = {
            "byteOffset": offset,
            "byteLength": len(raw),
            "count": int(arr.shape[0]),
            "strideBytes": stride_bytes,
            "format": fmt,
        }

    append_section("rockVertices", rock_v, 32, "pos3f_norm3f_uv2f")
    append_section("rockIndices", rock_i_out, 2 if rock_idx_fmt == "uint16" else 4, rock_idx_fmt)
    append_section("ipadVertices", ipad_v, 36, "pos3f_norm3f_uv2f_matId1f")
    append_section("ipadIndices", ipad_i_out, 2 if ipad_idx_fmt == "uint16" else 4, ipad_idx_fmt)
    append_section("mossSpawns", spawns, 48, "pos3f_norm3f_uv2f_height_dome_sun_seed")

    bin_path = os.path.join(OUT_DIR, "moss-pedestal.bin")
    with open(bin_path, "wb") as f:
        f.write(blob)

    # Compute exact hero camera vertical FOV for 16:10 (1440x900) and focus distance
    aspect_ref = 1440.0 / 900.0
    fov_x_rad = 2.0 * math.atan((HERO_CAM_SENSOR_W_MM * 0.5) / HERO_CAM_LENS_MM)
    fov_y_rad = 2.0 * math.atan(math.tan(fov_x_rad * 0.5) / aspect_ref)
    focus_dist = float((HERO_CAM_POS_WG - sf["center"]).length)

    manifest = {
        "version": 1,
        "coordinateSystem": {
            "handedness": "right-handed",
            "up": "+Y",
            "right": "+X",
            "forwardToCamera": "+Z",
            "units": "meters",
            "blenderConversion": "webgpu(x, y, z) = blender(x, z, -y)",
        },
        "uvConvention": {
            "origin": "top-left",
            "rockV": "1.0 - v_blender",
            "screenU": "0..1 strictly left-to-right (+screenRight)",
            "screenV": "0..1 strictly top-to-bottom (-screenUp)",
        },
        "radianceDecode": {
            "formula": "linear = (sample_0_1 ** 2) * maxRadiance",
            "maxSunRadiance": MAX_SUN_RADIANCE,
            "maxSkyRadiance": MAX_SKY_RADIANCE,
            "maxScreenRadiance": MAX_SCREEN_RADIANCE,
        },
        "textures": {
            "rockAlbedoRough": {
                "file": "rock-albedo-rough.webp",
                "width": 2048,
                "height": 2048,
                "channels": "RGB=sRGB_albedo, A=linear_roughness",
            },
            "rockNormal": {
                "file": "rock-normal.webp",
                "width": 2048,
                "height": 2048,
                "channels": "RGB=world_normal_webgpu * 0.5 + 0.5 (lossless)",
            },
            "rockGiSun": {
                "file": "rock-gi-sun.webp",
                "width": 1024,
                "height": 1024,
                "channels": "RGB=sqrt(clamp(linear_irradiance / 3.5, 0, 1))",
            },
            "rockGiSky": {
                "file": "rock-gi-sky.webp",
                "width": 1024,
                "height": 1024,
                "channels": "RGB=sqrt(clamp(linear_irradiance / 1.5, 0, 1))",
            },
            "rockGiScreen": {
                "file": "rock-gi-screen.webp",
                "width": 1024,
                "height": 1024,
                "channels": "RGB=sqrt(clamp(linear_irradiance / 1.5, 0, 1))",
            },
        },
        "binary": {
            "file": "moss-pedestal.bin",
            "endianness": "little",
            "byteLength": len(blob),
            "buffers": sections,
        },
        "ipadSubmeshes": ipad_submeshes,
        "screenPlane": {
            "center": [round(float(x), 6) for x in sf["center"]],
            "normal": [round(float(x), 6) for x in sf["normal"]],
            "right": [round(float(x), 6) for x in sf["right"]],
            "up": [round(float(x), 6) for x in sf["up"]],
            "halfWidth": round(float(sf["half_w"]), 6),
            "halfHeight": round(float(sf["half_h"]), 6),
            "outerHalfWidth": round(float(max(abs(sf["outer_min"].x), abs(sf["outer_max"].x))), 6),
            "outerHalfHeight": round(float(max(abs(sf["outer_min"].y), abs(sf["outer_max"].y))), 6),
        },
        "sunLight": {
            "direction": [round(float(x), 6) for x in SUN_DIR_WG],
            "color": list(SUN_COLOR),
            "angleDeg": SUN_ANGLE_DEG,
            "strength": SUN_STRENGTH,
        },
        "heroCamera": {
            "position": [round(float(x), 6) for x in HERO_CAM_POS_WG],
            "target": [round(float(x), 6) for x in HERO_CAM_TARGET_WG],
            "up": [0.0, 1.0, 0.0],
            "fovYDeg": round(math.degrees(fov_y_rad), 4),
            "focalLengthMm": HERO_CAM_LENS_MM,
            "sensorWidthMm": HERO_CAM_SENSOR_W_MM,
            "fStop": HERO_CAM_FSTOP,
            "focusDistance": round(focus_dist, 5),
        },
        "bounds": {
            "rockMin": [round(float(x), 5) for x in rock_v[:, 0:3].min(axis=0)],
            "rockMax": [round(float(x), 5) for x in rock_v[:, 0:3].max(axis=0)],
            "ipadMin": [round(float(x), 5) for x in ipad_v[:, 0:3].min(axis=0)],
            "ipadMax": [round(float(x), 5) for x in ipad_v[:, 0:3].max(axis=0)],
        },
    }

    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")

    print(
        f"[export] wrote moss-pedestal.bin ({len(blob):,} bytes): "
        f"rock={len(rock_i)//3:,} tris, ipad={len(ipad_i)//3:,} tris, spawns={len(spawns):,}",
        flush=True,
    )


# ---------------------------------------------------------------------------
# Step 8: Reference 1440x900 58mm f/2.0 Cycles Beauty Render
# ---------------------------------------------------------------------------


def build_preview_moss_tufts(spawns):
    """
    Build temporary lush instanced botanical cushion moss tufts at 18,000 of our exact
    mossSpawns points using Geometry Nodes (zero Python per-instance loop overhead).
    """
    # Subsample 18,000 spawns evenly for crisp macro beauty preview
    step = max(1, len(spawns) // 18_000)
    sub = spawns[::step]
    pts_bl = w2b_np(sub[:, 0:3])
    nrm_bl = w2b_np(sub[:, 3:6])
    heights = sub[:, 8]
    domes = sub[:, 9]
    seeds = sub[:, 11]

    # Point-cloud mesh carrying spawn attributes
    pc_mesh = bpy.data.meshes.new("MossPreviewPointsMesh")
    pc_mesh.from_pydata(pts_bl.tolist(), [], [])
    pc_mesh.update()

    a_nrm = pc_mesh.attributes.new("spawn_nrm", "FLOAT_VECTOR", "POINT")
    a_nrm.data.foreach_set("vector", nrm_bl.astype(np.float32).ravel())
    a_h = pc_mesh.attributes.new("spawn_h", "FLOAT", "POINT")
    a_h.data.foreach_set("value", heights.astype(np.float32))
    a_dome = pc_mesh.attributes.new("spawn_dome", "FLOAT", "POINT")
    a_dome.data.foreach_set("value", domes.astype(np.float32))
    a_seed = pc_mesh.attributes.new("spawn_seed", "FLOAT", "POINT")
    a_seed.data.foreach_set("value", seeds.astype(np.float32))

    pc_obj = bpy.data.objects.new("MossPreviewPoints", pc_mesh)
    bpy.context.collection.objects.link(pc_obj)

    # Create a tiny botanical star-shaped Polytrichum/Leucobryum gametophyte tuft mesh (~28 tris)
    bm = bmesh.new()
    # 5 tiny radiating leafy blades + plush cushion base dome
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.0052)
    for v in bm.verts:
        v.co.z = v.co.z * 0.65 + 0.0032
    rng_t = np.random.default_rng(77)
    for k in range(6):
        ang = k * (math.pi * 2.0 / 6.0) + rng_t.uniform(-0.2, 0.2)
        tilt = rng_t.uniform(0.22, 0.55)
        h_b = rng_t.uniform(0.009, 0.013)
        w_b = 0.0018
        ca, sa = math.cos(ang), math.sin(ang)
        px, py = -sa * w_b, ca * w_b
        v0 = bm.verts.new((px, py, 0.001))
        v1 = bm.verts.new((-px, -py, 0.001))
        v2 = bm.verts.new((ca * h_b * math.sin(tilt), sa * h_b * math.sin(tilt), h_b * math.cos(tilt)))
        bm.faces.new((v0, v1, v2))
    tuft_mesh = bpy.data.meshes.new("MossTuftProtoMesh")
    bm.to_mesh(tuft_mesh)
    bm.free()
    for p in tuft_mesh.polygons:
        p.use_smooth = True

    tuft_obj = bpy.data.objects.new("MossTuftProto", tuft_mesh)
    bpy.context.collection.objects.link(tuft_obj)
    tuft_obj.hide_render = True
    tuft_obj.hide_viewport = True

    # Lush velvet botanical moss shader with subsurface translucency & per-instance color variation
    moss_mat = bpy.data.materials.new("PreviewCushionMoss")
    nt = moss_mat.node_tree
    nodes, links = nt.nodes, nt.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    obj_info = nodes.new("ShaderNodeObjectInfo")
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.045, 0.145, 0.018, 1.0)  # deep forest emerald
    e1 = ramp.color_ramp.elements.new(0.55)
    e1.color = (0.115, 0.275, 0.032, 1.0)  # vibrant cushion moss
    ramp.color_ramp.elements[2].position = 1.0
    ramp.color_ramp.elements[2].color = (0.24, 0.36, 0.045, 1.0)  # sunlit chartreuse tips
    links.new(obj_info.outputs["Random"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.72
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.35
        bsdf.inputs["Subsurface Scale"].default_value = 0.008
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.45
        bsdf.inputs["Sheen Roughness"].default_value = 0.55
    tuft_mesh.materials.append(moss_mat)

    # Geometry Nodes modifier to instance tufts cleanly along `spawn_nrm` scaled by `spawn_h`
    mod = pc_obj.modifiers.new("MossInstancer", "NODES")
    gn = bpy.data.node_groups.new("MossPreviewGN", "GeometryNodeTree")
    gn.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    gn.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    mod.node_group = gn

    gn_nodes, gn_links = gn.nodes, gn.links
    n_in = gn_nodes.new("NodeGroupInput")
    n_out = gn_nodes.new("NodeGroupOutput")
    n_obj = gn_nodes.new("GeometryNodeObjectInfo")
    n_obj.inputs["Object"].default_value = tuft_obj

    n_attr_n = gn_nodes.new("GeometryNodeInputNamedAttribute")
    n_attr_n.data_type = "FLOAT_VECTOR"
    n_attr_n.inputs["Name"].default_value = "spawn_nrm"

    n_attr_h = gn_nodes.new("GeometryNodeInputNamedAttribute")
    n_attr_h.data_type = "FLOAT"
    n_attr_h.inputs["Name"].default_value = "spawn_h"

    n_attr_d = gn_nodes.new("GeometryNodeInputNamedAttribute")
    n_attr_d.data_type = "FLOAT"
    n_attr_d.inputs["Name"].default_value = "spawn_dome"

    n_align = gn_nodes.new("FunctionNodeAlignRotationToVector")
    n_align.axis = "Z"
    gn_links.new(n_attr_n.outputs["Attribute"], n_align.inputs["Vector"])

    # Scale XY by cushion dome (~0.7..1.4) and Z by height / 0.012
    n_mul_xy = gn_nodes.new("ShaderNodeMath")
    n_mul_xy.operation = "MULTIPLY_ADD"
    n_mul_xy.inputs[1].default_value = 0.85
    n_mul_xy.inputs[2].default_value = 0.65
    gn_links.new(n_attr_d.outputs["Attribute"], n_mul_xy.inputs[0])

    n_div_z = gn_nodes.new("ShaderNodeMath")
    n_div_z.operation = "DIVIDE"
    n_div_z.inputs[1].default_value = 0.011
    gn_links.new(n_attr_h.outputs["Attribute"], n_div_z.inputs[0])

    n_comb = gn_nodes.new("ShaderNodeCombineXYZ")
    gn_links.new(n_mul_xy.outputs["Value"], n_comb.inputs["X"])
    gn_links.new(n_mul_xy.outputs["Value"], n_comb.inputs["Y"])
    gn_links.new(n_div_z.outputs["Value"], n_comb.inputs["Z"])

    n_inst = gn_nodes.new("GeometryNodeInstanceOnPoints")
    gn_links.new(n_in.outputs["Geometry"], n_inst.inputs["Points"])
    gn_links.new(n_obj.outputs["Geometry"], n_inst.inputs["Instance"])
    gn_links.new(n_align.outputs["Rotation"], n_inst.inputs["Rotation"])
    gn_links.new(n_comb.outputs["Vector"], n_inst.inputs["Scale"])
    gn_links.new(n_inst.outputs["Instances"], n_out.inputs["Geometry"])

    print(f"[beauty] instanced {len(sub):,} preview moss tufts via Geometry Nodes", flush=True)
    return pc_obj


def render_beauty_reference(scene, screen_obj, sun_obj, gobo_obj, spawns, sf):
    t0 = time.time()
    # Turn Sun + Canopy Gobo + Forest Sky ON
    sun_obj.hide_render = False
    gobo_obj.hide_render = False
    setup_world_sky(scene, enabled=True, strength=1.25)

    # Load fpsr.webp onto iPad active screen with subtle glossy cover-glass reflection
    scr_mat = bpy.data.materials.new("ScreenBeautyMat")
    nt = scr_mat.node_tree
    nodes, links = nt.nodes, nt.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.01, 0.01, 0.012, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.03
    bsdf.inputs["IOR"].default_value = 1.52
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.8
        bsdf.inputs["Coat Roughness"].default_value = 0.02

    tex = nodes.new("ShaderNodeTexImage")
    if os.path.isfile(SCREEN_IMAGE_PATH):
        img = bpy.data.images.load(SCREEN_IMAGE_PATH)
        tex.image = img
        links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.35
    else:
        bsdf.inputs["Emission Color"].default_value = (0.25, 0.65, 0.85, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.2
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    screen_obj.data.materials.clear()
    screen_obj.data.materials.append(scr_mat)

    # Instance temporary preview moss tufts
    build_preview_moss_tufts(spawns)

    # Hero 58mm f/2.0 camera focused on iPad screen center
    cam_data = bpy.data.cameras.new("HeroCamera")
    cam_data.lens = HERO_CAM_LENS_MM
    cam_data.sensor_width = HERO_CAM_SENSOR_W_MM
    cam_data.sensor_fit = "HORIZONTAL"
    cam_data.clip_start = 0.02
    cam_data.clip_end = 40.0
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = HERO_CAM_FSTOP
    cam_data.dof.focus_distance = float((HERO_CAM_POS_WG - sf["center"]).length)

    cam_obj = bpy.data.objects.new("HeroCamera", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_pos_bl = w2b_vec(HERO_CAM_POS_WG)
    cam_tgt_bl = w2b_vec(HERO_CAM_TARGET_WG)
    cam_obj.location = cam_pos_bl
    cam_obj.rotation_euler = (cam_tgt_bl - cam_pos_bl).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    scene.render.resolution_x = 1440
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.cycles.samples = BEAUTY_SAMPLES

    os.makedirs(os.path.dirname(os.path.abspath(REFERENCE_PATH)), exist_ok=True)
    scene.render.filepath = REFERENCE_PATH
    bpy.ops.render.render(write_still=True)
    print(f"[beauty] rendered {REFERENCE_PATH} ({BEAUTY_SAMPLES} spp) in {time.time() - t0:.1f}s", flush=True)


# ---------------------------------------------------------------------------
# Main pipeline
# ---------------------------------------------------------------------------


def main():
    t_start = time.time()
    clear_scene()
    scene = bpy.context.scene
    configure_cycles(scene)

    _, screen_obj, ipad_meshes, sf = import_and_place_ipad()
    ipad_mats = assign_ipad_materials(ipad_meshes)

    rock_obj = build_rock_mesh(sf)
    paint_rock_moss_vertex_mask(rock_obj, sf)
    spawns = sample_moss_spawns(rock_obj, ipad_meshes, sf)

    _, bake_tex, gi_bounce_val = build_rock_material(rock_obj)
    sun_obj, gobo_obj = create_sun_and_canopy_gobo()

    bake_all_textures(scene, rock_obj, screen_obj, ipad_mats, bake_tex, gi_bounce_val, sun_obj, gobo_obj)
    export_binary_and_manifest(rock_obj, ipad_meshes, spawns, sf)

    if not SKIP_BEAUTY:
        render_beauty_reference(scene, screen_obj, sun_obj, gobo_obj, spawns, sf)

    if not KEEP_TMP and os.path.isdir(TMP_DIR):
        shutil.rmtree(TMP_DIR, ignore_errors=True)

    print(f"[done] total elapsed: {time.time() - t_start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
