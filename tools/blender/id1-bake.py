"""
Bakes ID-1, the desk's comms unit (`src/lib/id1.ts`), in Cycles through a
true 90° top-down orthographic plan view matching the rest of the portfolio
desk, built on a strict 11px modular Swiss grid (394 x 86, 11.5px concentric
outer corners, crisp 1.55px 45° TX-6 CNC perimeter chamfer):
  - Left column: recessed OLED display inside a 1.4px 45° diamond-cut chamfer
    cradling 2.5D curved-edge cover glass (2.6px perimeter meniscus), a flush
    ringless 8.5px matte grey LED diffuser, and a 22px concave copy button in
    a 0.65px hairline bore;
  - Middle column: proud TX-6 41.1px circular cool-silver CNC aluminium mail
    button rising +2.6px proud out of a 42px CNC circular bore (0.45px seam,
    1.4px 45° machined button chamfer);
  - Right column: three equal-width 39px bottom-flush TP-7 hinged aluminium
    paddles with an 8px top cylindrical specular roll and 1px dark slits.

It is split into two layers: the chassis, and the movers (the three paddles,
the TX-6 circular mail button and the copy button). Each layer is rendered
with the other hidden from the camera but still casting shadows and bouncing
light, so the slits and circular bores receive genuine Cycles occlusion and
multi-bounce reflections.

The camera is orthographic looking straight down -Z (`rotation_euler = (0,0,0)`,
`pixel_aspect_x = 1.0`, `pixel_aspect_y = 1.0`). Frames cover x = -4..398
and y = -4..90 (394 x 86 plan + 4px margin, zero front-wall overhang), at
3 texels per px (1206 x 282; PRT at 2 texels per px, 804 x 188 per tile).

Usage (about 40s on Apple Silicon GPU):

  blender -b --factory-startup --python tools/blender/id1-bake.py -- \
    [--out src/assets/id1] [--tmp <dir>] [--samples 64] [--cpu]

Writes to --out:
  id1-maps.webp     1206 x 564, lossless RGBA, the chassis frame above the
                    movers': R, G = desk normal x, y (x right, y down the
                    screen) * 0.5 + 0.5; B = sRGB albedo, which also names
                    the finish (0.85 satin metal, 0.97 polished chamfer,
                    0.20 matte LED diffuser, 0.09 dark interior,
                    0.045 2.5D cover glass);
                    A = coverage. RGB is dilated past the silhouette.
  id1-prt.webp      3216 x 752 grey, 4 x 4 tiles of 804 x 188: rows 0-1
                    the chassis, rows 2-3 the movers. Tiles 0-5: a sun at 30°
                    elevation, desk azimuth 0°, 60° .. 300° (atan2(y, x),
                    y down the screen); tile 6: a sun overhead; tile 7: an
                    even sky over the upper hemisphere. Stored as sqrt(E / 1.35).
  id1-chassis.webp, id1-keys.webp
                    1206 x 282 RGBA AgX beauty renders of each layer in a
                    cool architectural studio, for the DOM card without the
                    lamp and as subtle Cycles studio modulation under WebGPU.

Keep the constants below in step with `src/lib/id1.ts`.
"""

import math
import os
import shutil
import struct
import subprocess
import sys
import zlib

import bpy
import numpy as np
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(flag, default):
    if flag in ARGS:
        return ARGS[ARGS.index(flag) + 1]
    return default


OUT_DIR = opt("--out", "src/assets/id1")
TMP_DIR = opt("--tmp", tempfile.mkdtemp(prefix="id1-bake-"))
SAMPLES = int(opt("--samples", "64"))
USE_CPU = "--cpu" in ARGS
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

# --- Geometry, in the card's CSS px (src/lib/id1.ts) ------------------------
WALL = 11.0
W, H = 394.0, 86.0
T = 14.0
R = 11.5
EDGE_ROLL = 1.55
EDGE_MICRO = 0.22

SCREEN = (WALL, WALL, WALL + 198.0, WALL + 31.0)
SCREEN_R = 4.5
BEZEL = 1.4
GLASS_STEP = 0.15
GLASS_MENISCUS_W = 2.6
GLASS_MENISCUS_D = 1.15

ROW_Y = (SCREEN[3] + H) / 2.0
COPY_R = WALL
COPY_C = (SCREEN[2] - COPY_R, ROW_Y)
HOLE_R = COPY_R + 0.65
HOLE_CHAMFER = 0.5
HOLE_DEPTH = 5.0

LED_R = 4.25
LED_C = (SCREEN[2] - 2.0 * COPY_R - 12.0, ROW_Y)

MAIL_HOLE_R = 21.0
MAIL_HOLE_CHAMFER = 0.55
MAIL_HOLE_DEPTH = 6.0
MAIL_BTN_R = 20.55
MAIL_C = (SCREEN[2] + WALL + MAIL_HOLE_R, H * 0.5)
MAIL_PROUD = 2.6
MAIL_BEVEL_W = 1.4
MAIL_BEVEL_MICRO = 0.18

PADDLE_SLIT = 1.0
PADDLE_COUNT = 3
PADDLE_W = 39.0
POCKET_LEFT_GAP = 2.0
POCKET_TOP_GAP = 1.6
POCKET_X = MAIL_C[0] + MAIL_HOLE_R + WALL
POCKET_Y = WALL
POCKET_FLOOR = 6.0
POCKET_EDGE = 0.7

PADDLE_X = POCKET_X + POCKET_LEFT_GAP
PADDLE_Y = POCKET_Y + POCKET_TOP_GAP
PADDLE_PITCH = PADDLE_W + PADDLE_SLIT
PADDLE_DEPTH = 6.5
PADDLE_HINGE_ROLL = 8.0
PADDLE_HINGE_DEPTH = 4.2
PADDLE_SIDE_ROLL = 0.5
PADDLE_RECESS = 0.15
PADDLE_R = 0.8

# --- Frame -----------------------------------------------------------------
MARGIN = 4.0
FX0, FX1 = -MARGIN, W + MARGIN
FY0, FY1 = -MARGIN, H + MARGIN
DENSITY = 3
PRT_DENSITY = 2
RES_X = round((FX1 - FX0) * DENSITY)
RES_Y = round((FY1 - FY0) * DENSITY)
UNIT = 0.01
STEP = 0.25
DETAIL_STEP = 0.2

CLAY = 0.8
PRT_MAX = 1.35
RING_ELEVATION = math.radians(30.0)
SUN_ANGLE = math.radians(3.0)

# The shader tells the finishes apart by these greys.
ALBEDO = {
    "metal": 0.85,
    "interior": 0.09,
    "glass": 0.045,
    "led": 0.20,
    "polished": 0.97,
}
CLASSES = ["metal", "interior", "glass", "led", "polished"]


# --- Small helpers ---------------------------------------------------------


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


def cwebp(png, webp, *flags):
    subprocess.run([CWEBP, *flags, "-quiet", png, "-o", webp], check=True)


def to_u8(a):
    return np.clip(np.rint(a * 255.0), 0, 255).astype(np.uint8)


def fillet(d, r):
    """How far a rolled edge of radius r drops at d px in from the edge."""
    t = np.clip(r - d, 0.0, None)
    return np.where(d < r, r - np.sqrt(np.clip(r * r - t * t, 0.0, None)), 0.0)


def cnc_bevel(d, w=EDGE_ROLL, micro=EDGE_MICRO):
    """Crisp 45° CNC perimeter bevel of width `w` px with tiny `micro` px
    smooth top and outer transition fillets (never a mushy soap roll)."""
    d_arr = np.asarray(d, dtype=np.float64)
    u_top = np.clip((w + micro - d_arr) / (2.0 * micro), 0.0, 1.0)
    top_fillet = micro * u_top * u_top
    linear_bevel = w - d_arr
    s_out = np.clip((micro - d_arr) / micro, 0.0, 1.0)
    out_fillet = (w - micro) + micro * (s_out + 0.6 * s_out * s_out)
    drop = np.where(
        d_arr >= w + micro,
        0.0,
        np.where(d_arr > w - micro, top_fillet, np.where(d_arr >= micro, linear_bevel, out_fillet)),
    )
    return drop


def ellipse_roll(d, width, depth):
    """Smooth quarter-ellipse cylindrical roll spanning `width` px and dropping `depth` px."""
    u = np.clip((width - d) / width, 0.0, 1.0)
    return np.where(d < width, depth * (1.0 - np.sqrt(np.clip(1.0 - u * u, 0.0, None))), 0.0)


def sd_round_rect(x, y, x0, y0, x1, y1, radii):
    """Signed distance to a rounded rectangle; radii = (tl, tr, br, bl)."""
    cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    hx, hy = (x1 - x0) * 0.5, (y1 - y0) * 0.5
    px, py = x - cx, y - cy
    tl, tr, br, bl = radii
    r = np.where(px > 0, np.where(py > 0, br, tr), np.where(py > 0, bl, tl))
    qx = np.abs(px) - hx + r
    qy = np.abs(py) - hy + r
    outside = np.hypot(np.maximum(qx, 0.0), np.maximum(qy, 0.0))
    return outside + np.minimum(np.maximum(qx, qy), 0.0) - r


def dilate(rgb, mask, steps):
    out = rgb.copy()
    valid = mask.copy()
    for _ in range(steps):
        acc = np.zeros_like(out)
        count = np.zeros(valid.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                v = np.roll(np.roll(valid, dy, 0), dx, 1)
                o = np.roll(np.roll(out, dy, 0), dx, 1)
                acc += o * v[..., None]
                count += v
        grow = (~valid) & (count > 0)
        out[grow] = acc[grow] / count[grow][:, None]
        valid = valid | grow
    return out


# --- Height fields ---------------------------------------------------------

METAL, INTERIOR, GLASS, LED, POLISHED = range(5)


def grid(x0, x1, y0, y1, step=STEP):
    xs = np.arange(x0, x1 + 1e-6, step)
    ys = np.arange(y0, y1 + 1e-6, step)
    return np.meshgrid(xs, ys)


def chassis_field():
    """The slab's top faceplate in 90° plan view: dead-flat satin aluminium
    framed by a crisp 2.2px 45° CNC perimeter bevel (11.5px concentric corners),
    a 1.4px 45° diamond-cut display chamfer cradling 2.5D curved cover glass,
    a flush ringless 8.5px matte LED diffuser, a 22px copy button bore, a 42px
    TX-6 circular mail bore, and the recessed dark 3-paddle pocket.
    """
    X, Y = grid(-1.0, W + 1.0, -1.0, H + 1.0, step=DETAIL_STEP)
    inside = -sd_round_rect(X, Y, 0, 0, W, H, (R, R, R, R))
    Z = T - cnc_bevel(inside, EDGE_ROLL, EDGE_MICRO)
    cls = np.full(X.shape, METAL, np.int32)

    # Display window: crisp 1.4px 45° diamond-cut aluminium chamfer cradling
    # thick 2.5D curved-edge cover glass (2.6px convex perimeter meniscus).
    depth = -sd_round_rect(X, Y, *SCREEN, (SCREEN_R,) * 4)
    g_depth = np.maximum(depth - BEZEL, 0.0)
    glass_z = T - BEZEL - GLASS_STEP - ellipse_roll(g_depth, GLASS_MENISCUS_W, GLASS_MENISCUS_D)
    window = np.where(depth < BEZEL, T - depth, glass_z)
    Z = np.where(depth > 0, window, Z)
    cls = np.where((depth > 0.05) & (depth < BEZEL), POLISHED, cls)
    cls = np.where(depth >= BEZEL, GLASS, cls)

    # Copy button bore: 0.65px hairline circular gap + crisp 0.5px bore chamfer.
    rho = np.hypot(X - COPY_C[0], Y - COPY_C[1])
    rim = HOLE_R + HOLE_CHAMFER
    Z = np.where(rho < rim, np.minimum(Z, T - (rim - rho) * 0.85), Z)
    Z = np.where(rho < HOLE_R, T - HOLE_DEPTH, Z)
    cls = np.where(rho < HOLE_R - 0.1, INTERIOR, cls)

    # TX-6 circular mail bore: 42px diameter CNC bore with crisp 0.6px 45° chamfer.
    rm = np.hypot(X - MAIL_C[0], Y - MAIL_C[1])
    mail_rim = MAIL_HOLE_R + MAIL_HOLE_CHAMFER
    Z = np.where(rm < mail_rim, np.minimum(Z, T - (mail_rim - rm) * 0.95), Z)
    Z = np.where(rm < MAIL_HOLE_R, T - MAIL_HOLE_DEPTH, Z)
    cls = np.where(rm < MAIL_HOLE_R - 0.1, INTERIOR, cls)

    # Flush, ringless matte LED diffuser disc (dead-flush at Z = T, zero bezel ring).
    rl = np.hypot(X - LED_C[0], Y - LED_C[1])
    cls = np.where(rl < LED_R, LED, cls)

    # Recessed dark 3-paddle pocket: U-channel on left and top with crisp 0.7px
    # rolled pocket lip, deep dark floor visible only through the slits/channels.
    sp = sd_round_rect(X, Y, POCKET_X, POCKET_Y, W + 40, H + 40, (1.4,) * 4)
    Z = np.where(sp >= 0, np.minimum(Z, T - fillet(sp, POCKET_EDGE)), Z)
    Z = np.where(sp < 0, POCKET_FLOOR, Z)
    cls = np.where(sp < -0.15, INTERIOR, cls)

    # Drop vertically to the desk outside the silhouette.
    Z = np.where(inside < 0, 0.0, Z)
    in_pocket = (X >= POCKET_X - 0.2) & (Y >= POCKET_Y - 0.2)
    # Outside the pocket, the swept perimeter wall provides the exact analytical
    # 2.2px 45° CNC bevel around the 11.5px concentric corners; inside the pocket,
    # keep the dark floor slightly inset so it never pokes past the paddles.
    keep = np.where(in_pocket, inside >= 0.35, inside >= EDGE_ROLL + EDGE_MICRO - 0.35)
    return X, Y, Z, keep, cls


def wall_object(name):
    """The chassis's outer perimeter outside the paddle pocket: exact analytical
    rounded-rectangle contour (R = 11.5) swept through the 2.2px 45° CNC
    perimeter bevel with 0.25px transition fillets and straight vertical skirt
    down to z = 0, stopping cleanly at (POCKET_X, H) and (W, POCKET_Y).
    """
    pts = []

    def line(x0, y0, x1, y1, nx, ny):
        n = max(int(math.ceil(math.hypot(x1 - x0, y1 - y0) / DETAIL_STEP)), 1)
        for i in range(n):
            t = i / n
            pts.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, nx, ny))

    def arc(cx, cy, a0, a1):
        n = max(int(math.ceil(R * abs(a1 - a0) / (DETAIL_STEP * 0.5))), 12)
        for i in range(n):
            a = a0 + (a1 - a0) * i / n
            pts.append((cx + R * math.cos(a), cy + R * math.sin(a), math.cos(a), math.sin(a)))

    pi = math.pi
    # Open continuous strip clockwise from (POCKET_X, H) around BL, TL, TR to (W, POCKET_Y).
    line(POCKET_X, H, R, H, 0, 1)
    arc(R, H - R, pi / 2, pi)
    line(0, H - R, 0, R, -1, 0)
    arc(R, R, pi, 1.5 * pi)
    line(R, 0, W - R, 0, 0, -1)
    arc(W - R, R, -pi / 2, 0)
    line(W, R, W, POCKET_Y, 1, 0)
    pts.append((W, POCKET_Y, 1, 0))

    # Build the exact 45° CNC perimeter bevel profile matching cnc_bevel().
    w = EDGE_ROLL
    k = EDGE_MICRO
    prof = [(0.0, 0.0)]
    # Outer micro-fillet (inset 0 .. k)
    for i in range(0, 7):
        inset = k * i / 6.0
        drop = float(cnc_bevel(inset, w, k))
        prof.append((inset, T - drop))
    # Crisp flat 45° chamfer (inset k .. w - k)
    for i in range(1, 9):
        inset = k + (w - 2.0 * k) * i / 8.0
        drop = float(cnc_bevel(inset, w, k))
        prof.append((inset, T - drop))
    # Top micro-fillet (inset w - k .. w + k)
    for i in range(1, 7):
        inset = (w - k) + (2.0 * k) * i / 6.0
        drop = float(cnc_bevel(inset, w, k))
        prof.append((inset, T - drop))

    verts = []
    for x, y, nx, ny in pts:
        for inset, z in prof:
            verts.append(((x - nx * inset) * UNIT, -(y - ny * inset) * UNIT, z * UNIT))
    m = len(prof)
    faces = []
    for k_idx in range(len(pts) - 1):
        for j in range(m - 1):
            v0, v1 = k_idx * m + j, (k_idx + 1) * m + j
            faces.append((v0, v0 + 1, v1 + 1, v1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.shade_smooth()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for _ in CLASSES:
        mesh.materials.append(None)
    print(f"{name}: {len(verts)} verts, {len(faces)} faces", flush=True)
    return obj


def paddle_rects():
    rects = []
    for i in range(PADDLE_COUNT):
        x0 = PADDLE_X + i * PADDLE_PITCH
        x1 = x0 + PADDLE_W
        br = R if i == PADDLE_COUNT - 1 else PADDLE_R
        rects.append((x0, PADDLE_Y, x1, H, (PADDLE_R, PADDLE_R, br, PADDLE_R)))
    return rects


def smooth_max(a, b, k=0.45):
    """Smooth polynomial maximum to avoid hard diagonal creases where rolls meet."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return a * (1.0 - h) + b * h + k * h * (1.0 - h)


def paddles_field():
    """Three equal-width hinged TP-7 paddles: generous 8px top cylindrical
    roll catching a smooth horizontal satin highlight band, dead-flat vertical
    lower face, crisp 0.5px side rolls, and the matching 2.2px 45° CNC
    perimeter bevel along the flush bottom and outer right edges.
    """
    X, Y = grid(PADDLE_X - 1.0, W + 1.0, PADDLE_Y - 1.0, H + 1.0, step=DETAIL_STEP)
    bottom = POCKET_FLOOR
    Z = np.full(X.shape, bottom)
    keep = np.zeros(X.shape, bool)
    outer_inside = -sd_round_rect(X, Y, 0, 0, W, H, (R, R, R, R))
    for x0, y0, x1, y1, radii in paddle_rects():
        d = -sd_round_rect(X, Y, x0, y0, x1, y1, radii)
        hinge = ellipse_roll(Y - y0, PADDLE_HINGE_ROLL, PADDLE_HINGE_DEPTH)
        side = fillet(d, PADDLE_SIDE_ROLL)
        perimeter = cnc_bevel(outer_inside, EDGE_ROLL, EDGE_MICRO)
        roll = smooth_max(np.maximum(side, perimeter), hinge, 0.45)
        top = T - PADDLE_RECESS - roll
        Z = np.where(d >= 0, np.maximum(top, bottom), Z)
        keep |= d >= 0
    return X, Y, Z, keep, np.full(X.shape, METAL, np.int32)


def polar_disc_object(name, cx, cy, radius, bottom_z, radii, profile_fn, mat_class, n_theta=160):
    """Concentric polar (r, theta) disc mesh with smooth angular rings and a
    vertical cylindrical skirt down to `bottom_z` — zero Cartesian stair-steps.
    """
    verts = [(cx * UNIT, -cy * UNIT, float(profile_fn(0.0)) * UNIT)]
    ring_radii = [r for r in radii if r > 0.0]
    thetas = [2.0 * math.pi * i / n_theta for i in range(n_theta)]
    cos_t = [math.cos(t) for t in thetas]
    sin_t = [math.sin(t) for t in thetas]

    for r in ring_radii:
        z = float(profile_fn(r))
        for i in range(n_theta):
            x = cx + r * cos_t[i]
            y = cy + r * sin_t[i]
            verts.append((x * UNIT, -y * UNIT, z * UNIT))
    # Vertical cylindrical skirt ring at the exact outer radius down to bottom_z.
    for i in range(n_theta):
        x = cx + radius * cos_t[i]
        y = cy + radius * sin_t[i]
        verts.append((x * UNIT, -y * UNIT, bottom_z * UNIT))

    faces = []
    # Center fan: CCW in Blender (+X, -Y) gives +Z normal.
    for i in range(n_theta):
        i_next = (i + 1) % n_theta
        faces.append((0, 1 + i_next, 1 + i))

    n_rings = len(ring_radii) + 1
    for ring in range(n_rings - 1):
        base0 = 1 + ring * n_theta
        base1 = 1 + (ring + 1) * n_theta
        for i in range(n_theta):
            i_next = (i + 1) % n_theta
            faces.append((base0 + i, base0 + i_next, base1 + i_next, base1 + i))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.polygons.foreach_set("material_index", np.full(len(faces), mat_class, np.int32))
    mesh.update()
    assert mesh.polygons[0].normal.z > 0.0, f"{name} winding inverted"
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(42.0))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for _ in CLASSES:
        mesh.materials.append(None)
    print(f"{name}: {len(verts)} verts, {len(faces)} faces", flush=True)
    return obj


def button_object(name):
    """Flush 22px concave machined copy button matching the TP-7 +/- buttons:
    polar mesh with rich spherical dish across the top face and crisp 0.5px outer roll.
    """
    dish_r = COPY_R - 0.6

    def profile(r):
        dish = 0.85 * max(1.0 - (r / dish_r) ** 2, 0.0)
        return T - 0.12 - dish - float(fillet(COPY_R - r, 0.5))

    inner = np.linspace(0.0, dish_r, 25)[1:]
    rim = np.linspace(dish_r, COPY_R, 17)[1:]
    radii = np.concatenate([inner, rim]).tolist()
    return polar_disc_object(
        name, COPY_C[0], COPY_C[1], COPY_R, T - HOLE_DEPTH, radii, profile, METAL
    )


def mail_button_object(name):
    """Proud TX-6 circular tactile mail button (41.1px diameter) in matching
    cool-silver bead-blasted CNC aluminium, rising 2.6px proud (Z = T + 2.6)
    out of its 42px CNC circular bore with a razor-crisp 1.4px 45° machined
    perimeter chamfer and dead-flat top plateau.
    """
    flat_r = MAIL_BTN_R - MAIL_BEVEL_W - MAIL_BEVEL_MICRO

    def profile(r):
        bevel = float(cnc_bevel(MAIL_BTN_R - r, MAIL_BEVEL_W, MAIL_BEVEL_MICRO))
        return T + MAIL_PROUD - bevel

    inner = np.linspace(0.0, flat_r, 25)[1:]
    bevel_rings = np.linspace(flat_r, MAIL_BTN_R, 29)[1:]
    radii = np.concatenate([inner, bevel_rings]).tolist()
    return polar_disc_object(
        name,
        MAIL_C[0],
        MAIL_C[1],
        MAIL_BTN_R,
        T - MAIL_HOLE_DEPTH,
        radii,
        profile,
        METAL,
    )


def height_object(name, field):
    X, Y, Z, keep, cls = field
    ny, nx = Z.shape
    idx = np.arange(ny * nx).reshape(ny, nx)
    a, b = idx[:-1, :-1], idx[:-1, 1:]
    c, d = idx[1:, 1:], idx[1:, :-1]
    k = keep[:-1, :-1] | keep[:-1, 1:] | keep[1:, 1:] | keep[1:, :-1]
    quads = np.stack([a, d, c, b], -1)[k]
    corner = np.stack(
        [cls[:-1, :-1], cls[:-1, 1:], cls[1:, 1:], cls[1:, :-1]], -1
    )[k]
    face_cls = np.argmax(np.stack([(corner == c).sum(-1) for c in range(len(CLASSES))], -1), -1)
    used, inverse = np.unique(quads, return_inverse=True)
    co = np.stack([X.ravel(), -Y.ravel(), Z.ravel()], -1)[used] * UNIT
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(co.tolist(), [], inverse.reshape(-1, 4).tolist())
    mesh.polygons.foreach_set("material_index", face_cls.astype(np.int32))
    mesh.update()
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(42.0))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for _ in CLASSES:
        mesh.materials.append(None)
    print(f"{name}: {len(co)} verts, {len(quads)} faces", flush=True)
    return obj


# --- Scene -----------------------------------------------------------------


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)


def configure(scene):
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
    print("CYCLES DEVICE:", scene.cycles.device, flush=True)
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.filter_width = 1.15
    scene.render.film_transparent = True
    scene.render.resolution_x = RES_X
    scene.render.resolution_y = RES_Y
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = 1.0
    scene.render.pixel_aspect_y = 1.0
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "32"


def add_camera(scene):
    """True 90° top-down orthographic plan view matching the portfolio desk."""
    cx = (FX0 + FX1) * 0.5
    cy = (FY0 + FY1) * 0.5
    data = bpy.data.cameras.new("Camera")
    data.type = "ORTHO"
    data.sensor_fit = "HORIZONTAL"
    data.ortho_scale = (FX1 - FX0) * UNIT
    data.clip_start = 0.1
    data.clip_end = 60.0
    cam = bpy.data.objects.new("Camera", data)
    cam.location = Vector((cx * UNIT, -cy * UNIT, 20.0))
    cam.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam


def add_desk():
    mesh = bpy.data.meshes.new("Desk")
    s = 40.0
    mesh.from_pydata([(-s, -s, -0.0001), (s, -s, -0.0001), (s, s, -0.0001), (-s, s, -0.0001)], [], [(0, 1, 2, 3)])
    desk = bpy.data.objects.new("Desk", mesh)
    bpy.context.collection.objects.link(desk)
    desk.visible_camera = False
    mat = bpy.data.materials.new("DeskMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.90, 0.91, 0.93, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.9
    mesh.materials.append(mat)
    return desk


def emission_material(name, color):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*color, 1.0)
    links.new(emit.outputs[0], out.inputs["Surface"])
    return mat


def normal_material():
    """Emits the desk-space normal: x right, y down the screen, z up."""
    mat = bpy.data.materials.new("Normals")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    geo = nodes.new("ShaderNodeNewGeometry")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geo.outputs["Normal"], sep.inputs[0])
    comb = nodes.new("ShaderNodeCombineColor")
    for axis, sign, channel in (("X", 0.5, "Red"), ("Y", -0.5, "Green"), ("Z", 0.5, "Blue")):
        m = nodes.new("ShaderNodeMath")
        m.operation = "MULTIPLY_ADD"
        m.inputs[1].default_value = sign
        m.inputs[2].default_value = 0.5
        links.new(sep.outputs[axis], m.inputs[0])
        links.new(m.outputs[0], comb.inputs[channel])
    links.new(comb.outputs[0], emit.inputs["Color"])
    links.new(emit.outputs[0], out.inputs["Surface"])
    return mat


def clay_material():
    mat = bpy.data.materials.new("Clay")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    diffuse = nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = (CLAY, CLAY, CLAY, 1.0)
    links.new(diffuse.outputs[0], out.inputs["Surface"])
    return mat


def beauty_materials():
    def principled(name, color, metallic, roughness, coat=0.0, coat_roughness=0.05, ior=1.5):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
        bsdf.inputs["IOR"].default_value = ior
        return mat, bsdf

    # Cool anodized bead-blasted silver CNC aluminium (zero yellow cast).
    metal, bsdf = principled("Aluminium", (0.79, 0.815, 0.845), 1.0, 0.27)
    nodes, links = metal.node_tree.nodes, metal.node_tree.links
    coord = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 600.0
    noise.inputs["Detail"].default_value = 1.0
    links.new(coord.outputs["Object"], noise.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.015
    bump.inputs["Distance"].default_value = 0.0002
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    interior, interior_bsdf = principled("Interior", (0.004, 0.004, 0.005), 0.0, 0.78)
    interior_bsdf.inputs["Specular IOR Level"].default_value = 0.04

    # Thick 2.5D curved-edge obsidian cover glass catching crisp meniscus glints.
    glass, glass_bsdf = principled(
        "Glass", (0.0015, 0.002, 0.003), 0.0, 0.045, coat=1.0, coat_roughness=0.025, ior=1.52
    )
    glass_bsdf.inputs["Specular IOR Level"].default_value = 0.55

    # Flush matte neutral grey acrylic diffuser when off (zero red tint).
    led, led_bsdf = principled("Led", (0.25, 0.262, 0.278), 0.0, 0.72)
    led_bsdf.inputs["Specular IOR Level"].default_value = 0.08

    # 1.4px diamond-cut cool-silver chamfer around the display window.
    polished, _ = principled("Polished", (0.93, 0.955, 0.985), 1.0, 0.07)

    return [metal, interior, glass, led, polished]


def set_materials(objects, mats):
    for obj in objects:
        for i, mat in enumerate(mats):
            obj.data.materials[i] = mat


def set_world(scene, strength, upper_only=True):
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    if upper_only:
        coord = nodes.new("ShaderNodeTexCoord")
        sep = nodes.new("ShaderNodeSeparateXYZ")
        gt = nodes.new("ShaderNodeMath")
        gt.operation = "GREATER_THAN"
        links.new(coord.outputs["Generated"], sep.inputs[0])
        links.new(sep.outputs["Z"], gt.inputs[0])
        links.new(gt.outputs[0], bg.inputs["Color"])
    links.new(bg.outputs[0], out.inputs["Surface"])


def set_studio_world(scene):
    """Directional Teenage Engineering studio cyclorama: luminous cool-white
    in the upper-left key hemisphere (-X, +Y in Blender = top-left on screen)
    so top & left 45° CNC chamfers gleam pure silver-white, falling smoothly to
    crisp cool gunmetal on the opposite right & bottom horizon."""
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    coord = nodes.new("ShaderNodeTexCoord")
    dot_node = nodes.new("ShaderNodeVectorMath")
    dot_node.operation = "DOT_PRODUCT"
    dot_node.inputs[1].default_value = (-0.52, 0.58, 0.63)
    links.new(coord.outputs["Generated"], dot_node.inputs[0])
    ramp = nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = -0.65
    ramp.inputs["From Max"].default_value = 0.85
    ramp.inputs["To Min"].default_value = 0.26
    ramp.inputs["To Max"].default_value = 0.92
    ramp.interpolation_type = "SMOOTHSTEP"
    links.new(dot_node.outputs["Value"], ramp.inputs["Value"])
    links.new(ramp.outputs["Result"], bg.inputs["Strength"])
    bg.inputs["Color"].default_value = (0.94, 0.97, 1.0, 1.0)
    links.new(bg.outputs[0], out.inputs["Surface"])


def desk_dir(azimuth, elevation):
    """Desk-space direction (y down the screen) in Blender's axes."""
    return Vector(
        (
            math.cos(elevation) * math.cos(azimuth),
            -math.cos(elevation) * math.sin(azimuth),
            math.sin(elevation),
        )
    ).normalized()


def add_sun(direction, strength=1.0, angle=SUN_ANGLE):
    data = bpy.data.lights.new("Sun", "SUN")
    data.energy = strength
    data.angle = angle
    sun = bpy.data.objects.new("Sun", data)
    sun.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    bpy.context.collection.objects.link(sun)
    return sun


def add_area(direction, distance, size, energy, shape="DISK", size_y=None, color=(1.0, 1.0, 1.0)):
    data = bpy.data.lights.new("Area", "AREA")
    data.shape = shape
    data.size = size
    data.color = color
    if shape == "RECTANGLE" and size_y is not None:
        data.size_y = size_y
    data.energy = energy
    area = bpy.data.objects.new("Area", data)
    centre = Vector((W * 0.5 * UNIT, -H * 0.5 * UNIT, 0.0))
    area.location = centre + direction * distance
    area.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    bpy.context.collection.objects.link(area)
    return area


def render(scene, name, samples, denoise=False, view="Raw"):
    scene.cycles.samples = samples
    scene.cycles.use_denoising = denoise
    scene.view_settings.view_transform = view
    scene.view_settings.look = "None"
    path = os.path.join(TMP_DIR, f"{name}.exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[::-1].copy()
    bpy.data.images.remove(img)
    return px


def render_display(scene, name, samples):
    """A display-referred (AgX) beauty render, read back as sRGB."""
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "16"
    path = os.path.join(TMP_DIR, f"{name}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[::-1].copy()
    bpy.data.images.remove(img)
    return px


def remove_lights():
    for obj in list(bpy.data.objects):
        if obj.type == "LIGHT":
            bpy.data.objects.remove(obj, do_unlink=True)


# --- Bake ------------------------------------------------------------------


def main():
    scene = bpy.context.scene
    clear_scene()
    configure(scene)
    add_camera(scene)
    add_desk()
    chassis = [height_object("Chassis", chassis_field()), wall_object("Wall")]
    paddles = height_object("Paddles", paddles_field())
    button = button_object("Button")
    mail_button = mail_button_object("MailButton")
    movers = [paddles, button, mail_button]
    layers = [("chassis", chassis, movers), ("movers", movers, chassis)]
    meshes = [*chassis, *movers]

    normal_mat = normal_material()
    albedo_mats = [emission_material(f"Albedo-{c}", (ALBEDO[c],) * 3) for c in CLASSES]
    clay = clay_material()
    beauty = beauty_materials()

    maps = []
    prt = []
    beauties = []
    for layer, shown, hidden in layers:
        for obj in shown:
            obj.visible_camera = True
        for obj in hidden:
            obj.visible_camera = False

        # Normals and albedo: emission only, no light needed.
        remove_lights()
        set_world(scene, 0.0)
        set_materials(meshes, [normal_mat] * len(CLASSES))
        normals = render(scene, f"{layer}-normals", 16)
        set_materials(meshes, albedo_mats)
        albedo = render(scene, f"{layer}-albedo", 16)
        alpha = normals[..., 3]
        safe = np.maximum(alpha, 1e-4)[..., None]
        rgb = np.concatenate([normals[..., :2] / safe, albedo[..., :1] / safe], -1)
        covered = alpha > 0.5
        rgb = dilate(rgb, covered, 6)
        maps.append(np.concatenate([rgb, alpha[..., None]], -1))
        ys, xs = np.nonzero(covered)
        print(f"{layer} coverage px: x {xs.min()}..{xs.max()} y {ys.min()}..{ys.max()}", flush=True)

        # PRT: diffuse irradiance on clay under each light in turn.
        set_materials(meshes, [clay] * len(CLASSES))
        scene.render.resolution_percentage = round(100 * PRT_DENSITY / DENSITY)
        tiles = []
        lights = [desk_dir(math.radians(60.0 * i), RING_ELEVATION) for i in range(6)]
        lights.append(Vector((0.0, 0.0, 1.0)))
        for index, direction in enumerate(lights):
            remove_lights()
            set_world(scene, 0.0)
            add_sun(direction)
            tiles.append(render(scene, f"{layer}-prt{index}", SAMPLES, denoise=True))
        remove_lights()
        set_world(scene, 1.0)
        tiles.append(render(scene, f"{layer}-prt7", SAMPLES, denoise=True))
        scene.render.resolution_percentage = 100
        prt.append(tiles)

        # Beauty, for the DOM card and Cycles studio modulation: cool-white
        # multi-light architectural studio matching Teenage Engineering's
        # product shots. A large overhead-top-left cool-white softbox creates
        # metallic falloff across the flat billet, bright specular gleams on
        # the 2.2px 45° CNC perimeter bevel and bore rims, and crisp horizontal
        # highlight bands on the 3 paddles' cylindrical hinge rolls; a crisp
        # top-right rim strip and gentle lower-right fill separate the lower
        # bevels and concave copy dish while keeping the TX-6 putty cap matte.
        remove_lights()
        set_studio_world(scene)
        add_area(
            desk_dir(math.radians(-115.0), math.radians(52.0)),
            4.0,
            5.6,
            390.0,
            shape="RECTANGLE",
            size_y=2.0,
            color=(0.94, 0.975, 1.0),
        )
        add_area(
            desk_dir(math.radians(-42.0), math.radians(36.0)),
            4.8,
            4.2,
            115.0,
            shape="RECTANGLE",
            size_y=0.65,
            color=(0.92, 0.965, 1.0),
        )
        add_area(
            desk_dir(math.radians(62.0), math.radians(44.0)),
            5.8,
            4.5,
            68.0,
            color=(0.96, 0.98, 1.0),
        )
        set_materials(meshes, beauty)
        beauty_img = render_display(scene, f"{layer}-beauty", 256)
        # Ultra-fine silky micro-bead sheen on blasted metal only.
        metal = (np.abs(albedo[..., 0] / safe[..., 0] - ALBEDO["metal"]) < 0.04) & covered
        rng = np.random.default_rng(7 + len(beauties))
        grain = rng.normal(0.0, 1.0, metal.shape).astype(np.float32)
        beauty_img[..., :3] *= (1.0 + 0.008 * grain * metal)[..., None]
        # Dilate opaque beauty RGB past the silhouette so WebP compression and
        # GPU unpremultiply never spike on semi-transparent border pixels.
        beauty_img[..., :3] = dilate(beauty_img[..., :3], beauty_img[..., 3] > 0.65, 4)
        beauties.append(beauty_img)

    # Irradiance scale: an open face lit straight on by the overhead sun is 1.
    # The sky tile is scaled on its own: an open face under the whole sky is 1.
    k = PRT_DENSITY
    tile_h, tile_w = prt[0][6].shape[:2]

    def open_face(tile):
        rows = slice(round((58 - FY0) * k), round((70 - FY0) * k))
        cols = slice(round((60 - FX0) * k), round((150 - FX0) * k))
        return float(np.median(tile[rows, cols, 0]))

    scale = 1.0 / open_face(prt[0][6])
    sky_scale = 1.0 / open_face(prt[0][7])
    print(f"PRT scale {scale:.4f}, sky {sky_scale:.4f}", flush=True)

    # Maps: chassis frame above the movers'.
    maps_img = np.concatenate(maps, 0)
    png = os.path.join(TMP_DIR, "id1-maps.png")
    write_png(png, to_u8(maps_img))
    cwebp(png, os.path.join(OUT_DIR, "id1-maps.webp"), "-lossless", "-exact", "-z", "9")

    # PRT: 4 x 4 grid of grey tiles.
    sheet = np.zeros((tile_h * 4, tile_w * 4), np.float32)
    for layer_index, tiles in enumerate(prt):
        alpha = tiles[6][..., 3]
        covered = alpha > 0.5
        for index, tile in enumerate(tiles):
            gain = sky_scale if index == 7 else scale
            e = tile[..., 0] / np.maximum(alpha, 1e-4) * gain
            e = dilate(e[..., None], covered, 4)[..., 0]
            enc = np.sqrt(np.clip(e / PRT_MAX, 0.0, 1.0))
            row = layer_index * 2 + index // 4
            col = index % 4
            sheet[row * tile_h : (row + 1) * tile_h, col * tile_w : (col + 1) * tile_w] = enc
    png = os.path.join(TMP_DIR, "id1-prt.png")
    write_png(png, to_u8(sheet)[..., None])
    cwebp(png, os.path.join(OUT_DIR, "id1-prt.webp"), "-q", "90", "-m", "6", "-noalpha")

    for name, img in zip(("id1-chassis", "id1-keys"), beauties):
        png = os.path.join(TMP_DIR, f"{name}.png")
        write_png(png, to_u8(img))
        cwebp(png, os.path.join(OUT_DIR, f"{name}.webp"), "-q", "88", "-m", "6", "-alpha_q", "100", "-sharp_yuv")

    print("WROTE", OUT_DIR, "TMP", TMP_DIR, flush=True)


main()
