// V4 Live-Synchronized 4-Pass Separable-Gaussian Optical Pocket & 3-Channel
// Chromatic `步光` Folder Shader (Desk Lamp + Nocturne Backlit Mode).
//
// Pipeline for transmissive frosted sleeves (`folder.optics.x > 0.5`):
//   Pass 1 (`fsCompositeInner` -> 480×680 `innerRawTex`):
//     Desk bg + translucent back cover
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
  // 92..95: x: cover opening angle (rad, free edge lifted toward the viewer),
  //   yzw: reserved.
  hinge: vec4f,
  // 96..107: World-consistent StudioRig (stripA, stripB, softbox).
  rig: StudioRig,
  // 108..155: Up to 4 elevated neighbor proxies casting soft shadows onto this folder.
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
@group(0) @binding(13) var innerBlurMap: texture_2d<f32>;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

// Matches FOLDER_CANVAS_MARGIN in src/lib/folder-shape.ts: the visible
// canvas overhangs the cover so its edge is drawn here, smoothed, rather than
// cut by the canvas's own edge (unsmoothed once the cover turns in 3D).
const CANVAS_MARGIN: f32 = 2.0;

/** The visible cover canvas, overhanging the cover by `CANVAS_MARGIN`. */
@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * (folder.sizeAndMode.xy + vec2f(CANVAS_MARGIN * 2.0)) - vec2f(CANVAS_MARGIN);
  return out;
}

/** Offscreen passes (bake, inner composite, blur): exactly the cover. */
@vertex
fn vsPass(@builtin(vertex_index) index: u32) -> VertexOut {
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
// A heat deboss in a 0.45 mm sheet is shallow: its occlusion and the shadow
// of its wall reach well under a CSS px. Wider, blurrier values drew a soft
// grey halo around every debossed mark.
const RECESS_OCCLUSION_LOD = 1.0;
const RECESS_SHADOW_REACH = 1.1;
const THICKNESS = 2.0;
const BAKE_FOOTPRINT = 0.5;
const BAKE_E = 0.6;
const SLOPE_ZERO = 127.0 / 255.0;
const SLOPE_SCALE = 127.0 / 255.0;
const KRAFT_LIGHT_RANGE = 0.15;
// Matches src/assets/folders/README.md (`folder-frost-prt.webp`: 16° ring elevation).
const PRT_MAX_IRRADIANCE = 1.35;
const PRT_RING_EL = 0.2792527;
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
// Desk background + translucent back cover + live DOM-synchronized
// Cards 2 -> 1 -> 0 with soft shadows: only what the folder really holds.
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

  // 3. Live DOM-synchronized Cards 2 -> 1 -> 0 using their exact inverse 2x3 matrices.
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
        ).rgb;
        var litCard = cardRgb * mix(1.0, 0.84, nocturne);
        if (folder.viewAndPattern.w > 0.5) {
          // The article bitmap is day paper (#f5f7fa) printed in #11181c.
          // Reuse its ink coverage for light type on the same dark paper as the DOM.
          let ink = clamp((245.0 - 255.0 * cardRgb.r) / (245.0 - 17.0), 0.0, 1.0);
          let nightCard = mix(vec3f(22, 22, 22), vec3f(234, 238, 245), ink) / 255.0;
          litCard = mix(cardRgb, nightCard, smoothstep(0.2, 0.8, nocturne));
        }
        col = mix(col, litCard, cardCov);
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
  // 20 taps reach ±20 px at σ = 8; wider frost stretches the stride so the
  // kernel still spans ±2.5σ (the extra spacing is far below what σ resolves).
  let stride = max(1.0, sigma / 8.0);
  var sum = textureSampleLevel(blurSrc, shapeSampler, uv, 0.0).rgb;
  var wSum = 1.0;
  for (var i = 1; i <= 10; i++) {
    let k1 = f32(i * 2 - 1) * stride;
    let k2 = f32(i * 2) * stride;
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

/** Frost blur where the sleeve lies on the papers (welded spine, rim). */
const FROST_CONTACT_SIGMA = 2.0;
/** Half-width of the air-gap average that sets the blur, in local px. */
const FROST_GAP_REACH = 36.0;

/**
 * A diffuser blurs in proportion to its distance from what is behind it, so
 * the blur radius follows the pocket's air gap pixel by pixel: from a couple
 * of px where the sleeve presses the papers to `maxFrostPx` under the dome.
 * The baked gap climbs over ~20px beside the spine, so it is averaged over
 * ±36px first; a single blur level crossfaded with the sharp papers there
 * read as a sharp image ghosting into a blurred one.
 */
fn frostSigmaAt(uv: vec2f, size: vec2f) -> f32 {
  var gap = 0.0;
  for (var i = -2; i <= 2; i++) {
    for (var j = -2; j <= 2; j++) {
      let o = vec2f(f32(i), f32(j)) * (FROST_GAP_REACH * 0.5) / size;
      gap += textureSampleLevel(structMap, shapeSampler, clamp(uv + o, vec2f(0.0), vec2f(1.0)), 0.0).b;
    }
  }
  gap /= 25.0;
  return mix(FROST_CONTACT_SIGMA, max(folder.optics.z, FROST_CONTACT_SIGMA), smoothstep(0.0, 0.85, gap));
}

@fragment
fn fsBlurH(in: VertexOut) -> @location(0) vec4f {
  let size = max(folderSize(), vec2f(1.0));
  let uv = in.local / size;
  let sigma = frostSigmaAt(uv, size);
  return vec4f(evalSeparableGaussian(uv, vec2f(1.0 / size.x, 0.0), sigma), 1.0);
}

@fragment
fn fsBlurV(in: VertexOut) -> @location(0) vec4f {
  let size = max(folderSize(), vec2f(1.0));
  let uv = in.local / size;
  let sigma = frostSigmaAt(uv, size);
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
// ---------------------------------------------------------------------------
// LIVING HINGE: a polypropylene cover does not turn like a rigid door. It
// bends across the welded spine (`x = HINGE_X0..HINGE_X1`, cover px), so the
// local tilt sweeps 0 -> θ there and stays θ beyond. Height is the exact
// integral of sin(tilt) under the smoothstep ramp: ∫ (3t² - 2t³) = t³ - t⁴/2.
// ---------------------------------------------------------------------------
const HINGE_X0 = 2.0;
const HINGE_X1 = 24.0;
/** Extra frost spread per px of distance between sheet and contents. */
const FROST_SPREAD_PER_PX = 0.2;
/**
 * Linear reflectance of a pocket's contents that shows the sleeve at
 * exactly its dye colour: the pale desk inside an empty pocket and the
 * white papers sit around it, so open and closed folders read the same.
 */
const FROST_PAPER = 0.62;
/**
 * The face's brightness over black contents, relative to its dye colour.
 * A frosted sheet scatters light from all around into what lies under it,
 * so a dark card only shades the sleeve: it never shows through as black.
 */
const FROST_FLOOR = 0.82;
/** The same floor at night, when only the grazing strip lights the face. */
const FROST_FLOOR_NIGHT = 0.3;
/** How far the contents may lift the face above its dye colour. */
const FROST_LIFT_MAX = 1.15;
/**
 * The face's own brightness under the lamp, which the incidence term then
 * shades: it carries the light the rim halo used to add around the edges.
 */
const FROST_FACE_GAIN = 1.16;
/** Share of the contents the frost lets straight through, on top of the dye. */
const FROST_SHOW = 0.12;
/**
 * The same share at night: the dim face otherwise sits near its floor and
 * hides the pocket, so the papers pass through whole (0.26 still hid them).
 */
const FROST_SHOW_NIGHT = 0.6;
/** How much of the contents' own hue tints the sleeve, and its cap. */
const FROST_CONTENT_HUE = 1.0;
const FROST_HUE_MAX = 2.2;
/** The dye against the tint: a touch more chroma around its luma, in linear light. */
const FROST_DYE_CHROMA = 1.25;
/** Share of the dye's chroma the piped rim light keeps. */
const LIGHTMAP_CHROMA = 0.45;
/**
 * Rim light piped under the lit desk lamp, relative to the bake: at full
 * strength its halo lifted the labels' backdrop by ~0.04 L.
 */
const DAY_PIPE_GAIN = 0.6;
/**
 * Its base at night. The halo lights the rims, not the face: stronger, it
 * framed an empty pocket as a dark core inside a bright ring.
 */
const NIGHT_PIPE_GAIN = 0.36;

/** The sleeve's colour over white paper under the lamp, in linear light. */
fn dyeColor(tintSrgb: vec3f) -> vec3f {
  let tintLin = toLinear(tintSrgb);
  let luma = dot(tintLin, vec3f(0.2126, 0.7152, 0.0722));
  // A light tint is already loud under the lamp: with the full chroma and
  // face gain, jade glared. It keeps roughly its own swatch instead.
  let light = smoothstep(0.12, 0.36, luma);
  let chroma = mix(FROST_DYE_CHROMA, 0.97, light);
  let gain = mix(FROST_FACE_GAIN, 0.9, light);
  return clamp((vec3f(luma) + (tintLin - vec3f(luma)) * chroma) * gain, vec3f(0.0), vec3f(1.0));
}

fn toLinear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

fn toSrgb(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.2));
}

fn maxComponent(c: vec3f) -> f32 {
  return max(c.r, max(c.g, c.b));
}

fn hingeTilt(x: f32, theta: f32) -> f32 {
  return theta * smoothstep(HINGE_X0, HINGE_X1, x);
}

fn hingeLift(x: f32, theta: f32) -> f32 {
  let w = HINGE_X1 - HINGE_X0;
  let t = clamp((x - HINGE_X0) / w, 0.0, 1.0);
  let ramp = w * (t * t * t - 0.5 * t * t * t * t);
  return sin(theta) * (ramp + max(x - HINGE_X1, 0.0));
}

/** Turns a surface normal by the hinge's local tilt (free edge toward +z). */
fn hingeNormal(n: vec3f, phi: f32) -> vec3f {
  let c = cos(phi);
  let s = sin(phi);
  return normalize(vec3f(n.x * c - n.z * s, n.y, n.x * s + n.z * c));
}

/** 8 golden-angle taps of the frosted pocket, for distance-grown blur. */
fn frostSpread(uv: vec2f, radiusPx: f32, size: vec2f) -> vec3f {
  var acc = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) {
    let fi = f32(i) + 0.5;
    let r = sqrt(fi / 8.0) * radiusPx;
    let a = fi * 2.39996323;
    let o = vec2f(cos(a), sin(a)) * r / size;
    acc += textureSampleLevel(innerBlurMap, shapeSampler, clamp(uv + o, vec2f(0.001), vec2f(0.999)), 0.0).rgb;
  }
  return acc / 8.0;
}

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
    // Opening: the sheet's own height above its rest and its local tilt.
    let theta = max(folder.hinge.x, 0.0);
    let openK = clamp(theta / 0.2, 0.0, 1.0);
    let phi = hingeTilt(localP.x, theta);
    let zLift = hingeLift(localP.x, theta) * size.x / 240.0;
    let h = 1.6 + airGap * bulge + zLift;
    let zrCover = folder.effects.w + h;

    let n = hingeNormal(normalize(vec3f(
      structNxy - staticSlope * 0.45,
      max(structNz, 0.16),
    )), phi);
    if (rigIsNormalsPass(folder.rig)) {
      return vec4f(rigNormalColor(n) * coverCov, coverCov);
    }
    if (rigIsClayPass(folder.rig)) {
      return vec4f(rigClayColor(folder.rig, n, vec3f(p, 0.0), lamp) * coverCov, coverCov);
    }

    let rShadow = evalReceiverShadowNocturne(p, zrCover, primaryLight, folder.casters, nocturne);
    // Albedo: the sleeve's dye with its printed mark. Occlusion: the
    // neighbours' shadow (the sleeve has no baked AO). Height: the sheet
    // over its air gap, rising as it opens.
    if (rigIsDebugPass(folder.rig)) {
      let mark = logoAt(p, 0.0);
      let markRgb = mark.rgb / max(mark.a, 0.0001);
      let albedo = mix(folder.opticTint.rgb, markRgb, mark.a * folder.logoFinish.w);
      let debug = rigDebugColor(folder.rig, albedo, 1.0 - rShadow.y, zrCover);
      return vec4f(debug * coverCov, coverCov);
    }

    let toLamp = lamp - vec3f(p, h);
    let lampDist = length(toLamp);
    let lLamp = toLamp / max(lampDist, 0.0001);
    let lampFalloff = 1.0 / (1.0 + pow(lampDist / max(lamp.z * 1.9, 1.0), 2.0));
    let lStrip = normalize(stripMid - vec3f(p, h));
    let lActive = normalize(mix(lLamp, lStrip, nocturne));
    let lDir = lActive.xy / max(length(lActive.xy), 1e-4);
    let horiz = smoothstep(0.02, 0.25, length(lActive.xy));
    let grazing = smoothstep(0.08, 0.55, 1.0 - max(lActive.z, 0.0));

    // 1. The pocket as the frost diffuses it (blur grows with the air gap,
    //    see `frostSigmaAt`), with slight thickness-scaled refraction along
    //    the spine and cut bevel.
    let refractUv = clamp((p - structNxy * thickness * 2.2) / size, vec2f(0.001), vec2f(0.999));
    var inner = textureSampleLevel(innerBlurMap, shapeSampler, refractUv, 0.0).rgb;
    // A diffuser blurs in proportion to distance: lifted toward the free edge,
    // the sleeve sits further from the papers, so they melt further into it.
    if (zLift > 0.25) {
      let spread = frostSpread(refractUv, zLift * FROST_SPREAD_PER_PX * 3.0, size);
      inner = mix(inner, spread, smoothstep(0.5, 9.0, zLift));
      let innerAvg = dot(inner, vec3f(0.3333));
      inner = mix(inner, vec3f(innerAvg), 0.18 * smoothstep(4.0, 40.0, zLift));
    }

    // 2. Cast subtle air-gap shadow of the front logo & Mosaic grid onto `inner`
    //    BEFORE polymer transmission so marks feel physically printed on top.
    let mark = logoAt(p, 0.0);
    let hasLogoBevel = abs(folder.logoFinish.x) > 0.001
      && all(p >= folder.logoRect.xy - vec2f(6.0))
      && all(p <= folder.logoRect.xy + folder.logoRect.zw + vec2f(6.0));
    if (folder.logoRect.z > 0.5) {
      // The mark is printed on the outside of the sleeve; its shadow falls on
      // the papers below and is seen back through the same frost, so it is
      // as soft as they are (mip 3..5 of a 3x texture: ~3..10px), faint, and
      // drifts as the sheet rises off them. A crisp offset shadow made the
      // print read as a thick object standing on the sleeve.
      let gapPx = 1.0 + airGap * 3.0 + zLift;
      let shadowOffset = lActive.xy / max(lActive.z, 0.38) * gapPx;
      let logoShadowCov = logoAt(p + shadowOffset, 3.0 + airGap * 2.0).a;
      let innerShadow = logoShadowCov * (0.13 + 0.08 * nocturne) * rShadow.x * (1.0 - mark.a);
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

    // 3. The sleeve is a dyed, frosted sheet lying on the papers. Over
    //    paper it is its dye colour; the frost then gathers light from all
    //    around into what lies under it, so the contents only shade or lift
    //    that colour (`FROST_FLOOR`..`FROST_LIFT_MAX`) and tint it with their
    //    own hue, softly, instead of showing through at their own depth.
    //    History: multiplying the contents by ~0.6 read black and dirty; a
    //    Kubelka-Munk sheet either let dark cards through as black blotches
    //    (thin) or hid the cards behind a dark slab (thick).
    let tintSrgb = folder.opticTint.rgb;
    let density = folder.optics.y;
    let innerLuma = dot(inner, vec3f(0.2126, 0.7152, 0.0722));
    let innerSat = max(0.6, 1.0 - 0.5 * density);
    let innerDesat = mix(vec3f(innerLuma), inner, innerSat);
    // Light enters the opened gap from the free edge and falls off toward the
    // pinched hinge, which closes into an occluded wedge.
    let gapT = clamp((localP.x - HINGE_X0) / (235.0 - HINGE_X0), 0.0, 1.0);
    let leakSide = 0.65 + 0.35 * max(lDir.x, 0.0);
    let gapLight = 1.0 + openK * (0.34 * pow(gapT, 1.6) * leakSide - 0.16 * pow(1.0 - gapT, 3.0));
    let rho = toLinear(innerDesat) * gapLight;
    let rhoLuma = dot(rho, vec3f(0.2126, 0.7152, 0.0722));
    let floorK = mix(FROST_FLOOR, FROST_FLOOR_NIGHT, nocturne);
    let shade = clamp(floorK + (1.0 - floorK) * rhoLuma / FROST_PAPER, 0.0, FROST_LIFT_MAX);
    // The contents' hue, at the sleeve's brightness: a dark magenta card is a
    // plum patch on a slate sleeve, not a dark hole.
    let contentHue = clamp(rho / max(rhoLuma, 0.004), vec3f(0.0), vec3f(FROST_HUE_MAX));
    // Near black the hue is noise, and amplified it read as dark blotches.
    let hueAmount = FROST_CONTENT_HUE * smoothstep(0.02, 0.16, rhoLuma);
    let dyeLin = dyeColor(tintSrgb);
    // What the frost lets straight through, filtered by the dye's hue: on a
    // dark sleeve this is most of what shows of the papers.
    // A darker dye passes less: a black sleeve stays smoked, not grey.
    let passK = mix(FROST_SHOW, FROST_SHOW_NIGHT, nocturne) * mix(0.45, 1.0, sqrt(maxComponent(dyeLin)));
    let seen = rho * mix(vec3f(1.0), dyeLin / max(maxComponent(dyeLin), 0.02), 0.6) * passK;
    let layered = dyeLin * shade * mix(vec3f(1.0), contentHue, hueAmount) + seen;
    var rgb = toSrgb(layered);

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
    let rotatedLm = clamp(
      vec3f(
        dot(folder.lightmapRow0.xyz, rawLm),
        dot(folder.lightmapRow1.xyz, rawLm),
        dot(folder.lightmapRow2.xyz, rawLm),
      ),
      vec3f(0.0),
      vec3f(1.0),
    );
    // Light piped along the rims keeps some of the lamp's whiteness: at the
    // dye's full chroma, screen-blended, the edges glowed neon while the body
    // stayed grey.
    let tintedLm = mix(vec3f(dot(rotatedLm, vec3f(0.2126, 0.7152, 0.0722))), rotatedLm, LIGHTMAP_CHROMA);
    let prt = evalFrostPrt(uv, lActive);
    let prtRatio = clamp(prt.x / max(prt.z * 0.88 + 0.16, 0.25), 0.0, 1.35);
    let lampDirWeight = clamp(prtRatio * (0.42 + 0.58 * lampFalloff), 0.0, 1.0);
    let nocturneDirWeight = clamp(prtRatio * 0.92, 0.0, 1.0);
    // The baked rim halo is for the sheet lying flat. Lifted, its free edge
    // turns toward the lamp and the full directional boost filled the halo
    // into a solid bright strip down that edge, so it mostly fades out.
    let dynWeight = mix(
      1.0,
      mix(0.78, 1.28, mix(lampDirWeight, nocturneDirWeight, nocturne) * (0.42 + 0.58 * rShadow.x)),
      intensity * (1.0 - 0.75 * openK),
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
    // The bending hinge sweeps its normal through every angle between flat and
    // θ, so some line along it always mirrors the lamp: a travelling sheen.
    let foldBand = smoothstep(HINGE_X0, HINGE_X0 + 4.0, localP.x)
      * (1.0 - smoothstep(HINGE_X1 - 4.0, HINGE_X1 + 2.0, localP.x));
    let foldSpec = (pow(nhLamp, 36.0) * 0.30 + pow(nhLamp, 120.0) * 0.22)
      * foldBand * openK * lampFalloff * rShadow.x * (1.0 - nocturne)
      + sbMask * foldBand * openK * 0.12 * nocturne;
    let specSheen = mix(vec3f(1.0), tintSrgb, 0.16) * (lampSpec + nocturneSpec + foldSpec) * intensity;

    // In the dark studio only the grazing strip pipes light into the rims; at
    // daytime strength every edge glowed near white.
    let pipeGain = folder.optics.w * mix(DAY_PIPE_GAIN, NIGHT_PIPE_GAIN + 0.16 * nocturneGlow, nocturne);
    // Beer-Lambert through the welded spine: it is several plies of the same
    // dyed sheet, so both what shows through it and the light piped along it
    // take on more of the dye than the single-ply window (thickness 0.34),
    // instead of the neutral ivory the lightmap carries there.
    let spineMask = 1.0 - smoothstep(21.0, 27.0, localP.x);
    let ply = clamp((thickness - 0.34) / 0.6, 0.0, 1.0) * spineMask;
    // The sheet's body already carries the dye (Kubelka-Munk above), so the
    // extra plies only deepen it; at full strength the spine glowed neon.
    let dye = mix(vec3f(1.0), tintSrgb / max(maxComponent(tintSrgb), 0.05), 0.45);
    let plyTransmit = pow(dye, vec3f(1.0 + 1.1 * ply));
    rgb *= mix(vec3f(1.0), plyTransmit * (1.0 - 0.10 * ply), ply);
    let pipedLm = tintedLm * mix(vec3f(1.0), plyTransmit, ply * 0.9);
    let lRgb = clamp(pipedLm * dynWeight * pipeGain + specSheen, vec3f(0.0), vec3f(0.98));
    rgb = vec3f(1.0) - (vec3f(1.0) - rgb) * (vec3f(1.0) - lRgb);

    // 5. Subtle silkscreened technical grid on Mosaic (`pattern === "grid"`).
    if (hasGrid && gridAlpha > 0.001) {
      rgb = mix(rgb, vec3f(0.96, 0.98, 0.97), gridAlpha * 0.055 * (1.0 - rShadow.y * 0.35));
    }

    // 6. Front surface logo stamping (deboss / foil / glass / hot-foil / print).
    if (mark.a > 0.001 || hasLogoBevel) {
      var markColor = mark.rgb / max(mark.a, 0.0001);
      if (mark.a <= 0.15 && hasLogoBevel) {
        let markSoft = logoAt(p, 0.5);
        markColor = select(vec3f(1.0), markSoft.rgb / max(markSoft.a, 0.0001), markSoft.a > 0.01);
      }
      let markTint = mix(vec3f(1.0), markColor, folder.logoFinish.w);

      var logoBevel = vec3f(0.0);
      var debossOcclusion = 0.0;
      if (hasLogoBevel) {
        // Stamping into 0.45 mm polypropylene leaves a wall a fraction of a
        // CSS px wide: sample it at full resolution, never a blurred mip.
        let bevelOffset = clamp(footprint * 0.7, 0.3, 0.75);
        let markGrad = vec2f(
          markDepth(logoAt(p + vec2f(bevelOffset, 0.0), 0.0))
            - markDepth(logoAt(p - vec2f(bevelOffset, 0.0), 0.0)),
          markDepth(logoAt(p + vec2f(0.0, bevelOffset), 0.0))
            - markDepth(logoAt(p - vec2f(0.0, bevelOffset), 0.0)),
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
          let wallNear = markDepth(logoAt(p + toward * 0.42, 0.0));
          let wallFar = markDepth(logoAt(p + toward, 0.0));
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
          // Mintlify glossy translucent glass leaf. Glass over a dyed sleeve
          // in the same family of greens disappears unless it carries the
          // room's light, so it is lifted toward white like a clear lens.
          let leafLit = mix(markColor, vec3f(0.94, 0.99, 0.97), 0.32)
            * mix(0.86 + 0.14 * lampFalloff * rShadow.x, 0.78 + 0.20 * nocturneGlow, nocturne)
            * (1.0 - rShadow.y * 0.4);
          let leafSpec = mix(markColor, vec3f(1.0), 0.65)
            * (
              pow(nhLamp, 96.0) * 0.55 * (1.0 + fresnelV) * lampFalloff * (1.0 - nocturne)
              + (dot(rigLit.specular, vec3f(0.3333)) * 1.6 + sbMask * 0.28) * nocturne
            ) * rShadow.x;
          rgb = mix(rgb, clamp(leafLit + leafSpec, vec3f(0.0), vec3f(1.0)), mark.a);
        } else if (folder.logoFinish.y > 0.35) {
          // Wealthsimple silver foil W, stamped flat on the sleeve. The artwork
          // bakes lighting into radial gradients; a foil stamp is one flat
          // foil, so keep only its two tones (stroke and inner overlap) and
          // let the real lamp light it: mid-grey where it mirrors the room,
          // a brushed glint where it mirrors the lamp, on the sheet's own
          // normal (hinge tilt included).
          let markLuma = dot(markColor, vec3f(0.2126, 0.7152, 0.0722));
          // Bright foil mirrors the pale room and reads against the dyed
          // sleeve; at mid-grey it vanished into the frost.
          let foilTone = mix(0.84, 1.0, smoothstep(0.55, 0.8, markLuma));
          let silverBase = vec3f(0.90, 0.915, 0.935) * foilTone;
          let silverLit = silverBase
            * mix(0.86 + 0.12 * ndlLamp * lampFalloff, 0.70 + 0.22 * nocturneGlow, nocturne)
            * (1.0 - rShadow.y * 0.38);
          let silverSpec = vec3f(0.96, 0.98, 1.0) * foilTone
            * (
              (pow(nhLamp, 16.0) * 0.30 + pow(nhLamp, 90.0) * 0.45) * lampFalloff * (1.0 - nocturne)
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
    // Weld lines on the spine glow through the same dyed plies.
    let hairColor = mix(tintSrgb, vec3f(0.957, 0.984, 0.980), 0.82)
      * mix(vec3f(1.0), plyTransmit, ply * 0.7);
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
    // The free edge's cut face is ~0.5 mm of polypropylene: turned by theta it
    // shows t·sin(theta), always under a pixel, so the rim keeps its width.
    // It glints only where the lamp's half-vector meets the face's tilted
    // normal, a spot that slides along the edge with the lamp, never a lit
    // strip. Lifted off the desk, the rim also loses the bounce that lit it.
    let edgeNormal = vec3f(cos(theta), 0.0, sin(theta));
    let edgeHalf = normalize(lActive + vec3f(0.0, 0.0, 1.0));
    let edgeGlint = pow(max(dot(edgeNormal, edgeHalf), 0.0), 24.0) * lampFalloff;
    let hRight = hairline(localP.x - 234.3, 0.45, aa) * ySpanRight
      * (0.72 - 0.24 * openK)
      * (0.76 + 0.36 * max(lActive.x, 0.0) + 0.8 * edgeGlint);
    let hBottom = hairline(localP.y - 339.3, 0.475, aa) * xSpanInner * 0.86
      * (0.76 + 0.36 * max(lActive.y, 0.0));

    let rawHair = max(
      max(max(hOuterFold, hWeld1), hWeld2),
      max(max(hTop, hRight), hBottom),
    );
    let hairAlpha = clamp(
      rawHair * mix(1.0, 0.46 + 0.16 * nocturneGlow, nocturne) * (0.65 + 0.35 * rShadow.x),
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
  if (rigIsNormalsPass(folder.rig)) {
    return vec4f(rigNormalColor(n) * coverCov, coverCov);
  }
  if (rigIsClayPass(folder.rig)) {
    return vec4f(rigClayColor(folder.rig, n, vec3f(p, 0.0), lamp) * coverCov, coverCov);
  }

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
  if (rigIsDebugPass(folder.rig)) {
    let aoStrengthDebug = select(select(select(0.50, 0.86, isKraft), 0.92, isLeather), 0.96, isMetal);
    let debug = rigDebugColor(
      folder.rig,
      folder.boardBase.rgb * mix(vec3f(1.0), markTint, mark.a),
      mix(1.0, folioAoRaw, aoStrengthDebug) * (1.0 - rShadow.y),
      zrFolio,
    );
    return vec4f(debug * coverCov, coverCov);
  }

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


