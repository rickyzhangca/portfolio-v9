"""
Renders the MacBook lid's top-down normal map with Cycles.

The lid is the 13" MacBook Air with M4 (the 2022 flat chassis it shares with
M2 and M3): 30.41 x 21.5 cm, about 4 mm thick. Apple publishes no radii, so
they were measured on apple.com's product shots: a circle of ~11 mm fits the
plan corners in the top view (0.61 mm/px), and the side view (0.36 mm/px)
shows the top face turning into the side within a one-pixel highlight, so
the edge rolls over with a radius of ~0.7 mm. An orthographic camera looks
straight down and an emission shader writes each surface normal as colour,
so every pixel averages the normals it covers (anti-aliased by Cycles'
pixel filter).

Output: an 8-bit RGBA PNG in image space (x right, y down):
  R = nx * 0.5 + 0.5, G = ny * 0.5 + 0.5 (y down), B = nz, A = coverage.
Encode it losslessly for the site:

  blender -b --factory-startup --python tools/blender/macbook-lid-normals.py \
    -- /tmp/lid-normals.png [width] [edge_radius_mm] [samples] [corner_radius_mm]
  cwebp -lossless -exact -z 9 -noalpha /tmp/lid-normals.png \
    -o src/assets/macbook/lid-normals.webp

The site drops the alpha channel (`-noalpha`): the lid bitmap already gives
the silhouette, and an opaque map keeps the renderer's premultiplied mip
chain from darkening the edge normals.
"""

import math
import sys

import bmesh
import bpy
import numpy as np

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = ARGS[0] if ARGS else "/tmp/lid-normals.png"
WIDTH_PX = int(ARGS[1]) if len(ARGS) > 1 else 2048
# Radius of the rolled edge where the lid's top turns into its side.
EDGE_RADIUS_MM = float(ARGS[2]) if len(ARGS) > 2 else 0.7
SAMPLES = int(ARGS[3]) if len(ARGS) > 3 else 64

# Blender units are millimetres here.
LID_W = 304.1
LID_D = 215.0
# Plan corner radius. `macbook.webp`'s silhouette uses the same radius.
CORNER_R = float(ARGS[4]) if len(ARGS) > 4 else 11.0
THICKNESS = 4.0
HEIGHT_PX = round(WIDTH_PX * LID_D / LID_W)


def rounded_rect(bm):
    """Plan outline: a rounded rectangle centred on the origin."""
    hw, hd = LID_W / 2 - CORNER_R, LID_D / 2 - CORNER_R
    verts = []
    segments = 48
    for cx, cy, start in (
        (hw, hd, 0),
        (-hw, hd, 90),
        (-hw, -hd, 180),
        (hw, -hd, 270),
    ):
        for i in range(segments + 1):
            a = math.radians(start + 90 * i / segments)
            verts.append(
                bm.verts.new(
                    (cx + CORNER_R * math.cos(a), cy + CORNER_R * math.sin(a), 0)
                )
            )
    return bm.faces.new(verts)


def build_lid():
    mesh = bpy.data.meshes.new("Lid")
    bm = bmesh.new()
    face = rounded_rect(bm)
    extruded = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [v for v in extruded["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, THICKNESS), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    lid = bpy.data.objects.new("Lid", mesh)
    bpy.context.scene.collection.objects.link(lid)
    for polygon in mesh.polygons:
        polygon.use_smooth = True

    # Round only the outline edges (90 degrees), not the plan arc's facets.
    bevel = lid.modifiers.new("Edge roll", "BEVEL")
    bevel.limit_method = "ANGLE"
    bevel.angle_limit = math.radians(45)
    bevel.width = EDGE_RADIUS_MM
    bevel.segments = 16
    bevel.profile = 0.5
    # Keep the flat top exactly flat; only the roll curves.
    bevel.harden_normals = True
    return lid


def normal_material():
    material = bpy.data.materials.new("Normal")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    nodes.clear()
    geometry = nodes.new("ShaderNodeNewGeometry")
    scale = nodes.new("ShaderNodeVectorMath")
    scale.operation = "MULTIPLY_ADD"
    scale.inputs[1].default_value = (0.5, 0.5, 0.5)
    scale.inputs[2].default_value = (0.5, 0.5, 0.5)
    emission = nodes.new("ShaderNodeEmission")
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(geometry.outputs["Normal"], scale.inputs[0])
    links.new(scale.outputs["Vector"], emission.inputs["Color"])
    links.new(emission.outputs["Emission"], output.inputs["Surface"])
    return material


def main():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    scene = bpy.context.scene
    lid = build_lid()
    lid.data.materials.append(normal_material())

    camera_data = bpy.data.cameras.new("Top")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = LID_W
    camera = bpy.data.objects.new("Top", camera_data)
    camera.location = (0, 0, 100)
    scene.collection.objects.link(camera)
    scene.camera = camera

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.cycles.pixel_filter_type = "BLACKMAN_HARRIS"
    scene.cycles.filter_width = 1.0
    scene.render.film_transparent = True
    scene.render.resolution_x = WIDTH_PX
    scene.render.resolution_y = HEIGHT_PX
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.world = bpy.data.worlds.new("Black")
    scene.world.color = (0, 0, 0)

    exr = OUT + ".exr"
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.filepath = exr
    bpy.ops.render.render(write_still=True)

    # EXR keeps the linear emission values; Cycles stores them premultiplied.
    image = bpy.data.images.load(exr)
    pixels = np.array(image.pixels[:], dtype=np.float32).reshape(
        HEIGHT_PX, WIDTH_PX, 4
    )
    pixels = pixels[::-1]  # Blender rows run bottom-up.
    alpha = pixels[..., 3:4]
    encoded = np.where(alpha > 1e-4, pixels[..., :3] / np.maximum(alpha, 1e-4), 0)
    normal = encoded * 2 - 1
    normal[..., 1] *= -1  # y down, like the image
    length = np.linalg.norm(normal, axis=-1, keepdims=True)
    normal = np.where(length > 1e-4, normal / np.maximum(length, 1e-4), (0, 0, 1))
    rgba = np.concatenate(
        [normal[..., :2] * 0.5 + 0.5, np.clip(normal[..., 2:3], 0, 1), alpha],
        axis=-1,
    )
    # Fully transparent texels carry the flat normal, so filtering near the
    # edge never pulls in a random direction.
    rgba[alpha[..., 0] <= 1e-4] = (0.5, 0.5, 1.0, 0.0)

    out = bpy.data.images.new(
        "LidNormals", WIDTH_PX, HEIGHT_PX, alpha=True, float_buffer=False
    )
    out.colorspace_settings.name = "Non-Color"
    out.pixels.foreach_set(rgba[::-1].astype(np.float32).ravel())
    out.filepath_raw = OUT
    out.file_format = "PNG"
    out.save()
    print(
        f"Wrote {OUT} ({WIDTH_PX}x{HEIGHT_PX}, edge {EDGE_RADIUS_MM} mm, "
        f"corner {CORNER_R} mm)"
    )


main()
