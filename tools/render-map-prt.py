"""
Parametric 3D Blender 5.3 Cycles baker for the V3 accordion-folded Tiny Toronto
street map 3D crease, relaxed-panel normal, height, and AO map (`streetmap-crease-maps.webp`).

Usage:
  blender --background --factory-startup --python tools/render-map-prt.py -- \
    [--tmp-dir .bake-tmp] [--out-dir src/assets/folders] [--preview] [--cpu]

Coordinate & normal convention (matches `folder-shader.wgsl` and `map-shader.wgsl`):
  - Local map space: +x right (0..120 CSS px), +y down (0..272 CSS px), +z up
    out of the desk toward the viewer.
  - 1 local CSS px = 1 mm physical proportion = 0.01 Blender units (`UNIT = 0.01`).
  - Desk-space normals `(nx, ny, nz)` encoded as:
      R = nx * 0.5 + 0.5   (right-facing facet / crease => nx > 0 => R > 0.5)
      G = ny * 0.5 + 0.5   (bottom-facing facet / crease => ny > 0 => G > 0.5)

Generated asset in `src/assets/folders/`:
  `streetmap-crease-maps.webp` (240 x 544 = 120 x 272 CSS px at 2x, lossless `-exact` RGBA,
  load straight/unpremultiplied):
    - Real folded paper map lying nearly flat on a desk:
        * Open paper panels relax gently toward the desk away from creases
          (|nx| ~ 0.018 at x=30 vs x=90, |ny| ~ 0.014..0.016 across horizontal panels)
          so BOTH halves receive natural grazing light with a subtle 10-14% tonal step
          instead of splitting into a harsh 50/50 black cliff.
        * Within ~2.2 local px of the x = 60.0, y = 90.7, and y = 181.3 fold lines,
          paper memory curls into a crisp 1.2 local-px folded ridge (nx/ny up to +/-0.28).
        * Subtle localized origami diamond buckles at (60.0, 90.7) and (60.0, 181.3).
        * Tight 0.8px folded paper spines on left (x = 0) & bottom (y = 272), razor-sharp
          0.6px trimmed paper edges on top (y = 0) & right (x = 120).
    R: Cycles Raw 3D normal nx * 0.5 + 0.5 (zero denoise)
    G: Cycles Raw 3D normal ny * 0.5 + 0.5 (zero denoise)
    B: normalized 3D height z above desk in [0, 1]
    A: Cycles ray-traced AO (~0.38 in y = 90.7 valley crease & folded spines) + subtle
       ultra-tight (1.2 local-px wide) paper-fibre thinning on mountain crease apexes
       (0.50..0.74), anchored at 0.50 on flat open panels.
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
from mathutils import Vector

MAP_W = 120.0
MAP_H = 272.0
DENSITY = 2  # 240 x 544 px
UNIT = 0.01  # 1 local CSS px = 1 mm = 0.01 Blender units

X_MID = 60.0
Y_VALLEY = 90.7
Y_MOUNTAIN = 181.3
CREASE_RADIUS = 0.26  # crisp paper-fold apex radius (~1.2 local-px folded ridge width)
CURL_DECAY = 0.88     # localized paper memory curl relaxing cleanly within ~2.2 local px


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


def write_png(path, arr_u8):
    h, w, c = arr_u8.shape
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


def to_u8(arr):
    return np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8)


def smoothstep(e0, e1, x):
    span = e1 - e0
    if abs(span) < 1e-8:
        return np.zeros_like(x, dtype=np.float32)
    t = np.clip((x - e0) / span, 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh, do_unlink=True)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img, do_unlink=True)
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
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.use_adaptive_sampling = False
    scene.render.film_transparent = True
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.view_transform = "Raw"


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


def ensure_nodes(datablock):
    if datablock.node_tree is None:
        datablock.use_nodes = True
    return datablock.node_tree


def make_desk_normal_material(name="MapDeskNormalMat", bevel_radius=0.0, bevel_samples=16):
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

    mx = nodes.new("ShaderNodeMath")
    mx.operation = "MULTIPLY_ADD"
    mx.inputs[1].default_value = 0.5
    mx.inputs[2].default_value = 0.5
    links.new(sep.outputs["X"], mx.inputs[0])

    my = nodes.new("ShaderNodeMath")
    my.operation = "MULTIPLY_ADD"
    my.inputs[1].default_value = -0.5
    my.inputs[2].default_value = 0.5
    links.new(sep.outputs["Y"], my.inputs[0])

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


def make_ao_emission_material(name="MapAoMat", distance=0.05, samples=16, only_local=True):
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


def eval_map_fields(X, Y):
    """
    V3 Real 3D folded paper street map lying nearly flat on a desk (120 x 272 mm):
      1. Gentle open-panel relaxation away from creases:
           - Central vertical fold at x = 60.0: open panel slope |nx| = 0.018 at x=30 vs x=90
             (subtle, natural 10-14% tonal step under grazing light, zero 50/50 black cliff!).
           - Horizontal 3-panel accordion (y = 90.7 valley, y = 181.3 mountain):
             gentle open panel slopes ny ~ +0.015, -0.016, +0.015.
      2. Crisp 1.2 local-px localized paper-fold curls within ~2.2 local px of x=60,
         y=90.7, and y=181.3:
           - Paper memory curl peaks at nx/ny ~ +/-0.26..+/-0.28 right along each crease ridge
             and relaxes exponentially back to the gently resting panel over ~2.2 local px!
      3. Localized origami diamond buckle reliefs at (60.0, 90.7) and (60.0, 181.3).
      4. Tight physical edges:
           - Left (x = 0) & bottom (y = 272): 0.80 local-px folded paper spines
           - Top (y = 0) & right (x = 120):   0.60 local-px razor-trimmed cut edges
    """
    X = np.asarray(X, dtype=np.float64)
    Y = np.asarray(Y, dtype=np.float64)

    dx_c = X - X_MID
    dy_v = Y - Y_VALLEY
    dy_m = Y - Y_MOUNTAIN
    rc = CREASE_RADIUS
    lam = CURL_DECAY

    # 1. Gentle resting paper tent across left/right halves (|nx| = 0.018 on open panel centers).
    s_x = 0.018
    v_panel = 1.15 - s_x * (np.sqrt(dx_c * dx_c + 1.4 * 1.4) - 1.4)

    # Localized paper-memory mountain ridge curl right along x = 60.0 (peaks |nx| ~ 0.26..0.28
    # inside x = 58.5..61.5 and decays cleanly within ~2.2px back to the resting panel!).
    v_curl = 0.62 * np.exp(-np.sqrt(dx_c * dx_c + rc * rc) / lam)

    # 2. Gentle 3-panel horizontal accordion resting slopes (+0.015, -0.016, +0.015).
    s0, s1, s2 = 0.015, 0.016, 0.015
    delta_val = s1 + s0
    delta_mnt = -s2 - s1
    m_base = 0.5 * (-s0 - s2)
    h_acc_raw = (
        m_base * Y
        + 0.5 * delta_val * np.sqrt(dy_v * dy_v + 1.4 * 1.4)
        + 0.5 * delta_mnt * np.sqrt(dy_m * dy_m + 1.4 * 1.4)
    )
    h_acc = h_acc_raw - float(h_acc_raw.min())

    # Localized horizontal paper-memory curls:
    # - Crisp V-valley fold curl at y = 90.7 (negative -> sharp +/-0.27 ny + genuine Cycles valley AO!)
    # - Crisp mountain fold curl at y = 181.3 (positive -> sharp +/-0.26 ny ridge!)
    valley_curl = -0.60 * np.exp(-np.sqrt(dy_v * dy_v + rc * rc) / lam)
    mount_curl = 0.56 * np.exp(-np.sqrt(dy_m * dy_m + rc * rc) / lam)

    # 3. Localized origami diamond buckle reliefs at the two orthogonal crease intersections:
    d_dia1 = np.abs(dx_c) + np.abs(dy_v)
    d_dia2 = np.abs(dx_c) + np.abs(dy_m)
    origami_buckle = (
        -0.16 * np.exp(-((d_dia1 / 3.8) ** 2))
        + 0.14 * np.exp(-((d_dia2 / 3.8) ** 2))
    )

    # 4. Tight physical edges (zero interior bevel bleed past 0.8px / 0.6px):
    left_fold = np.where(
        X < 0.80,
        -0.38 * (1.0 - np.sin(0.5 * math.pi * np.clip(X / 0.80, 0.0, 1.0))),
        0.0,
    )
    bot_fold = np.where(
        MAP_H - Y < 0.80,
        -0.38 * (1.0 - np.sin(0.5 * math.pi * np.clip((MAP_H - Y) / 0.80, 0.0, 1.0))),
        0.0,
    )
    top_cut = np.where(
        Y < 0.60,
        -0.25 * (1.0 - np.sin(0.5 * math.pi * np.clip(Y / 0.60, 0.0, 1.0))),
        0.0,
    )
    right_cut = np.where(
        MAP_W - X < 0.60,
        -0.25 * (1.0 - np.sin(0.5 * math.pi * np.clip((MAP_W - X) / 0.60, 0.0, 1.0))),
        0.0,
    )
    edge_profile = left_fold + bot_fold + top_cut + right_cut

    raw_z = v_panel + v_curl + h_acc + valley_curl + mount_curl + origami_buckle + edge_profile
    z_min = float(raw_z.min())
    z_local = (raw_z - z_min) + 0.20
    z_norm = np.clip(
        (z_local - float(z_local.min())) / max(float(z_local.max() - z_local.min()), 1e-4),
        0.0,
        1.0,
    )

    # Subtle ultra-tight (1.2 local-px wide) paper-fibre thinning strictly on the mountain
    # crease apexes (x = 60.0 and y = 181.3), suppressed at the valley intersection.
    thin_v = np.exp(-0.5 * (dx_c / 0.42) ** 2)
    thin_h = 0.86 * np.exp(-0.5 * (dy_m / 0.42) ** 2)
    valley_suppress = np.exp(-0.5 * (dy_v / 0.80) ** 2)
    mountain_thin = np.clip(np.maximum(thin_v, thin_h) * (1.0 - 0.88 * valley_suppress), 0.0, 1.0)

    # Tight valley crease core mask (used alongside Cycles ray-traced AO to hit clean ~0.38 valley trough).
    valley_core = np.clip(np.exp(-0.5 * (dy_v / 0.65) ** 2), 0.0, 1.0)

    return (
        z_local.astype(np.float32),
        z_norm.astype(np.float32),
        mountain_thin.astype(np.float32),
        valley_core.astype(np.float32),
    )


def build_map_solid_mesh():
    """
    Build a high-resolution non-uniform 3D folded streetmap solid mesh:
      - Dense 0.09-0.11 local-px vertex clustering across the 3 localized 2.2px crease curls
        (x=60, y=90.7, y=181.3) and all 4 tight paper edges (0.6px / 0.8px)
      - Clean 1.5px spacing across gently resting open paper panels
      - Real extruded 0.36mm paper-stack perimeter skirt so Cycles AO sees folded edges
    """
    xs = np.unique(
        np.concatenate([
            np.linspace(0.0, 1.2, 17),                   # 0.075px across left 0.8px folded spine
            np.linspace(1.2, X_MID - 3.6, 38),
            np.linspace(X_MID - 3.6, X_MID + 3.6, 73),   # 0.10px across x=60 curled fold ridge
            np.linspace(X_MID + 3.6, MAP_W - 1.0, 38),
            np.linspace(MAP_W - 1.0, MAP_W, 15),         # 0.07px across right 0.6px trimmed edge
        ])
    )
    ys = np.unique(
        np.concatenate([
            np.linspace(0.0, 1.0, 15),                          # 0.07px across top 0.6px trimmed edge
            np.linspace(1.0, Y_VALLEY - 3.6, 54),
            np.linspace(Y_VALLEY - 3.6, Y_VALLEY + 3.6, 73),    # 0.10px across y=90.7 valley fold
            np.linspace(Y_VALLEY + 3.6, Y_MOUNTAIN - 3.6, 54),
            np.linspace(Y_MOUNTAIN - 3.6, Y_MOUNTAIN + 3.6, 73),  # 0.10px across y=181.3 mountain
            np.linspace(Y_MOUNTAIN + 3.6, MAP_H - 1.2, 54),
            np.linspace(MAP_H - 1.2, MAP_H, 17),                # 0.075px across bottom 0.8px spine
        ])
    )
    gX, gY = np.meshgrid(xs, ys)
    gZ, _, _, _ = eval_map_fields(gX, gY)

    h, w = gZ.shape
    bm = bmesh.new()

    top_v = [[None] * w for _ in range(h)]
    for r in range(h):
        by = -(float(ys[r]) - MAP_H * 0.5) * UNIT
        for c in range(w):
            bx = (float(xs[c]) - MAP_W * 0.5) * UNIT
            bz = float(gZ[r, c]) * UNIT
            top_v[r][c] = bm.verts.new((bx, by, bz))

    # Top folded paper sheet quads (CCW in Blender space -> +Z outward).
    for r in range(h - 1):
        for c in range(w - 1):
            bm.faces.new((
                top_v[r][c],
                top_v[r + 1][c],
                top_v[r + 1][c + 1],
                top_v[r][c + 1],
            ))

    # Perimeter skirt descending 0.36mm to desk contact so Cycles AO sees folded paper thickness.
    perim_top = (
        [top_v[r][0] for r in range(h - 1)]
        + [top_v[h - 1][c] for c in range(w - 1)]
        + [top_v[r][w - 1] for r in range(h - 1, 0, -1)]
        + [top_v[0][c] for c in range(w - 1, 0, -1)]
    )
    perim_bot = [
        bm.verts.new((v.co.x, v.co.y, max(0.0, v.co.z - 0.36 * UNIT))) for v in perim_top
    ]
    n_p = len(perim_top)
    for i in range(n_p):
        j = (i + 1) % n_p
        bm.faces.new((perim_bot[i], perim_bot[j], perim_top[j], perim_top[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    # Keep perimeter rim seam sharp so side walls never pull top edge normals.
    perim_set = set(perim_top)
    for e in bm.edges:
        if e.verts[0] in perim_set and e.verts[1] in perim_set:
            e.smooth = False

    mesh = bpy.data.meshes.new("FoldedStreetmapMesh")
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    obj = bpy.data.objects.new("FoldedStreetmap", mesh)
    bpy.context.collection.objects.link(obj)
    mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
    mod.use_edge_angle = False
    mod.use_edge_sharp = True
    return obj


def main():
    print("\n=== Baking V3 Accordion-Folded Streetmap 3D Crease Map ===", flush=True)
    clear_scene()
    scene = bpy.context.scene
    configure_cycles(scene)

    # Upper-hemisphere sky world for Cycles multi-bounce AO pass.
    world = bpy.data.worlds.new("MapWorld")
    w_tree = ensure_nodes(world)
    w_nodes = w_tree.nodes
    w_links = w_tree.links
    w_nodes.clear()
    w_out = w_nodes.new("ShaderNodeOutputWorld")
    w_bg = w_nodes.new("ShaderNodeBackground")
    w_bg.inputs["Strength"].default_value = 0.0
    w_tex = w_nodes.new("ShaderNodeTexCoord")
    w_sep = w_nodes.new("ShaderNodeSeparateXYZ")
    w_gt = w_nodes.new("ShaderNodeMath")
    w_gt.operation = "GREATER_THAN"
    w_gt.inputs[1].default_value = 0.0
    w_links.new(w_tex.outputs["Generated"], w_sep.inputs[0])
    w_links.new(w_sep.outputs["Z"], w_gt.inputs[0])
    w_links.new(w_gt.outputs[0], w_bg.inputs["Color"])
    w_links.new(w_bg.outputs["Background"], w_out.inputs["Surface"])
    scene.world = world

    # Orthographic top-down camera framing exact 120 x 272 local px at 2x = 240 x 544.
    bpy.ops.object.camera_add(location=(0.0, 0.0, 10.0))
    cam = bpy.context.active_object
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.ortho_scale = MAP_W * UNIT
    cam.data.clip_start = 0.1
    cam.data.clip_end = 50.0
    cam.rotation_euler = (0.0, 0.0, 0.0)
    scene.camera = cam
    pw, ph = int(MAP_W * DENSITY), int(MAP_H * DENSITY)
    scene.render.resolution_x = pw
    scene.render.resolution_y = ph

    sheet_obj = build_map_solid_mesh()

    # Desk bounce plane at z = 0 (invisible to camera).
    bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0.0, 0.0, 0.0))
    desk = bpy.context.active_object
    desk.visible_camera = False
    desk_mat = bpy.data.materials.new("MapDeskMat")
    bsdf_d = ensure_nodes(desk_mat).nodes["Principled BSDF"]
    bsdf_d.inputs["Base Color"].default_value = (0.68, 0.68, 0.68, 1.0)
    bsdf_d.inputs["Roughness"].default_value = 1.0
    desk.data.materials.append(desk_mat)

    # Pass 1: Cycles Raw 3D facet + razor-crease normals (zero denoise!).
    norm_mat = make_desk_normal_material(
        "MapDeskNormalMat", bevel_radius=0.06 * UNIT, bevel_samples=16
    )
    sheet_obj.data.materials.clear()
    sheet_obj.data.materials.append(norm_mat)
    n_exr = render_exr(scene, "map_norm", samples=32 if PREVIEW else 64, denoise=False)

    # Pass 2: Cycles tight ray-traced local crevice AO (`ShaderNodeAmbientOcclusion`, only_local=True).
    micro_ao_mat = make_ao_emission_material(
        "MapMicroAo", distance=4.5 * UNIT, samples=16, only_local=True
    )
    sheet_obj.data.materials.clear()
    sheet_obj.data.materials.append(micro_ao_mat)
    mao_exr = render_exr(scene, "map_micro_ao", samples=32 if PREVIEW else 64, denoise=False)

    # Pass 3: Cycles wider AO with desk bounce plane (`only_local=False`) for folded edge shadows.
    wide_ao_mat = make_ao_emission_material(
        "MapWideAo", distance=10.0 * UNIT, samples=16, only_local=False
    )
    sheet_obj.data.materials.clear()
    sheet_obj.data.materials.append(wide_ao_mat)
    wao_exr = render_exr(scene, "map_wide_ao", samples=32 if PREVIEW else 64, denoise=False)

    # Exact pixel-center height & ultra-tight mountain fibre-thinning fields at 240 x 544.
    px_x = (np.arange(pw) + 0.5) * (MAP_W / pw)
    px_y = (np.arange(ph) + 0.5) * (MAP_H / ph)
    pX, pY = np.meshgrid(px_x, px_y)
    _pz, z_norm, mountain_thin, valley_core = eval_map_fields(pX, pY)

    alpha = np.clip(n_exr[..., 3], 0.0, 1.0)
    n_unpremul = np.clip(n_exr[..., :3] / np.maximum(alpha[..., None], 1e-4), 0.0, 1.0)

    mao_val = np.clip(mao_exr[..., 0] / np.maximum(alpha, 1e-4), 0.0, 1.0)
    wao_val = np.clip(wao_exr[..., 0] / np.maximum(alpha, 1e-4), 0.0, 1.0)

    # Normalize Cycles AO against planar panel median so flat panels anchor cleanly at 0.50:
    flat_mask = (
        (pX > 8.0) & (pX < MAP_W - 8.0)
        & (np.abs(pX - X_MID) > 8.0)
        & (pY > 8.0) & (pY < MAP_H - 8.0)
        & (np.abs(pY - Y_VALLEY) > 8.0)
        & (np.abs(pY - Y_MOUNTAIN) > 8.0)
    )
    ao_raw = 0.70 * mao_val + 0.30 * wao_val
    ao_flat = float(np.median(ao_raw[flat_mask]))
    # Cycles AO darkening below 0.50 (valley crease crevice & tight 0.8px folded spine shadow).
    ao_dip = np.clip((ao_flat - ao_raw) / max(ao_flat, 1e-4), 0.0, 1.0)
    # Amplify genuine Cycles micro-valley dip cleanly into ~0.12 (anchored at 0.50 -> ~0.38 valley AO).
    valley_darken = np.clip(ao_dip * 1.25 + valley_core * 0.06, 0.0, 0.22)
    # Subtle ultra-tight 1.2 local-px mountain crease fibre-thinning above 0.50 (peaks at ~0.72).
    mount_boost = mountain_thin * 0.22
    alpha_chan = np.clip(0.50 - valley_darken + mount_boost, 0.24, 0.74)

    packed = np.stack(
        [n_unpremul[..., 0], n_unpremul[..., 1], z_norm, alpha_chan], axis=-1
    ).astype(np.float32)

    map_png = os.path.join(TMP_DIR, "streetmap-crease-maps.png")
    map_webp = os.path.join(OUT_DIR, "streetmap-crease-maps.webp")
    write_png(map_png, to_u8(packed))
    subprocess.run(
        [CWEBP, "-lossless", "-exact", "-z", "9", "-quiet", map_png, "-o", map_webp],
        check=True,
    )

    # Quantitative verification: gentle resting panel tilt + crisp +/-0.26 curled crease ridge!
    nx_img = packed[..., 0] * 2.0 - 1.0
    ny_img = packed[..., 1] * 2.0 - 1.0
    nx_left_center = float(np.median(nx_img[240:300, 50:70]))      # x=25..35 (panel center x=30)
    nx_right_center = float(np.median(nx_img[240:300, 170:190]))   # x=85..95 (panel center x=90)
    nx_ridge_min = float(nx_img[272, 117:123].min())               # x=58.5..61.5 left crease flank
    nx_ridge_max = float(nx_img[272, 117:123].max())               # x=58.5..61.5 right crease flank
    ny_top_panel = float(np.median(ny_img[40:140, 30:90]))         # open top panel
    ny_mid_panel = float(np.median(ny_img[220:320, 30:90]))        # open mid panel
    ny_bot_panel = float(np.median(ny_img[400:500, 30:90]))        # open bottom panel
    ny_val_min = float(ny_img[178:185, 60].min())                  # y=89..92.5 valley flanks
    ny_val_max = float(ny_img[178:185, 60].max())

    a_valley = float(packed[179:184, 60, 3].min())   # y=90.7 valley crease trough AO
    a_mount = float(packed[272, 119:121, 3].max())   # x=60.0 central mountain apex
    a_flat = float(np.median(packed[flat_mask, 3]))
    mount_width_texels = int((packed[272, :, 3] > 0.55).sum())

    print(
        f"streetmap-crease-maps stats: "
        f"R(nx)=[{packed[...,0].min():.3f},{packed[...,0].max():.3f}] "
        f"G(ny)=[{packed[...,1].min():.3f},{packed[...,1].max():.3f}] "
        f"B(z)=[{packed[...,2].min():.3f},{packed[...,2].max():.3f}] "
        f"A(ao/thin)=[{packed[...,3].min():.3f},{packed[...,3].max():.3f}]",
        flush=True,
    )
    print(
        f"streetmap open panels: L_nx(x=30)={nx_left_center:+.4f}, R_nx(x=90)={nx_right_center:+.4f} "
        f"(target ~+/-0.016..0.020), top_ny={ny_top_panel:+.4f}, mid_ny={ny_mid_panel:+.4f}, bot_ny={ny_bot_panel:+.4f}",
        flush=True,
    )
    print(
        f"streetmap crease curls: x=60 ridge nx=[{nx_ridge_min:+.3f},{nx_ridge_max:+.3f}] (target ~+/-0.26), "
        f"y=90.7 valley ny=[{ny_val_min:+.3f},{ny_val_max:+.3f}]",
        flush=True,
    )
    print(
        f"streetmap A channel: valley_min={a_valley:.3f} (target ~0.38), flat_med={a_flat:.3f} (~0.50), "
        f"mount_apex={a_mount:.3f} (0.50..0.74), center_thin_width={mount_width_texels} texels "
        f"({mount_width_texels * 0.5:.1f} CSS px)",
        flush=True,
    )
    assert -0.022 <= nx_left_center <= -0.014 and 0.014 <= nx_right_center <= 0.022, (
        f"Open panel gentle nx tilt out of range: L={nx_left_center:+.4f}, R={nx_right_center:+.4f}"
    )
    assert nx_ridge_min <= -0.22 and nx_ridge_max >= 0.22, (
        f"x=60 crease ridge curl too weak: [{nx_ridge_min:+.3f}, {nx_ridge_max:+.3f}]"
    )
    assert ny_top_panel > 0.010 and ny_mid_panel < -0.010 and ny_bot_panel > 0.010, (
        "Top/mid/bot accordion panel ny flip check failed!"
    )
    assert 0.32 <= a_valley <= 0.43 and 0.48 <= a_flat <= 0.52 and 0.60 <= a_mount <= 0.74, (
        f"Fold AO / ridge thinning check failed: valley={a_valley:.3f}, flat={a_flat:.3f}, mount={a_mount:.3f}"
    )
    assert mount_width_texels <= 4, (
        f"Mountain thinning stripe too wide: {mount_width_texels} texels!"
    )
    size_kb = os.path.getsize(map_webp) / 1024.0
    print(f"WROTE {map_webp} ({pw}x{ph}, {size_kb:.1f} KB)", flush=True)


if __name__ == "__main__":
    main()
