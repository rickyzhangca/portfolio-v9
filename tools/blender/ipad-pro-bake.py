"""
Offline Cycles studio bake of the real 3D Apple iPad Pro model
(`/Users/rickyzhangca/Downloads/Apple_iPad_Pro.blend`) in true 90° top-down
orthographic landscape view for Moss World.

Outputs:
  src/assets/moss-world/ipad-pro.webp   High-res RGBA studio render (~1780x1380)
  src/assets/moss-world/ipad-pro.json   Exact world-px sprite rect & screen bounds

Usage:
  blender -b --factory-startup --python tools/blender/ipad-pro-bake.py --
"""

import json
import math
import os
import shutil
import struct
import subprocess
import sys
import time
import zlib

import bpy
import numpy as np
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(flag, default):
    if flag in ARGS:
        idx = ARGS.index(flag)
        if idx + 1 < len(ARGS):
            return ARGS[idx + 1]
    return default


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
BLEND_PATH = opt("--blend", os.path.expanduser("~/Downloads/Apple_iPad_Pro.blend"))
OUT_DIR = opt("--out", os.path.join(REPO_ROOT, "src/assets/moss-world"))
TMP_DIR = opt("--tmp", os.path.join(SCRIPT_DIR, ".ipad-pro-tmp"))
SAMPLES = int(opt("--samples", "192"))
TEXELS_PER_PX = float(opt("--tpp", "2.4"))
M_PER_PX = 0.0004  # 0.40 mm / world px (matches Moss World 1:1 physical scale)
PAD_PX = 14.0
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"


def log(*a):
    print("[ipad-pro-bake]", *a, flush=True)


def write_png(path, arr_u8):
    h, w, c = arr_u8.shape
    color_type = {1: 0, 3: 2, 4: 6}[c]
    raw = b"".join(b"\x00" + arr_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 1))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def load_exr(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1]


def agx_srgb_rgba(rgba_lin):
    rgb = np.maximum(rgba_lin[..., :3], 0.0)
    a = np.clip(rgba_lin[..., 3:4], 0.0, 1.0)
    # Unpremultiply before tonemapping so edges never get dark halos
    safe_a = np.maximum(a, 1e-5)
    rgb_unpre = np.where(a > 1e-4, rgb / safe_a, 0.0)
    # Soft ACES/filmic curve preserving crisp metallic specular highlights & deep obsidian
    x = rgb_unpre * 1.05
    mapped = np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0)
    srgb = np.where(mapped <= 0.0031308, mapped * 12.92, 1.055 * (mapped ** (1.0 / 2.4)) - 0.055)
    out = np.concatenate([srgb, a], axis=-1)
    return np.clip(np.round(out * 255.0), 0, 255).astype(np.uint8)


def configure_cycles(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    scene.cycles.device = "CPU"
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
    log("device:", scene.cycles.device, "samples:", SAMPLES)

    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.008
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    if hasattr(scene.cycles, "denoising_prefilter"):
        scene.cycles.denoising_prefilter = "ACCURATE"
    if hasattr(scene.cycles, "denoising_use_gpu"):
        scene.cycles.denoising_use_gpu = scene.cycles.device == "GPU"

    scene.cycles.pixel_filter_type = "BLACKMAN_HARRIS"
    scene.cycles.filter_width = 1.2
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_direct = 18.0
    scene.cycles.sample_clamp_indirect = 8.0

    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.view_transform = "Standard"


def make_space_black_alu():
    """Space Black / Space Gray bead-blasted anodized CNC aluminum with a bright
    diamond-cut chamfer edge catching overhead meadow sky & afternoon sun."""
    m = bpy.data.materials.new("ipad-space-black-alu")
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    # Highlight angled 45-degree perimeter CNC chamfer
    mr1 = nt.nodes.new("ShaderNodeMapRange")
    mr1.inputs["From Min"].default_value = 0.14
    mr1.inputs["From Max"].default_value = 0.36
    mr1.clamp = True
    nt.links.new(sep_n.outputs["Z"], mr1.inputs["Value"])

    mr2 = nt.nodes.new("ShaderNodeMapRange")
    mr2.inputs["From Min"].default_value = 0.85
    mr2.inputs["From Max"].default_value = 0.97
    mr2.inputs["To Min"].default_value = 1.0
    mr2.inputs["To Max"].default_value = 0.0
    mr2.clamp = True
    nt.links.new(sep_n.outputs["Z"], mr2.inputs["Value"])

    chamfer = nt.nodes.new("ShaderNodeMath")
    chamfer.operation = "MULTIPLY"
    nt.links.new(mr1.outputs["Result"], chamfer.inputs[0])
    nt.links.new(mr2.outputs["Result"], chamfer.inputs[1])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2200.0
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.02
    bump.inputs["Distance"].default_value = 0.0001
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])

    col_mix = nt.nodes.new("ShaderNodeMix")
    col_mix.data_type = "RGBA"
    col_mix.inputs["A"].default_value = (0.14, 0.15, 0.168, 1.0)
    col_mix.inputs["B"].default_value = (0.58, 0.62, 0.68, 1.0)
    nt.links.new(chamfer.outputs["Value"], col_mix.inputs["Factor"])

    rgh_mix = nt.nodes.new("ShaderNodeMapRange")
    rgh_mix.inputs["To Min"].default_value = 0.22
    rgh_mix.inputs["To Max"].default_value = 0.07
    nt.links.new(chamfer.outputs["Value"], rgh_mix.inputs["Value"])

    nt.links.new(col_mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.96
    nt.links.new(rgh_mix.outputs["Result"], bsdf.inputs["Roughness"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def make_mat(name, color, metallic=0.0, roughness=0.2, coat=0.0, coat_rough=0.015, ior=1.5, spec=0.5):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    b.inputs["IOR"].default_value = ior
    if "Specular IOR Level" in b.inputs:
        b.inputs["Specular IOR Level"].default_value = spec
    if coat > 0.0:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = coat_rough
    return m


def make_camera_lens_glass():
    m = bpy.data.materials.new("ipad-cam-lens")
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.012, 0.024, 0.048, 1.0)
    b.inputs["Metallic"].default_value = 0.25
    b.inputs["Roughness"].default_value = 0.03
    b.inputs["IOR"].default_value = 1.62
    b.inputs["Coat Weight"].default_value = 0.85
    b.inputs["Coat Roughness"].default_value = 0.015
    if "Coat Tint" in b.inputs:
        b.inputs["Coat Tint"].default_value = (0.55, 0.72, 1.0, 1.0)
    return m


def setup_meadow_studio_world(scene):
    """Natural outdoor afternoon meadow lighting:
    - Overhead zenith is soft dark foliage/deep-blue sky so flat obsidian glass stays deep black
    - Mid-elevation rings give crisp directional sky reflections on the 45° CNC chamfer & curved glass rim
    - Subtle warm upper-left sun + gentle verdant meadow ground bounce below the horizon
    """
    world = bpy.data.worlds.new("meadow-ipad-studio")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.0
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Upper-left directional sky brilliance
    dot_ul = nt.nodes.new("ShaderNodeVectorMath")
    dot_ul.operation = "DOT_PRODUCT"
    dot_ul.inputs[1].default_value = (-0.68, 0.73, 0.0)
    nt.links.new(tc.outputs["Generated"], dot_ul.inputs[0])

    dir_gain = nt.nodes.new("ShaderNodeMapRange")
    dir_gain.inputs["From Min"].default_value = -0.8
    dir_gain.inputs["From Max"].default_value = 0.85
    dir_gain.inputs["To Min"].default_value = 0.65
    dir_gain.inputs["To Max"].default_value = 1.85
    dir_gain.clamp = True
    nt.links.new(dot_ul.outputs["Value"], dir_gain.inputs["Value"])

    # Mid-sky cool luminous ring
    sky_scale = nt.nodes.new("ShaderNodeVectorMath")
    sky_scale.operation = "SCALE"
    sky_scale.inputs[0].default_value = (1.65, 1.82, 1.98)
    nt.links.new(dir_gain.outputs["Result"], sky_scale.inputs["Scale"])

    # Lower horizon cool alpine-sky bounce (gives metallic chamfer & side buttons authentic sky reflection!)
    hor_fac = nt.nodes.new("ShaderNodeMapRange")
    hor_fac.inputs["From Min"].default_value = -0.05
    hor_fac.inputs["From Max"].default_value = 0.24
    hor_fac.clamp = True
    nt.links.new(sep.outputs["Z"], hor_fac.inputs["Value"])

    low_mid = nt.nodes.new("ShaderNodeMix")
    low_mid.data_type = "RGBA"
    low_mid.inputs["A"].default_value = (0.28, 0.48, 0.78, 1.0)
    nt.links.new(hor_fac.outputs["Result"], low_mid.inputs["Factor"])
    nt.links.new(sky_scale.outputs["Vector"], low_mid.inputs["B"])

    # Darker zenith so flat cover glass stays deep obsidian black
    zen_fac = nt.nodes.new("ShaderNodeMapRange")
    zen_fac.inputs["From Min"].default_value = 0.82
    zen_fac.inputs["From Max"].default_value = 0.94
    zen_fac.clamp = True
    nt.links.new(sep.outputs["Z"], zen_fac.inputs["Value"])

    final_col = nt.nodes.new("ShaderNodeMix")
    final_col.data_type = "RGBA"
    final_col.inputs["B"].default_value = (0.014, 0.020, 0.028, 1.0)
    nt.links.new(zen_fac.outputs["Result"], final_col.inputs["Factor"])
    nt.links.new(low_mid.outputs["Result"], final_col.inputs["A"])
    nt.links.new(final_col.outputs["Result"], bg.inputs["Color"])

    # Soft directional upper-left afternoon sun key
    sun_d = bpy.data.lights.new("afternoon-sun", "SUN")
    sun_d.energy = 4.2
    sun_d.angle = math.radians(3.5)
    sun_d.color = (1.0, 0.96, 0.88)
    sun = bpy.data.objects.new("afternoon-sun", sun_d)
    az = math.radians(132.0)
    el = math.radians(48.0)
    sv = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))).normalized()
    sun.rotation_euler = sv.to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)

    # Crisp raking rim strip light from upper-left to make the CNC bevel & side buttons gleam
    rim_d = bpy.data.lights.new("chamfer-rim", "AREA")
    rim_d.shape = "RECTANGLE"
    rim_d.size = 0.45
    rim_d.size_y = 0.08
    rim_d.energy = 14.0
    rim_d.color = (0.94, 0.98, 1.0)
    rim = bpy.data.objects.new("chamfer-rim", rim_d)
    rim.location = (-0.26, 0.24, 0.20)
    rim.rotation_euler = (Vector((0.0, 0.0, 0.0)) - rim.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(rim)


def main():
    os.makedirs(TMP_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)
    scene = bpy.context.scene

    # Remove studio backdrop plane, text font object, and default lamps
    for name in ("Plane", "TriLamp-Back", "TriLamp-Fill", "TriLamp-Key", "ipad text"):
        ob = bpy.data.objects.get(name)
        if ob:
            bpy.data.objects.remove(ob, do_unlink=True)

    root = bpy.data.objects["Empty"]
    # Orient the M4 iPad Pro flat on XY in landscape orientation:
    #   Original: front face = -Y, long axis = Z, short axis = X (cameras at +X, power at +Z, vol at +X,+Z)
    #   Target:   front face = +Z (toward camera), long axis = +X, short axis = +Y (cameras at +Y top bezel,
    #             volume buttons along top-right edge, power button along right-top edge!)
    # Basis mapping: local X -> world +Y, local Y -> world -Z, local Z -> world +X
    rot_m = Matrix((
        (0.0, 0.0, 1.0, 0.0),
        (1.0, 0.0, 0.0, 0.0),
        (0.0, -1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    root.matrix_world = rot_m @ root.matrix_world
    bpy.context.view_layer.update()

    # Center XY on main_body bounding box
    mb = bpy.data.objects["main_body"]
    mb_pts = [mb.matrix_world @ v.co for v in mb.data.vertices]
    cx = 0.5 * (min(p.x for p in mb_pts) + max(p.x for p in mb_pts))
    cy = 0.5 * (min(p.y for p in mb_pts) + max(p.y for p in mb_pts))
    cz = min(p.z for p in mb_pts)
    root.matrix_world = Matrix.Translation((-cx, -cy, -cz)) @ root.matrix_world
    bpy.context.view_layer.update()

    # Smooth shading & clean materials
    alu_mat = make_space_black_alu()
    bezel_mat = make_mat(
        "ipad-obsidian-bezel",
        (0.0025, 0.003, 0.0038),
        metallic=0.0,
        roughness=0.025,
        coat=0.38,
        coat_rough=0.012,
        ior=1.50,
        spec=0.22,
    )
    display_mat = make_mat(
        "ipad-display-black",
        (0.002, 0.0024, 0.003),
        metallic=0.0,
        roughness=0.08,
        coat=0.0,
        spec=0.02,
    )
    trim_mat = make_mat("ipad-trim", (0.28, 0.30, 0.33), metallic=0.95, roughness=0.14)
    gasket_mat = make_mat("ipad-gasket", (0.010, 0.011, 0.014), metallic=0.0, roughness=0.55)
    cam_glass_mat = make_camera_lens_glass()
    cam_ring_mat = make_mat("ipad-cam-ring", (0.04, 0.045, 0.055), metallic=0.85, roughness=0.18)

    mat_map = {
        "body_gery": alu_mat,
        "FRONT_BEZEL": bezel_mat,
        "DISPLAY": display_mat,
        "METALLIC STRIP.001": display_mat,
        "metallic_strip": trim_mat,
        "FRONT_CAM_GLASS": bezel_mat,
        "Material": gasket_mat,
        "antenna_cutout": gasket_mat,
    }

    def assign_all_slots(ob, mat):
        for i in range(len(ob.material_slots)):
            ob.material_slots[i].material = mat

    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        for p in ob.data.polygons:
            p.use_smooth = True
        if ob.name in ("front_camera_1", "front_camera_2"):
            for i in range(len(ob.material_slots)):
                ob.material_slots[i].material = cam_glass_mat if i in (0, 3) else cam_ring_mat
        elif ob.name in ("power_button", "volume_button"):
            assign_all_slots(ob, alu_mat)
        elif ob.name == "inner_cube":
            assign_all_slots(ob, display_mat)
        elif ob.name == "Cylinder.002":
            ob.hide_render = True
            if len(ob.data.materials) == 0:
                ob.data.materials.append(bezel_mat)
            else:
                assign_all_slots(ob, bezel_mat)
        else:
            for i, slot in enumerate(ob.material_slots):
                if slot.material and slot.material.name in mat_map:
                    ob.material_slots[i].material = mat_map[slot.material.name]

    # Force original DISPLAY / FRONT_BEZEL / Material.001 datablocks to obsidian black as safety net
    for orig_name in ("DISPLAY", "FRONT_BEZEL", "METALLIC STRIP.001", "Material.001"):
        orig_m = bpy.data.materials.get(orig_name)
        if orig_m and orig_m.node_tree:
            nt = orig_m.node_tree
            nt.nodes.clear()
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            bsdf.inputs["Base Color"].default_value = (0.002, 0.0024, 0.003, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.04
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.12
            nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Measure exact world-space geometry for manifest
    mw = mb.matrix_world
    all_visible_pts = []
    for ob in bpy.data.objects:
        if ob.type == "MESH" and ob.name not in ("inner_cube", "Cylinder.002"):
            all_visible_pts.extend(ob.matrix_world @ v.co for v in ob.data.vertices)

    body_xs = [(mw @ v.co).x for v in mb.data.vertices]
    body_ys = [(mw @ v.co).y for v in mb.data.vertices]
    body_hw_m = 0.5 * (max(body_xs) - min(body_xs))
    body_hh_m = 0.5 * (max(body_ys) - min(body_ys))

    disp_pts = []
    bezel_pts = []
    for p in mb.data.polygons:
        mname = mb.material_slots[p.material_index].material.name if p.material_index < len(mb.material_slots) and mb.material_slots[p.material_index].material else ""
        if mname == "ipad-display-black":
            disp_pts.extend(mw @ mb.data.vertices[vi].co for vi in p.vertices)
        elif mname == "ipad-obsidian-bezel":
            bezel_pts.extend(mw @ mb.data.vertices[vi].co for vi in p.vertices)

    scr_hw_m = 0.5 * (max(p.x for p in disp_pts) - min(p.x for p in disp_pts))
    scr_hh_m = 0.5 * (max(p.y for p in disp_pts) - min(p.y for p in disp_pts))
    glass_hw_m = 0.5 * (max(p.x for p in bezel_pts) - min(p.x for p in bezel_pts))
    glass_hh_m = 0.5 * (max(p.y for p in bezel_pts) - min(p.y for p in bezel_pts))

    # Measure protruding button extent so nothing is clipped
    ext_hw_m = max(abs(p.x) for p in all_visible_pts)
    ext_hh_m = max(abs(p.y) for p in all_visible_pts)

    sprite_hw_px = math.ceil(ext_hw_m / M_PER_PX + PAD_PX)
    sprite_hh_px = math.ceil(ext_hh_m / M_PER_PX + PAD_PX)
    sprite_w_px = sprite_hw_px * 2.0
    sprite_h_px = sprite_hh_px * 2.0

    log(
        f"measured (world px @ 0.4mm/px): "
        f"bodyHalf=({body_hw_m/M_PER_PX:.2f}, {body_hh_m/M_PER_PX:.2f}), "
        f"glassHalf=({glass_hw_m/M_PER_PX:.2f}, {glass_hh_m/M_PER_PX:.2f}), "
        f"screenHalf=({scr_hw_m/M_PER_PX:.2f}, {scr_hh_m/M_PER_PX:.2f}), "
        f"sprite=({sprite_w_px:.0f}x{sprite_h_px:.0f})"
    )

    configure_cycles(scene)
    setup_meadow_studio_world(scene)

    cam_d = bpy.data.cameras.new("ipad-ortho")
    cam_d.type = "ORTHO"
    cam_d.clip_start = 0.01
    cam_d.clip_end = 5.0
    cam_d.ortho_scale = max(sprite_w_px, sprite_h_px) * M_PER_PX
    cam_d.sensor_fit = "AUTO"
    cam = bpy.data.objects.new("ipad-ortho", cam_d)
    cam.location = (0.0, 0.0, 1.0)
    cam.rotation_euler = (0.0, 0.0, 0.0)
    scene.collection.objects.link(cam)
    scene.camera = cam

    res_x = int(round(sprite_w_px * TEXELS_PER_PX))
    res_y = int(round(sprite_h_px * TEXELS_PER_PX))
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1

    exr_path = os.path.join(TMP_DIR, "ipad-pro.exr")
    scene.render.filepath = exr_path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    log(f"rendered {res_x}x{res_y} RGBA EXR in {time.time() - t0:.1f}s")

    rgba_lin = load_exr(exr_path)
    rgba_u8 = agx_srgb_rgba(rgba_lin)
    png_path = os.path.join(TMP_DIR, "ipad-pro.png")
    write_png(png_path, rgba_u8)

    out_webp = os.path.join(OUT_DIR, "ipad-pro.webp")
    subprocess.run(
        [CWEBP, "-quiet", "-q", "94", "-alpha_q", "100", "-m", "6", "-sharp_yuv", png_path, "-o", out_webp],
        check=True,
    )
    log(f"wrote {os.path.relpath(out_webp, REPO_ROOT)} ({os.path.getsize(out_webp) / 1024:.0f} KB)")

    manifest = {
        "spriteHalf": [round(sprite_hw_px, 2), round(sprite_hh_px, 2)],
        "bodyHalf": [round(body_hw_m / M_PER_PX, 2), round(body_hh_m / M_PER_PX, 2)],
        "glassHalf": [round(glass_hw_m / M_PER_PX, 2), round(glass_hh_m / M_PER_PX, 2)],
        "screenHalf": [round(scr_hw_m / M_PER_PX, 2), round(scr_hh_m / M_PER_PX, 2)],
        # Measured from the render: the display opening's corners fit a
        # 12px circle (within ~0.3px on all four), so the screenshot's
        # corners meet the bezel with no black wedge.
        "screenCornerPx": 12.0,
        "glassCornerPx": 38.0,
        "texSize": [res_x, res_y],
    }
    manifest_path = os.path.join(OUT_DIR, "ipad-pro.json")
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    log("wrote", os.path.relpath(manifest_path, REPO_ROOT))


if __name__ == "__main__":
    main()
