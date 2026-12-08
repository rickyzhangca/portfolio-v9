"""
Bakes SV-1, the desk's slide viewer (`src/lib/sv1.ts`), and the 35 mm slide
mounts and glassine envelopes that hold the fun projects, in Cycles through a
true 90° top-down orthographic plan view like every other card on the desk.

SV-1 (224 x 112, 7px corners, 36px tall: true to a 96px slide mount):
  - left two thirds: one fully laminated black glass panel, flush with the
    top, with the display beneath it and the eject tab standing proud of
    the top edge over it;
  - right third, in ID-9's bead-blasted aluminium: the brightness and colour
    temperature slots cut straight into the top (ticks under the second),
    the zoom and focus pinch knobs (knurled, standing 7px proud), and a
    printed `SV-1`;
  - left side: the slide slot; right side: USB-C; underneath: an aluminium
    plate with four screws beside a black leather half. None of the sides or
    the underside are seen from above; they are modelled so the scene is the
    whole object (`--hero` renders it at three-quarters for review).

It renders two layers, as `id1-bake.py` does: the body, and the movers (two
slider beads, two knobs, the eject tab), each hidden from the camera while
the other renders. The beads never shadow the body: they slide, so the DOM
gives them their own shadow.

The slide mount is rendered with its window cut through; the envelope as a
back sheet (with its glued side flaps) and a front sheet, each matted from a
render over black and over white so the glassine keeps its translucency.

Usage (a few minutes on Apple Silicon GPU):

  blender -b --factory-startup --python tools/blender/sv1-bake.py -- \
    [--out src/assets/sv1] [--tmp <dir>] [--samples 64] [--cpu] \
    [--only sv1|slide|envelope] [--hero]

Writes to --out:
  sv1-body.webp, sv1-movers.webp   AgX beauty renders, 6 texels per px
                                   (1416 x 768), and `-2x` halves (3 texels
                                   per px) for the desk.
  sv1-maps.webp                    the body frame above the movers': R, G =
                                   normal x, y * 0.5 + 0.5; B = albedo,
                                   which names the finish; A = coverage.
                                   3 texels per px.
  sv1-prt.webp                     4 x 4 grey irradiance tiles (rows 0-1 the
                                   body, 2-3 the movers): suns at 30°
                                   elevation, azimuth 0°..300°; overhead;
                                   sky. Stored as sqrt(E / 1.35).
  slide-mount.webp                 the mount, 8 texels per px, window clear.
  envelope-back.webp,
  envelope-front.webp              the glassine sheets, 6 texels per px,
                                   straight alpha.

Keep the constants below in step with `src/lib/sv1.ts`.
"""

import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

import bpy
import numpy as np
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(flag, default):
    if flag in ARGS:
        return ARGS[ARGS.index(flag) + 1]
    return default


OUT_DIR = opt("--out", "src/assets/sv1")
TMP_DIR = opt("--tmp", tempfile.mkdtemp(prefix="sv1-bake-"))
SAMPLES = int(opt("--samples", "64"))
ONLY = opt("--only", "")
HERO = "--hero" in ARGS
USE_CPU = "--cpu" in ARGS
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "..", "fonts", "inter-regular.ttf")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

UNIT = 0.01

# --- SV-1 geometry, in the card's CSS px (src/lib/sv1.ts) --------------------
# True to the slides it shows: a 96px mount goes in through the left side's
# slot with a few px to spare, so the body is 112px tall, 2:1, and a third of
# its height thick (the sketch's side views).
W, H = 224.0, 112.0
T = 36.0
R = 7.0
# ID-9's perimeter: a crisp 1.55px 45° CNC chamfer.
EDGE = 1.55
EDGE_MICRO = 0.3

# One fully laminated black glass panel, flush with the top, over the left
# two thirds; its 2.5D edge rolls down into a hairline seam with the metal.
MODULE_W = 151.0
SEAM = 0.3
GLASS_EDGE = 0.9
# The display beneath the glass: no step, only a deeper black.
SCREEN = (6.5, 6.5, 144.5, 105.5)
SCREEN_R = 1.5

# Two slots straight into the top face (no panel round them).
TRACK_X0, TRACK_X1 = 160.5, 216.0
TRACK_HALF = 2.0
TRACK_DEPTH = 2.4
TRACK_LIP = 0.4
TRACKS_Y = (13.5, 25.5)
TICKS = (0.2, 0.5, 0.8)
THUMB_INSET = 2.8
THUMB_R = 2.8

# Pinch knobs: knurled aluminium cylinders standing proud of the top face,
# set in a shallow seat ring.
KNOB_R = 12.0
KNOB_HEIGHT = 7.0
KNOB_CHAMFER = 0.9
KNOB_TEETH = 56
KNOB_KNURL = 0.5
KNOB_DISH = 6.5
KNOB_DISH_DEPTH = 0.2
KNOB_SEAT = (KNOB_R + 0.4, KNOB_R + 1.2)
KNOB_SEAT_DEPTH = 0.35
KNOBS = ((169.0, 47.0), (169.0, 75.0))

EJECT_X0, EJECT_X1 = 27.0, 48.0
EJECT_DEPTH = 2.5
EJECT_Z = 24.0

SLOT_Y0, SLOT_Y1 = 6.5, 105.5

MARGIN_X, MARGIN_TOP, MARGIN_BOTTOM = 6.0, 10.0, 6.0
FX0, FX1 = -MARGIN_X, W + MARGIN_X
FY0, FY1 = -MARGIN_TOP, H + MARGIN_BOTTOM
DENSITY = 6
MAP_DENSITY = 3
PRT_DENSITY = 2
STEP = 0.25

# --- Slide and envelope -------------------------------------------------------
SLIDE = 96.0
SLIDE_R = 7.0
SLIDE_T = 1.4
WINDOW = (66.0, 44.0)
SLIDE_MARGIN = 4.0
SLIDE_DENSITY = 8

ENV_W, ENV_H = 104.0, 116.0
ENV_MARGIN = 4.0
ENV_DENSITY = 6
ENV_FLAP = 8.0
ENV_FRONT_TOP = 7.0
ENV_THUMB_R = 11.0

# Linear medians the paper renders are exposed to.
SLIDE_WHITE = 0.84
GLASSINE_WHITE = 0.82

CLAY = 0.8
PRT_MAX = 1.35
RING_ELEVATION = math.radians(30.0)
SUN_ANGLE = math.radians(3.0)

# The shader tells the finishes apart by these greys.
CLASSES = ["metal", "graphite", "screen", "brushed", "interior", "polished", "orange", "ink"]
ALBEDO = {
    "metal": 0.87,
    "graphite": 0.30,
    "screen": 0.045,
    "brushed": 0.80,
    "interior": 0.09,
    "polished": 0.97,
    "orange": 0.55,
    "ink": 0.16,
}
METAL, GRAPHITE, SCREEN_CLS, BRUSHED, INTERIOR, POLISHED, ORANGE, INK = range(len(CLASSES))


# --- Small helpers ------------------------------------------------------------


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


def linear_to_srgb(c):
    c = np.clip(c, 0.0, None)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1.0 / 2.4) - 0.055)


def fillet(d, r):
    """How far a rolled edge of radius r drops at d px in from the edge."""
    t = np.clip(r - d, 0.0, None)
    return np.where(d < r, r - np.sqrt(np.clip(r * r - t * t, 0.0, None)), 0.0)


def bevel(d, w, micro):
    """A 45° chamfer of width w with small rounded transitions."""
    d = np.asarray(d, dtype=np.float64)
    u_top = np.clip((w + micro - d) / (2.0 * micro), 0.0, 1.0)
    top = micro * u_top * u_top
    linear = w - d
    s_out = np.clip((micro - d) / micro, 0.0, 1.0)
    out = (w - micro) + micro * (s_out + 0.6 * s_out * s_out)
    return np.where(
        d >= w + micro, 0.0, np.where(d > w - micro, top, np.where(d >= micro, linear, out))
    )


def sd_round_rect(x, y, x0, y0, x1, y1, r):
    cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    hx, hy = (x1 - x0) * 0.5, (y1 - y0) * 0.5
    qx = np.abs(x - cx) - hx + r
    qy = np.abs(y - cy) - hy + r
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


def grid(x0, x1, y0, y1, step=STEP):
    xs = np.arange(x0, x1 + 1e-6, step)
    ys = np.arange(y0, y1 + 1e-6, step)
    return np.meshgrid(xs, ys)


def link(obj):
    bpy.context.collection.objects.link(obj)
    return obj


def mesh_object(name, verts, faces, classes=None, smooth=True, sharp=42.0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    if classes is not None:
        mesh.polygons.foreach_set("material_index", np.asarray(classes, np.int32))
    mesh.update()
    if smooth:
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=math.radians(sharp))
    for _ in CLASSES:
        mesh.materials.append(None)
    obj = bpy.data.objects.new(name, mesh)
    print(f"{name}: {len(verts)} verts, {len(faces)} faces", flush=True)
    return link(obj)


def height_object(name, field):
    """Quads over a height field; each takes its corners' most common class."""
    X, Y, Z, keep, cls = field
    ny, nx = Z.shape
    idx = np.arange(ny * nx).reshape(ny, nx)
    a, b = idx[:-1, :-1], idx[:-1, 1:]
    c, d = idx[1:, 1:], idx[1:, :-1]
    k = keep[:-1, :-1] | keep[:-1, 1:] | keep[1:, 1:] | keep[1:, :-1]
    quads = np.stack([a, d, c, b], -1)[k]
    corner = np.stack([cls[:-1, :-1], cls[:-1, 1:], cls[1:, 1:], cls[1:, :-1]], -1)[k]
    counts = np.stack([(corner == i).sum(-1) for i in range(len(CLASSES))], -1)
    face_cls = np.argmax(counts, -1)
    used, inverse = np.unique(quads, return_inverse=True)
    co = np.stack([X.ravel(), -Y.ravel(), Z.ravel()], -1)[used] * UNIT
    return mesh_object(name, co.tolist(), inverse.reshape(-1, 4).tolist(), face_cls)


# --- SV-1 ---------------------------------------------------------------------


def body_field():
    X, Y = grid(-1.0, W + 1.0, -1.0, H + 1.0)
    inside = -sd_round_rect(X, Y, 0, 0, W, H, R)
    Z = T - bevel(inside, EDGE, EDGE_MICRO)
    cls = np.full(X.shape, METAL, np.int32)

    # The glass panel: flush with the top, its 2.5D edge rolling down into a
    # hairline seam where it meets the aluminium.
    dm = -sd_round_rect(X, Y, 0, 0, MODULE_W, H, R)
    on_glass = dm > 0
    cls = np.where(on_glass, GRAPHITE, cls)
    near_seam = X > MODULE_W - R - 2
    roll = fillet(np.clip(dm, 0.0, None), GLASS_EDGE)
    Z = np.where(on_glass & near_seam, np.minimum(Z, T - roll), Z)
    seam = (np.abs(dm) < SEAM) & near_seam & (inside > EDGE + EDGE_MICRO)
    Z = np.where(seam, T - 1.1, Z)
    cls = np.where(seam, INTERIOR, cls)

    # The display, under the same glass: no step, only its own black.
    ds = -sd_round_rect(X, Y, *SCREEN, SCREEN_R)
    cls = np.where(ds > 0, SCREEN_CLS, cls)

    # The slider slots, cut straight into the top face, and three ticks.
    floor = T
    for ty in TRACKS_Y:
        dt = -sd_round_rect(X, Y, TRACK_X0, ty - TRACK_HALF, TRACK_X1, ty + TRACK_HALF, TRACK_HALF)
        lip = floor - fillet(np.clip(dt, 0.0, None), TRACK_LIP) * 1.6
        Z = np.where((dt > 0) & (dt < TRACK_LIP), np.minimum(Z, lip), Z)
        Z = np.where(dt >= TRACK_LIP, floor - TRACK_DEPTH, Z)
        cls = np.where((dt > 0.05) & (dt < TRACK_LIP), POLISHED, cls)
        cls = np.where(dt >= TRACK_LIP, INTERIOR, cls)
    travel = TRACK_X1 - TRACK_X0 - THUMB_INSET * 2
    tick_y0 = TRACKS_Y[1] + TRACK_HALF + 1.1
    for t in TICKS:
        tx = TRACK_X0 + THUMB_INSET + travel * t
        dk = -sd_round_rect(X, Y, tx - 0.26, tick_y0, tx + 0.26, tick_y0 + 2.6, 0.26)
        Z = np.where(dk > 0, np.minimum(Z, floor - 0.25), Z)
        cls = np.where(dk > 0, INTERIOR, cls)

    # The knobs' seats: a shallow turned ring round each knob's foot.
    for cx, cy in KNOBS:
        rb = np.hypot(X - cx, Y - cy)
        r0, r1 = KNOB_SEAT
        mid, half = (r0 + r1) / 2, (r1 - r0) / 2
        dip = KNOB_SEAT_DEPTH * np.clip(1.0 - ((rb - mid) / half) ** 2, 0.0, 1.0)
        Z = np.where(rb < r1, np.minimum(Z, T - dip), Z)
        cls = np.where((rb > r0 - 0.2) & (rb < r1), INTERIOR, cls)
        cls = np.where(rb <= r0 - 0.2, METAL, cls)

    # The eject tab's slot through the top bevel.
    slot = (X > EJECT_X0 - 0.5) & (X < EJECT_X1 + 0.5) & (Y < 0.9)
    Z = np.where(slot & (inside >= 0), np.minimum(Z, EJECT_Z + 1.2), Z)
    cls = np.where(slot & (inside > 0.2), INTERIOR, cls)

    Z = np.where(inside < 0, 0.0, Z)
    keep = inside >= EDGE + EDGE_MICRO - 0.35
    return X, Y, Z, keep, cls


def rounded_outline(x0, y0, x1, y1, r, step=0.25):
    """Points (x, y, nx, ny) clockwise round a rounded rectangle."""
    pts = []

    def line(ax, ay, bx, by, nx, ny):
        n = max(int(math.ceil(math.hypot(bx - ax, by - ay) / step)), 1)
        for i in range(n):
            t = i / n
            pts.append((ax + (bx - ax) * t, ay + (by - ay) * t, nx, ny))

    def arc(cx, cy, a0, a1):
        n = max(int(math.ceil(r * abs(a1 - a0) / (step * 0.5))), 12)
        for i in range(n):
            a = a0 + (a1 - a0) * i / n
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a), math.cos(a), math.sin(a)))

    pi = math.pi
    line(x0 + r, y0, x1 - r, y0, 0, -1)
    arc(x1 - r, y0 + r, -pi / 2, 0)
    line(x1, y0 + r, x1, y1 - r, 1, 0)
    arc(x1 - r, y1 - r, 0, pi / 2)
    line(x1 - r, y1, x0 + r, y1, 0, 1)
    arc(x0 + r, y1 - r, pi / 2, pi)
    line(x0, y1 - r, x0, y0 + r, -1, 0)
    arc(x0 + r, y0 + r, pi, 1.5 * pi)
    return pts


def wall_object():
    """The body's sides: the top chamfer swept round the outline and down to
    the desk, with the module's graphite on its three sides."""
    pts = rounded_outline(0, 0, W, H, R)
    prof = [(0.0, 0.0), (0.0, 0.6)]
    for i in range(0, 7):
        inset = EDGE_MICRO * i / 6.0
        prof.append((inset, T - float(bevel(inset, EDGE, EDGE_MICRO))))
    for i in range(1, 9):
        inset = EDGE_MICRO + (EDGE - 2 * EDGE_MICRO) * i / 8.0
        prof.append((inset, T - float(bevel(inset, EDGE, EDGE_MICRO))))
    for i in range(1, 7):
        inset = (EDGE - EDGE_MICRO) + 2 * EDGE_MICRO * i / 6.0
        prof.append((inset, T - float(bevel(inset, EDGE, EDGE_MICRO))))
    verts = []
    for x, y, nx, ny in pts:
        for inset, z in prof:
            verts.append(((x - nx * inset) * UNIT, -(y - ny * inset) * UNIT, z * UNIT))
    m = len(prof)
    n = len(pts)
    faces, classes = [], []
    for k in range(n):
        k1 = (k + 1) % n
        x, y = pts[k][0], pts[k][1]
        dm = -float(sd_round_rect(np.array(x), np.array(y), 0, 0, MODULE_W, H, R))
        on_module = dm > -0.5 and x < MODULE_W - 1.0
        for j in range(m - 1):
            v0, v1 = k * m + j, k1 * m + j
            faces.append((v0, v0 + 1, v1 + 1, v1))
            classes.append(GRAPHITE if on_module else METAL)
    return mesh_object("Wall", verts, faces, classes)


def underside_objects():
    """The underside: an aluminium plate with four screws, and black leather."""
    objs = []
    split = W * 0.5
    inset = 2.0
    z = -0.02

    def plate(name, x0, x1, cls, r_left, r_right):
        X, Y = grid(x0, x1, inset, H - inset, step=1.0)
        d = -sd_round_rect(X, Y, inset, inset, W - inset, H - inset, R - inset)
        keep = d >= 0
        Zf = np.full(X.shape, z)
        clsf = np.full(X.shape, cls, np.int32)
        X2, Y2, Z2 = X, Y, Zf
        ny, nx = Z2.shape
        idx = np.arange(ny * nx).reshape(ny, nx)
        a, b = idx[:-1, :-1], idx[:-1, 1:]
        c, dd = idx[1:, 1:], idx[1:, :-1]
        k = keep[:-1, :-1] & keep[:-1, 1:] & keep[1:, 1:] & keep[1:, :-1]
        # Facing down: reverse the winding.
        quads = np.stack([a, b, c, dd], -1)[k]
        used, inverse = np.unique(quads, return_inverse=True)
        co = np.stack([X2.ravel(), -Y2.ravel(), Z2.ravel()], -1)[used] * UNIT
        return mesh_object(name, co.tolist(), inverse.reshape(-1, 4).tolist(), np.full(len(quads), cls), sharp=80)

    objs.append(plate("UnderPlate", inset, split, METAL, True, False))
    objs.append(plate("UnderLeather", split, W - inset, GRAPHITE, False, True))
    for sx, sy in ((8.0, 8.0), (split - 8.0, 8.0), (8.0, H - 8.0), (split - 8.0, H - 8.0)):
        verts = [(sx * UNIT, -sy * UNIT, (z - 0.4) * UNIT)]
        n = 24
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append(((sx + 1.6 * math.cos(a)) * UNIT, -(sy + 1.6 * math.sin(a)) * UNIT, (z - 0.15) * UNIT))
        faces = [(0, i + 1, (i + 1) % n + 1) for i in range(n)]
        objs.append(mesh_object("Screw", verts, faces, [POLISHED] * n))
    return objs


def side_decals():
    """The slide slot in the left side and the USB-C port in the right."""
    objs = []
    # Slot: a dark rounded opening 2.4px tall in the side, mid-height.
    zc, half = T * 0.5, 2.4
    verts = [
        (-0.05 * UNIT, -SLOT_Y0 * UNIT, (zc - half) * UNIT),
        (-0.05 * UNIT, -SLOT_Y1 * UNIT, (zc - half) * UNIT),
        (-0.05 * UNIT, -SLOT_Y1 * UNIT, (zc + half) * UNIT),
        (-0.05 * UNIT, -SLOT_Y0 * UNIT, (zc + half) * UNIT),
    ]
    objs.append(mesh_object("Slot", verts, [(0, 1, 2, 3)], [INTERIOR], smooth=False))
    cy = H * 0.5
    verts = [
        ((W + 0.05) * UNIT, -(cy - 6.5) * UNIT, (zc - 2.2) * UNIT),
        ((W + 0.05) * UNIT, -(cy + 6.5) * UNIT, (zc - 2.2) * UNIT),
        ((W + 0.05) * UNIT, -(cy + 6.5) * UNIT, (zc + 2.2) * UNIT),
        ((W + 0.05) * UNIT, -(cy - 6.5) * UNIT, (zc + 2.2) * UNIT),
    ]
    objs.append(mesh_object("UsbC", verts, [(0, 3, 2, 1)], [INTERIOR], smooth=False))
    return objs


def polar_object(name, cx, cy, radii, profile, skirt_radius, skirt_z, cls_fn, n_theta=240):
    """A disc meshed in rings, z = profile(r, theta), with a skirt."""
    thetas = np.linspace(0.0, 2.0 * math.pi, n_theta, endpoint=False)
    verts = [(cx * UNIT, -cy * UNIT, float(profile(0.0, 0.0)) * UNIT)]
    for r in radii:
        for t in thetas:
            verts.append(((cx + r * math.cos(t)) * UNIT, -(cy + r * math.sin(t)) * UNIT, float(profile(r, t)) * UNIT))
    for t in thetas:
        verts.append(
            ((cx + skirt_radius * math.cos(t)) * UNIT, -(cy + skirt_radius * math.sin(t)) * UNIT, skirt_z * UNIT)
        )
    faces, classes = [], []
    for i in range(n_theta):
        faces.append((0, 1 + (i + 1) % n_theta, 1 + i))
        classes.append(cls_fn(0.0))
    rings = len(radii) + 1
    for ring in range(rings - 1):
        b0 = 1 + ring * n_theta
        b1 = 1 + (ring + 1) * n_theta
        r_mid = radii[min(ring, len(radii) - 1)]
        for i in range(n_theta):
            i1 = (i + 1) % n_theta
            faces.append((b0 + i, b0 + i1, b1 + i1, b1 + i))
            classes.append(cls_fn(r_mid))
    return mesh_object(name, verts, faces, classes)


def thumb_object(name, cx, cy, cls):
    """A slider bead: a low dome standing out of its track."""

    def profile(r, _t):
        u = min(r / THUMB_R, 1.0)
        return T + 0.2 + 1.9 * (1.0 - u * u) ** 0.42

    radii = list(np.linspace(0.0, THUMB_R, 26)[1:])
    return polar_object(name, cx, cy, radii, profile, THUMB_R, T - TRACK_DEPTH, lambda _r: cls)


def knob_object(name, cx, cy):
    """A pinch knob: a knurled aluminium cylinder standing KNOB_HEIGHT proud of
    the top face, with a polished 45° chamfer round a flat, bead-blasted top
    and a shallow turned dish for its printed icon. Seen from straight above,
    the straight knurl shows as the serrated chamfer and silhouette, and the
    knob's height as the long shadow it casts."""
    top = T + KNOB_HEIGHT
    n_theta = KNOB_TEETH * 8
    thetas = np.linspace(0.0, 2.0 * math.pi, n_theta, endpoint=False)
    # Straight knurl: rounded ridges with narrow valleys.
    knurl = KNOB_KNURL * (1.0 - np.abs(np.cos(thetas * KNOB_TEETH / 2.0)) ** 0.6)
    flat_r = KNOB_R - KNOB_CHAMFER
    rings = []  # (radius, z, knurl share, class)
    for r in np.linspace(0.0, KNOB_DISH, 16)[1:]:
        rings.append((r, top - KNOB_DISH_DEPTH * (1.0 - (r / KNOB_DISH) ** 2), 0.0, POLISHED))
    for r in np.linspace(KNOB_DISH + 0.15, flat_r - 0.25, 8):
        rings.append((r, top, 0.0, METAL))
    for r in np.linspace(flat_r, KNOB_R, 6):
        u = (r - flat_r) / KNOB_CHAMFER
        rings.append((r, top - u * KNOB_CHAMFER * 0.95, u, POLISHED))
    rings.append((KNOB_R, top - KNOB_CHAMFER - 0.4, 1.0, METAL))
    rings.append((KNOB_R, T - 0.6, 1.0, METAL))

    verts = [(cx * UNIT, -cy * UNIT, (top - KNOB_DISH_DEPTH) * UNIT)]
    for r, z, share, _c in rings:
        rr = r - knurl * share
        for t, rho in zip(thetas, rr):
            verts.append(((cx + rho * math.cos(t)) * UNIT, -(cy + rho * math.sin(t)) * UNIT, float(z) * UNIT))
    faces, classes = [], []
    for i in range(n_theta):
        faces.append((0, 1 + (i + 1) % n_theta, 1 + i))
        classes.append(POLISHED)
    for ring in range(len(rings) - 1):
        b0 = 1 + ring * n_theta
        b1 = b0 + n_theta
        cls = rings[ring + 1][3]
        for i in range(n_theta):
            i1 = (i + 1) % n_theta
            faces.append((b0 + i, b0 + i1, b1 + i1, b1 + i))
            classes.append(cls)
    return mesh_object(name, verts, faces, classes, sharp=30.0)


def eject_object():
    X, Y = grid(EJECT_X0 - 0.5, EJECT_X1 + 0.5, -EJECT_DEPTH - 0.5, 2.0, step=0.2)
    d = -sd_round_rect(X, Y, EJECT_X0, -EJECT_DEPTH, EJECT_X1, 4.0, 1.1)
    Z = EJECT_Z - fillet(np.clip(d, 0.0, None), 0.9)
    Z = np.where(d < 0, EJECT_Z - 2.5, Z)
    keep = d >= 0
    return height_object("Eject", (X, Y, Z, keep, np.full(X.shape, POLISHED, np.int32)))


def ink_quads(name, rects, z, cls=INK):
    verts, faces = [], []
    for x0, y0, x1, y1 in rects:
        i = len(verts)
        verts += [
            (x0 * UNIT, -y0 * UNIT, z * UNIT),
            (x0 * UNIT, -y1 * UNIT, z * UNIT),
            (x1 * UNIT, -y1 * UNIT, z * UNIT),
            (x1 * UNIT, -y0 * UNIT, z * UNIT),
        ]
        faces.append((i, i + 1, i + 2, i + 3))
    return mesh_object(name, verts, faces, [cls] * len(faces), smooth=False)


def bracket_rects(cx, cy, half, arm, stroke):
    rects = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = cx + sx * half, cy + sy * half
            # Horizontal arm and vertical arm of each corner.
            rects.append((min(x, x - sx * arm), y - stroke / 2, max(x, x - sx * arm), y + stroke / 2))
            rects.append((x - stroke / 2, min(y, y - sy * arm), x + stroke / 2, max(y, y - sy * arm)))
    return rects


def cap_prints():
    """The knobs' printed icons: a frame for zoom, a frame round a dot for focus."""
    zoom_c, focus_c = KNOBS
    z = T + KNOB_HEIGHT + 0.02
    zoom = ink_quads("ZoomIcon", bracket_rects(*zoom_c, 2.9, 1.45, 0.5), z)
    rects = bracket_rects(*focus_c, 2.9, 1.3, 0.5)
    dot = 0.7
    rects.append((focus_c[0] - dot, focus_c[1] - dot, focus_c[0] + dot, focus_c[1] + dot))
    focus = ink_quads("FocusIcon", rects, z)
    return [zoom, focus]


def wordmark_object():
    """`SV-1`, printed light, set right on the aluminium's bottom margin."""
    font = bpy.data.fonts.load(FONT)
    curve = bpy.data.curves.new("Wordmark", "FONT")
    curve.body = "SV-1"
    curve.font = font
    curve.size = 12.0 * UNIT
    curve.align_x = "RIGHT"
    curve.offset = -0.32 * UNIT
    curve.space_character = 1.02
    curve.fill_mode = "BOTH"
    obj = bpy.data.objects.new("Wordmark", curve)
    obj.location = (215.0 * UNIT, -105.0 * UNIT, (T + 0.03) * UNIT)
    link(obj)
    bpy.context.view_layer.objects.active = obj
    for other in bpy.context.selected_objects:
        other.select_set(False)
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    mesh = obj.data
    mesh.materials.clear()
    for _ in CLASSES:
        mesh.materials.append(None)
    mesh.polygons.foreach_set("material_index", np.full(len(mesh.polygons), INK, np.int32))
    mesh.update()
    return obj


# --- Slide and envelope ---------------------------------------------------------


def slide_field():
    s = SLIDE
    X, Y = grid(-0.5, s + 0.5, -0.5, s + 0.5, step=0.125)
    inside = -sd_round_rect(X, Y, 0, 0, s, s, SLIDE_R)
    wx0 = (s - WINDOW[0]) / 2
    wy0 = (s - WINDOW[1]) / 2
    win = sd_round_rect(X, Y, wx0, wy0, wx0 + WINDOW[0], wy0 + WINDOW[1], 1.2)
    edge = np.minimum(inside, win)
    Z = SLIDE_T - fillet(np.clip(edge, 0.0, None), 0.45)
    # The two halves of the mount: a faint step a little way out from the window.
    step = sd_round_rect(X, Y, wx0 - 3.2, wy0 - 3.2, wx0 + WINDOW[0] + 3.2, wy0 + WINDOW[1] + 3.2, 3.0)
    Z = np.where(step < 0, Z - 0.05 * np.clip(-step / 0.6, 0.0, 1.0), Z)
    keep = edge >= 0
    return X, Y, Z, keep, np.full(X.shape, METAL, np.int32)


def envelope_sheet(name, which):
    """A glassine sheet: the back (with its glued side flaps and bottom fold)
    or the front (shorter, with a thumb cut)."""
    X, Y = grid(-0.5, ENV_W + 0.5, -0.5, ENV_H + 0.5, step=0.25)
    rng = np.random.default_rng(11 if which == "back" else 23)
    # Soft creases: a few random straight folds, as handled glassine has.
    Z = np.zeros(X.shape)
    for _ in range(6):
        a = rng.uniform(0, math.pi)
        c = (rng.uniform(0, ENV_W), rng.uniform(0, ENV_H))
        nrm = (math.cos(a), math.sin(a))
        d = (X - c[0]) * nrm[0] + (Y - c[1]) * nrm[1]
        amp = rng.uniform(0.18, 0.4) * rng.choice((-1.0, 1.0))
        width = rng.uniform(3.0, 8.0)
        # Soft, rounded creases: handled, never folded flat.
        Z += amp / (1.0 + (d / width) ** 2)
    # A broad, gentle warp: the sheet never lies quite flat.
    for _ in range(3):
        fx, fy = rng.uniform(0.02, 0.06, 2)
        px, py = rng.uniform(0, 2 * math.pi, 2)
        Z += 0.35 * np.sin(X * fx + px) * np.sin(Y * fy + py)
    if which == "back":
        base = 0.0
        d = -sd_round_rect(X, Y, 0, 0, ENV_W, ENV_H, 1.2)
        keep = d >= 0
        Z = base + Z * 0.6
        # Side flaps folded in and glued over the back.
        flap = (X < ENV_FLAP) | (X > ENV_W - ENV_FLAP)
        flap &= Y > 3.0
        fold_edge = np.minimum(np.abs(X - ENV_FLAP), np.abs(X - (ENV_W - ENV_FLAP)))
        Z = np.where(flap, Z + 0.08 + 0.05 * np.exp(-fold_edge / 0.6), Z)
        # Rolled fold at the bottom where the front turns up.
        Z += 0.25 * np.exp(-np.clip(ENV_H - Y, 0, None) / 0.9)
        cls = np.where(flap, BRUSHED, METAL).astype(np.int32)
    else:
        base = SLIDE_T + 0.35
        d = -sd_round_rect(X, Y, 0, ENV_FRONT_TOP, ENV_W, ENV_H, 1.2)
        thumb = np.hypot(X - ENV_W / 2, Y - ENV_FRONT_TOP) - ENV_THUMB_R
        d = np.minimum(d, thumb)
        keep = d >= 0
        # The front bows a little over the slide and meets the flaps at the sides.
        bow = np.sin(np.clip(X / ENV_W, 0, 1) * math.pi) * 0.35
        Z = base + bow + Z
        Z -= np.exp(-np.clip(ENV_H - Y, 0, None) / 1.2) * (base * 0.8)
        cls = np.full(X.shape, METAL, np.int32)
    return height_object(name, (X, Y, Z, keep, cls))


# --- Scene ------------------------------------------------------------------------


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
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.seed = 0
    scene.cycles.filter_width = 1.15
    scene.render.film_transparent = True
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = 1.0
    scene.render.pixel_aspect_y = 1.0
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "32"


def set_frame(scene, x0, x1, y0, y1, density):
    scene.render.resolution_x = round((x1 - x0) * density)
    scene.render.resolution_y = round((y1 - y0) * density)
    cam = scene.camera
    if cam is None:
        data = bpy.data.cameras.new("Camera")
        cam = link(bpy.data.objects.new("Camera", data))
        scene.camera = cam
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.ortho_scale = (x1 - x0) * UNIT
    cam.data.clip_start = 0.1
    cam.data.clip_end = 60.0
    cam.location = Vector(((x0 + x1) * 0.5 * UNIT, -(y0 + y1) * 0.5 * UNIT, 20.0))
    cam.rotation_euler = (0.0, 0.0, 0.0)


def add_desk(color=0.9):
    mesh = bpy.data.meshes.new("Desk")
    s = 40.0
    mesh.from_pydata([(-s, -s, -0.0002), (s, -s, -0.0002), (s, s, -0.0002), (-s, s, -0.0002)], [], [(0, 1, 2, 3)])
    desk = link(bpy.data.objects.new("Desk", mesh))
    desk.visible_camera = False
    mat = bpy.data.materials.new("DeskMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (color, color + 0.01, color + 0.03, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.9
    mesh.materials.append(mat)
    return desk


def emission_material(name, color, strength=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*color, 1.0)
    emit.inputs["Strength"].default_value = strength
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


def grain(mat, bsdf, scale, strength, distance=0.0002, stretch=None):
    """Bead-blast (or, stretched, brushing) as a fine bump."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    coord = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 2.0
    if stretch:
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = stretch
        links.new(coord.outputs["Object"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    else:
        links.new(coord.outputs["Object"], noise.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = distance
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    if "Coat Normal" in bsdf.inputs and bsdf.inputs["Coat Weight"].default_value == 0.0:
        pass


def sv1_materials():
    """ID-9's finishes (`tools/blender/id1-bake.py`): bright clear-anodized
    bead-blasted aluminium, a cool polished chamfer, and its obsidian cover
    glass, here one laminated panel over the display."""
    metal, bsdf = principled("Aluminium", (0.88, 0.896, 0.918), 1.0, 0.28)
    grain(metal, bsdf, 600.0, 0.015)
    glass, bsdf = principled("Glass", (0.0015, 0.002, 0.003), 0.0, 0.045, coat=0.2, coat_roughness=0.025, ior=1.52)
    # A broad flat panel mirrors the bright studio ceiling straight up: kept
    # lower than ID-9's small window so it reads black, not grey.
    bsdf.inputs["Specular IOR Level"].default_value = 0.1
    # The display under the same glass: a touch deeper and cooler black.
    screen, bsdf = principled("Screen", (0.0008, 0.0011, 0.0018), 0.0, 0.045, coat=0.2, coat_roughness=0.025, ior=1.52)
    bsdf.inputs["Specular IOR Level"].default_value = 0.1
    brushed, bsdf = principled("Brushed", (0.88, 0.896, 0.918), 1.0, 0.28)
    interior, bsdf = principled("Interior", (0.004, 0.004, 0.005), 0.0, 0.78)
    bsdf.inputs["Specular IOR Level"].default_value = 0.04
    polished, _ = principled("Polished", (0.95, 0.97, 0.992), 1.0, 0.07)
    # TE vermilion, anodized.
    orange, bsdf = principled("Vermilion", (1.0, 0.1, 0.018), 0.15, 0.34, coat=0.6, coat_roughness=0.08)
    ink, bsdf = principled("Ink", (0.022, 0.024, 0.028), 0.0, 0.55)
    return [metal, glass, screen, brushed, interior, polished, orange, ink]


def leather_material():
    mat, bsdf = principled("Leather", (0.012, 0.011, 0.011), 0.0, 0.55)
    grain(mat, bsdf, 120.0, 0.25, distance=0.002)
    return mat


def paper_materials():
    """White slide-mount card: matte, with a faint fibre."""
    card, bsdf = principled("Card", (0.86, 0.845, 0.8), 0.0, 0.82)
    bsdf.inputs["Specular IOR Level"].default_value = 0.35
    grain(card, bsdf, 180.0, 0.08, distance=0.0006)
    return card


def glassine_material(denser=False):
    """Glassine: a thin, milky, near-matte paper. What lies under it shows
    only as a pale, washed-out shape through a cloudy white veil, the fibre
    mottling it unevenly; it has a faint satin sheen, not plastic gloss."""
    mat = bpy.data.materials.new("Glassine" + ("Dense" if denser else ""))
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    coord = nodes.new("ShaderNodeTexCoord")
    transparent = nodes.new("ShaderNodeBsdfTransparent")
    transparent.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    translucent = nodes.new("ShaderNodeBsdfTranslucent")
    translucent.inputs["Color"].default_value = (0.95, 0.955, 0.95, 1.0)
    diffuse = nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = (0.95, 0.952, 0.945, 1.0)
    diffuse.inputs["Roughness"].default_value = 1.0
    body = nodes.new("ShaderNodeMixShader")
    body.inputs["Fac"].default_value = 0.7
    links.new(translucent.outputs[0], body.inputs[1])
    links.new(diffuse.outputs[0], body.inputs[2])
    # Cloudy formation: the fibre lies unevenly, so the veil is denser in
    # soft patches (what makes glassine read as paper, not film).
    cloud = nodes.new("ShaderNodeTexNoise")
    cloud.inputs["Scale"].default_value = 9.0
    cloud.inputs["Detail"].default_value = 4.0
    cloud.inputs["Roughness"].default_value = 0.6
    links.new(coord.outputs["Object"], cloud.inputs["Vector"])
    veil = nodes.new("ShaderNodeMapRange")
    veil.inputs["From Min"].default_value = 0.3
    veil.inputs["From Max"].default_value = 0.7
    base = 0.86 if denser else 0.7
    veil.inputs["To Min"].default_value = base - 0.035
    veil.inputs["To Max"].default_value = min(base + 0.035, 0.97)
    links.new(cloud.outputs["Fac"], veil.inputs["Value"])
    milk = nodes.new("ShaderNodeMixShader")
    links.new(veil.outputs["Result"], milk.inputs["Fac"])
    links.new(transparent.outputs[0], milk.inputs[1])
    links.new(body.outputs[0], milk.inputs[2])
    glossy = nodes.new("ShaderNodeBsdfGlossy")
    glossy.inputs["Roughness"].default_value = 0.5
    glossy.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    gloss_mix = nodes.new("ShaderNodeMixShader")
    gloss_mix.inputs["Fac"].default_value = 0.03
    links.new(milk.outputs[0], gloss_mix.inputs[1])
    links.new(glossy.outputs[0], gloss_mix.inputs[2])
    # Fine fibre tooth.
    fibre = nodes.new("ShaderNodeTexNoise")
    fibre.inputs["Scale"].default_value = 160.0
    fibre.inputs["Detail"].default_value = 8.0
    links.new(coord.outputs["Object"], fibre.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    bump.inputs["Distance"].default_value = 0.0004
    links.new(fibre.outputs["Fac"], bump.inputs["Height"])
    for node in (translucent, diffuse, glossy):
        links.new(bump.outputs["Normal"], node.inputs["Normal"])
    links.new(gloss_mix.outputs[0], out.inputs["Surface"])
    return mat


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


def set_studio_world(scene, strength=1.0):
    """A cool cyclorama, brightest to the upper left as every bake on the desk."""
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
    ramp.inputs["To Min"].default_value = 0.42 * strength
    ramp.inputs["To Max"].default_value = 1.02 * strength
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
    sun = link(bpy.data.objects.new("Sun", data))
    sun.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    return sun


def add_area(centre, direction, distance, size, energy, shape="DISK", size_y=None, color=(1.0, 1.0, 1.0)):
    data = bpy.data.lights.new("Area", "AREA")
    data.shape = shape
    data.size = size
    data.color = color
    if shape == "RECTANGLE" and size_y is not None:
        data.size_y = size_y
    data.energy = energy
    area = link(bpy.data.objects.new("Area", data))
    area.location = centre + direction * distance
    area.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    return area


def studio_lights(centre, scale=1.0):
    """The desk's studio: an overhead upper-left softbox, a cool strip from the
    upper right and a soft fill from below."""
    add_area(
        centre,
        desk_dir(math.radians(-115.0), math.radians(52.0)),
        4.0 * scale,
        5.6 * scale,
        390.0 * scale * scale,
        shape="RECTANGLE",
        size_y=2.0 * scale,
        color=(0.94, 0.975, 1.0),
    )
    add_area(
        centre,
        desk_dir(math.radians(-42.0), math.radians(36.0)),
        4.8 * scale,
        4.2 * scale,
        115.0 * scale * scale,
        shape="RECTANGLE",
        size_y=0.65 * scale,
        color=(0.92, 0.965, 1.0),
    )
    add_area(
        centre,
        desk_dir(math.radians(62.0), math.radians(44.0)),
        5.8 * scale,
        4.5 * scale,
        68.0 * scale * scale,
        color=(0.96, 0.98, 1.0),
    )


def remove_lights():
    for obj in list(bpy.data.objects):
        if obj.type == "LIGHT":
            bpy.data.objects.remove(obj, do_unlink=True)


def read_image(path):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[::-1].copy()
    bpy.data.images.remove(img)
    return px


def render(scene, name, samples, denoise=False, view="Raw"):
    scene.cycles.samples = samples
    scene.cycles.use_denoising = denoise
    scene.view_settings.view_transform = view
    scene.view_settings.look = "None"
    path = os.path.join(TMP_DIR, f"{name}.exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return read_image(path)


def render_display(scene, name, samples, view="AgX", exposure=0.0):
    """A display-referred beauty render, read back as sRGB."""
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = view
    scene.view_settings.look = "None"
    scene.view_settings.exposure = exposure
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "16"
    path = os.path.join(TMP_DIR, f"{name}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.exposure = 0.0
    return read_image(path)


def save_webp(img, name, *flags, resize=None):
    png = os.path.join(TMP_DIR, f"{name}.png")
    write_png(png, to_u8(img))
    cwebp(png, os.path.join(OUT_DIR, f"{name}.webp"), *flags)
    if resize:
        cwebp(png, os.path.join(OUT_DIR, f"{name}-2x.webp"), *flags, "-resize", str(resize), "0")


BEAUTY_FLAGS = ("-q", "90", "-m", "6", "-alpha_q", "100", "-sharp_yuv")


# --- Bakes ------------------------------------------------------------------------


def bake_sv1(scene):
    clear_scene()
    remove_lights()
    set_frame(scene, FX0, FX1, FY0, FY1, DENSITY)
    add_desk()
    body = [height_object("Body", body_field()), wall_object(), wordmark_object()]
    hidden_parts = [*underside_objects(), *side_decals()]
    beads = [
        thumb_object("Brightness", TRACK_X1 - THUMB_INSET - 0.0, TRACKS_Y[0], ORANGE),
        thumb_object("Temperature", TRACK_X0 + (TRACK_X1 - TRACK_X0) / 2, TRACKS_Y[1], POLISHED),
    ]
    knobs = [knob_object("ZoomKnob", *KNOBS[0]), knob_object("FocusKnob", *KNOBS[1]), *cap_prints()]
    movers = [*beads, *knobs, eject_object()]
    meshes = [*body, *movers]
    for obj in hidden_parts:
        obj.visible_camera = False

    normal_mat = normal_material()
    albedo_mats = [emission_material(f"Albedo-{c}", (ALBEDO[c],) * 3) for c in CLASSES]
    clay = clay_material()
    beauty = sv1_materials()
    leather = leather_material()
    set_materials(hidden_parts, beauty)
    hidden_parts[1].data.materials[GRAPHITE] = leather

    centre = Vector((W * 0.5 * UNIT, -H * 0.5 * UNIT, 0.0))
    maps, prt, beauties = [], [], []
    for layer, shown, hidden in (("body", body, movers), ("movers", movers, body)):
        for obj in shown:
            obj.visible_camera = True
        for obj in hidden:
            obj.visible_camera = False
        # The beads slide: they never shadow, light or tint the body, so
        # they leave its render altogether (ray visibility alone still let
        # the orange bead print a ring round its baked place).
        for obj in beads:
            obj.hide_render = layer != "movers"

        scene.render.resolution_percentage = round(100 * MAP_DENSITY / DENSITY)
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
        prt.append(tiles)

        scene.render.resolution_percentage = 100
        remove_lights()
        set_studio_world(scene)
        studio_lights(centre)
        set_materials(meshes, beauty)
        img = render_display(scene, f"{layer}-beauty", 256)
        img[..., :3] = dilate(img[..., :3], img[..., 3] > 0.65, 4)
        beauties.append(img)

    k = PRT_DENSITY

    def open_face(tile):
        rows = slice(round((80 - FY0) * k), round((92 - FY0) * k))
        cols = slice(round((190 - FX0) * k), round((214 - FX0) * k))
        return float(np.median(tile[rows, cols, 0]))

    scale = 1.0 / open_face(prt[0][6])
    sky_scale = 1.0 / open_face(prt[0][7])
    print(f"PRT scale {scale:.4f}, sky {sky_scale:.4f}", flush=True)

    maps_img = np.concatenate(maps, 0)
    png = os.path.join(TMP_DIR, "sv1-maps.png")
    write_png(png, to_u8(maps_img))
    cwebp(png, os.path.join(OUT_DIR, "sv1-maps.webp"), "-lossless", "-exact", "-z", "9")

    tile_h, tile_w = prt[0][0].shape[:2]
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
    png = os.path.join(TMP_DIR, "sv1-prt.png")
    write_png(png, to_u8(sheet)[..., None])
    cwebp(png, os.path.join(OUT_DIR, "sv1-prt.webp"), "-q", "90", "-m", "6", "-noalpha")

    half = round((FX1 - FX0) * DENSITY / 2)
    for name, img in zip(("sv1-body", "sv1-movers"), beauties):
        save_webp(img, name, *BEAUTY_FLAGS, resize=half)

    if HERO:
        render_hero(scene, meshes + hidden_parts, beauty, centre)


def render_hero(scene, objects, beauty, centre):
    """Three-quarter product shots of the whole viewer, for review only."""
    for obj in objects:
        obj.visible_camera = True
    for obj in list(bpy.data.objects):
        if obj.name == "Desk":
            obj.visible_camera = True
    remove_lights()
    set_studio_world(scene)
    studio_lights(centre, 1.4)
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000
    scene.render.resolution_percentage = 100
    cam = scene.camera
    cam.data.type = "PERSP"
    cam.data.lens = 70
    for name, loc in (("front", (-1.2, -5.6, 3.4)), ("back", (5.0, 3.8, -2.6))):
        cam.location = centre + Vector(loc)
        cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
        img = render_display(scene, f"hero-{name}", 192)
        write_png(os.path.join(TMP_DIR, f"hero-{name}.png"), to_u8(img))
    print("HERO renders in", TMP_DIR, flush=True)


def bake_slide(scene):
    clear_scene()
    remove_lights()
    m = SLIDE_MARGIN
    set_frame(scene, -m, SLIDE + m, -m, SLIDE + m, SLIDE_DENSITY)
    add_desk()
    mount = height_object("Mount", slide_field())
    card = paper_materials()
    set_materials([mount], [card] * len(CLASSES))
    set_studio_world(scene, 0.8)
    studio_lights(Vector((SLIDE * 0.5 * UNIT, -SLIDE * 0.5 * UNIT, 0.0)), 0.6)
    lin = render(scene, "slide-mount", 192, denoise=True, view="Standard")
    alpha = lin[..., 3]
    color = lin[..., :3] / np.maximum(alpha, 1e-4)[..., None]
    # Expose the card to a warm off-white a touch darker than the desk.
    color *= SLIDE_WHITE / np.median(color[alpha > 0.9].mean(-1))
    img = np.concatenate([linear_to_srgb(np.clip(color, 0.0, 1.0)), alpha[..., None]], -1)
    img[..., :3] = dilate(img[..., :3], alpha > 0.65, 4)
    save_webp(img, "slide-mount", *BEAUTY_FLAGS)


def matte(over_black, over_white):
    """Straight colour and alpha from renders over black and over white."""
    transmitted = np.clip(over_white[..., :3] - over_black[..., :3], 0.0, 1.0).mean(-1)
    alpha = np.clip(1.0 - transmitted, 0.0, 1.0)
    color = over_black[..., :3] / np.maximum(alpha, 1e-4)[..., None]
    color *= GLASSINE_WHITE / np.median(color[alpha > 0.2].mean(-1))
    return np.concatenate([linear_to_srgb(np.clip(color, 0.0, 1.0)), alpha[..., None]], -1)


def bake_envelope(scene):
    clear_scene()
    remove_lights()
    m = ENV_MARGIN
    set_frame(scene, -m, ENV_W + m, -m, ENV_H + m, ENV_DENSITY)
    scene.render.film_transparent = True
    back = envelope_sheet("EnvelopeBack", "back")
    front = envelope_sheet("EnvelopeFront", "front")
    paper = glassine_material()
    dense = glassine_material(denser=True)
    mats = [paper] * len(CLASSES)
    mats[BRUSHED] = dense
    set_materials([back, front], mats)
    # A backdrop far below, seen only by the camera, for the matte.
    mesh = bpy.data.meshes.new("Backdrop")
    s = 20.0
    mesh.from_pydata([(-s, -s, -1.0), (s, -s, -1.0), (s, s, -1.0), (-s, s, -1.0)], [], [(0, 1, 2, 3)])
    backdrop = link(bpy.data.objects.new("Backdrop", mesh))
    for attr in ("visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter", "visible_shadow"):
        setattr(backdrop, attr, False)
    set_studio_world(scene, 0.8)
    studio_lights(Vector((ENV_W * 0.5 * UNIT, -ENV_H * 0.5 * UNIT, 0.0)), 0.6)
    for name, shown, hidden in (("envelope-back", back, front), ("envelope-front", front, back)):
        shown.visible_camera = True
        hidden.visible_camera = False
        passes = []
        for shade in (0.0, 1.0):
            mesh.materials.clear()
            mesh.materials.append(emission_material(f"Backdrop{shade}", (shade,) * 3))
            passes.append(render(scene, f"{name}-{int(shade)}", 160, denoise=True, view="Standard"))
        img = matte(*passes)
        img[..., :3] = dilate(img[..., :3], img[..., 3] > 0.02, 4)
        save_webp(img, name, *BEAUTY_FLAGS)


def main():
    scene = bpy.context.scene
    configure(scene)
    if ONLY in ("", "sv1"):
        bake_sv1(scene)
    if ONLY in ("", "slide"):
        bake_slide(scene)
    if ONLY in ("", "envelope"):
        bake_envelope(scene)
    print("WROTE", OUT_DIR, "TMP", TMP_DIR, flush=True)


main()
