"""
Bakes the swag bag's film wrinkles with Blender's cloth solver.

A sealed pouch: front and back film share their welds (the side and bottom
seals, the zip band and the header above it), and the cloth's pressure fills
the chamber between them. Film barely stretches, so as it fills, the seals
draw in and the film buckles into puckers along them and folds off the
corners, as a real pouch does. Only the zip band and the header hold their
place.

The film's height above the back, scaled to the app's pillow, has its broad
dome taken off (the app's own film solver makes that, live) and the folds
that remain are written to a grey PNG: one pixel per `STEP` local px of the
180x240 bag, mid grey is 0, `LEVELS` grey levels per px.

  blender -b --factory-startup --python tools/blender/swag-bag-wrinkles.py \\
    -- src/assets/swag/bag-wrinkles.png
"""

import random
import sys

import bmesh
import bpy
import numpy as np

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = ARGS[0] if ARGS else "/tmp/swag-bag-wrinkles.png"

# The bag, in local px (keep in step with src/lib/swag-bag.ts).
WIDTH, HEIGHT = 180, 240
SIDE_SEAL, BOTTOM_SEAL = 8, 10
ZIP_BAND_BOTTOM = 25.5
STEP = 1.5
COLS, ROWS = int(WIDTH / STEP) + 1, int(HEIGHT / STEP) + 1
# One Blender unit is 100 px: the solver's defaults suit metre-sized cloth.
UNIT = 0.01

FRAMES = 110
PRESSURE = 20.0
# A laminated foil: it hardly stretches, and bends in broad curves. The
# welds are two fused layers, far stiffer to bend.
STIFFNESS = 1000.0
BENDING = 0.4
WELD_BENDING = 80.0

# The app's pillow is ~12px high where this one fills to ~88px.
APP_SCALE = 0.14
# The dome taken off: a Gaussian this wide (local px).
DOME_SIGMA = 7.0
LEVELS = 40.0

random.seed(20251206)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start = 1
scene.frame_end = FRAMES
scene.gravity = (0.0, 0.0, 0.0)


def welded(x, y):
    """The seals, the zip band and the header: one fused layer."""
    return (
        x <= SIDE_SEAL
        or x >= WIDTH - SIDE_SEAL
        or y >= HEIGHT - BOTTOM_SEAL
        or y <= ZIP_BAND_BOTTOM
    )


def pinned(x, y):
    """The stiff zip band and the header above it hold their place; the
    seals are free to draw in as the chamber fills."""
    return y <= ZIP_BAND_BOTTOM


mesh = bpy.data.meshes.new("pouch")
bm = bmesh.new()
front, back = {}, {}
for row in range(ROWS):
    for col in range(COLS):
        x, y = col * STEP, row * STEP
        # A little noise breaks the symmetry the solver would otherwise keep.
        lift = 0.0 if welded(x, y) else random.uniform(-0.02, 0.02)
        vertex = bm.verts.new((x * UNIT, -y * UNIT, lift * UNIT))
        front[col, row] = vertex
        back[col, row] = (
            vertex
            if welded(x, y)
            else bm.verts.new((x * UNIT, -y * UNIT, -0.001 - lift * UNIT))
        )
for row in range(ROWS - 1):
    for col in range(COLS - 1):
        quad = [(col, row), (col + 1, row), (col + 1, row + 1), (col, row + 1)]
        # Normals face out of the chamber, for the pressure to push.
        bm.faces.new([front[k] for k in reversed(quad)])
        if not all(front[k] is back[k] for k in quad):
            bm.faces.new([back[k] for k in quad])
bm.verts.index_update()
front_index = {key: vertex.index for key, vertex in front.items()}
back_index = {key: vertex.index for key, vertex in back.items()}
bm.to_mesh(mesh)
bm.free()

obj = bpy.data.objects.new("pouch", mesh)
scene.collection.objects.link(obj)


def group(name, test):
    vertex_group = obj.vertex_groups.new(name=name)
    vertex_group.add(
        [v.index for v in mesh.vertices if test(v.co.x / UNIT, -v.co.y / UNIT)],
        1.0,
        "REPLACE",
    )


group("pins", pinned)
group("welds", welded)

cloth = obj.modifiers.new("cloth", "CLOTH")
settings = cloth.settings
settings.quality = 12
settings.mass = 0.15
settings.air_damping = 2.0
settings.tension_stiffness = STIFFNESS
settings.compression_stiffness = STIFFNESS
settings.shear_stiffness = STIFFNESS * 0.4
settings.bending_stiffness = BENDING
settings.vertex_group_bending = "welds"
settings.bending_stiffness_max = WELD_BENDING
settings.tension_damping = 10
settings.compression_damping = 10
settings.bending_damping = 0.5
settings.vertex_group_mass = "pins"
settings.pin_stiffness = 10
settings.use_pressure = True
settings.uniform_pressure_force = PRESSURE
settings.effector_weights.gravity = 0.0
cloth.point_cache.frame_start = 1
cloth.point_cache.frame_end = FRAMES

for frame in range(1, FRAMES + 1):
    scene.frame_set(frame)

evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
coords = evaluated.to_mesh().vertices

# The bag lies on the desk on its back: the front stands as high above the
# back film as the air between them.
heights = np.zeros((ROWS, COLS))
for row in range(ROWS):
    for col in range(COLS):
        top = coords[front_index[col, row]].co
        bottom = coords[back_index[col, row]].co
        heights[row, col] = (top - bottom).length / UNIT * APP_SCALE


def gaussian(field, sigma):
    radius = int(sigma * 3)
    offsets = np.arange(-radius, radius + 1)
    kernel = np.exp(-0.5 * (offsets / sigma) ** 2)
    kernel /= kernel.sum()
    padded = np.pad(field, ((0, 0), (radius, radius)), mode="edge")
    field = np.stack(
        [np.convolve(line, kernel, mode="valid") for line in padded]
    )
    padded = np.pad(field, ((radius, radius), (0, 0)), mode="edge")
    return np.stack(
        [np.convolve(line, kernel, mode="valid") for line in padded.T]
    ).T


folds = heights - gaussian(heights, DOME_SIGMA / STEP)
grey = np.clip(128.0 + folds * LEVELS, 0.0, 255.0) / 255.0

image = bpy.data.images.new("wrinkles", COLS, ROWS, alpha=False)
image.colorspace_settings.name = "Non-Color"
pixels = np.ones((ROWS, COLS, 4), dtype=np.float32)
# Blender's images start at the bottom row.
pixels[..., 0] = pixels[..., 1] = pixels[..., 2] = grey[::-1]
image.pixels = pixels.ravel()
image.filepath_raw = OUT
image.file_format = "PNG"
image.save()
print(
    f"pillow {heights.max():.1f}px, folds {folds.min():.2f}..{folds.max():.2f}px,"
    f" {COLS}x{ROWS} -> {OUT}"
)
