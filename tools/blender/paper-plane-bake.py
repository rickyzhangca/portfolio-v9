"""
Bakes UV-space paper craft maps for the portfolio's constructive 3D rigid-origami
paper airplanes (`src/lib/origami-plane.ts`) in Cycles on Apple Silicon GPU.

Uses the exact same constructive sequential folding (`split_and_fold`) on the
306 x 396 (8.5 x 11" at 36 px/in) sheet as `src/lib/origami-plane.ts`, and
dilates exposed outer-wing AO & PRT across interior/keel UV seams so bilinear
filtering and mipmapping never bleed dark pocket/keel texels onto visible
center-spine or nose-cap seams.

Usage (~18s per model on Apple Silicon Metal GPU):

  blender -b --factory-startup --python tools/blender/paper-plane-bake.py -- \
    [--model arrowhead|basic-dart] [--out src/assets/paper-plane] [--samples 48] [--cpu]

Writes to --out:
  <model>-maps.webp   512 x 1328 RGBA (512 x 664 front over 512 x 664 back):
                      R, G = tangent-space paper camber & soft crease slope (0.5 = flat),
                      B    = paper stack optical density,
                      A    = Cycles path-traced AO (dilated cleanly across seams).
  <model>-prt.webp    1024 x 1328 grayscale (4 x 4 tiles of 256 x 332: rows 0-1
                      front face, rows 2-3 back face), encoded as sqrt(E / 1.35).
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


MODEL_ID = opt("--model", "arrowhead")
OUT_DIR = opt("--out", "src/assets/paper-plane")
TMP_DIR = opt("--tmp", tempfile.mkdtemp(prefix="plane-bake-"))
SAMPLES = int(opt("--samples", "48"))
USE_CPU = "--cpu" in ARGS
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

# --- Exact geometry constants matching src/lib/origami-plane.ts --------------
SHEET_W = 306.0
SHEET_L = 396.0
HALF_W = SHEET_W * 0.5
INCH_PX = SHEET_L / 11.0
DEG = math.pi / 180.0
STACK_RANK_THICK = 0.055
PAPER_HALF_THICK = 0.015

MAPS_W, MAPS_H = 512, 664
PRT_W, PRT_H = 256, 332
PRT_MAX = 1.35
PRT_RING_EL = 30.0 * DEG


def rot_pt(p, origin, axis, angle):
    if abs(angle) < 1e-9:
        return p.copy()
    return origin + Matrix.Rotation(angle, 3, axis) @ (p - origin)


def rot_vec(v, axis, angle):
    if abs(angle) < 1e-9:
        return v.copy()
    return Matrix.Rotation(angle, 3, axis) @ v


class SheetBuilder:
    """Exact mirror of createSheetBuilder in src/lib/origami-plane.ts."""

    def __init__(self, width, length):
        self.width = width
        self.length = length
        h = width * 0.5
        L = length
        c = 2.0
        init_uv = [
            (-h + c, 0.0),
            (h - c, 0.0),
            (h, c),
            (h, L - c),
            (h - c, L),
            (-h + c, L),
            (-h, L - c),
            (-h, c),
        ]
        self.polys = [
            {
                "uv": init_uv,
                "cur": [Vector((L - t, s, 0.0)) for s, t in init_uv],
                "steps": [],
                "z_order": 0,
                "side": 0,
            }
        ]
        self.max_top = 0
        self.min_bot = 0

    def split_and_fold(
        self,
        name,
        plane_o,
        plane_n,
        axis_dir,
        angle_rad,
        is_3d=False,
        to_top=None,
        set_side=None,
        filt=None,
    ):
        po = Vector(plane_o)
        pn = Vector(plane_n).normalized()
        ax = Vector(axis_dir).normalized()
        prev_max = self.max_top
        prev_min = self.min_bot
        eps = 1e-4

        def next_z(old_z):
            if to_top is None:
                return old_z
            if to_top:
                z = prev_max + (prev_max - old_z) + 1
                self.max_top = max(self.max_top, z)
                return z
            z = prev_min - (old_z - prev_min) - 1
            self.min_bot = min(self.min_bot, z)
            return z

        out = []
        for p in self.polys:
            if filt is not None and not filt(p):
                out.append(p)
                continue
            dists = [(v - po).dot(pn) for v in p["cur"]]
            if max(dists) <= eps:
                out.append(p)
                continue
            if min(dists) >= -eps:
                nz = next_z(p["z_order"])
                out.append(
                    {
                        "uv": p["uv"],
                        "cur": [rot_pt(v, po, ax, angle_rad) for v in p["cur"]],
                        "steps": p["steps"] + [(name, po, ax, angle_rad, is_3d, nz)],
                        "z_order": nz,
                        "side": p["side"] if set_side is None else set_side,
                    }
                )
                continue

            pos_uv, pos_cur, neg_uv, neg_cur = [], [], [], []
            n = len(p["cur"])
            for i in range(n):
                j = (i + 1) % n
                di, dj = dists[i], dists[j]
                uvi, uvj = p["uv"][i], p["uv"][j]
                ci, cj = p["cur"][i], p["cur"][j]
                if di >= -eps:
                    pos_uv.append(uvi)
                    pos_cur.append(ci)
                if di <= eps:
                    neg_uv.append(uvi)
                    neg_cur.append(ci)
                if (di > eps and dj < -eps) or (di < -eps and dj > eps):
                    frac = di / (di - dj)
                    muv = (
                        uvi[0] + frac * (uvj[0] - uvi[0]),
                        uvi[1] + frac * (uvj[1] - uvi[1]),
                    )
                    mc = ci + (cj - ci) * frac
                    pos_uv.append(muv)
                    pos_cur.append(mc)
                    neg_uv.append(muv)
                    neg_cur.append(mc)

            if len(neg_cur) >= 3:
                out.append(
                    {
                        "uv": neg_uv,
                        "cur": neg_cur,
                        "steps": list(p["steps"]),
                        "z_order": p["z_order"],
                        "side": p["side"],
                    }
                )
            if len(pos_cur) >= 3:
                nz = next_z(p["z_order"])
                out.append(
                    {
                        "uv": pos_uv,
                        "cur": [rot_pt(v, po, ax, angle_rad) for v in pos_cur],
                        "steps": p["steps"] + [(name, po, ax, angle_rad, is_3d, nz)],
                        "z_order": nz,
                        "side": p["side"] if set_side is None else set_side,
                    }
                )
        self.polys = out

    def finalize(self, is_exposed_fn):
        all_z = {0}
        for p in self.polys:
            all_z.add(p["z_order"])
            for st in p["steps"]:
                all_z.add(st[5])
        sorted_z = sorted(all_z)
        zero_idx = sorted_z.index(0)

        def rank_of(raw):
            return sorted_z.index(raw) - zero_idx

        panels = []
        for idx, p in enumerate(self.polys):
            is_wing = any(st[0].startswith("wing") for st in p["steps"])
            steps = [
                (st[0], st[1], st[2], st[3], st[4], rank_of(st[5]))
                for st in p["steps"]
            ]
            # Optical layer count heuristic from rank magnitude.
            density = min(1.0, 0.36 + abs(rank_of(p["z_order"])) * 0.08)
            panels.append(
                {
                    "id": f"p{idx}",
                    "polygon": p["uv"],
                    "steps": steps,
                    "is_wing": is_wing,
                    "is_exposed": is_exposed_fn(p),
                    "density": density,
                    "camber": 1.65 if is_wing else 0.15,
                }
            )
        return panels


def build_model_panels(model_id):
    builder = SheetBuilder(SHEET_W, SHEET_L)
    h = HALF_W
    L = SHEET_L

    if model_id == "arrowhead":
        x_s2 = L - 1.0 * INCH_PX
        builder.split_and_fold("s2", (x_s2, 0, 0), (1, 0, 0), (0, -1, 0), math.pi, to_top=True)
        builder.split_and_fold("s3L", (x_s2, 0, 0), (1, -1, 0), (-1, -1, 0), math.pi, to_top=False)
        builder.split_and_fold("s3R", (x_s2, 0, 0), (1, 1, 0), (-1, 1, 0), -math.pi, to_top=False)
        x_s4 = x_s2 - h
        builder.split_and_fold("s4", (x_s4, 0, 0), (1, 0, 0), (0, 1, 0), math.pi, to_top=False)
        x_s5 = x_s4 - h * 0.5
        builder.split_and_fold(
            "s5", (x_s5, 0, 0), (-1, 0, 0), (0, 1, 0), math.pi, to_top=False, filt=lambda p: p["z_order"] <= -2
        )
        a67 = 67.5 * DEG
        builder.split_and_fold(
            "s7L", (x_s4, 0, 0), (math.sin(a67), -math.cos(a67), 0), (-math.cos(a67), -math.sin(a67), 0), -math.pi, to_top=True
        )
        builder.split_and_fold(
            "s7R", (x_s4, 0, 0), (math.sin(a67), math.cos(a67), 0), (-math.cos(a67), math.sin(a67), 0), math.pi, to_top=True
        )
        builder.split_and_fold("s8L", (x_s4, 0, 0), (1, -1, 0), (-1, -1, 0), -math.pi, to_top=True)
        builder.split_and_fold("s8R", (x_s4, 0, 0), (1, 1, 0), (-1, 1, 0), math.pi, to_top=True)

        keel_ang = 89.2 * DEG
        builder.split_and_fold("keelL", (x_s4, 0, 0), (0, -1, 0), (-1, 0, 0), keel_ang, is_3d=True, set_side=-1)
        builder.split_and_fold("keelR", (x_s4, 0, 0), (0, 1, 0), (-1, 0, 0), -keel_ang, is_3d=True, set_side=1)

        alpha = 19.5 * DEG
        k_ax = Vector((-1, 0, 0))
        w_ax_l = rot_vec(Vector((-math.cos(alpha), -math.sin(alpha), 0)), k_ax, keel_ang)
        w_n_l = rot_vec(Vector((math.sin(alpha), -math.cos(alpha), 0)), k_ax, keel_ang)
        w_ax_r = rot_vec(Vector((-math.cos(alpha), math.sin(alpha), 0)), k_ax, -keel_ang)
        w_n_r = rot_vec(Vector((math.sin(alpha), math.cos(alpha), 0)), k_ax, -keel_ang)

        builder.split_and_fold("wingL", (x_s4, 0, 0), w_n_l, w_ax_l, -83.2 * DEG, is_3d=True, filt=lambda p: p["side"] == -1)
        builder.split_and_fold("wingR", (x_s4, 0, 0), w_n_r, w_ax_r, 83.2 * DEG, is_3d=True, filt=lambda p: p["side"] == 1)
        return builder.finalize(lambda p: p["z_order"] <= 0)

    if model_id == "basic-dart":
        builder.split_and_fold("d2L", (L, 0, 0), (1, -1, 0), (-1, -1, 0), math.pi, to_top=False)
        builder.split_and_fold("d2R", (L, 0, 0), (1, 1, 0), (-1, 1, 0), -math.pi, to_top=False)
        a22 = 22.5 * DEG
        builder.split_and_fold(
            "d3L", (L, 0, 0), (math.sin(a22), -math.cos(a22), 0), (-math.cos(a22), -math.sin(a22), 0), math.pi, to_top=False
        )
        builder.split_and_fold(
            "d3R", (L, 0, 0), (math.sin(a22), math.cos(a22), 0), (-math.cos(a22), math.sin(a22), 0), -math.pi, to_top=False
        )

        keel_ang = 88.8 * DEG
        builder.split_and_fold("keelL", (L, 0, 0), (0, -1, 0), (-1, 0, 0), keel_ang, is_3d=True, set_side=-1)
        builder.split_and_fold("keelR", (L, 0, 0), (0, 1, 0), (-1, 0, 0), -keel_ang, is_3d=True, set_side=1)

        alpha = 11.25 * DEG
        k_ax = Vector((-1, 0, 0))
        w_ax_l = rot_vec(Vector((-math.cos(alpha), -math.sin(alpha), 0)), k_ax, keel_ang)
        w_n_l = rot_vec(Vector((math.sin(alpha), -math.cos(alpha), 0)), k_ax, keel_ang)
        w_ax_r = rot_vec(Vector((-math.cos(alpha), math.sin(alpha), 0)), k_ax, -keel_ang)
        w_n_r = rot_vec(Vector((math.sin(alpha), math.cos(alpha), 0)), k_ax, -keel_ang)

        builder.split_and_fold("wingL", (L, 0, 0), w_n_l, w_ax_l, -82.8 * DEG, is_3d=True, filt=lambda p: p["side"] == -1)
        builder.split_and_fold("wingR", (L, 0, 0), w_n_r, w_ax_r, 82.8 * DEG, is_3d=True, filt=lambda p: p["side"] == 1)
        return builder.finalize(lambda p: p["z_order"] == 0 or p["z_order"] <= -2)

    raise ValueError(f"Unknown model: {model_id}")


def eval_panel_point(panel, s, t):
    pos = Vector((SHEET_L - t, s, 0.0))
    normal = Vector((0.0, 0.0, 1.0))
    cur_z = 0.0
    applied_3d = False
    for _, orig, ax, ang, is_3d, post_rank in panel["steps"]:
        if is_3d and not applied_3d:
            pos.z += cur_z
            applied_3d = True
        pos = rot_pt(pos, orig, ax, ang)
        normal = rot_vec(normal, ax, ang)
        if not is_3d:
            cur_z = -post_rank * STACK_RANK_THICK
    if not applied_3d:
        pos.z += cur_z
    return pos, normal.normalized()


def organic_camber_z(folded_p, panel):
    """Smooth physical wing camber applied strictly along world +Z so left/right halves never cross y = 0."""
    if not panel["is_wing"]:
        return 0.0
    span = min(1.0, abs(folded_p.y) / 92.0)
    u = max(0.0, min(1.0, (SHEET_L - folded_p.x) / SHEET_L))
    arch = panel["camber"] * math.sin(math.pi * span) * (0.25 + 0.75 * u)
    tip_relax = -0.8 * (u ** 2.2) * (span ** 1.8)
    return arch + tip_relax


def subdivide_convex_poly(poly_pts, steps=14):
    """Fan-triangulates any convex polygon from its centroid and subdivides each sector smoothly."""
    cx = sum(p[0] for p in poly_pts) / len(poly_pts)
    cy = sum(p[1] for p in poly_pts) / len(poly_pts)
    center = Vector((cx, cy))
    verts = []
    tris = []
    for k in range(len(poly_pts)):
        a = center
        b = Vector(poly_pts[k])
        c = Vector(poly_pts[(k + 1) % len(poly_pts)])
        idx_map = {}
        for i in range(steps + 1):
            for j in range(steps + 1 - i):
                u = i / steps
                v = j / steps
                w = 1.0 - u - v
                pt = a * w + b * u + c * v
                idx_map[(i, j)] = len(verts)
                verts.append((pt.x, pt.y))
        for i in range(steps):
            for j in range(steps - i):
                v00 = idx_map[(i, j)]
                v10 = idx_map[(i + 1, j)]
                v01 = idx_map[(i, j + 1)]
                tris.append((v00, v10, v01))
                if i + j + 1 < steps:
                    v11 = idx_map[(i + 1, j + 1)]
                    tris.append((v10, v11, v01))
    return verts, tris


def build_sheet_objects(panels):
    all_pts = []
    panel_xforms = []
    for panel in panels:
        pts2d, tris = subdivide_convex_poly(panel["polygon"], steps=12)
        _, flat_n = eval_panel_point(panel, panel["polygon"][0][0], panel["polygon"][0][1])
        folded_pts = []
        for s, t in pts2d:
            p3, _ = eval_panel_point(panel, s, t)
            # Add camber strictly along +Z so wings never cross centerline y = 0!
            p3.z += organic_camber_z(p3, panel)
            folded_pts.append(p3)
            all_pts.append(p3)
        panel_xforms.append(
            {
                "panel": panel,
                "pts2d": pts2d,
                "tris": tris,
                "folded_pts": folded_pts,
                "flat_n": flat_n,
            }
        )

    xs = [p.x for p in all_pts]
    ys = [p.y for p in all_pts]
    zs = [p.z for p in all_pts]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)
    scale = 0.01

    def to_blender(v):
        return Vector(((v.x - cx) * scale, -(v.y - cy) * scale, (v.z - min_z) * scale))

    def create_side_mesh(name, target_side):
        mesh = bpy.data.meshes.new(name)
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        side_sign = 1.0 if target_side == 0 else -1.0

        for item in panel_xforms:
            n_dir = item["flat_n"] * side_sign
            bm_verts = []
            uvs = []
            for (s, t), p3 in zip(item["pts2d"], item["folded_pts"]):
                p_off = p3 + n_dir * PAPER_HALF_THICK
                bm_verts.append(bm.verts.new(to_blender(p_off)))
                uvs.append(((s + HALF_W) / SHEET_W, 1.0 - t / SHEET_L))

            bm.verts.ensure_lookup_table()
            n_bl = Vector((n_dir.x, -n_dir.y, n_dir.z)).normalized()
            for i0, i1, i2 in item["tris"]:
                v0, v1, v2 = bm_verts[i0], bm_verts[i1], bm_verts[i2]
                tri_n = (v1.co - v0.co).cross(v2.co - v0.co)
                if tri_n.length < 1e-12:
                    continue
                if tri_n.dot(n_bl) < 0.0:
                    verts_ord = (v0, v2, v1)
                    uvs_ord = (uvs[i0], uvs[i2], uvs[i1])
                else:
                    verts_ord = (v0, v1, v2)
                    uvs_ord = (uvs[i0], uvs[i1], uvs[i2])
                try:
                    face = bm.faces.new(verts_ord)
                except ValueError:
                    continue
                face.smooth = True
                for loop, uv in zip(face.loops, uvs_ord):
                    loop[uv_layer].uv = uv

        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj

    return create_side_mesh("SheetFront", 0), create_side_mesh("SheetBack", 1), panel_xforms


def build_uv_masks_and_normals(panel_xforms):
    """
    Computes tangent-space normal maps (R, G), optical density (B), AND exact
    boolean masks of exposed outer-wing texels at both MAPS and PRT resolutions
    so we can dilate clean outer-wing shading across UV seams!
    """
    front = np.zeros((MAPS_H, MAPS_W, 4), dtype=np.float32)
    back = np.zeros((MAPS_H, MAPS_W, 4), dtype=np.float32)
    front[:, :, :3] = 0.5
    front[:, :, 3] = 1.0
    back[:, :, :3] = 0.5
    back[:, :, 3] = 1.0

    exposed_wing_maps = np.zeros((MAPS_H, MAPS_W), dtype=bool)
    exposed_wing_prt = np.zeros((PRT_H, PRT_W), dtype=bool)

    us_m = (np.arange(MAPS_W, dtype=np.float32) + 0.5) / MAPS_W
    vs_m = (np.arange(MAPS_H, dtype=np.float32) + 0.5) / MAPS_H
    Sm, Tm = np.meshgrid(us_m * SHEET_W - HALF_W, vs_m * SHEET_L)

    us_p = (np.arange(PRT_W, dtype=np.float32) + 0.5) / PRT_W
    vs_p = (np.arange(PRT_H, dtype=np.float32) + 0.5) / PRT_H
    Sp, Tp = np.meshgrid(us_p * SHEET_W - HALF_W, vs_p * SHEET_L)

    def poly_mask(poly, S, T, pad=0.0):
        m = np.ones(S.shape, dtype=bool)
        n = len(poly)
        area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
        w_sign = 1.0 if area >= 0 else -1.0
        for i in range(n):
            x0, y0 = poly[i]
            x1, y1 = poly[(i + 1) % n]
            edge_len = max(math.hypot(x1 - x0, y1 - y0), 1e-5)
            cross = ((x1 - x0) * (T - y0) - (y1 - y0) * (S - x0)) / edge_len
            m &= cross * w_sign >= -pad
        return m

    eps = 0.8
    for item in panel_xforms:
        panel = item["panel"]
        poly = panel["polygon"]
        mask_m = poly_mask(poly, Sm, Tm, pad=0.25)
        if panel["is_exposed"] and panel["is_wing"]:
            # Erode 1 texel inward from keel/pocket seams before dilation so zero
            # seam boundary pixels contaminate the clean outer wing!
            exposed_wing_maps |= poly_mask(poly, Sm, Tm, pad=-0.9)
            exposed_wing_prt |= poly_mask(poly, Sp, Tp, pad=-1.4)

        ys, xs = np.nonzero(mask_m)
        for py, px in zip(ys, xs):
            s = float(Sm[py, px])
            t = float(Tm[py, px])
            p_sx1, _ = eval_panel_point(panel, s + eps, t)
            p_sx0, _ = eval_panel_point(panel, s - eps, t)
            p_ty1, _ = eval_panel_point(panel, s, t + eps)
            p_ty0, _ = eval_panel_point(panel, s, t - eps)
            ds = (organic_camber_z(p_sx1, panel) - organic_camber_z(p_sx0, panel)) / (2.0 * eps)
            dt = (organic_camber_z(p_ty1, panel) - organic_camber_z(p_ty0, panel)) / (2.0 * eps)
            nx = max(-0.45, min(0.45, -ds * 0.75))
            ny = max(-0.45, min(0.45, -dt * 0.75))
            dens = panel["density"]
            front[py, px, 0] = 0.5 + nx
            front[py, px, 1] = 0.5 + ny
            front[py, px, 2] = dens
            back[py, px, 0] = 0.5 - nx
            back[py, px, 1] = 0.5 - ny
            back[py, px, 2] = dens

    return front, back, exposed_wing_maps, exposed_wing_prt


def dilate_clean_field(field_2d, valid_mask, iterations=10, neutral_val=1.0):
    """
    Replaces non-exposed (buried pocket / narrow keel slot) texels with clean
    dilated neighbor values from `valid_mask`, falling back smoothly to
    `neutral_val` far inside buried flaps. Eliminates 100% of dark UV seam bleed!
    """
    out = np.where(valid_mask, field_2d, neutral_val).astype(np.float32)
    known = valid_mask.copy()
    for _ in range(iterations):
        # 4-connected + diagonal 8-neighbor average of known texels.
        acc = np.zeros_like(out)
        cnt = np.zeros_like(out)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                shifted_val = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
                shifted_k = np.roll(np.roll(known, dy, axis=0), dx, axis=1)
                acc += np.where(shifted_k, shifted_val, 0.0)
                cnt += np.where(shifted_k, 1.0, 0.0)
        newly = (~known) & (cnt > 0)
        out = np.where(newly, acc / np.maximum(cnt, 1.0), out)
        known |= newly
    return out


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
    scene.render.bake.margin = 2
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
    sun_data.angle = 16.0 * DEG
    sun_obj = bpy.data.objects.new("PrtSun", sun_data)
    bpy.context.collection.objects.link(sun_obj)
    return bg, sun_obj, sun_data


def bake_pass(obj, tex_node, image, bake_type, pass_filter):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    tex_node.image = image
    bpy.ops.object.bake(type=bake_type, pass_filter=pass_filter, use_clear=True, margin=2)
    w, h = image.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(arr)
    return arr.reshape((h, w, 4))[::-1, :, :].copy()


def write_png(arr_u8, path):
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
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw_rows, 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def save_webp(arr_u8, path, quality=92):
    tmp_png = os.path.join(TMP_DIR, os.path.basename(path) + ".png")
    write_png(arr_u8, tmp_png)
    subprocess.run([CWEBP, "-quiet", "-m", "6", "-q", str(quality), tmp_png, "-o", path], check=True)
    print(f"[paper-plane-bake] Wrote {path} ({os.path.getsize(path)} bytes)")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    panels = build_model_panels(MODEL_ID)
    front_obj, back_obj, panel_xforms = build_sheet_objects(panels)
    front_maps, back_maps, exp_maps, exp_prt = build_uv_masks_and_normals(panel_xforms)

    configure_cycles(SAMPLES)
    ao_img = bpy.data.images.new("BakeAO", width=MAPS_W, height=MAPS_H, alpha=False, float_buffer=True)
    prt_img = bpy.data.images.new("BakePRT", width=PRT_W, height=PRT_H, alpha=False, float_buffer=True)
    tex_node = setup_paper_material([front_obj, back_obj], ao_img)
    bg, sun_obj, sun_data = setup_world_and_sun()

    print(f"[paper-plane-bake] Baking {MODEL_ID} Cycles AO...")
    bpy.context.scene.world.light_settings.distance = 0.22
    ao_front = np.clip(bake_pass(front_obj, tex_node, ao_img, "AO", set())[:, :, 0], 0.85, 1.0)
    ao_back = np.clip(bake_pass(back_obj, tex_node, ao_img, "AO", set())[:, :, 0], 0.85, 1.0)
    front_maps[:, :, 3] = dilate_clean_field(ao_front, exp_maps, iterations=12, neutral_val=0.96)
    back_maps[:, :, 3] = dilate_clean_field(ao_back, exp_maps, iterations=12, neutral_val=0.96)

    stacked_maps = np.concatenate([front_maps, back_maps], axis=0)
    save_webp(np.clip(np.round(stacked_maps * 255.0), 0, 255).astype(np.uint8), os.path.join(OUT_DIR, f"{MODEL_ID}-maps.webp"), quality=94)

    prt_sheet = np.zeros((PRT_H * 4, PRT_W * 4, 1), dtype=np.uint8)
    pass_filter = {"DIRECT", "INDIRECT"}

    def orient_sun(dx, dy, dz):
        to_sun = Vector((dx, -dy, dz)).normalized()
        sun_obj.rotation_euler = to_sun.to_track_quat("Z", "Y").to_euler()

    for tile in range(8):
        if tile < 6:
            az = tile * 60.0 * DEG
            c_el, s_el = math.cos(PRT_RING_EL), math.sin(PRT_RING_EL)
            bg.inputs["Strength"].default_value = 0.0
            sun_data.energy = math.pi * 1.02
            sun_data.angle = 16.0 * DEG
            orient_sun(c_el * math.cos(az), c_el * math.sin(az), s_el)
            neutral_luma = 0.80
        elif tile == 6:
            bg.inputs["Strength"].default_value = 0.0
            sun_data.energy = math.pi * 1.02
            sun_data.angle = 20.0 * DEG
            orient_sun(0.0, 0.0, 1.0)
            neutral_luma = 0.85
        else:
            sun_data.energy = 0.0
            bg.inputs["Strength"].default_value = 0.95
            neutral_luma = 0.85

        print(f"[paper-plane-bake] Baking {MODEL_ID} PRT tile {tile + 1}/8...")
        row_in_layer, col = tile // 4, tile % 4
        for layer_idx, obj in enumerate((front_obj, back_obj)):
            raw = bake_pass(obj, tex_node, prt_img, "DIFFUSE", pass_filter)
            luma = 0.2126 * raw[:, :, 0] + 0.7152 * raw[:, :, 1] + 0.0722 * raw[:, :, 2]
            clean_luma = dilate_clean_field(luma, exp_prt, iterations=10, neutral_val=neutral_luma)
            encoded = np.sqrt(np.clip(clean_luma / PRT_MAX, 0.0, 1.0))
            u8 = np.clip(np.round(encoded * 255.0), 0, 255).astype(np.uint8)
            r0 = (layer_idx * 2 + row_in_layer) * PRT_H
            c0 = col * PRT_W
            prt_sheet[r0 : r0 + PRT_H, c0 : c0 + PRT_W, 0] = u8

    save_webp(prt_sheet, os.path.join(OUT_DIR, f"{MODEL_ID}-prt.webp"), quality=90)
    print(f"[paper-plane-bake] Finished {MODEL_ID}!")


if __name__ == "__main__":
    main()
