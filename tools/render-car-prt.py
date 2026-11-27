"""
Bakes a directional Precomputed Radiance Transfer (PRT) light-basis strip for
the DeLorean under the desk lamp, using Cycles on the real model:

  blender --background --factory-startup --python tools/render-car-prt.py -- <out dir> --model <scene.gltf> [--preview]

Eight grayscale tiles side by side in `src/assets/timecar/delorean-prt.webp`
(single-channel luminance prevents WebP YUV chroma subsampling bleed):
  - Tiles 0..5: six directional sun lights spaced every 60° in desk azimuth
    (0° = +x screen right, 90° = +y screen down) at 32° elevation.
  - Tile 6: zenith directional light (straight overhead, 90° elevation).
  - Tile 7: upper-hemisphere diffuse sky pass (multi-bounce ambient occlusion).

Every opaque surface uses neutral matte clay (keeping original alpha cutouts
and normal maps) over a camera-invisible matte desk plane at z = 0, so Cycles
computes pure multi-bounce irradiance, self-shadowing, and desk bounce light
without squaring the photo's dark materials. Values are encoded as
sqrt(clamp(irradiance / MAX_IRRADIANCE, 0, 1)) for higher 8-bit shadow
precision, decoded as `v * v * MAX_IRRADIANCE` in `car-shader.wgsl`.
"""

import math
import os
import subprocess
import sys

import bpy
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0])
MODEL = argv[argv.index("--model") + 1]
PREVIEW = "--preview" in argv
USE_CPU = "--cpu" in argv
SHEET = (
    argv[argv.index("--sheet") + 1]
    if "--sheet" in argv
    else os.path.join(OUT, "delorean-prt.avif")
)

PX_PER_M = 57.3
TILT = math.radians(26)
CAR_LENGTH = 4.216
CAR_MIDDLE_HEIGHT = 0.534
# Matches render-carlight.py and delorean.webp (248 x 117.33 CSS px).
PHOTO = (248, 352 / 3)
DENSITY = 2

# Upper-hemisphere basis directions in desk space (x right, y down, z up).
# Blender space has +y = screen up, so by = -dy.
RING_ELEVATION = math.radians(32)
RING_AZIMUTHS_DEG = (0, 60, 120, 180, 240, 300)
# Soft angular diameter of a desk lamp shade (~14° ring, ~22° overhead).
RING_SUN_ANGLE = math.radians(14)
ZENITH_SUN_ANGLE = math.radians(22)
# Linear irradiance ceiling mapped to 1.0 before sqrt encoding.
MAX_IRRADIANCE = 1.35


def desk_to_blender_dir(dx, dy, dz):
    return Vector((dx, -dy, dz)).normalized()


PASSES = (
    [
        (
            f"ring{index}",
            "sun",
            desk_to_blender_dir(
                math.cos(RING_ELEVATION) * math.cos(math.radians(az)),
                math.cos(RING_ELEVATION) * math.sin(math.radians(az)),
                math.sin(RING_ELEVATION),
            ),
            RING_SUN_ANGLE,
        )
        for index, az in enumerate(RING_AZIMUTHS_DEG)
    ]
    + [("zenith", "sun", Vector((0.0, 0.0, 1.0)), ZENITH_SUN_ANGLE)]
    + [("ambient", "sky", None, 0.0)]
)


def load_car(path):
    """The model as one mesh: nose to -x, centred, wheels on z = 0, metres."""
    import numpy

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [thing for thing in bpy.data.objects if thing not in before]
    bpy.context.view_layer.update()
    meshes = [
        thing
        for thing in added
        if thing.type == "MESH" and not thing.name.startswith("Icosphere")
    ]
    for thing in meshes:
        thing.modifiers.clear()
        world = thing.matrix_world.copy()
        thing.parent = None
        thing.matrix_world = world
    for thing in added:
        if thing not in meshes:
            bpy.data.objects.remove(thing, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT")
    for thing in meshes:
        thing.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    body = bpy.context.active_object
    body.name = "Car"
    body.data.transform(Matrix.Rotation(math.radians(-90), 4, "Z"))
    points = numpy.array([tuple(vertex.co) for vertex in body.data.vertices])
    low, high = points.min(axis=0), points.max(axis=0)
    size = CAR_LENGTH / (high[0] - low[0])
    shift = Vector((-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -low[2]))
    body.data.transform(
        Matrix.Diagonal((size, size, size, 1)) @ Matrix.Translation(shift)
    )
    body.data.update()
    return body


def make_clay_material(material):
    """Neutral matte clay preserving alpha cutouts, normals, and glass translucency."""
    if material is None or not material.node_tree:
        return
    tree = material.node_tree
    nodes, links = tree.nodes, tree.links
    is_glass = (
        "Window" in material.name
        or "glass" in material.name.lower()
        or "glas" in material.name.lower()
    )
    for node in nodes:
        if node.type == "EMISSION":
            node.inputs["Strength"].default_value = 0.0
            continue
        if node.type != "BSDF_PRINCIPLED":
            continue
        for socket_name in (
            "Base Color",
            "Metallic",
            "Roughness",
            "Specular IOR Level",
            "Coat Weight",
            "Sheen Weight",
            "Emission Color",
            "Emission Strength",
            "Transmission Weight",
            "Normal",
        ):
            if socket_name not in node.inputs:
                continue
            sock = node.inputs[socket_name]
            for link in list(sock.links):
                links.remove(link)
        # Matte white clay (0.80 albedo) captures rich multi-bounce GI without clipping.
        node.inputs["Base Color"].default_value = (0.80, 0.80, 0.80, 1.0)
        node.inputs["Metallic"].default_value = 0.0
        node.inputs["Roughness"].default_value = 1.0
        if "Specular IOR Level" in node.inputs:
            node.inputs["Specular IOR Level"].default_value = 0.0
        if "Coat Weight" in node.inputs:
            node.inputs["Coat Weight"].default_value = 0.0
        if "Sheen Weight" in node.inputs:
            node.inputs["Sheen Weight"].default_value = 0.0
        if "Emission Strength" in node.inputs:
            node.inputs["Emission Strength"].default_value = 0.0
        if "Transmission Weight" in node.inputs:
            node.inputs["Transmission Weight"].default_value = 0.0
        if is_glass:
            # Let rays reach the shadowed cabin interior through glass without noisy caustics.
            node.inputs["Alpha"].default_value = 0.22


scene = bpy.context.scene
for thing in list(bpy.data.objects):
    bpy.data.objects.remove(thing, do_unlink=True)

car = load_car(MODEL)
for material in car.data.materials:
    make_clay_material(material)

# Matte desk bounce plane at z = 0: invisible to camera, bounces directional
# sunlight upward onto lower sills, bumpers, and wheel wells.
bpy.ops.mesh.primitive_plane_add(size=24.0, location=(0.0, 0.0, 0.0))
desk = bpy.context.active_object
desk.name = "DeskBounce"
desk.visible_camera = False
desk_mat = bpy.data.materials.new("DeskBounceMat")
desk_mat.use_nodes = True
desk_bsdf = desk_mat.node_tree.nodes["Principled BSDF"]
desk_bsdf.inputs["Base Color"].default_value = (0.68, 0.68, 0.68, 1.0)
desk_bsdf.inputs["Roughness"].default_value = 1.0
desk_bsdf.inputs["Specular IOR Level"].default_value = 0.0
desk.data.materials.append(desk_mat)

# World shader with an upper-hemisphere sky toggle for the ambient pass.
world = bpy.data.worlds.new("PrtWorld")
world.use_nodes = True
w_nodes = world.node_tree.nodes
w_links = world.node_tree.links
w_nodes.clear()
w_out = w_nodes.new("ShaderNodeOutputWorld")
w_bg = w_nodes.new("ShaderNodeBackground")
w_bg.name = "SkyBg"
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

view = Vector((0, -math.sin(TILT), math.cos(TILT)))
target = Vector((0, 0, CAR_MIDDLE_HEIGHT))
bpy.ops.object.camera_add(location=target + view * 30)
camera = bpy.context.active_object
camera.data.type = "ORTHO"
camera.data.ortho_scale = PHOTO[0] / PX_PER_M
camera.data.clip_end = 100
camera.rotation_euler = (TILT, 0, 0)
scene.camera = camera

scene.render.engine = "CYCLES"
preferences = bpy.context.preferences.addons["cycles"].preferences
scene.cycles.device = "CPU"
if not USE_CPU:
    for kind in ("OPTIX", "CUDA", "METAL", "HIP", "ONEAPI"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.get_devices()
        if any(device.type == kind for device in preferences.devices):
            for device in preferences.devices:
                device.use = device.type == kind
            scene.cycles.device = "GPU"
            break
print("DEVICE", scene.cycles.device, preferences.compute_device_type, flush=True)

scene.cycles.samples = 32 if PREVIEW else 128
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 4
scene.cycles.transparent_max_bounces = 8
scene.render.film_transparent = True
scene.render.resolution_x = round(PHOTO[0] * DENSITY)
scene.render.resolution_y = round(PHOTO[1] * DENSITY)
scene.render.resolution_percentage = 100
# Unclamped linear float16 OpenEXR readback so highlights never clip before packing.
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "16"
scene.view_settings.view_transform = "Raw"

os.makedirs(OUT, exist_ok=True)
for name, kind, direction, angle in PASSES:
    light_obj = None
    if kind == "sun":
        w_bg.inputs["Strength"].default_value = 0.0
        bpy.ops.object.light_add(type="SUN", location=(0.0, 0.0, 5.0))
        light_obj = bpy.context.active_object
        # Sun shines down local -Z; track +Z toward `direction` (from car to sun).
        light_obj.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
        # Pi W/m^2 gives exact albedo on an unshadowed flat surface facing the sun.
        light_obj.data.energy = math.pi
        light_obj.data.angle = angle
    else:
        w_bg.inputs["Strength"].default_value = 1.0
    scene.render.filepath = os.path.join(OUT, f"{name}.exr")
    bpy.ops.render.render(write_still=True)
    if light_obj is not None:
        bpy.data.objects.remove(light_obj, do_unlink=True)
    print("RENDERED", name, flush=True)


def pack():
    import numpy

    width, height = scene.render.resolution_x, scene.render.resolution_y
    tiles = len(PASSES)
    sheet = numpy.ones((height, width * tiles, 4), dtype=numpy.float32)
    for tile, (name, _kind, _dir, _angle) in enumerate(PASSES):
        image = bpy.data.images.load(os.path.join(OUT, f"{name}.exr"))
        image.colorspace_settings.name = "Non-Color"
        pixels = numpy.array(image.pixels[:], dtype=numpy.float32).reshape(
            height, width, 4
        )[::-1]
        alpha = numpy.clip(pixels[..., 3], 0.0, 1.0)
        # EXR is premultiplied; unpremultiply to get true surface irradiance.
        luma = pixels[..., :3].mean(axis=-1) / numpy.maximum(alpha, 1e-4)
        luma = numpy.where(alpha > 0.01, luma, 0.0)
        opaque = luma[alpha > 0.5]
        p50 = float(numpy.percentile(opaque, 50)) if opaque.size else 0.0
        p99 = float(numpy.percentile(opaque, 99)) if opaque.size else 0.0
        print(f"RANGE {name}: p50={p50:.3f} p99={p99:.3f}", flush=True)
        # Sqrt encoding gives double 8-bit precision in dark self-shadows.
        encoded = numpy.sqrt(numpy.clip(luma / MAX_IRRADIANCE, 0.0, 1.0))
        # Dilate edge irradiance 2px outward into transparent pixels so bilinear
        # filtering at the silhouette never bleeds dark fringes onto the car's rim.
        mask = alpha > 0.02
        for _ in range(2):
            padded = numpy.pad(encoded, 1, mode="edge")
            neighbors = numpy.maximum.reduce([
                padded[:-2, :-2], padded[:-2, 1:-1], padded[:-2, 2:],
                padded[1:-1, :-2], padded[1:-1, 2:],
                padded[2:, :-2], padded[2:, 1:-1], padded[2:, 2:],
            ])
            encoded = numpy.where(mask, encoded, neighbors)
            mask = mask | (neighbors > 0.0)
        for ch in range(3):
            sheet[:, tile * width : (tile + 1) * width, ch] = encoded
        bpy.data.images.remove(image)

    out_img = bpy.data.images.new("PrtSheet", width * tiles, height, alpha=False)
    out_img.colorspace_settings.name = "Non-Color"
    out_img.pixels = sheet[::-1].ravel()
    png = os.path.join(OUT, "delorean-prt.png")
    out_img.filepath_raw = png
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.color_mode = "RGB"
    out_img.save_render(png, scene=scene)
    if SHEET.endswith(".avif"):
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                png,
                "-c:v",
                "libsvtav1",
                "-crf",
                "20",
                "-preset",
                "4",
                "-pix_fmt",
                "yuv420p",
                "-frames:v",
                "1",
                "-f",
                "avif",
                SHEET,
            ],
            check=True,
        )
    else:
        subprocess.run(
            ["cwebp", "-q", "90", "-m", "6", "-noalpha", png, "-o", SHEET],
            check=True,
        )
    print("PACKED", SHEET, width * tiles, height, [p[0] for p in PASSES], flush=True)


pack()
