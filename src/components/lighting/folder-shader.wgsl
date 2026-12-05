// V4 Live-Synchronized 4-Pass Separable-Gaussian Optical Pocket & 3-Channel
// Chromatic `步光` Folder Shader (Desk Lamp + Nocturne Backlit Mode).
//
// Pipeline for transmissive frosted sleeves (`folder.optics.x > 0.5`):
//   Pass 1 (`fsCompositeInner` -> 480×680 `innerRawTex`):
//     Desk bg + translucent back cover + exact crooked Sheet A (-2.5°) & Sheet B (+1.4°)
//     + live DOM-synchronized Cards 2 -> 1 -> 0 via exact inverse 2×3 matrices.
//   Pass 2 (`fsBlurH` -> 240×340 `innerTempTex`):
//     Separable horizontal exact Gaussian blur (`sigma = maxFrostPx`).
//   Pass 3 (`fsBlurV` -> 240×340 `innerBlurTex`):
//     Separable vertical exact Gaussian blur (`sigma = maxFrostPx`).
//   Pass 4 (`fs` -> 240×340 @ DPR canvas, clipped strictly to `FOLDER_SHAPE_PATH`):
//     Variable-airGap raw/blur frost blend + refraction + logo/grid air-gap shadow,
//     multiplicative frosted polymer transmission, Screen-blended 3-channel RGB
//     Cycles `步光` lightmap (`folder-frost-lightmap.webp`) color-rotated per tint &
//     dynamically swept by 16° Cycles PRT + StudioRig softbox, front logo stamping
//     (deboss/foil/glass/hot-foil/print) + Mosaic technical grid, crisp ice-white
//     subpixel hairlines (`x = 1.35 / 10.8 / 20.4` + cut rims), and per-device-pixel
//     integer-hash micro-bead polymer grain.
//
// Preserves the opaque folio fallback branch (`folder.optics.x <= 0.5`) for any
// folder rendered without `optics`.
// Prepended with `RECEIVER_SHADOW_WGSL` and `STUDIO_RIG_WGSL` via `buildLitShaderCode`.

struct Folder {
  // 0..3: xy: size in local px (240, 340), z: intensity (0..1), w: surface id.
  sizeAndMode: vec4f,
  // 4..7: xyz: handheld point lamp in local px, w: SHAPE_MARGIN in local px (64).
  light: vec4f,
  // 8..11: xy: procedural noise seed, z: paper bulge in local px, w: nocturne mix (0..1).
  seedBulgeNocturne: vec4f,
  // 12..15: Where the logo sits on the board, in local px (zero size: no logo).
  logoRect: vec4f,
  // 16..19: x: relief height (raised > 0, deboss < 0), y: gloss, z: shininess, w: foil tint.
  logoFinish: vec4f,
  // 20..23: rgb: reflection accent tint (peak-normalized), w: reflection tint weight.
  tint: vec4f,
  // 24..27: xy: wide sheen (shininess, strength), zw: tight highlight (shininess, strength).
  lobes: vec4f,
  // 28..31: x: relief shading strength, y: flat panel tone, z: rim height, w: rim catch-light.
  shading: vec4f,
  // 32..35: x: back rim glint, y: metal grain sparkle, z: maxSlope, w: receiverZ above z = 0.
  effects: vec4f,
  // 36..39: x: board glow response, y: logo glow, z: logo metal (hot-foil), w: logo lightness (deboss).
  response: vec4f,
  // 40..43: x: isTransmissive (0 opaque, 1 frosted), y: optical density, z: maxFrostPx, w: pipeGlow.
  optics: vec4f,
  // 44..47: rgb: true sRGB polymer tint, w: nocturneGlow multiplier (0..2).
  opticTint: vec4f,
  // 48..51: xy: viewport center in local px, z: hasGridPattern (0/1), w: isArticleStack (0/1).
  viewAndPattern: vec4f,
  // 52..55: rgb: board base true sRGB, w: active card count (0..3).
  boardBase: vec4f,
  // 56..67: 3x3 hue+saturation color matrix mapping canonical 188° lightmap to folder tint.
  lightmapRow0: vec4f,
  lightmapRow1: vec4f,
  lightmapRow2: vec4f,
  // 68..91: Live DOM-synchronized inverse 2x3 matrices for up to 3 cards:
  //   cardInv[2*k]   = (invA, invC, invTx, opacity)
  //   cardInv[2*k+1] = (invB, invD, invTy, valid)
  cardInv: array<vec4f, 6>,
  // 92..103: World-consistent StudioRig (stripA, stripB, softbox).
  rig: StudioRig,
  // 104..151: Up to 4 elevated neighbor proxies casting soft shadows onto this folder.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> folder: Folder;
@group(0) @binding(1) var shape: texture_2d<f32>;
@group(0) @binding(2) var shapeSampler: sampler;
@group(0) @binding(3) var logo: texture_2d<f32>;
@group(0) @binding(4) var seam: texture_2d<f32>;
@group(0) @binding(5) var glows: texture_2d<f32>;
@group(0) @binding(6) var bakedMap: texture_2d<f32>;
@group(0) @binding(7) var structMap: texture_2d<f32>;
@group(0) @binding(8) var frostPrt: texture_2d_array<f32>;
@group(0) @binding(9) var innerCards: texture_2d_array<f32>;
@group(0) @binding(10) var blurSrc: texture_2d<f32>;
@group(0) @binding(11) var frostLightmap: texture_2d<f32>;
@group(0) @binding(12) var innerRawMap: texture_2d<f32>;
@group(0) @binding(13) var innerBlurMap: texture_2d<f32>;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * folder.sizeAndMode.xy;
  return out;
}

const PI = 3.14159265;
const TAU = 6.2831853;
const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
const LEAF_SHADE = 0.92;
const RECESS_OCCLUSION_LOD = 3.0;
const RECESS_SHADOW_REACH = 3.0;
const THICKNESS = 2.0;
const BAKE_FOOTPRINT = 0.5;
const BAKE_E = 0.6;
const SLOPE_ZERO = 127.0 / 255.0;
const SLOPE_SCALE = 127.0 / 255.0;
const KRAFT_LIGHT_RANGE = 0.15;
// Matches src/assets/folders/README.md (`folder-frost-prt.webp`: 16° ring elevation).
const PRT_MAX_IRRADIANCE = 1.35;
const PRT_RING_EL = 0.2792527;
// Exact Sheet A (-2.5°) and Sheet B (+1.4°) rotation trig constants matching FolderBack.
const SHEET_A_COS = 0.99904822;
const SHEET_A_SIN = -0.04361939;
const SHEET_B_COS = 0.99970149;
const SHEET_B_SIN = 0.02443218;

fn folderSize() -> vec2f {
  return folder.sizeAndMode.xy;
}

fn folderIntensity() -> f32 {
  return folder.sizeAndMode.z;
}

fn folderSeed() -> vec2f {
  return folder.seedBulgeNocturne.xy;
}

fn folderBulge() -> f32 {
  return folder.seedBulgeNocturne.z;
}

fn shapeUv(p: vec2f) -> vec2f {
  let margin = folder.light.w;
  return (p + vec2f(margin)) / (folderSize() + vec2f(margin * 2.0));
}

fn outline(p: vec2f) -> vec4f {
  return textureSampleLevel(shape, shapeSampler, shapeUv(p), 0.0);
}

fn logoAt(p: vec2f, lod: f32) -> vec4f {
  let uv = (p - folder.logoRect.xy) / max(folder.logoRect.zw, vec2f(0.0001));
  let inside = step(vec2f(0.0), uv) * step(uv, vec2f(1.0));
  return textureSampleLevel(logo, shapeSampler, uv, lod) * inside.x * inside.y;
}

fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

// Per-device-pixel integer hash for crisp bead-etched polymer grain.
fn intHash(px: vec2u) -> f32 {
  var h = px.x * 374761393u + px.y * 668265263u + 1442695041u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return f32(h & 0x00ffffffu) * (1.0 / 16777215.0);
}

fn valueNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2f(1.0, 0.0)), u.x),
    mix(hash(i + vec2f(0.0, 1.0)), hash(i + vec2f(1.0, 1.0)), u.x),
    u.y,
  );
}

fn resolved(wavelength: f32, footprint: f32) -> f32 {
  return smoothstep(1.0, 2.5, wavelength / footprint);
}

fn hash2(p: vec2f) -> vec2f {
  return vec2f(hash(p), hash(p + vec2f(19.19, 7.73)));
}

fn surfaceIs(id: f32) -> bool {
  return abs(folder.sizeAndMode.w - id) < 0.5;
}

fn cardstock(p: vec2f, footprint: f32) -> f32 {
  let seed = folderSeed();
  var value = 0.0;
  var amplitude = 0.5;
  var wavelength = 1.8;
  var q = p / wavelength + seed;
  for (var i = 0; i < 4; i++) {
    value += amplitude * valueNoise(q) * resolved(wavelength, footprint);
    q = q * 2.03 + vec2f(17.1, 9.2);
    wavelength /= 2.03;
    amplitude *= 0.5;
  }
  let fibre = valueNoise(vec2f(p.x * 0.08, p.y * 1.1) + seed.yx);
  let ridge = pow(1.0 - abs(fibre * 2.0 - 1.0), 10.0) * resolved(0.9, footprint);
  return value * 0.12 + ridge * 0.05;
}

fn silicone(p: vec2f, footprint: f32) -> f32 {
  let seed = folderSeed();
  let skin = (valueNoise(p * 1.1 + seed) - 0.5) * 0.036 * resolved(0.9, footprint);
  let unevenness = (valueNoise(p / 32.0 + seed.yx) - 0.5) * 0.12;
  return skin + unevenness;
}

fn frostedMetal(p: vec2f, footprint: f32) -> f32 {
  return (valueNoise(p * 2.2 + folderSeed()) - 0.5) * 0.022 * resolved(0.45, footprint);
}

fn frostedGlass(p: vec2f, footprint: f32) -> f32 {
  return (valueNoise(p * 2.4 + folderSeed()) - 0.5) * 0.020 * resolved(0.45, footprint);
}

fn frostedPoly(p: vec2f, footprint: f32) -> f32 {
  let seed = folderSeed();
  let grain = (valueNoise(p * 2.0 + seed) - 0.5) * 0.030 * resolved(0.5, footprint);
  let wave = (valueNoise(p / 34.0 + seed.yx) - 0.5) * 0.08;
  return grain + wave;
}

const PEBBLE = 2.6;
fn pebble(p: vec2f) -> f32 {
  let q = p / PEBBLE + folderSeed();
  let cell = floor(q);
  let f = fract(q);
  var nearest = 8.0;
  var second = 8.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let offset = vec2f(f32(x), f32(y));
      let d = length(offset + 0.1 + 0.8 * hash2(cell + offset) - f);
      second = min(second, max(nearest, d));
      nearest = min(nearest, d);
    }
  }
  return smoothstep(0.0, 0.45, second - nearest);
}

fn leather(p: vec2f, footprint: f32) -> f32 {
  let grain = pebble(p) * 0.28 * resolved(PEBBLE, footprint);
  let depth = 0.6 + 0.8 * valueNoise(p / 46.0 + folderSeed().yx);
  return grain * depth;
}

const FIBRE_CELL = 3.0;
fn kraftFibres(p: vec2f) -> vec2f {
  let q = p / FIBRE_CELL + folderSeed();
  let cell = floor(q);
  var ridge = 0.0;
  var shade = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let id = cell + vec2f(f32(x), f32(y));
      let jitter = hash2(id);
      let angle = hash(id + 11.3) * PI;
      let along = vec2f(cos(angle), sin(angle));
      let center = id + jitter;
      let reach = 0.2 + 0.4 * hash(id + 4.1);
      let offset = q - center;
      let t = clamp(dot(offset, along), -reach, reach);
      let d = length(offset - along * t) * FIBRE_CELL;
      let strand = (1.0 - smoothstep(0.1, 0.5, d)) * (0.4 + 0.6 * hash(id + 2.9));
      if (strand > ridge) {
        ridge = strand;
        shade = hash(id + 7.7) * 2.0 - 1.0;
      }
    }
  }
  return vec2f(ridge, shade);
}

fn kraft(p: vec2f, footprint: f32) -> f32 {
  let pulp = cardstock(p * 1.3, footprint) * 1.2;
  let fibres = kraftFibres(p).x * 0.07 * resolved(1.0, footprint);
  return pulp + fibres;
}

fn seamAt(p: vec2f) -> vec4f {
  return textureSampleLevel(seam, shapeSampler, shapeUv(p), 0.0);
}

fn surfaceHeight(p: vec2f, footprint: f32) -> f32 {
  if (surfaceIs(0.0)) {
    return cardstock(p, footprint);
  }
  if (surfaceIs(1.0)) {
    return silicone(p, footprint);
  }
  if (surfaceIs(2.0)) {
    return frostedMetal(p, footprint);
  }
  if (surfaceIs(3.0)) {
    return frostedGlass(p, footprint);
  }
  if (surfaceIs(4.0)) {
    let stitch = seamAt(p);
    return leather(p, footprint) * (1.0 - stitch.g) - stitch.g * 0.5 + stitch.r * 0.75;
  }
  if (surfaceIs(5.0)) {
    return kraft(p, footprint);
  }
  if (surfaceIs(6.0)) {
    return frostedPoly(p, footprint);
  }
  return 0.0;
}

fn markDepth(art: vec4f) -> f32 {
  let lightness = dot(art.rgb, vec3f(0.2126, 0.7152, 0.0722));
  return mix(art.a, lightness, folder.response.w);
}

fn staticHeight(p: vec2f, footprint: f32) -> f32 {
  let art = logoAt(p, 1.0);
  let mark = folder.logoFinish.x * markDepth(art);
  let grain = 1.0 - art.a * folder.response.z * 0.5;
  return surfaceHeight(p, footprint) * grain + mark;
}

// One-time bake of lamp-independent material micro-relief slopes (rg) and
// kraft / leather masks (ba).
@fragment
fn fsBake(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let e = BAKE_E;
  let staticSlope = vec2f(
    staticHeight(p + vec2f(e, 0.0), BAKE_FOOTPRINT) - staticHeight(p - vec2f(e, 0.0), BAKE_FOOTPRINT),
    staticHeight(p + vec2f(0.0, e), BAKE_FOOTPRINT) - staticHeight(p - vec2f(0.0, e), BAKE_FOOTPRINT),
  ) / (2.0 * e);
  let maxSlope = max(folder.effects.z, 0.001);
  let encodedSlope = clamp(
    staticSlope * (SLOPE_SCALE / maxSlope) + SLOPE_ZERO,
    vec2f(0.0),
    vec2f(1.0),
  );

  var channelB = 0.0;
  var channelA = 0.0;
  if (surfaceIs(4.0)) {
    channelB = seamAt(p).r;
  } else if (surfaceIs(5.0)) {
    let seed = folderSeed();
    let kraftFibre = kraftFibres(p);
    let fibreResolved = resolved(1.0, BAKE_FOOTPRINT);
    channelB = kraftFibre.x * max(-kraftFibre.y, 0.0) * fibreResolved;
    let formation = valueNoise(p / 14.0 + seed) * valueNoise(p / 5.0 + seed.yx);
    let lightAdd = kraftFibre.x * max(kraftFibre.y, 0.0) * 0.08 * fibreResolved + formation * 0.06;
    channelA = clamp(lightAdd / KRAFT_LIGHT_RANGE, 0.0, 1.0);
  }
  return vec4f(encodedSlope, channelB, channelA);
}

// ===========================================================================
// PASS 1: COMPOSITE LIVE POCKET INTERIOR (`innerRawTex`, 480×680 sRGB)
// Desk background + translucent back cover + exact crooked Sheet A (-2.5°) &
// Sheet B (+1.4°) + live DOM-synchronized Cards 2 -> 1 -> 0 with soft shadows.
// ===========================================================================
@fragment
fn fsCompositeInner(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let size = folderSize();
  let nocturne = clamp(folder.seedBulgeNocturne.w, 0.0, 1.0);
  let q = p * vec2f(240.0 / max(size.x, 1.0), 340.0 / max(size.y, 1.0));

  // 1. Desk background behind the translucent sleeve (#e4e9ee Light / #090b0f Nocturne).
  var col = mix(vec3f(0.894, 0.914, 0.933), vec3f(0.035, 0.043, 0.059), nocturne);

  // 2. Translucent rear polypropylene cover sheet (`x = 1.5..236.5, rgba(tint, 0.28)`).
  let sdBack = proxySdRoundBox(q - vec2f(119.0, 171.5), vec2f(117.5, 170.0), 3.5);
  let backCov = smoothstep(0.6, -0.6, sdBack);
  col = mix(col, folder.opticTint.rgb, 0.28 * backCov);

  // 3. Archival Sheet A: left 24, top -6, w 204, h 344, rot -2.5° around (126, 166).
  let dqA = q - vec2f(126.0, 166.0);
  let localA = vec2f(
    dqA.x * SHEET_A_COS + dqA.y * SHEET_A_SIN,
    -dqA.x * SHEET_A_SIN + dqA.y * SHEET_A_COS,
  );
  let sdA = proxySdRoundBox(localA, vec2f(102.0, 172.0), 1.5);
  let covA = smoothstep(0.6, -0.6, sdA);
  let shadA = smoothstep(3.5, -0.5, proxySdRoundBox(localA - vec2f(0.0, 1.0), vec2f(102.0, 172.0), 2.0)) * 0.26;
  col *= 1.0 - shadA * (1.0 - covA);
  if (covA > 0.001) {
    let tY = clamp((localA.y + 172.0) / 344.0, 0.0, 1.0);
    let a0 = vec3f(0.933, 0.953, 0.973); // #eef3f8
    let a1 = vec3f(0.863, 0.902, 0.937); // #dce6ef
    let a2 = vec3f(0.796, 0.847, 0.894); // #cbd8e4
    let paperA = mix(
      mix(a0, a1, clamp(tY / 0.38, 0.0, 1.0)),
      a2,
      clamp((tY - 0.38) / 0.62, 0.0, 1.0),
    ) * mix(1.0, 0.80, nocturne);
    col = mix(col, paperA, covA);
  }

  // 4. Archival Sheet B: left 25, top 6, w 212, h 339, rot +1.4° around (131, 175.5).
  let dqB = q - vec2f(131.0, 175.5);
  let localB = vec2f(
    dqB.x * SHEET_B_COS + dqB.y * SHEET_B_SIN,
    -dqB.x * SHEET_B_SIN + dqB.y * SHEET_B_COS,
  );
  let sdB = proxySdRoundBox(localB, vec2f(106.0, 169.5), 1.5);
  let covB = smoothstep(0.6, -0.6, sdB);
  let shadB = smoothstep(3.5, -0.5, proxySdRoundBox(localB - vec2f(0.0, 1.0), vec2f(106.0, 169.5), 2.0)) * 0.28;
  col *= 1.0 - shadB * (1.0 - covB);
  if (covB > 0.001) {
    let tX = clamp((localB.x + 106.0) / 212.0, 0.0, 1.0);
    let b0 = vec3f(0.812, 0.859, 0.906); // #cfdbe7
    let b1 = vec3f(0.933, 0.953, 0.973); // #eef3f8
    let b2 = vec3f(0.843, 0.886, 0.925); // #d7e2ec
    let paperB = mix(
      mix(b0, b1, clamp(tX / 0.48, 0.0, 1.0)),
      b2,
      clamp((tX - 0.48) / 0.52, 0.0, 1.0),
    ) * mix(1.0, 0.80, nocturne);
    col = mix(col, paperB, covB);
  }

  // 5. Live DOM-synchronized Cards 2 -> 1 -> 0 using their exact inverse 2x3 matrices.
  let p3 = vec3f(p, 1.0);
  let pShad3 = vec3f(p - vec2f(1.2, 2.0), 1.0);
  for (var rev = 0u; rev < 3u; rev++) {
    let k = 2u - rev;
    let row0 = folder.cardInv[k * 2u];
    let row1 = folder.cardInv[k * 2u + 1u];
    let opacity = row0.w;
    if (opacity > 0.001 && row1.w > 0.5) {
      let uvCard = vec2f(dot(row0.xyz, p3), dot(row1.xyz, p3));
      let pxPerU = 1.0 / max(length(row0.xy), 1e-4);
      let pxPerV = 1.0 / max(length(row1.xy), 1e-4);
      let pxScale = vec2f(pxPerU, pxPerV);
      let halfPx = pxScale * 0.5;
      let sdCard = proxySdRoundBox((uvCard - vec2f(0.5)) * pxScale, halfPx, 2.4);
      let cardCov = smoothstep(0.6, -0.6, sdCard) * opacity;

      // Soft 3px inter-card drop shadow behind this live card.
      let uvShad = vec2f(dot(row0.xyz, pShad3), dot(row1.xyz, pShad3));
      let sdShad = proxySdRoundBox((uvShad - vec2f(0.5)) * pxScale, halfPx, 2.4);
      let dropShad = smoothstep(3.5, -1.0, sdShad) * 0.32 * opacity;
      col *= 1.0 - dropShad * (1.0 - cardCov);

      if (cardCov > 0.001) {
        let cardRgb = textureSampleLevel(
          innerCards,
          shapeSampler,
          clamp(uvCard, vec2f(0.001), vec2f(0.999)),
          k,
          0.0,
        ).rgb * mix(1.0, 0.84, nocturne);
        col = mix(col, cardRgb, cardCov);
      }
    }
  }

  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}

// ===========================================================================
// PASS 2 & 3: EXACT SEPARABLE GAUSSIAN BLUR (HORIZONTAL & VERTICAL)
// Hardware-bilinear paired taps spanning ±20 local CSS px (±2.5σ at σ = 8px).
// Zero Poisson noise, creamy photographic polypropylene scatter.
// ===========================================================================
fn evalSeparableGaussian(uv: vec2f, stepDir: vec2f, sigma: f32) -> vec3f {
  let uvMin = vec2f(0.002);
  let uvMax = vec2f(0.998);
  let invTwoSigma2 = 0.5 / max(sigma * sigma, 0.25);
  var sum = textureSampleLevel(blurSrc, shapeSampler, uv, 0.0).rgb;
  var wSum = 1.0;
  for (var i = 1; i <= 10; i++) {
    let k1 = f32(i * 2 - 1);
    let k2 = f32(i * 2);
    let w1 = exp(-(k1 * k1) * invTwoSigma2);
    let w2 = exp(-(k2 * k2) * invTwoSigma2);
    let w = w1 + w2;
    let offset = (k1 * w1 + k2 * w2) / max(w, 1e-6);
    let delta = stepDir * offset;
    sum += (
      textureSampleLevel(blurSrc, shapeSampler, clamp(uv + delta, uvMin, uvMax), 0.0).rgb
      + textureSampleLevel(blurSrc, shapeSampler, clamp(uv - delta, uvMin, uvMax), 0.0).rgb
    ) * w;
    wSum += 2.0 * w;
  }
  return sum / wSum;
}

@fragment
fn fsBlurH(in: VertexOut) -> @location(0) vec4f {
  let size = max(folderSize(), vec2f(1.0));
  let uv = in.local / size;
  let sigma = max(folder.optics.z, 1.0);
  return vec4f(evalSeparableGaussian(uv, vec2f(1.0 / size.x, 0.0), sigma), 1.0);
}

@fragment
fn fsBlurV(in: VertexOut) -> @location(0) vec4f {
  let size = max(folderSize(), vec2f(1.0));
  let uv = in.local / size;
  let sigma = max(folder.optics.z, 1.0);
  return vec4f(evalSeparableGaussian(uv, vec2f(0.0, 1.0 / size.y), sigma), 1.0);
}

fn prtRing(index: u32, prt0: vec4f, prt1: vec4f) -> f32 {
  switch index {
    case 0u: { return prt0.x; }
    case 1u: { return prt0.y; }
    case 2u: { return prt0.z; }
    case 3u: { return prt0.w; }
    case 4u: { return prt1.x; }
    default: { return prt1.y; }
  }
}

fn evalFrostPrt(uv: vec2f, l: vec3f) -> vec3f {
  let raw0 = textureSampleLevel(frostPrt, shapeSampler, uv, 0u, 0.0);
  let raw1 = textureSampleLevel(frostPrt, shapeSampler, uv, 1u, 0.0);
  let prt0 = raw0 * raw0 * PRT_MAX_IRRADIANCE;
  let prt1 = raw1 * raw1 * PRT_MAX_IRRADIANCE;

  var phi = atan2(l.y, l.x);
  if (phi < 0.0) {
    phi += TAU;
  }
  let sector = phi * (6.0 / TAU);
  let i0 = u32(floor(sector)) % 6u;
  let i1 = (i0 + 1u) % 6u;
  let ring = mix(prtRing(i0, prt0, prt1), prtRing(i1, prt0, prt1), fract(sector));
  let el = asin(clamp(l.z, 0.0, 1.0));
  let elMix = clamp((el - PRT_RING_EL) / (PI * 0.5 - PRT_RING_EL), 0.0, 1.0);
  return vec3f(mix(ring, prt1.z, elMix), prt1.z, prt1.w);
}

fn hairline(dist: f32, halfW: f32, aa: f32) -> f32 {
  return 1.0 - smoothstep(max(halfW - aa, 0.0), halfW + aa, abs(dist));
}

fn evalMosaicGrid(localP: vec2f, uv: vec2f, aa: f32) -> f32 {
  let fade = (1.0 - smoothstep(0.35, 0.85, uv.y)) * smoothstep(22.0, 26.0, localP.x);
  if (fade <= 0.001) {
    return 0.0;
  }
  let cell = fract(localP / 13.0) * 13.0;
  let dX = min(cell.x, 13.0 - cell.x);
  let dY = min(cell.y, 13.0 - cell.y);
  let line = max(hairline(dX, 0.45, aa), hairline(dY, 0.45, aa));
  return line * fade;
}

// ===========================================================================
// PASS 4: MAIN FROSTED OPTICAL COVER (OR OPAQUE FOLIO FALLBACK)
// ===========================================================================
@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let size = folderSize();
  // Keep derivatives in uniform control flow before any non-uniform branches.
  let footprint = max(fwidth(p.x), fwidth(p.y));
  let e = max(0.6, footprint);

  let intensity = folderIntensity();
  let nocturne = clamp(folder.seedBulgeNocturne.w, 0.0, 1.0);
  let nocturneGlow = max(folder.opticTint.w, 0.0);
  let lamp = folder.light.xyz;
  let stripMid = 0.5 * (folder.rig.stripA.xyz + folder.rig.stripB.xyz);
  let primaryLight = mix(lamp, stripMid, nocturne);
  let v = normalize(vec3f((folder.viewAndPattern.xy - p) * 0.28, 1100.0));

  let outCenter = outline(p);
  let coverCov = clamp(outCenter.r, 0.0, 1.0);
  if (coverCov <= 0.001) {
    return vec4f(0.0);
  }

  let uv = clamp(p / size, vec2f(0.0005), vec2f(0.9995));
  let baked = textureSampleLevel(bakedMap, shapeSampler, uv, 0.0);
  let maxSlope = max(folder.effects.z, 0.001);
  let staticSlope = (baked.rg - vec2f(SLOPE_ZERO)) * (maxSlope / SLOPE_SCALE);
  let structTex = textureSampleLevel(structMap, shapeSampler, uv, 0.0);
  let structNxy = structTex.rg * 2.0 - 1.0;
  let structNz = sqrt(max(1.0 - dot(structNxy, structNxy), 0.0));

  // =========================================================================
  // FAMILY 1: V4 TRANSLUCENT FROSTED POLYPROPYLENE SLEEVES (ALL 6 FOLDERS)
  // =========================================================================
  if (folder.optics.x > 0.5) {
    let localP = p * vec2f(240.0 / max(size.x, 1.0), 340.0 / max(size.y, 1.0));
    let airGap = structTex.b;
    let thickness = structTex.a;
    let bulge = folderBulge();
    let h = 1.6 + airGap * bulge;
    let zrCover = folder.effects.w + h;

    let n = normalize(vec3f(
      structNxy - staticSlope * 0.45,
      max(structNz, 0.16),
    ));

    let rShadow = evalReceiverShadowNocturne(p, zrCover, primaryLight, folder.casters, nocturne);

    let toLamp = lamp - vec3f(p, h);
    let lampDist = length(toLamp);
    let lLamp = toLamp / max(lampDist, 0.0001);
    let lampFalloff = 1.0 / (1.0 + pow(lampDist / max(lamp.z * 1.9, 1.0), 2.0));
    let lStrip = normalize(stripMid - vec3f(p, h));
    let lActive = normalize(mix(lLamp, lStrip, nocturne));
    let lDir = lActive.xy / max(length(lActive.xy), 1e-4);
    let horiz = smoothstep(0.02, 0.25, length(lActive.xy));
    let grazing = smoothstep(0.08, 0.55, 1.0 - max(lActive.z, 0.0));

    // 1. Sample crisp `innerRawMap` + creamy Gaussian `innerBlurMap` by `airGap`
    //    with subtle thickness-scaled refraction along the 3D spine & cut bevel.
    //    Keep a 0.60 Gaussian floor even at the pressed hinge crease so tucked
    //    card borders never slice as sharp 1px unblurred lines through frosted PP.
    let refractUv = clamp((p - structNxy * thickness * 2.2) / size, vec2f(0.001), vec2f(0.999));
    let innerRaw = textureSampleLevel(innerRawMap, shapeSampler, refractUv, 0.0).rgb;
    let innerBlur = textureSampleLevel(innerBlurMap, shapeSampler, refractUv, 0.0).rgb;
    let frostMix = mix(0.60, 1.0, smoothstep(0.04, 0.36, airGap));
    var inner = mix(innerRaw, innerBlur, frostMix);

    // 2. Cast subtle air-gap shadow of the front logo & Mosaic grid onto `inner`
    //    BEFORE polymer transmission so marks feel physically printed on top.
    let mark = logoAt(p, 0.0);
    let hasLogoBevel = abs(folder.logoFinish.x) > 0.001
      && all(p >= folder.logoRect.xy - vec2f(6.0))
      && all(p <= folder.logoRect.xy + folder.logoRect.zw + vec2f(6.0));
    if (folder.logoRect.z > 0.5) {
      let gapPx = 1.3 + airGap * 3.4;
      let shadowOffset = lActive.xy / max(lActive.z, 0.38) * gapPx;
      let logoShadowCov = logoAt(p + shadowOffset, 1.2 + airGap * 1.6).a;
      let innerShadow = logoShadowCov * (0.24 + 0.12 * nocturne) * rShadow.x * (1.0 - mark.a * 0.5);
      inner *= 1.0 - innerShadow;
    }

    let hasGrid = folder.viewAndPattern.z > 0.5;
    let aa = max(footprint * 0.55, 0.42);
    var gridAlpha = 0.0;
    if (hasGrid) {
      gridAlpha = evalMosaicGrid(localP, uv, aa);
      let gridShadowOffset = lActive.xy / max(lActive.z, 0.5) * (0.9 + airGap * 1.8);
      let gridShadow = evalMosaicGrid(localP + gridShadowOffset, uv, aa + 0.45);
      inner *= 1.0 - gridShadow * 0.045 * rShadow.x;
    }

    // 3. Exact `frostfolder` multiplicative frosted polymer transmission
    //    (zero opaque frostVeil paint, zero titleZone bruise!).
    let tintSrgb = folder.opticTint.rgb;
    let density = folder.optics.y;
    let innerLuma = dot(inner, vec3f(0.2126, 0.7152, 0.0722));
    let innerSat = max(0.08, 1.0 - 1.28 * density);
    let innerDesat = mix(vec3f(innerLuma), inner, innerSat);
    let polyMul = mix(tintSrgb, vec3f(1.0), 0.58) * (1.0 - 0.43 * density);
    var rgb = innerDesat * polyMul;

    // Gentle incidence modulation (0.88..1.08 in Light Mode; cohesive studio depth in Nocturne).
    let rigLit = evalNocturneIrradiance(p, zrCover, n, v, folder.rig, 0.32, vec3f(0.04), rShadow.x);
    let ndlLamp = max(dot(n, lLamp), 0.0);
    let lampIncidence = mix(0.88, 1.08, clamp(0.32 + 0.68 * ndlLamp * lampFalloff * rShadow.x, 0.0, 1.0));
    let nocturneIncidence = mix(
      0.60,
      0.86,
      clamp(dot(rigLit.diffuse, vec3f(0.3333)) * 1.55, 0.0, 1.0),
    );
    let incidence = mix(1.0, mix(lampIncidence, nocturneIncidence, nocturne), intensity);
    rgb *= incidence * (1.0 - rShadow.y * 0.45 * intensity);

    // 4. Screen-blend 3-channel chromatic RGB Cycles `步光` lightmap (`folder-frost-lightmap.webp`)
    //    hue/sat-rotated via `lightmapColorMatrix` so ivory spine stays neutral ivory-white
    //    while the 60px subsurface Beer-Lambert halo shifts to this folder's exact hue!
    let rawLm = textureSampleLevel(frostLightmap, shapeSampler, uv, 0.0).rgb;
    let tintedLm = clamp(
      vec3f(
        dot(folder.lightmapRow0.xyz, rawLm),
        dot(folder.lightmapRow1.xyz, rawLm),
        dot(folder.lightmapRow2.xyz, rawLm),
      ),
      vec3f(0.0),
      vec3f(1.0),
    );
    let prt = evalFrostPrt(uv, lActive);
    let prtRatio = clamp(prt.x / max(prt.z * 0.88 + 0.16, 0.25), 0.0, 1.35);
    let lampDirWeight = clamp(prtRatio * (0.42 + 0.58 * lampFalloff), 0.0, 1.0);
    let nocturneDirWeight = clamp(prtRatio * 0.92, 0.0, 1.0);
    let dynWeight = mix(
      1.0,
      mix(0.78, 1.28, mix(lampDirWeight, nocturneDirWeight, nocturne) * (0.42 + 0.58 * rShadow.x)),
      intensity,
    );

    // Subtle live studio specular sheen (Desk Lamp Blinn-Phong + StudioRig 45° softbox).
    let hLamp = normalize(lLamp + v);
    let nhLamp = max(dot(n, hLamp), 0.0);
    let fresnelV = rigPow5(1.0 - max(dot(n, v), 0.0));
    let lampSpec = (pow(nhLamp, 14.0) * 0.065 + pow(nhLamp, 48.0) * 0.025)
      * lampFalloff * rShadow.x * (1.0 - nocturne);
    let sbMask = evalStudioSoftboxDir(n, v, folder.rig.softbox.xyz, 0.30);
    let nocturneSpec = (dot(rigLit.specular, vec3f(0.3333)) * 0.55 + sbMask * 0.065 * (0.45 + 0.55 * rShadow.x))
      * nocturne;
    let specSheen = mix(vec3f(1.0), tintSrgb, 0.16) * (lampSpec + nocturneSpec) * intensity;

    let pipeGain = folder.optics.w * mix(1.0, 0.80 + 0.26 * nocturneGlow, nocturne);
    let lRgb = clamp(tintedLm * dynWeight * pipeGain + specSheen, vec3f(0.0), vec3f(0.98));
    rgb = vec3f(1.0) - (vec3f(1.0) - rgb) * (vec3f(1.0) - lRgb);

    // 5. Subtle silkscreened technical grid on Mosaic (`pattern === "grid"`).
    if (hasGrid && gridAlpha > 0.001) {
      rgb = mix(rgb, vec3f(0.96, 0.98, 0.97), gridAlpha * 0.055 * (1.0 - rShadow.y * 0.35));
    }

    // 6. Front surface logo stamping (deboss / foil / glass / hot-foil / print).
    if (mark.a > 0.001 || hasLogoBevel) {
      var markColor = mark.rgb / max(mark.a, 0.0001);
      if (mark.a <= 0.15 && hasLogoBevel) {
        let markSoft = logoAt(p, 1.5);
        markColor = select(vec3f(1.0), markSoft.rgb / max(markSoft.a, 0.0001), markSoft.a > 0.01);
      }
      let markTint = mix(vec3f(1.0), markColor, folder.logoFinish.w);

      var logoBevel = vec3f(0.0);
      var debossOcclusion = 0.0;
      if (hasLogoBevel) {
        let bevelOffset = clamp(footprint * 0.85, 0.75, 2.2);
        let markGrad = vec2f(
          markDepth(logoAt(p + vec2f(bevelOffset, 0.0), 1.0))
            - markDepth(logoAt(p - vec2f(bevelOffset, 0.0), 1.0)),
          markDepth(logoAt(p + vec2f(0.0, bevelOffset), 1.0))
            - markDepth(logoAt(p - vec2f(0.0, bevelOffset), 1.0)),
        );
        let bevelMag = length(markGrad);
        let bevelBand = smoothstep(0.08, 0.55, bevelMag);
        let bevelDir = markGrad / max(bevelMag, 1e-4);

        if (folder.logoFinish.x > 0.0) {
          let reliefScale = clamp(folder.logoFinish.x / 0.5, 0.0, 1.35);
          let wallFacing = dot(-bevelDir, lDir);
          let glint = pow(max(wallFacing, 0.0), 2.0) * bevelBand * horiz * reliefScale;
          let bevelStrength = max(folder.logoFinish.y, 0.25) * (0.45 + 0.55 * grazing);
          logoBevel = mix(markTint, vec3f(1.0), 0.42) * glint * bevelStrength
            * mix(0.65 * lampFalloff, 0.55, nocturne);
          rgb *= 1.0 - max(-wallFacing, 0.0) * bevelBand * horiz * reliefScale * 0.14 * rShadow.x;
        } else {
          let here = markDepth(mark);
          let around = markDepth(logoAt(p, RECESS_OCCLUSION_LOD));
          let toward = lDir * RECESS_SHADOW_REACH * clamp(length(lActive.xy) / max(lActive.z, 0.25), 0.0, 1.0);
          let wallNear = markDepth(logoAt(p + toward * 0.42, 0.5));
          let wallFar = markDepth(logoAt(p + toward, 1.0));
          let debossDepth = clamp(abs(folder.logoFinish.x) / 0.8, 0.45, 1.2);
          debossOcclusion = clamp(
            (max(here - around, 0.0) * 0.22
              + (max(here - wallNear, 0.0) * 0.24 + max(here - wallFar, 0.0) * 0.18) * rShadow.x)
              * debossDepth,
            0.0,
            0.55,
          );
          let farWallFacing = max(dot(bevelDir, lDir), 0.0);
          let innerWall = pow(farWallFacing, 1.8) * bevelBand * horiz * debossDepth;
          let rimColor = select(
            mix(tintSrgb, vec3f(0.92, 0.96, 1.0), 0.72),
            vec3f(0.98, 0.88, 0.62),
            folder.response.z > 0.5,
          );
          logoBevel = rimColor * innerWall * mix(0.32 * lampFalloff, 0.42, nocturne);
        }
      }

      if (mark.a > 0.001) {
        if (folder.response.w > 0.5) {
          // GitHub deboss: frosted recessed Octocat cavity + dark cat level with sleeve.
          let markLuma = dot(markColor, vec3f(0.2126, 0.7152, 0.0722));
          let discMask = mark.a * smoothstep(0.18, 0.55, markLuma);
          let catMask = mark.a * (1.0 - smoothstep(0.18, 0.55, markLuma));
          let discSrgb = mix(vec3f(0.84, 0.88, 0.91), markColor, 0.65)
            * mix(0.94, 0.78, nocturne)
            * (1.0 - debossOcclusion)
            * (1.0 - rShadow.y * 0.35);
          rgb = mix(rgb, rgb * 0.76, catMask);
          rgb = mix(rgb, discSrgb, discMask * 0.88);
        } else if (folder.response.z > 0.5) {
          // RBC champagne-gold hot-foil lion crest stamped on frosted royal cobalt.
          let goldBase = mix(markColor, vec3f(0.94, 0.81, 0.48), 0.55);
          let goldLit = goldBase
            * mix(0.76 + 0.24 * ndlLamp * lampFalloff, 0.62 + 0.34 * nocturneGlow, nocturne)
            * (1.0 - debossOcclusion * 0.65)
            * (1.0 - rShadow.y * 0.4);
          let goldSpec = vec3f(1.0, 0.94, 0.76)
            * (
              (pow(nhLamp, 24.0) * 0.55 + pow(nhLamp, 140.0) * 0.65) * lampFalloff * (1.0 - nocturne)
              + (dot(rigLit.specular, vec3f(0.3333)) * 2.2 + sbMask * 0.48) * nocturne
            ) * rShadow.x;
          rgb = mix(rgb, clamp(goldLit + goldSpec, vec3f(0.0), vec3f(1.0)), mark.a * 0.94);
        } else if (folder.response.y > 0.5) {
          // Mintlify glossy translucent glass leaf.
          let leafLit = markColor
            * mix(0.86 + 0.14 * lampFalloff * rShadow.x, 0.78 + 0.20 * nocturneGlow, nocturne)
            * (1.0 - rShadow.y * 0.4);
          let leafSpec = mix(markColor, vec3f(1.0), 0.65)
            * (
              pow(nhLamp, 96.0) * 0.55 * (1.0 + fresnelV) * lampFalloff * (1.0 - nocturne)
              + (dot(rigLit.specular, vec3f(0.3333)) * 1.6 + sbMask * 0.28) * nocturne
            ) * rShadow.x;
          rgb = mix(rgb, clamp(leafLit + leafSpec, vec3f(0.0), vec3f(1.0)), mark.a);
        } else if (folder.logoFinish.y > 0.35) {
          // Wealthsimple brushed silver foil W.
          let silverBase = mix(vec3f(0.82, 0.84, 0.87), markColor, 0.72);
          let silverLit = silverBase
            * mix(0.82 + 0.18 * ndlLamp * lampFalloff, 0.72 + 0.24 * nocturneGlow, nocturne)
            * (1.0 - rShadow.y * 0.38);
          let silverSpec = vec3f(0.96, 0.98, 1.0)
            * (
              (pow(nhLamp, 38.0) * 0.48 + pow(nhLamp, 120.0) * 0.35) * lampFalloff * (1.0 - nocturne)
              + (dot(rigLit.specular, vec3f(0.3333)) * 1.9 + sbMask * 0.38) * nocturne
            ) * rShadow.x;
          rgb = mix(rgb, clamp(silverLit + silverSpec, vec3f(0.0), vec3f(1.0)), mark.a * 0.92);
        } else {
          // Mosaic crisp architectural silkscreen print.
          let inkColor = mix(vec3f(0.93, 0.96, 0.95), markColor, 0.7)
            * mix(0.92 + 0.08 * lampFalloff, 0.80 + 0.16 * nocturneGlow, nocturne)
            * (1.0 - rShadow.y * 0.35);
          rgb = mix(rgb, inkColor, mark.a * 0.90);
        }
      }

      rgb = clamp(rgb + logoBevel * rShadow.x * intensity, vec3f(0.0), vec3f(1.0));
    }

    // 7. Crisp sub-pixel anti-aliased ice-white hairline strokes (`82% #f4fbfa`)
    //    along the 3 spine stations (`x = 1.35 / 10.8 / 20.4`) and cut rims.
    let hairColor = mix(tintSrgb, vec3f(0.957, 0.984, 0.980), 0.82);
    let ySpanInner = smoothstep(0.5, 2.0, localP.y) * (1.0 - smoothstep(338.0, 339.5, localP.y));
    let xSpanInner = smoothstep(1.5, 3.5, localP.x) * (1.0 - smoothstep(230.5, 232.5, localP.x));
    let ySpanRight = smoothstep(2.5, 4.8, localP.y) * (1.0 - smoothstep(335.2, 337.5, localP.y));

    let hOuterFold = hairline(localP.x - 1.35, 0.525, aa) * ySpanInner * 0.90
      * (0.82 + 0.28 * max(-lActive.x, 0.0));
    let hWeld1 = hairline(localP.x - 10.8, 0.425, aa) * ySpanInner * 0.74
      * (0.82 + 0.24 * abs(lActive.x));
    let hWeld2 = hairline(localP.x - 20.4, 0.375, aa) * ySpanInner * 0.56
      * (0.82 + 0.24 * max(lActive.x, 0.0));
    let hTop = hairline(localP.y - 0.6, 0.425, aa) * xSpanInner * 0.52
      * (0.76 + 0.36 * max(-lActive.y, 0.0));
    let hRight = hairline(localP.x - 234.3, 0.45, aa) * ySpanRight * 0.72
      * (0.76 + 0.36 * max(lActive.x, 0.0));
    let hBottom = hairline(localP.y - 339.3, 0.475, aa) * xSpanInner * 0.86
      * (0.76 + 0.36 * max(lActive.y, 0.0));

    let rawHair = max(
      max(max(hOuterFold, hWeld1), hWeld2),
      max(max(hTop, hRight), hBottom),
    );
    let hairAlpha = clamp(
      rawHair * mix(1.0, 0.74 + 0.22 * nocturneGlow, nocturne) * (0.65 + 0.35 * rShadow.x),
      0.0,
      0.95,
    );
    rgb = mix(rgb, hairColor, hairAlpha);

    // 8. Crisp per-device-pixel integer-hash micro-bead polymer grain (±0.022 sRGB).
    let pxCoord = vec2u(floor(in.position.xy)) + vec2u(u32(abs(folderSeed().x)), u32(abs(folderSeed().y)));
    let grainDelta = (intHash(pxCoord) - 0.5) * 0.044;
    rgb = clamp(rgb + vec3f(grainDelta), vec3f(0.0), vec3f(1.0));

    return vec4f(rgb * coverCov, coverCov);
  }

  // =========================================================================
  // FAMILY 2: OPAQUE FOLIO FALLBACK (folders without `optics`, e.g. unit tests)
  // =========================================================================
  let isMetal = surfaceIs(2.0);
  let isLeather = surfaceIs(4.0);
  let isKraft = surfaceIs(5.0);
  let spineMask = structTex.b;
  let folioAoRaw = structTex.a;

  let ribMask = smoothstep(0.64, 0.76, spineMask);
  let frenchJointMask = smoothstep(0.35, 0.50, spineMask) * (1.0 - smoothstep(0.62, 0.72, spineMask));
  let structLen = length(structNxy);
  let chamferMask = smoothstep(0.12, 0.45, structLen) * (1.0 - smoothstep(0.15, 0.45, spineMask));

  let bulge = folderBulge();
  let outL = outline(p - vec2f(e, 0.0));
  let outR = outline(p + vec2f(e, 0.0));
  let outT = outline(p - vec2f(0.0, e));
  let outB = outline(p + vec2f(0.0, e));
  let invTwoE = 1.0 / (2.0 * e);
  let bulgeSlope = vec2f(
    smoothstep(0.5, 1.0, outR.b) - smoothstep(0.5, 1.0, outL.b),
    smoothstep(0.5, 1.0, outB.b) - smoothstep(0.5, 1.0, outT.b),
  ) * (bulge * invTwoE);

  let bulgeWeight = select(select(select(0.45, 0.30, isKraft), 0.42, isLeather), 0.04, isMetal);
  let ribNormalWeight = select(select(select(0.45, 0.35, isKraft), 0.82, isLeather), 1.0, isMetal);
  let hingeNormalWeight = select(select(select(0.60, 0.96, isKraft), 0.95, isLeather), 1.0, isMetal);
  let folioNormalWeight = clamp(
    ribNormalWeight * ribMask + hingeNormalWeight * frenchJointMask + chamferMask
      + (1.0 - clamp(ribMask + frenchJointMask + chamferMask, 0.0, 1.0)) * 0.85,
    0.0,
    1.0,
  );

  let h = smoothstep(0.0, 1.0, outCenter.g) * THICKNESS * folder.shading.z
    + smoothstep(0.5, 1.0, outCenter.b) * bulge * bulgeWeight;
  let zrFolio = folder.effects.w + h;

  let n = normalize(vec3f(
    structNxy * folioNormalWeight - (staticSlope + bulgeSlope * bulgeWeight),
    max(structNz, 0.18),
  ));

  let mark = logoAt(p, 0.0);
  let hasLogoBevel = abs(folder.logoFinish.x) > 0.001
    && all(p >= folder.logoRect.xy - vec2f(6.0))
    && all(p <= folder.logoRect.xy + folder.logoRect.zw + vec2f(6.0));
  var markColor = mark.rgb / max(mark.a, 0.0001);
  if (mark.a <= 0.15 && hasLogoBevel) {
    let markSoft = logoAt(p, 1.5);
    markColor = select(vec3f(1.0), markSoft.rgb / max(markSoft.a, 0.0001), markSoft.a > 0.01);
  }
  let markTint = mix(vec3f(1.0), markColor, folder.logoFinish.w);
  let color = mix(vec3f(1.0), folder.tint.rgb, folder.tint.w);
  let leaf = folder.response.z * mark.a;

  let toLamp = lamp - vec3f(p, h);
  let lampDist = length(toLamp);
  let lLamp = toLamp / max(lampDist, 0.0001);
  let flatLight = normalize(lamp - vec3f(p, 0.0));
  let lampFalloff = 1.0 / (1.0 + pow(lampDist / max(lamp.z * 1.9, 1.0), 2.0));
  let rShadow = evalReceiverShadowNocturne(p, zrFolio, primaryLight, folder.casters, nocturne);

  let lRef = normalize(mix(lLamp, normalize(stripMid - vec3f(p, h)), nocturne));
  let lHorizLen = length(lRef.xy);
  let lDir = lRef.xy / max(lHorizLen, 1e-5);
  let horiz = smoothstep(0.02, 0.25, lHorizLen);
  let grazing = smoothstep(0.08, 0.55, 1.0 - max(lRef.z, 0.0));

  let hLamp = normalize(lLamp + v);
  let nhLamp = max(dot(n, hLamp), 0.0);
  let fresnelLamp = rigPow5(1.0 - nhLamp);

  let aoStrength = select(select(select(0.50, 0.86, isKraft), 0.92, isLeather), 0.96, isMetal);
  let folioAo = mix(1.0, folioAoRaw, aoStrength);

  let delta = (max(dot(n, lLamp), 0.0) - flatLight.z) * rShadow.x;
  let lampTone = clamp(folder.shading.y + delta * folder.shading.x * lampFalloff, 0.0, 1.0) * folioAo;

  let matRoughness = select(select(select(0.76, 0.84, isKraft), 0.46, isLeather), 0.28, isMetal);
  let metalF0 = mix(vec3f(0.44, 0.46, 0.50), rigSrgbToLinear(color), 0.30);
  let bodyF0 = select(select(vec3f(0.025), vec3f(0.042), isLeather), metalF0, isMetal);
  let bodyRig = evalNocturneIrradiance(p, zrFolio, n, v, folder.rig, matRoughness, bodyF0, rShadow.x);

  let directLift = clamp(dot(bodyRig.directDiffuse, vec3f(0.3333)) * 1.25, 0.0, 0.26);
  let baseDarken = select(0.52, 0.46, isLeather);
  let nocturneTone = clamp(baseDarken + directLift, 0.40, 0.80) * folioAo;
  let litBoardSrgb = folder.boardBase.rgb * nocturneTone;
  var litBoardLin = rigSrgbToLinear(litBoardSrgb);

  var tone = mix(lampTone, nocturneTone, nocturne);
  tone *= 1.0 - rShadow.y * (1.0 - nocturne * 0.15);
  if (isKraft) {
    tone *= 1.0 - baked.b * 0.06 + (baked.a - 0.35) * 0.05;
    litBoardLin *= 1.0 + (baked.a - 0.35) * 0.14;
  }

  var logoBevelLight = vec3f(0.0);
  var logoBevelHdr = vec3f(0.0);
  if (hasLogoBevel) {
    let bevelOffset = clamp(footprint * 0.85, 0.75, 2.5);
    let markGrad = vec2f(
      markDepth(logoAt(p + vec2f(bevelOffset, 0.0), 1.0))
        - markDepth(logoAt(p - vec2f(bevelOffset, 0.0), 1.0)),
      markDepth(logoAt(p + vec2f(0.0, bevelOffset), 1.0))
        - markDepth(logoAt(p - vec2f(0.0, bevelOffset), 1.0)),
    );
    let bevelMag = length(markGrad);
    let bevelBand = smoothstep(0.08, 0.55, bevelMag);
    let bevelDir = markGrad / max(bevelMag, 1e-4);

    if (folder.logoFinish.x > 0.0) {
      let reliefScale = clamp(folder.logoFinish.x / 0.5, 0.0, 1.4);
      let wallFacing = dot(-bevelDir, lDir);
      let glint = pow(max(wallFacing, 0.0), 2.0) * bevelBand * horiz * reliefScale;
      let bevelStrength = max(folder.logoFinish.y, folder.response.z) * (0.45 + 0.55 * grazing);
      logoBevelLight = mix(markTint, vec3f(1.0), 0.35) * glint * bevelStrength;
      logoBevelHdr = rigSrgbToLinear(mix(markTint, vec3f(1.0), 0.35)) * glint * bevelStrength * 0.95;
      let trailShade = max(-wallFacing, 0.0) * bevelBand * horiz * reliefScale * 0.14 * mix(lampFalloff, 0.85, nocturne) * rShadow.x;
      tone *= 1.0 - trailShade;
    } else {
      let here = markDepth(mark);
      let around = markDepth(logoAt(p, RECESS_OCCLUSION_LOD));
      let toward = lDir * RECESS_SHADOW_REACH * clamp(lHorizLen / max(lRef.z, 0.25), 0.0, 1.0);
      let wallNear = markDepth(logoAt(p + toward * 0.42, 0.5));
      let wallFar = markDepth(logoAt(p + toward, 1.0));
      let debossDepth = clamp(abs(folder.logoFinish.x) / 0.8, 0.45, 1.2);
      let occlusion = clamp(
        (max(here - around, 0.0) * 0.18
          + (max(here - wallNear, 0.0) * 0.22 + max(here - wallFar, 0.0) * 0.16) * mix(lampFalloff, 0.95, nocturne) * rShadow.x)
          * debossDepth,
        0.0,
        0.52,
      );
      tone *= 1.0 - occlusion;

      let farWallFacing = max(dot(bevelDir, lDir), 0.0);
      let innerWall = pow(farWallFacing, 1.8) * bevelBand * horiz * debossDepth;
      let foilness = max(folder.response.z, folder.logoFinish.w);
      let wallColor = mix(color, mix(markTint, vec3f(1.0), 0.35), foilness);
      let wallStrength = mix(0.13, 0.56 * (0.55 + 0.45 * grazing), max(folder.response.z, folder.logoFinish.y));
      logoBevelLight = wallColor * innerWall * wallStrength;
      logoBevelHdr = rigSrgbToLinear(wallColor) * innerWall * wallStrength * 1.15;
    }
  }
  tone *= mix(1.0, LEAF_SHADE, leaf);

  let lobes = folder.lobes;
  let sheen = pow(nhLamp, max(lobes.x, 1.0)) * lobes.y + pow(nhLamp, max(lobes.z, 1.0)) * lobes.w;
  let lLampDir = lLamp.xy / max(length(lLamp.xy), 1e-5);
  let rimFacing = select(0.0, dot(structNxy / max(structLen, 1e-5), lLampDir), structLen > 1e-4);
  let rimLamp = chamferMask * (max(rimFacing, 0.0) * folder.shading.w + max(-rimFacing, 0.0) * folder.effects.x);

  var extraLamp = vec3f(0.0);
  if (folder.effects.y > 0.0) {
    let cell = floor(p / 0.7 + folderSeed());
    let tilt = (hash2(cell) - 0.5) * 0.14;
    let facet = normalize(n + vec3f(tilt, 0.0));
    let glint = pow(max(dot(facet, hLamp), 0.0), 32.0) * (0.45 + 0.55 * hash(cell + 3.7));
    extraLamp += color * glint * folder.effects.y * 0.22 * resolved(1.4, footprint);
  }
  if (isMetal) {
    extraLamp += mix(color, vec3f(0.92, 0.96, 1.0), 0.55) * (ribMask + frenchJointMask * 0.55) * pow(nhLamp, 36.0) * 0.48;
  }

  let markGrazing = (fresnelLamp * 2.0 + grazing * 0.55) * (0.25 + 0.75 * folder.logoFinish.w);
  let markShineLamp = (
    pow(nhLamp, max(folder.logoFinish.z, 1.0)) * (1.0 + fresnelLamp * 1.6 + grazing * 0.35)
    + pow(nhLamp, max(folder.logoFinish.z * 0.2, 8.0)) * markGrazing
  ) * folder.logoFinish.y * mark.a;
  let nearness = max(dot(n, lLamp), 0.0) * lampFalloff * (0.4 + pow(nhLamp, 6.0));
  let pooled = textureSampleLevel(glows, shapeSampler, uv, 0.0).rgb;
  let colored = pooled * folder.response.x + mark.rgb * folder.response.y;

  let leafFresnel = fresnelLamp * 2.2 + grazing * 0.55;
  let leafLampShine = mix(markTint, vec3f(1.0), 0.2)
    * (pow(nhLamp, 14.0) * 0.4 * (1.0 + leafFresnel * 0.75) + pow(nhLamp, 3.0) * 0.05)
    + mix(markTint, vec3f(1.0), 0.6) * pow(nhLamp, 22.0) * leafFresnel * 0.48
    + mix(markTint, vec3f(1.0), 0.7) * pow(nhLamp, 220.0) * 0.7 * (1.0 + leafFresnel * 0.5);

  var lampAddedSrgb = LAMP_COLOR * (
    color * (sheen + rimLamp) * (1.0 - leaf)
    + markTint * markShineLamp
    + logoBevelLight
    + colored * nearness
    + leafLampShine * leaf
  ) * lampFalloff + extraLamp * lampFalloff;
  if (isLeather) {
    lampAddedSrgb += LAMP_COLOR * baked.b * 0.055 * lampFalloff;
  }
  if (isKraft) {
    lampAddedSrgb += LAMP_COLOR * (baked.a * KRAFT_LIGHT_RANGE) * 0.28 * lampFalloff;
  }

  let cutRimHdr = evalDirectionalCutRim(structNxy * chamferMask, p, zrFolio, folder.rig, rShadow.x);
  let hingeRimHdr = evalDirectionalCutRim(structNxy * frenchJointMask, p, zrFolio, folder.rig, rShadow.x);
  var nocturneSpecHdr = vec3f(0.0);

  if (isMetal) {
    let fluteRig = evalNocturneIrradiance(p, zrFolio, n, v, folder.rig, 0.16, vec3f(0.76, 0.80, 0.86), rShadow.x);
    let chamferFlash = cutRimHdr * vec3f(0.92, 0.96, 1.0) * 1.38;
    let hingeFlash = hingeRimHdr * vec3f(0.88, 0.93, 1.0) * 0.85;
    let fluteFlash = fluteRig.specular * ribMask * 1.45;
    let sbSatin = evalStudioSoftboxDir(n, v, folder.rig.softbox.xyz, 0.26);
    nocturneSpecHdr += bodyRig.specular * 0.54 * (1.0 - leaf)
      + fluteFlash
      + hingeFlash
      + chamferFlash
      + vec3f(0.84, 0.89, 0.96) * sbSatin * 0.032 * rShadow.x;
  } else if (isLeather) {
    nocturneSpecHdr += bodyRig.specular * (0.40 + 0.35 * ribMask) * (1.0 - leaf)
      + hingeRimHdr * vec3f(0.58, 0.78, 1.0) * 0.42
      + cutRimHdr * vec3f(0.68, 0.84, 1.0) * 0.34
      + vec3f(0.75, 0.84, 0.96) * baked.b * 0.055 * rShadow.x;
  } else if (isKraft) {
    nocturneSpecHdr += bodyRig.specular * 0.14
      + hingeRimHdr * vec3f(0.78, 0.75, 0.70) * 0.34
      + cutRimHdr * vec3f(0.84, 0.80, 0.74) * 0.48;
  } else {
    nocturneSpecHdr += bodyRig.specular * 0.22 + cutRimHdr * 0.35;
  }

  if (folder.logoFinish.y > 0.001 && mark.a > 0.001) {
    let foilF0 = mix(vec3f(0.55), rigSrgbToLinear(markTint), folder.logoFinish.w);
    let foilRig = evalNocturneIrradiance(p, zrFolio + 0.3, n, v, folder.rig, 0.20, foilF0, rShadow.x);
    nocturneSpecHdr += foilRig.specular * folder.logoFinish.y * mark.a * 1.15;
  }

  if (leaf > 0.001) {
    let goldF0 = rigSrgbToLinear(clamp(markTint, vec3f(0.0), vec3f(1.0)));
    let goldRig = evalNocturneIrradiance(p, zrFolio + 0.2, n, v, folder.rig, 0.19, goldF0, rShadow.x);
    let goldSheen = goldRig.specular * (1.65 + 0.45 * nocturneGlow)
      + goldF0 * goldRig.directDiffuse * (0.55 + 0.25 * nocturneGlow);
    nocturneSpecHdr += goldSheen * leaf;
  }

  nocturneSpecHdr += logoBevelHdr * rShadow.x;

  let targetBoardSrgb = rigToneMapLinearToSrgb(litBoardLin + max(nocturneSpecHdr, vec3f(0.0)));
  let nocturneAddedSrgb = max(targetBoardSrgb - litBoardSrgb, vec3f(0.0));

  let totalAddedSrgb = mix(lampAddedSrgb * rShadow.x, nocturneAddedSrgb, nocturne);
  let darken = clamp((1.0 - tone) * intensity, 0.0, 1.0) * coverCov;
  let lightRgb = clamp(totalAddedSrgb * intensity * coverCov, vec3f(0.0), vec3f(1.0));
  let bright = max(lightRgb.r, max(lightRgb.g, lightRgb.b));
  let alpha = clamp(max(darken, bright), 0.0, 1.0);
  return vec4f(min(lightRgb, vec3f(alpha)), alpha);
}


