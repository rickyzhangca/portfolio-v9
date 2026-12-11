"""
Bakes UV-space paper craft maps for the portfolio's 3D rigid-origami paper
airplanes (`src/lib/origami-plane.ts`) in Cycles on Apple Silicon GPU.

Because every origami model partitions the flat rectangular sheet [0, 1] x [0, 1]
into non-overlapping panels, baking directly into unfolded-sheet UV space gives
zero-seam, full-resolution textures that work simultaneously for:
  - side-leaning resting poses on the desk,
  - hover thermal levitation & 360° full-viewport 3D banking flight (by
    transforming the active light vector into the plane's local 3D frame), and
  - future real-time `unfold -> refold` model switching (simply scaling the
    crease/PRT weight by `foldProgress`).

Usage (~25-35s on Apple Silicon Metal GPU):

  blender -b --factory-startup --python tools/blender/paper-plane-bake.py -- \
    [--model basic-dart] [--out src/assets/paper-plane] [--samples 48] [--cpu]

Writes to --out:
  <model>-maps.webp   512 x 1328 lossless RGBA (512 x 664 front over 512 x 664 back):
                      R, G = tangent-space paper camber & soft crease normal
                             perturbation (0.5 = flat),
                      B    = paper stack optical density (0.35 1-layer, 0.70 2-layer,
                             1.0 4-layer nose — drives warm thin-paper translucency),
                      A    = Cycles path-traced ambient occlusion (flap contact
                             micro-shadow + keel V-groove crevice occlusion).
  <model>-prt.webp    1024 x 1328 grayscale (4 x 4 tiles of 256 x 332: rows 0-1
                      front face, rows 2-3 back face). Tiles 0-5: soft directional
                      sun at 30° elevation, plane-local azimuth 0°, 60°..300°
                      (`atan2(y_local, x_local)` with y_local down); tile 6: zenith
                      sun; tile 7: uniform upper-hemisphere sky. Encoded as
                      `sqrt(E / 1.35)` matching `tools/blender/id1-bake.py`.

Keep the sheet & Basic Dart fold constants in step with `src/lib/origami-plane.ts`.
"""

import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(flag, default):
    if flag in ARGS:
        return ARGS[ARGS.index(flag) + 1]
    return default


MODEL_ID = opt("--model", "basic-dart")
OUT_DIR = opt("--out", "src/assets/paper-plane")
TMP_DIR = opt("--tmp", tempfile.mkdtemp(prefix="plane-bake-"))
SAMPLES = int(opt("--samples", "48"))
USE_CPU = "--cpu" in ARGS
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

# --- Exact Basic Dart geometry (matches src/lib/origami-plane.ts) -----------
SHEET_W = 204.0
SHEET_L = 264.0
HALF_W = SHEET_W * 0.5
DEG = math.pi / 180.0

# Bake resolutions (exact 204:264 aspect -> 512x664 maps, 256x332 PRT tiles).
MAPS_W, MAPS_H = 512, 664
PRT_W, PRT_H = 256, 332
PRT_MAX = 1.35
PRT_RING_EL = 30.0 * DEG

# Paper physical thickness (local px) between front and back sheet surfaces.
PAPER_HALF_THICK = 0.06


def rotate_point_axis(p, origin, axis, angle):
    if abs(angle) < 1e-9:
        return p.copy()
    rot = Matrix.Rotation(angle, 3, axis)
    return origin + rot @ (p - origin)


def rotate_vec_axis(v, axis, angle):
    if abs(angle) < 1e-9:
        return v.copy()
    return Matrix.Rotation(angle, 3, axis) @ v


def build_basic_dart_panels():
    """Returns the 16 exact Basic Dart panels matching src/lib/origami-plane.ts."""
    h = HALF_W
    L = SHEET_L
    t_p1 = h / math.tan(78.75 * DEG)
    t_b = h / math.tan(67.5 * DEG)
    t_p2 = h / math.tan(56.25 * DEG)
    t_c = h
    t_m = h / math.tan(33.75 * DEG)
    t_d = h / math.tan(22.5 * DEG)
    s_f = L * math.tan(11.25 * DEG)

    nose3 = Vector((L, 0.0, 0.0))
    panels = []

    for sign in (-1.0, 1.0):
        side = 0 if sign < 0 else 1

        def pt(s, t, sg=sign):
            return (sg * s, t)

        def poly(pts, sg=sign):
            return list(pts) if sg > 0 else list(reversed(pts))

        def axis(deg, sg=sign):
            a = deg * DEG
            return Vector((-math.cos(a), sg * math.sin(a), 0.0)).normalized()

        h2 = (nose3, axis(45.0), sign * 180.0 * DEG)
        h3 = (nose3, axis(22.5), sign * 180.0 * DEG)
        h4 = (nose3, axis(0.0), -sign * 87.5 * DEG)
        h5 = (nose3, axis(11.25), sign * 81.5 * DEG)

        O = pt(0.0, 0.0)
        A = pt(h, 0.0)
        P1 = pt(h, t_p1)
        B = pt(h, t_b)
        P2 = pt(h, t_p2)
        C = pt(h, t_c)
        M = pt(h, t_m)
        D = pt(h, t_d)
        E = pt(h, L)
        F = pt(s_f, L)
        G = pt(0.0, L)

        # (id, polygon, hinges, layer_offset, optical_density, camber_amp, is_wing)
        # Strict monotonic layer separation prevents stacked panels from ever
        # intersecting during Cycles AO/PRT baking while keeping crisp V-flap contact.
        specs = [
            ("keel-base", [O, F, G], [h4], 0.0, 0.72, 0.25, False),
            ("wing-base", [O, D, E, F], [h5, h4], 0.0, 0.36, 1.55, True),
            ("wing-top", [O, M, D], [h3, h5, h4], 1.15, 0.72, 1.55, True),
            ("keel-mid", [O, C, M], [h3, h4], -0.65, 0.85, 0.20, False),
            ("nose-keel-u", [O, P2, C], [h2, h3, h4], -0.40, 1.0, 0.10, False),
            ("nose-wing-u", [O, B, P2], [h2, h3, h5, h4], 0.55, 1.0, 1.55, True),
            ("nose-wing-l", [O, P1, B], [h2, h5, h4], 0.28, 1.0, 1.55, True),
            ("nose-keel-l", [O, A, P1], [h2, h4], -0.18, 1.0, 0.08, False),
        ]
        prefix = "L" if side == 0 else "R"
        for name, pts, hinges, loff, density, camber, is_wing in specs:
            panels.append(
                {
                    "id": f"{prefix}-{name}",
                    "polygon": poly(pts),
                    "hinges": hinges,
                    "layer_offset": loff,
                    "density": density,
                    "camber": camber,
                    "is_wing": is_wing,
                    "sign": sign,
                }
            )
    return panels


def shared_wing_camber(folded_p, is_wing, camber_amp):
    """
    Smooth physical paper camber evaluated in FOLDED 3D coordinates so every
    stacked wing layer (wing-base, nose flaps, wing-top) bends together as one
    cohesive sheet and NEVER intersects an adjacent layer in Cycles!
    """
    if not is_wing:
        return 0.0
    # Normalized nose-to-tail (0 at nose x=SHEET_L, 1 at tail x=0) and span (0 at spine, 1 at tip).
    u = max(0.0, min(1.0, (SHEET_L - folded_p.x) / SHEET_L))
    span = max(0.0, min(1.0, abs(folded_p.y) / 54.0))
    # Gentle convex arch peaking mid-wing + soft trailing wingtip relax.
    arch = camber_amp * math.sin(math.pi * span) * (0.20 + 0.80 * u)
    tip_relax = -0.85 * (u ** 2.3) * (span ** 1.8)
    # Soft rounded wing-root shoulder near the spine fold.
    root_soft = 0.22 * (1.0 - math.exp(-abs(folded_p.y) / 3.8)) * u
    return arch + tip_relax + root_soft


def organic_paper_offset(s, t, panel, poly_pts):
    """
    Evaluates the shared folded-wing camber + whisper-fine paper stress ripple
    for panel point (s, t) so tangent-space normal maps and Blender's Cycles
    mesh agree 100% with zero inter-layer penetration.
    """
    p3 = Vector((SHEET_L - t, s, 0.0))
    for orig, ax, ang in panel["hinges"]:
        p3 = rotate_point_axis(p3, orig, ax, ang)
    base_camber = shared_wing_camber(p3, panel["is_wing"], panel["camber"])
    # Subtle micro-bevel on the visible Step-3 V-flap outer edge (lifts slightly
    # rather than dipping down, so it never penetrates wing-base underneath).
    min_edge_d = 1e9
    n = len(poly_pts)
    p = Vector((s, t))
    for i in range(n):
        a = Vector(poly_pts[i])
        b = Vector(poly_pts[(i + 1) % n])
        ba = b - a
        denom = max(ba.length_squared, 1e-6)
        proj = max(0.0, min(1.0, (p - a).dot(ba) / denom))
        d = (p - (a + ba * proj)).length
        if d < min_edge_d:
            min_edge_d = d
    bevel = 0.24 * (1.0 - math.exp(-min_edge_d / 2.2)) if "wing-top" in panel["id"] else 0.0
    ripple = 0.09 * math.sin(t * 0.08 + abs(s) * 0.05) * math.sin(abs(s) * 0.11)
    return base_camber + bevel + ripple


def subdivide_panel_grid(poly_pts, steps=18):
    """
    Generates a clean triangulated grid over a 3- or 4-vertex convex polygon in
    flat sheet (s, t) coordinates.
    """
    verts = []
    tris = []
    if len(poly_pts) == 3:
        a, b, c = [Vector(p) for p in poly_pts]
        idx_map = {}
        for i in range(steps + 1):
            for j in range(steps + 1 - i):
                u = i / steps
                v = j / steps
                w = 1.0 - u - v
                p = a * w + b * u + c * v
                idx_map[(i, j)] = len(verts)
                verts.append((p.x, p.y))
        for i in range(steps):
            for j in range(steps - i):
                v00 = idx_map[(i, j)]
                v10 = idx_map[(i + 1, j)]
                v01 = idx_map[(i, j + 1)]
                tris.append((v00, v10, v01))
                if i + j + 1 < steps:
                    v11 = idx_map[(i + 1, j + 1)]
                    tris.append((v10, v11, v01))
    else:
        a, b, c, d = [Vector(p) for p in poly_pts]
        idx_map = {}
        for i in range(steps + 1):
            for j in range(steps + 1):
                u = i / steps
                v = j / steps
                p = (
                    a * ((1 - u) * (1 - v))
                    + b * (u * (1 - v))
                    + c * (u * v)
                    + d * ((1 - u) * v)
                )
                idx_map[(i, j)] = len(verts)
                verts.append((p.x, p.y))
        for i in range(steps):
            for j in range(steps):
                v00 = idx_map[(i, j)]
                v10 = idx_map[(i + 1, j)]
                v11 = idx_map[(i + 1, j + 1)]
                v01 = idx_map[(i, j + 1)]
                tris.append((v00, v10, v11))
                tris.append((v00, v11, v01))
    return verts, tris


def build_sheet_objects(panels):
    """
    Creates two Blender objects:
      - `SheetFront` (side 0 of the flat sheet, offset +PAPER_HALF_THICK along its normal)
      - `SheetBack`  (side 1 of the flat sheet, offset -PAPER_HALF_THICK along its normal)
    Both share the plane's exact local 3D coordinate frame (in Blender we map
    y_blender = -y_webgpu so +Z stays up and right-handedness is preserved,
    then mirror sun azimuth signs accordingly!).
    """
    # First compute minZ so keel rests at z = 0, and center X/Y at (0, 0).
    all_pts = []
    panel_xforms = []
    for panel in panels:
        flips = sum(1 for _, _, ang in panel["hinges"] if abs(ang) > math.pi * 0.65)
        face_side = 1 if flips % 2 == 1 else 0
        flat_n = Vector((0.0, 0.0, 1.0))
        for _, ax, ang in panel["hinges"]:
            flat_n = rotate_vec_axis(flat_n, ax, ang)
        flat_n.normalize()
        outward_n = -flat_n if face_side == 1 else flat_n

        # Folded panel tangent basis (in WebGPU plane-local frame) for baking
        # exact tangent-space normal perturbations relative to the flat mesh!
        t_u = Vector((0.0, 1.0, 0.0))  # +s direction (+u on sheet)
        t_v = Vector((-1.0, 0.0, 0.0))  # +t direction (+v on sheet)
        for _, ax, ang in panel["hinges"]:
            t_u = rotate_vec_axis(t_u, ax, ang)
            t_v = rotate_vec_axis(t_v, ax, ang)
        t_u.normalize()
        t_v.normalize()

        pts2d, tris = subdivide_panel_grid(panel["polygon"], steps=22)
        folded_pts = []
        for s, t in pts2d:
            z_org = organic_paper_offset(s, t, panel, panel["polygon"])
            p3 = Vector((SHEET_L - t, s, 0.0))
            for orig, ax, ang in panel["hinges"]:
                p3 = rotate_point_axis(p3, orig, ax, ang)
            p3 = p3 + outward_n * (panel["layer_offset"] + z_org)
            folded_pts.append(p3)
            all_pts.append(p3)

        panel_xforms.append(
            {
                "panel": panel,
                "pts2d": pts2d,
                "tris": tris,
                "folded_pts": folded_pts,
                "flat_n": flat_n,
                "outward_n": outward_n,
                "face_side": face_side,
                "t_u": t_u,
                "t_v": t_v,
            }
        )

    xs = [p.x for p in all_pts]
    ys = [p.y for p in all_pts]
    zs = [p.z for p in all_pts]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)

    # Convert WebGPU local (x, y_down, z_up) -> Blender (x, -y_down, z_up) scaled by 0.01 (meters).
    SCALE = 0.01

    def to_blender(v):
        return Vector(((v.x - cx) * SCALE, -(v.y - cy) * SCALE, (v.z - min_z) * SCALE))

    def create_side_mesh(name, target_side):
        """
        target_side == 0: original sheet front face (normal = +flat_n)
        target_side == 1: original sheet back face  (normal = -flat_n)
        """
        mesh = bpy.data.meshes.new(name)
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")

        for item in panel_xforms:
            flat_n = item["flat_n"]
            side_sign = 1.0 if target_side == 0 else -1.0
            n_dir = flat_n * side_sign
            bm_verts = []
            uvs = []
            for (s, t), p3 in zip(item["pts2d"], item["folded_pts"]):
                p_off = p3 + n_dir * PAPER_HALF_THICK
                bm_verts.append(bm.verts.new(to_blender(p_off)))
                # Blender UV v=0 is bottom, WebGPU v=0 is top -> store v = 1 - t/L.
                uvs.append(((s + HALF_W) / SHEET_W, 1.0 - t / SHEET_L))

            bm.verts.ensure_lookup_table()
            n_bl = Vector((n_dir.x, -n_dir.y, n_dir.z)).normalized()
            for i0, i1, i2 in item["tris"]:
                v0, v1, v2 = bm_verts[i0], bm_verts[i1], bm_verts[i2]
                tri_n = (v1.co - v0.co).cross(v2.co - v0.co)
                if tri_n.length < 1e-12:
                    continue
                if tri_n.dot(n_bl) < 0.0:
                    verts_ordered = (v0, v2, v1)
                    uvs_ordered = (uvs[i0], uvs[i2], uvs[i1])
                else:
                    verts_ordered = (v0, v1, v2)
                    uvs_ordered = (uvs[i0], uvs[i1], uvs[i2])
                try:
                    face = bm.faces.new(verts_ordered)
                except ValueError:
                    continue
                face.smooth = True
                for loop, uv in zip(face.loops, uvs_ordered):
                    loop[uv_layer].uv = uv

        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj

    front_obj = create_side_mesh("SheetFront", 0)
    back_obj = create_side_mesh("SheetBack", 1)
    return front_obj, back_obj, panel_xforms


def rasterize_normal_and_density(panel_xforms):
    """
    Computes exact high-resolution tangent-space normal perturbation (R, G) and
    optical layer density (B) for both front & back sheet layers directly from
    our organic paper height field — zero ray-bias artifacts, razor smooth!
    """
    front = np.zeros((MAPS_H, MAPS_W, 4), dtype=np.float32)
    back = np.zeros((MAPS_H, MAPS_W, 4), dtype=np.float32)
    front[:, :, 0] = 0.5
    front[:, :, 1] = 0.5
    front[:, :, 2] = 0.5
    front[:, :, 3] = 1.0
    back[:, :, 0] = 0.5
    back[:, :, 1] = 0.5
    back[:, :, 2] = 0.5
    back[:, :, 3] = 1.0

    # Pixel coordinates in flat sheet (s, t) space.
    us = (np.arange(MAPS_W, dtype=np.float32) + 0.5) / MAPS_W
    vs = (np.arange(MAPS_H, dtype=np.float32) + 0.5) / MAPS_H
    S, T = np.meshgrid(us * SHEET_W - HALF_W, vs * SHEET_L)
    eps = 0.65

    for item in panel_xforms:
        panel = item["panel"]
        poly = panel["polygon"]
        # Point-in-convex-polygon mask on the (MAPS_H, MAPS_W) sheet grid.
        mask = np.ones((MAPS_H, MAPS_W), dtype=bool)
        n = len(poly)
        # Determine winding sign of polygon.
        area = 0.0
        for i in range(n):
            x0, y0 = poly[i]
            x1, y1 = poly[(i + 1) % n]
            area += x0 * y1 - x1 * y0
        w_sign = 1.0 if area >= 0 else -1.0
        for i in range(n):
            x0, y0 = poly[i]
            x1, y1 = poly[(i + 1) % n]
            cross = (x1 - x0) * (T - y0) - (y1 - y0) * (S - x0)
            mask &= cross * w_sign >= -0.35

        ys, xs = np.nonzero(mask)
        if len(xs) == 0:
            continue

        # Compute smooth analytical slope of organic_paper_offset over this panel.
        for py, px in zip(ys, xs):
            s = float(S[py, px])
            t = float(T[py, px])
            hx1 = organic_paper_offset(s + eps, t, panel, poly)
            hx0 = organic_paper_offset(s - eps, t, panel, poly)
            hy1 = organic_paper_offset(s, t + eps, panel, poly)
            hy0 = organic_paper_offset(s, t - eps, panel, poly)
            ds = (hx1 - hx0) / (2.0 * eps)
            dt = (hy1 - hy0) / (2.0 * eps)
            # Encode slope in [-0.5, 0.5] -> [0, 1] (0.5 = zero tilt).
            nx = max(-0.5, min(0.5, -ds * 0.85))
            ny = max(-0.5, min(0.5, -dt * 0.85))
            dens = panel["density"]
            # Front normal tilt vs Back normal tilt (opposite sign along paper normal).
            front[py, px, 0] = 0.5 + nx
            front[py, px, 1] = 0.5 + ny
            front[py, px, 2] = dens
            back[py, px, 0] = 0.5 - nx
            back[py, px, 1] = 0.5 - ny
            back[py, px, 2] = dens

    return front, back


def configure_cycles(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 0
    scene.cycles.transmission_bounces = 0
    scene.cycles.transparent_max_bounces = 2
    scene.cycles.bake_type = "DIFFUSE"
    scene.render.bake.margin = 4
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.use_clear = True
    scene.view_settings.view_transform = "Raw"

    if not USE_CPU:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for backend in ("METAL", "CUDA", "OPTIX"):
            try:
                prefs.compute_device_type = backend
                prefs.get_devices()
                gpus = [d for d in prefs.devices if d.type == backend]
                if gpus:
                    for d in prefs.devices:
                        d.use = d.type == backend
                    scene.cycles.device = "GPU"
                    print(f"[paper-plane-bake] Using Cycles GPU ({backend})")
                    return
            except Exception:
                continue
    scene.cycles.device = "CPU"
    print("[paper-plane-bake] Using Cycles CPU")


def setup_paper_material(objs, image):
    mat = bpy.data.materials.new("PaperClay")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfDiffuse")
    bsdf.inputs["Color"].default_value = (0.85, 0.85, 0.85, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.92
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    nodes.active = tex

    for obj in objs:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    return tex


def setup_world_and_sun():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("BakeWorld")
    world.use_nodes = True
    scene.world = world
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bg.inputs["Strength"].default_value = 0.0

    sun_data = bpy.data.lights.new("PrtSun", type="SUN")
    sun_data.energy = 1.0
    sun_data.angle = 14.0 * DEG
    sun_obj = bpy.data.objects.new("PrtSun", sun_data)
    bpy.context.collection.objects.link(sun_obj)
    return bg, sun_obj, sun_data


def bake_pass(obj, tex_node, image, bake_type, pass_filter):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    tex_node.image = image
    bpy.ops.object.bake(
        type=bake_type,
        pass_filter=pass_filter,
        use_clear=True,
        margin=2,
    )
    w, h = image.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(arr)
    # Flip vertically so row 0 is v = 0 (top of sheet in WebGPU / Canvas2D).
    return arr.reshape((h, w, 4))[::-1, :, :].copy()


def write_png(arr_u8, path):
    """Minimal pure-stdlib PNG writer (RGBA or grayscale) so Blender needs no PIL."""
    h, w, ch = arr_u8.shape
    color_type = 6 if ch == 4 else 0
    raw_rows = b"".join(b"\x00" + arr_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw_rows, 6))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def save_webp(arr_u8, path, lossless=False, quality=88):
    tmp_png = os.path.join(TMP_DIR, os.path.basename(path) + ".png")
    write_png(arr_u8, tmp_png)
    cmd = [CWEBP, "-quiet", "-m", "6"]
    if lossless:
        cmd.append("-lossless")
    else:
        cmd.extend(["-q", str(quality)])
    cmd.extend([tmp_png, "-o", path])
    subprocess.run(cmd, check=True)
    print(f"[paper-plane-bake] Wrote {path} ({os.path.getsize(path)} bytes)")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    panels = build_basic_dart_panels()
    front_obj, back_obj, panel_xforms = build_sheet_objects(panels)

    print("[paper-plane-bake] Computing tangent-space crease normals & density...")
    front_maps, back_maps = rasterize_normal_and_density(panel_xforms)

    configure_cycles(SAMPLES)
    ao_img = bpy.data.images.new(
        "BakeAO", width=MAPS_W, height=MAPS_H, alpha=False, float_buffer=True
    )
    prt_img = bpy.data.images.new(
        "BakePRT", width=PRT_W, height=PRT_H, alpha=False, float_buffer=True
    )
    tex_node = setup_paper_material([front_obj, back_obj], ao_img)
    bg, sun_obj, sun_data = setup_world_and_sun()

    # 1. Bake Cycles AO (48 samples, captures soft V-flap step & keel crevice shadows).
    print("[paper-plane-bake] Baking Cycles AO (front & back)...")
    bpy.context.scene.world.light_settings.distance = 0.20  # 20 local px in meters
    ao_front = bake_pass(front_obj, tex_node, ao_img, "AO", set())
    ao_back = bake_pass(back_obj, tex_node, ao_img, "AO", set())
    front_maps[:, :, 3] = np.clip(ao_front[:, :, 0], 0.0, 1.0)
    back_maps[:, :, 3] = np.clip(ao_back[:, :, 0], 0.0, 1.0)

    stacked_maps = np.concatenate([front_maps, back_maps], axis=0)
    maps_u8 = np.clip(np.round(stacked_maps * 255.0), 0, 255).astype(np.uint8)
    save_webp(
        maps_u8,
        os.path.join(OUT_DIR, f"{MODEL_ID}-maps.webp"),
        lossless=False,
        quality=94,
    )

    # 2. Bake 8-tile local-frame Cycles PRT for Front and Back sheet surfaces!
    # Directions in WebGPU plane-local frame:
    #   tiles 0..5: azimuth 0°, 60°..300° (`atan2(y_down, x)`), elevation 30°
    #   tile 6: zenith (0, 0, +1)
    #   tile 7: uniform upper-hemisphere sky ambient
    prt_sheet = np.zeros((PRT_H * 4, PRT_W * 4, 1), dtype=np.uint8)
    pass_filter = {"DIRECT", "INDIRECT"}

    def orient_sun_webgpu_dir(dx, dy, dz):
        # Convert WebGPU local direction (x, y_down, z_up) -> Blender (x, -y_down, z_up).
        # Blender SUN shines along its local -Z, so local +Z points TOWARD the sun!
        to_sun = Vector((dx, -dy, dz)).normalized()
        sun_obj.rotation_euler = to_sun.to_track_quat("Z", "Y").to_euler()

    for tile in range(8):
        if tile < 6:
            az = tile * 60.0 * DEG
            c_el = math.cos(PRT_RING_EL)
            s_el = math.sin(PRT_RING_EL)
            bg.inputs["Strength"].default_value = 0.0
            sun_data.energy = math.pi * 1.05
            sun_data.angle = 14.0 * DEG
            orient_sun_webgpu_dir(c_el * math.cos(az), c_el * math.sin(az), s_el)
        elif tile == 6:
            bg.inputs["Strength"].default_value = 0.0
            sun_data.energy = math.pi * 1.05
            sun_data.angle = 20.0 * DEG
            orient_sun_webgpu_dir(0.0, 0.0, 1.0)
        else:
            sun_data.energy = 0.0
            bg.inputs["Strength"].default_value = 0.95

        print(f"[paper-plane-bake] Baking PRT tile {tile + 1}/8...")
        row_in_layer = tile // 4
        col = tile % 4
        for layer_idx, obj in enumerate((front_obj, back_obj)):
            raw = bake_pass(obj, tex_node, prt_img, "DIFFUSE", pass_filter)
            luma = (
                0.2126 * raw[:, :, 0]
                + 0.7152 * raw[:, :, 1]
                + 0.0722 * raw[:, :, 2]
            )
            encoded = np.sqrt(np.clip(luma / PRT_MAX, 0.0, 1.0))
            u8 = np.clip(np.round(encoded * 255.0), 0, 255).astype(np.uint8)
            r0 = (layer_idx * 2 + row_in_layer) * PRT_H
            c0 = col * PRT_W
            prt_sheet[r0 : r0 + PRT_H, c0 : c0 + PRT_W, 0] = u8

    save_webp(
        prt_sheet,
        os.path.join(OUT_DIR, f"{MODEL_ID}-prt.webp"),
        lossless=False,
        quality=90,
    )
    print("[paper-plane-bake] Done!")


if __name__ == "__main__":
    main()
