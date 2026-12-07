# Baked 3D Folder & Streetmap Optical / PRT / Lightmap Assets (V4)

Built as genuine hard-surface & thin-shell 3D BMesh solids and path-traced in **Blender 5.3 Cycles (`METAL` GPU, `view_transform = 'Raw'`, 32-bit float EXR intermediates)** for the portfolio's physical stationery `FOLDER_SHAPE_PATH` silhouette (`x = 0..235`, `y = 0..340` inside the `240 × 340` CSS px coordinate frame, with tight `r = 2.5px` folded-spine left corners and crisp `r = 4.5px` die-cut right corners) and folded Tiny Toronto street map (`120 × 272` CSS px).

## Asset Manifest

| File | Pixels | Local CSS px | Format | Role |
| --- | --- | --- | --- | --- |
| `folder-frost-maps.webp` | `480 × 680` | `240 × 340` (`2x`) | Lossless RGBA WebP (`-lossless -exact -z 9`) | V4 `3.4 / 11.2 / 19.2 / 21.6` multi-channel ultrasonic spine & hinge + `0.45 mm` taut polypropylene normals, optical air-gap, edge/spine thickness |
| `folder-frost-prt.webp` | `1920 × 340` | `8 × (240 × 340)` (`1x`) | Grayscale WebP (`-q 88 -m 6 -noalpha`) | 8-basis Cycles `16°` grazing directional PRT + `45°` diagonal softbox + wide-reach studio edge-piped transfer for dynamic Desk Lamp / Nocturne directional shifts |
| `folder-frost-lightmap.webp` | `480 × 680` | `240 × 340` (`2x`) | RGB WebP (`-q 94 -m 6 -sharp_yuv -noalpha`) | Full-color 3-channel RGB studio `步光` lightmap at canonical polypropylene hue (`BASE_HUE = 188°`, `BASE_SAT = 0.45`), preserving spatial Beer-Lambert chromatic shift, spine bands, diagonal `45°` softbox sheen, and `90°` corner TIR micro-prisms |
| `folder-folio-maps.webp` | `480 × 680` | `240 × 340` (`2x`) | Lossless RGBA WebP (`-lossless -exact -z 9`) | Rigid architectural folio (`0.8 mm` proud bound spine hub + 3 micro-ribs + deep French-joint hinge channel + dead-flat board + `0.9px` `45°` chamfer), rib mask, Cycles AO |
| `streetmap-crease-maps.webp` | `240 × 544` | `120 × 272` (`2x`) | Lossless RGBA WebP (`-lossless -exact -z 9`) | Relaxed resting folded paper panels (`|nx| ≈ 0.018`) + crisp `1.2px` localized paper-fold curl ridges (`±0.27`), desk lift height, Cycles valley AO (`~0.38`) & ridge thinning |

> **WebGPU Upload Note:** Load all three packed RGBA data maps (`folder-frost-maps.webp`, `folder-folio-maps.webp`, `streetmap-crease-maps.webp`) with `premultiplyAlpha: "none"` and `colorSpaceConversion: "none"` so the `A` data channel (`thickness`, `AO`, `fold translucency`) never premultiplies or alters `RGB`. All three RGBA maps are lossless `-exact` WebP so edge-dilated `RGB` pixels remain preserved where `A == 0` (`x > 235`) and zero YUV420 chroma bleed occurs. `folder-frost-lightmap.webp` is display-encoded sRGB RGB (`-sharp_yuv -noalpha`) dilated past `x = 235` for fringe-free bilinear filtering.

---

## Coordinate & Normal Conventions

Matches `src/components/lighting/folder-shader.wgsl`, `src/components/lighting/map-shader.wgsl`, and `src/lib/folder-shape.ts`:

- **Local desk space:** `+x` right (`0..240` full UV frame; front cover occupies `0..235`), `+y` down (`0..340`), `+z` up out of the desk toward the viewer.
- **Texture UV:** `(0, 0)` top-left, `(1, 1)` bottom-right.
- **Normal encoding (`R`, `G`):**
  - `R = nx * 0.5 + 0.5` (right-facing bevel / wall ⇒ `nx > 0` ⇒ `R > 0.5`)
  - `G = ny * 0.5 + 0.5` (bottom-facing bevel / wall ⇒ `ny > 0` ⇒ `G > 0.5`)
- **WGSL reconstruction:**
  ```wgsl
  let nxy = tex.rg * 2.0 - 1.0;
  let nz = sqrt(max(1.0 - dot(nxy, nxy), 0.0));
  let n = normalize(vec3f(nxy, nz));
  ```

---

## Channel Specifications

### 1. `folder-frost-maps.webp` (`480 × 680`, lossless `-exact` RGBA)
Watertight 3D `0.45 mm` taut polypropylene presentation folder matching exact `FOLDER_SHAPE_PATH` (`x = 0..235`, `y = 0..340`, `r_left = 2.5px`, `r_right = 4.5px`). `R`, `G`, and `B` are dilated `4px` outward past `x = 235` / `y = 0..340` before writing `A` (`0.0` outside the front cover).
- **`R`, `G`**: Cycles `Raw` desk-space normals (`nx * 0.5 + 0.5`, `ny * 0.5 + 0.5`, `64` samples, zero denoising):
  - **V4 Multi-Channel Ultrasonic Spine & Hinge Architecture (`3.4 / 11.2 / 19.2 / 21.6` local CSS px)**:
    - `x = 0.0..3.4`: Outer left spine fold (`nx < 0` rolled outer edge + shoulder inflection at `x = 3.4`).
    - `x = 3.4..11.2`: Primary welded spine band (`7.8px` wide double-ply heat-welded spine with `0.24 mm` convex rib crown).
    - `x = 11.2..19.2`: Recessed spine pleat channel (`8.0px` hollow dropping across a crisp `+nx` ultrasonic weld step at `x = 11.2`).
    - `x = 19.2..21.6`: Second ultrasonic weld ridge (`2.4px` proud convex ridge peaking at `x = 20.4`, crisp `-nx` / `+nx` flanks).
    - `x = 21.6..24.4`: Hinge crease drop-off (pressed score crease centered at `x = 22.8`) transitioning cleanly into the main cover window.
  - **Main Cover Window (`x = 24.4..235, y = 0..340`)**:
    - Crisp `0.9px` die-cut outer bevel along top (`y = 0`), bottom (`y = 340`), and right edge (`x = 235`, `r = 4.5px` corners).
    - Ultra-taut architectural face (`|n.xy| <= 0.017`, strictly `< 0.025` everywhere inside).
- **`B`**: Normalized `airGap` in `[0, 1]` (`0.02` clamped tight in outer fold & primary welded spine `x = 0..11.2`, `0.06` in recessed pleat channel `x = 11.2..19.2`, `0.03` at second weld ridge `x = 19.2..21.6`, `0.04` at `x = 22.8` hinge crease, rising smoothly with gentle dome curvature to `0.95` across tucked A4 sheets `x = 60..210, y = 30..310`, and tapering to `~0.27–0.30` near the open right edge `x = 235`).
- **`A`**: Normalized optical plastic `thickness` in `[0, 1]` (`0.0` outside `FOLDER_SHAPE_PATH`, `1.00` at outer left fold `x = 0..3.4`, `0.88` primary welded band `3.4..11.2`, `0.94` first ultrasonic weld step `11.2`, `0.64` recessed pleat hollow `11.2..19.2`, `0.92` second ultrasonic weld ridge peak `20.4`, `0.76` hinge crease `22.8`, `0.34` main cover window, rising sharply to `0.95` inside the `1.4px` outer cut rim).

### 2. `folder-frost-prt.webp` (`1920 × 340`, `1 × 8` strip of `240 × 340` grayscale tiles)
Path-traced in Cycles (`Raw`, `128` samples on Metal GPU) using the watertight `0.45 mm` V4 (`3.4 / 11.2 / 19.2 / 21.6`) frosted polypropylene mesh over an inner A4 matte stack, back sheet, and camera-invisible desk bounce plane at `z = 0`. Single-channel luminance is duplicated across `RGB` and dilated `4px` outward.
- **Tiles `0..5`**: 6 grazing directional sun lights at **`16°` elevation** (`0.2792527 rad`), **`10°` sun angle**, spaced every `60°` in desk azimuth (`0°, 60°, 120°, 180°, 240°, 300°`, where `0° = +x` right and `90° = +y` down).
- **Tile `6`**: Large `45°` rectangular studio area softbox positioned upper-left/front, casting a broad, buttery diagonal reflection and transmission band across the cover and spine.
- **Tile `7`**: Photographic Studio Edge-Piped Lightmap — combines low-key Cycles multi-bounce AO with genuine Cycles wide-reach (`35–60px` exponential Burley subsurface + grazing studio edge strips) and short-core (`4px`) rim & spine-channel light-piping plus subtle `45°` softbox breath:
  - Deep velvety core at center `(135, 170)`: `encoded ≈ 0.295`.
  - Multi-band vertical spine tonal structure aligned to `3.4 / 11.2 / 19.2 / 21.6` (`x = 6`: `0.923`, `x = 15`: `0.646`, `x = 20`: `0.856`).
  - Bottom-right cut-edge grazing pool (`encoded ≈ 0.87–0.90` at rim, decaying smoothly over `40–60px` into the dark center).
- **Encoding & WGSL decode:**
  - `PRT_MAX_IRRADIANCE = 1.35`
  - `PRT_RING_EL = radians(16) = 0.2792527` (`16°`)
  - `PRT_SUN_ANGLE = radians(10) = 0.1745329` (`10°`)
  - Stored value: `sqrt(clamp(irradiance / 1.35, 0.0, 1.0))`
  - Decode in WGSL: `let irr = val * val * 1.35;`

### 3. `folder-frost-lightmap.webp` (`480 × 680`, RGB WebP `-q 94 -m 6 -sharp_yuv -noalpha`)
Full-color 3-channel RGB studio `步光` lightmap at canonical cyan-teal polypropylene reference hue (**`BASE_HUE = 188°`**, **`BASE_SAT = 0.45`**, display-encoded sRGB), fusing `2x` (`480 × 680`, `96` samples on Metal GPU) Blender 5.3 Cycles 3D RGB renders (chromatic Burley SSS with `Subsurface Radius = (0.36, 0.86, 1.00)` + cyan-teal `Volume Absorption`, warm-ivory Fresnel/Mie rim & spine piping, and `45°` diagonal studio softbox) with calibrated physical Beer-Lambert chromatic edge transport and authentic `90°` corner Total-Internal-Reflection (TIR) dark micro-prisms. Dilated `5` local CSS px (`10` texels) past `x = 235` so bilinear filtering near `FOLDER_SHAPE_PATH` has zero black fringe.
- **Spatial Chromatic Shift (`步光`) & Verified Photometric Landmarks (in `240 × 340` local CSS px):**
  - **Outer Left Spine Fold (`x = 0..3.4`)**: Warm achromatic ivory-white Fresnel/Mie scatter — `px(1, 170) ≈ [241, 241, 232]` (`sat ≈ 3.7%`).
  - **Primary Welded Spine Band (`x = 3.4..11.2`)**: Neutral silver-ivory crowned band — `px(7, 170) ≈ [194, 193, 184]`.
  - **Recessed Spine Pleat Channel (`x = 11.2..19.2`)**: Cool celadon-grey hollow — `px(15, 170) ≈ [82, 96, 98]`.
  - **Second Ultrasonic Weld Ridge (`x = 19.2..21.6`)**: Crisp silver-celadon peak — `px(20.4, 170) ≈ [129, 141, 141]`, dropping to `[58, 76, 79]` at the `x = 25` hinge crease.
  - **Wide `60px` Beer-Lambert Chromatic Roll-Off (`R` decays faster than `G/B`)**:
    - Mid-left `px(42, 170) ≈ [19, 39, 46]` → deep center core `px(130, 185) ≈ [6, 16, 22]`.
    - Right cut rim `px(233, 170) ≈ [148, 173, 173]` → `px(212, 170) ≈ [52, 84, 94]` → center core.
    - Top rim `px(120, 2) ≈ [123, 160, 168]` with luminous top-left spine shoulder `px(16, 10) ≈ [179, 219, 221]`.
    - Strong bottom grazing cyan-teal bounce `px(120, 338) ≈ [125, 168, 183]` → `px(120, 330) ≈ [24, 108, 125]` → `px(120, 318) ≈ [1, 62, 80]`.
  - **`90°` Corner TIR Dark Micro-Prisms**: Top-right corner pocket at `px(227, 8) ≈ [69, 93, 98]` (`~0.56×` dip relative to neighboring top/right rims `[129, 165, 171]` / `[137, 163, 168]`) plus subtle bottom-right `r = 4.5px` miter facet.
  - **Diagonal `45°` Studio Softbox Sheen**: Broad studio reflection sweeping smoothly from `(32, 28)` across `(95, 135)` and fading into the center core toward `(165, 245)`.

### 4. `folder-folio-maps.webp` (`480 × 680`, lossless `-exact` RGBA)
Watertight 3D precision rigid architectural luxury folio cover matching exact V3 `FOLDER_SHAPE_PATH` (`x = 0..235`, `y = 0..340`, `r_left = 2.5px`, `r_right = 4.5px`; used for Wealthsimple CNC machined aluminum, RBC Smythson bound calfskin leather, and Mosaic heavyweight archival pressboard). All 4 channels are dilated `4px` outward from clean interior pixels.
- **`R`, `G`**: Cycles `Raw` desk-space normals (`Geometry.Normal` + `0.14px` `ShaderNodeBevel`, `64` samples, zero denoising):
  - **`x = 0..14`**: Raised bound spine hub / machined hinge block (`0.8 mm` proud of the board face) carrying **3 crisp micro-ribs at `x = 4.5, 8.5, 12.5`**.
  - **`x = 14..17.5`**: **Deep French-joint / hinge channel groove** with razor-crisp `±nx` walls (`R ≈ 0.945` left wall, `R ≈ 0.104` right wall).
  - **`x = 17.5..235`**: **100% dead-flat rigid cover board** (`nx = 0, ny = 0`, exact `R = 128/255, G = 128/255`), terminating in a razor-sharp `0.9px` exact **`45°` chamfer** along `x = 235`, `y = 0`, `y = 340`, and `x = 0` (`R ≈ 0.144 / 0.858`).
- **`B`**: Crisp spine feature mask (`1.00` center rib `x = 8.5`, `0.75` side ribs `x = 4.5, 12.5`, `0.55` French-joint channel walls `x = 14..17.5`, `0.00` on flat board and outer chamfer).
- **`A`**: Genuine Cycles ray-traced `Ambient Occlusion` (`64` samples; drops to **`~0.52–0.53`** inside the `x = 14..17.5` French-joint hinge channel, exact `1.000` across the flat board face).

### 5. `streetmap-crease-maps.webp` (`240 × 544`, lossless `-exact` RGBA)
No longer read by the app: the street map's cover is lit as one flat panel (see `docs/streetmap.md`). Kept with `tools/render-map-prt.py` for reference.

Real 3D folded paper street map (`120 × 272` CSS px at `2x`) lying nearly flat on a desk so both sides of the central vertical fold remain naturally lit under grazing horizon light without splitting into a harsh 50/50 black cliff:
- **Open paper panels** relax gently toward the desk away from creases: `nx = -0.018` at left panel center (`x = 30`) and `nx = +0.018` at right panel center (`x = 90`), with gentle horizontal accordion slopes (`ny ≈ +0.015, -0.016, +0.015`).
- **Localized paper-fold memory curls** within `~2.2` local px of `x = 60.0`, `y = 90.7`, and `y = 181.3` curl into crisp `1.2px` folded paper ridges (`nx ≈ ±0.266` at `x = 58.5..61.5`, `ny ≈ ±0.276` at `y = 90.7`), with localized origami diamond buckles at `(60.0, 90.7)` and `(60.0, 181.3)`.
- Tight `0.8px` folded paper spines on left (`x = 0`) & bottom (`y = 272`) and razor-sharp `0.6px` trimmed paper edges on top (`y = 0`) & right (`x = 120`).
- **`R`, `G`**: Cycles `Raw` 3D relaxed-panel + curled-ridge normals (`nx * 0.5 + 0.5`, `ny * 0.5 + 0.5`, `64` samples, zero denoising).
- **`B`**: Normalized 3D height `z` above desk in `[0, 1]`.
- **`A`**: Anchored at **`0.500`** on open panels:
  - `< 0.50`: Cycles ray-traced AO darkening down to **`~0.380`** inside the `y = 90.7` valley crease and folded spines.
  - `> 0.50` (`0.50..0.68`): ultra-tight (`~1.0` local-px wide, `2` texels above `0.55`) subtle paper-fibre thinning strictly on the mountain crease apexes (`x = 60.0` and `y = 181.3`).

---

## Regenerating

Requires Blender 5.3+ (Cycles Metal GPU enabled automatically on Apple Silicon) and `cwebp`:

```bash
~/Applications/Blender.app/Contents/MacOS/blender --background --factory-startup --python tools/render-folder-prt.py -- \
  --tmp-dir .bake-tmp --out-dir src/assets/folders

~/Applications/Blender.app/Contents/MacOS/blender --background --factory-startup --python tools/render-map-prt.py -- \
  --tmp-dir .bake-tmp --out-dir src/assets/folders

rm -rf .bake-tmp
```

Pass `--preview` for fast low-sample iterations or `--cpu` to force CPU rendering.
