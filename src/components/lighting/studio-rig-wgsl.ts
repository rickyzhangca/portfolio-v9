const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

// ---------------------------------------------------------------------------
// Reference Linear-HDR / sRGB / Analytic AgX Punchy helpers (exact JS mirror
// of `STUDIO_RIG_WGSL` so CPU tests and calibration share one ground truth).
// ---------------------------------------------------------------------------

/** AgX inset matrix (row-major) compressing primaries for smooth highlight desaturation. */
const AGX_INSET_ROWS = [
  [0.842_479_06, 0.078_433_6, 0.079_223_75],
  [0.042_328_24, 0.878_468_64, 0.079_166_13],
  [0.042_375_65, 0.078_433_6, 0.879_142_97],
] as const;

/** Exact inverse AgX outset matrix (row-major) restoring vivid midtone chroma. */
const AGX_OUTSET_ROWS = [
  [1.196_879_01, -0.098_020_88, -0.099_029_74],
  [-0.052_896_85, 1.151_903_13, -0.098_961_18],
  [-0.052_971_64, -0.098_043_45, 1.151_073_67],
] as const;

const AGX_EXPOSURE = 1.35;
const AGX_MIN_EV = -12.473_93;
const AGX_MAX_EV = 4.026_069;
const AGX_EV_SPAN = AGX_MAX_EV - AGX_MIN_EV;
const AGX_PUNCHY_SATURATION = 1.14;
const AGX_PUNCHY_POWER = 1.08;

/** Exact piecewise IEC 61966-2-1 sRGB-to-linear transfer for one channel. */
export const srgbToLinearChannel = (c: number): number => {
  const x = Math.max(c, 0);
  return x <= 0.040_45 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};

/** Exact piecewise IEC 61966-2-1 linear-to-sRGB transfer for one channel. */
export const linearToSrgbChannel = (c: number): number => {
  const x = clamp(c, 0, 1);
  return x <= 0.003_130_8 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
};

export const srgbToLinear = (
  rgb: readonly [number, number, number]
): [number, number, number] => [
  srgbToLinearChannel(rgb[0]),
  srgbToLinearChannel(rgb[1]),
  srgbToLinearChannel(rgb[2]),
];

export const linearToSrgb = (
  rgb: readonly [number, number, number]
): [number, number, number] => [
  linearToSrgbChannel(rgb[0]),
  linearToSrgbChannel(rgb[1]),
  linearToSrgbChannel(rgb[2]),
];

const agxContrastChannel = (x: number): number => {
  const x2 = x * x;
  const x4 = x2 * x2;
  return (
    15.5 * x4 * x2 -
    40.14 * x4 * x +
    31.96 * x4 -
    6.868 * x2 * x +
    0.4298 * x2 +
    0.1191 * x -
    0.002_32
  );
};

/**
 * Analytic AgX Punchy filmic tone-mapper: linear HDR `[0, +Inf)` -> tone-mapped
 * linear display RGB `[0, 1]`. Matches `rigAgxTonemap` in `STUDIO_RIG_WGSL`.
 */
export const agxTonemapLinear = (
  hdr: readonly [number, number, number]
): [number, number, number] => {
  const r0 = Math.max(hdr[0], 0);
  const g0 = Math.max(hdr[1], 0);
  const b0 = Math.max(hdr[2], 0);
  if (Math.max(r0, g0, b0) <= 1e-8) {
    return [0, 0, 0];
  }
  const er = r0 * AGX_EXPOSURE;
  const eg = g0 * AGX_EXPOSURE;
  const eb = b0 * AGX_EXPOSURE;

  const mapChannel = (row: readonly [number, number, number]) => {
    const inset = Math.max(row[0] * er + row[1] * eg + row[2] * eb, 1e-10);
    const logVal = clamp(Math.log2(inset), AGX_MIN_EV, AGX_MAX_EV);
    const norm = (logVal - AGX_MIN_EV) / AGX_EV_SPAN;
    return srgbToLinearChannel(clamp(agxContrastChannel(norm), 0, 1));
  };

  const c0 = mapChannel(AGX_INSET_ROWS[0]);
  const c1 = mapChannel(AGX_INSET_ROWS[1]);
  const c2 = mapChannel(AGX_INSET_ROWS[2]);

  const outR = Math.max(
    AGX_OUTSET_ROWS[0][0] * c0 +
      AGX_OUTSET_ROWS[0][1] * c1 +
      AGX_OUTSET_ROWS[0][2] * c2,
    0
  );
  const outG = Math.max(
    AGX_OUTSET_ROWS[1][0] * c0 +
      AGX_OUTSET_ROWS[1][1] * c1 +
      AGX_OUTSET_ROWS[1][2] * c2,
    0
  );
  const outB = Math.max(
    AGX_OUTSET_ROWS[2][0] * c0 +
      AGX_OUTSET_ROWS[2][1] * c1 +
      AGX_OUTSET_ROWS[2][2] * c2,
    0
  );

  const luma = 0.2126 * outR + 0.7152 * outG + 0.0722 * outB;
  const satR = Math.max(luma + (outR - luma) * AGX_PUNCHY_SATURATION, 0);
  const satG = Math.max(luma + (outG - luma) * AGX_PUNCHY_SATURATION, 0);
  const satB = Math.max(luma + (outB - luma) * AGX_PUNCHY_SATURATION, 0);

  return [
    clamp(satR > 0 ? satR ** AGX_PUNCHY_POWER : 0, 0, 1),
    clamp(satG > 0 ? satG ** AGX_PUNCHY_POWER : 0, 0, 1),
    clamp(satB > 0 ? satB ** AGX_PUNCHY_POWER : 0, 0, 1),
  ];
};

/**
 * Analytic AgX Punchy filmic tone-mapper outputting display-referred sRGB `[0, 1]`
 * ready for non-sRGB `bgra8unorm` / `rgba8unorm` WebGPU canvases.
 * Matches `rigToneMapLinearToSrgb` in `STUDIO_RIG_WGSL`.
 */
export const toneMapLinearToSrgb = (
  hdr: readonly [number, number, number]
): [number, number, number] => linearToSrgb(agxTonemapLinear(hdr));

// ---------------------------------------------------------------------------
// Shared Linear-HDR PBR + AgX WGSL Module
// Kept in its own lazy-only module (like `receiver-shadows.ts`) so WGSL shader
// text stays out of Home's initial JS bundle and loads only with WebGPU.
// ---------------------------------------------------------------------------
export const STUDIO_RIG_WGSL = /* wgsl */ `
const RIG_PI: f32 = 3.14159265;

// Column-major AgX inset and exact inverse outset matrices.
const RIG_AGX_INSET = mat3x3f(
  vec3f(0.84247906, 0.04232824, 0.04237565),
  vec3f(0.07843360, 0.87846864, 0.07843360),
  vec3f(0.07922375, 0.07916613, 0.87914297),
);
const RIG_AGX_OUTSET = mat3x3f(
  vec3f(1.19687901, -0.05289685, -0.05297164),
  vec3f(-0.09802088, 1.15190313, -0.09804345),
  vec3f(-0.09902974, -0.09896118, 1.15107367),
);

// Unified Nocturne 2-light dark-studio exposure constants (linear HDR):
// soft overhead neutral-cool studio fill + directional grazing horizon tube.
const RIG_NOCTURNE_AMBIENT = vec3f(0.90, 0.94, 1.0) * 0.21;
const RIG_STRIP_COOL = vec3f(0.88, 0.94, 1.0);
const RIG_STRIP_WARM = vec3f(1.0, 0.90, 0.78);
const RIG_SOFTBOX_RADIANCE = vec3f(0.88, 0.93, 1.0) * 0.52;

struct StudioRig {
  // xyz: stripA in local px, w: nocturne (0..1)
  stripA: vec4f,
  // xyz: stripB in local px, w: glow (0..2)
  stripB: vec4f,
  // xyz: local softbox unit dir, w: screenScale
  softbox: vec4f,
  // xyz: linear tint of the horizon strip for its colour temperature,
  // w: render pass (0 = final picture, 1 = shading normals as colour,
  // 2 = clay: one matte white material under the same lights, 3 = albedo,
  // 4 = occlusion, 5 = height; see \`RENDER_PASS_INDEX\`)
  look: vec4f,
}

// The horizon strip's colour-temperature tint (1, 1, 1 at its designed tone).
fn rigStripTint(rig: StudioRig) -> vec3f {
  return rig.look.xyz;
}

// Whether the playground's Render tab asks for the normals pass.
fn rigIsNormalsPass(rig: StudioRig) -> bool {
  return rigPassIs(rig, 1.0);
}

fn rigPassIs(rig: StudioRig, index: f32) -> bool {
  return abs(rig.look.w - index) < 0.5;
}

// Whether the playground's Render tab asks for the clay pass.
fn rigIsClayPass(rig: StudioRig) -> bool {
  return rigPassIs(rig, 2.0);
}

// Albedo, occlusion or height: each surface hands \`rigDebugColor\` what it
// already knows and returns its answer unlit.
fn rigIsDebugPass(rig: StudioRig) -> bool {
  return rig.look.w > 2.5;
}

// The height pass's scale: 0 at the desk, \`RIG_HEIGHT_MAX\` local px and up
// at the top of the colour map.
const RIG_HEIGHT_MAX = 40.0;

// Turbo (Mikhailov, Google) as a polynomial: blue low, through green and
// yellow, to red high.
fn rigTurbo(t: f32) -> vec3f {
  let x = clamp(t, 0.0, 1.0);
  let v4 = vec4f(1.0, x, x * x, x * x * x);
  let v2 = v4.zw * v4.z;
  return clamp(vec3f(
    dot(v4, vec4f(0.13572138, 4.61539260, -42.66032258, 132.13108234))
      + dot(v2, vec2f(-152.94239396, 59.28637943)),
    dot(v4, vec4f(0.09140261, 2.19418839, 4.84296658, -14.18503333))
      + dot(v2, vec2f(4.27729857, 2.82956604)),
    dot(v4, vec4f(0.10667330, 12.64194608, -60.58204836, 110.36276771))
      + dot(v2, vec2f(-89.90310912, 27.34824973)),
  ), vec3f(0.0), vec3f(1.0));
}

// Height above the desk as colour, with a faint contour every 2px and a
// firmer one every 10px, so small lifts (a pressed key, a curling corner)
// read as moving lines. No derivatives: callers branch on the pass.
fn rigHeightColor(z: f32) -> vec3f {
  let h = max(z, 0.0);
  let fine = abs(fract(h * 0.5 + 0.5) - 0.5);
  let coarse = abs(fract(h * 0.1 + 0.5) - 0.5);
  let line = max(
    (1.0 - smoothstep(0.0, 0.07, fine)) * 0.14,
    (1.0 - smoothstep(0.0, 0.015, coarse)) * 0.32,
  );
  return rigTurbo(h / RIG_HEIGHT_MAX) * (1.0 - line);
}

// What the albedo, occlusion and height passes draw for a surface: its
// unlit base colour; how much of the room reaches it (1 open, 0 buried:
// baked AO, contact shadow and neighbours' shadow, not the lamp's falloff);
// or its height above the desk in local px.
fn rigDebugColor(rig: StudioRig, albedo: vec3f, visibility: f32, height: f32) -> vec3f {
  if (rigPassIs(rig, 3.0)) {
    return clamp(albedo, vec3f(0.0), vec3f(1.0));
  }
  if (rigPassIs(rig, 4.0)) {
    return vec3f(clamp(visibility, 0.0, 1.0));
  }
  return rigHeightColor(height);
}

// Clay: every lit surface in one matte off-white, lit by the light that
// lights it now (the lamp by day, the nearest point of the horizon strip at
// night) over a soft sky, with a faint sheen. Only the geometry is left to
// read. \`p\` and \`lamp\` are in the surface's local px, as the strip is.
fn rigClayColor(rig: StudioRig, normal: vec3f, p: vec3f, lamp: vec3f) -> vec3f {
  let n = normalize(normal);
  let night = clamp(rig.stripA.w, 0.0, 1.0);
  let lDay = normalize(lamp - p + vec3f(0.0, 0.0, 1e-3));
  let a = rig.stripA.xyz;
  let ab = rig.stripB.xyz - a;
  let t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
  let lNight = normalize(a + ab * t - p + vec3f(0.0, 0.0, 1e-3));
  let l = normalize(mix(lDay, lNight, night) + vec3f(0.0, 0.0, 1e-4));
  let ndl = max(dot(n, l), 0.0);
  let sky = 0.55 + 0.45 * n.z;
  let h = normalize(l + vec3f(0.0, 0.0, 1.0));
  let sheen = pow(max(dot(n, h), 0.0), 40.0) * 0.12;
  let key = mix(0.5, 0.9, night);
  let fill = mix(0.52, 0.3, night);
  let albedo = vec3f(0.9, 0.885, 0.86);
  return clamp(albedo * (fill * sky + key * ndl) + vec3f(sheen * key), vec3f(0.0), vec3f(1.0));
}

// A shading normal as colour, the usual N * 0.5 + 0.5 (flat up is lilac).
fn rigNormalColor(n: vec3f) -> vec3f {
  return normalize(n) * 0.5 + vec3f(0.5);
}

struct StudioLighting {
  // Total linear diffuse irradiance (ambient + shadowed grazing strip diffuse).
  diffuse: vec3f,
  // Total linear HDR specular radiance (strip GGX + 45° softbox, Fresnel-weighted).
  specular: vec3f,
  // Direct shadowed grazing strip diffuse alone (useful for subsurface transmission).
  directDiffuse: vec3f,
  // Overhead low-key dark-room ambient alone.
  ambient: vec3f,
}

fn rigErf(x: f32) -> f32 {
  let s = select(-1.0, 1.0, x >= 0.0);
  let x2 = x * x;
  let k = 0.14001229 * x2;
  return s * sqrt(max(1.0 - exp(-x2 * (1.27323954 + k) / (1.0 + k)), 0.0));
}

fn rigPow5(x: f32) -> f32 {
  let x2 = x * x;
  return x2 * x2 * x;
}

fn rigSafePow(x: f32, exponent: f32) -> f32 {
  return select(0.0, pow(max(x, 1e-6), exponent), x > 0.0);
}

fn rigSrgbToLinearChannel(c: f32) -> f32 {
  let x = max(c, 0.0);
  return select(pow((x + 0.055) / 1.055, 2.4), x / 12.92, x <= 0.04045);
}

fn rigSrgbToLinear(c: vec3f) -> vec3f {
  return vec3f(
    rigSrgbToLinearChannel(c.x),
    rigSrgbToLinearChannel(c.y),
    rigSrgbToLinearChannel(c.z),
  );
}

fn rigLinearToSrgbChannel(c: f32) -> f32 {
  let x = clamp(c, 0.0, 1.0);
  return select(1.055 * pow(x, 1.0 / 2.4) - 0.055, x * 12.92, x <= 0.0031308);
}

fn rigLinearToSrgb(c: vec3f) -> vec3f {
  return vec3f(
    rigLinearToSrgbChannel(c.x),
    rigLinearToSrgbChannel(c.y),
    rigLinearToSrgbChannel(c.z),
  );
}

fn rigAgxContrast(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2
    - 40.14 * x4 * x
    + 31.96 * x4
    - 6.868 * x2 * x
    + 0.4298 * x2
    + 0.1191 * x
    - 0.00232;
}

// Analytic AgX Punchy filmic tone-mapper.
// Input:  linear HDR radiance in [0, +Inf).
// Output: tone-mapped linear display RGB in [0, 1].
// Use \`rigToneMapLinearToSrgb\` for direct output to non-sRGB WebGPU canvases.
fn rigAgxTonemap(hdr: vec3f) -> vec3f {
  let clamped = max(hdr, vec3f(0.0));
  let peak = max(clamped.x, max(clamped.y, clamped.z));
  if (peak <= 1e-8) {
    return vec3f(0.0);
  }
  let exposed = clamped * 1.35;
  var v = max(RIG_AGX_INSET * exposed, vec3f(1e-10));
  v = clamp(log2(v), vec3f(-12.47393), vec3f(4.026069));
  v = (v - vec3f(-12.47393)) / (4.026069 - (-12.47393));
  v = clamp(rigAgxContrast(v), vec3f(0.0), vec3f(1.0));
  // Convert AgX display curve back to linear with exact sRGB toe before outset
  // so dark obsidian tones stay clean and midtones retain crisp saturation.
  v = rigSrgbToLinear(v);
  v = max(RIG_AGX_OUTSET * v, vec3f(0.0));
  let luma = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  v = max(vec3f(luma) + (v - vec3f(luma)) * 1.14, vec3f(0.0));
  let powered = select(
    pow(max(v, vec3f(1e-12)), vec3f(1.08)),
    vec3f(0.0),
    v <= vec3f(0.0),
  );
  return clamp(powered, vec3f(0.0), vec3f(1.0));
}

// Convenience wrapper: Linear HDR -> AgX Punchy -> display-referred sRGB [0, 1],
// ready to return directly from fragment shaders targeting non-sRGB bgra8unorm /
// rgba8unorm WebGPU canvases.
fn rigToneMapLinearToSrgb(hdr: vec3f) -> vec3f {
  return rigLinearToSrgb(rigAgxTonemap(hdr));
}

// World-locked 45° overhead rectangular studio softbox reflection around \`softboxDir\`.
// Contributes 0% diffuse — purely a specular studio sheen that rotates seamlessly
// with the card's affine transform through \`rig.softbox.xyz\`.
fn evalStudioSoftboxDir(
  n: vec3f,
  v: vec3f,
  softboxDir: vec3f,
  roughness: f32,
) -> f32 {
  let nn = normalize(n);
  let vv = normalize(v);
  let sb = normalize(softboxDir);
  let refl = reflect(-vv, nn);
  let rDotSb = dot(refl, sb);
  if (rDotSb <= 0.02) {
    return 0.0;
  }
  let horizLen = length(sb.xy);
  let sbLong = select(
    vec3f(0.70710678, -0.70710678, 0.0),
    normalize(vec3f(-sb.y, sb.x, 0.0)),
    horizLen > 0.0001,
  );
  let sbShort = normalize(cross(sb, sbLong));
  let plane = vec2f(dot(refl, sbLong), dot(refl, sbShort)) / rDotSb;
  let halfBox = vec2f(0.95, 0.24);
  let q = abs(plane) - halfBox;
  let boxDist = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
  let alpha = clamp(roughness, 0.05, 1.0);
  let blur = 0.055 + alpha * alpha * 0.68;
  let softMask = 0.5 * (1.0 - rigErf(boxDist * (0.70710678 / blur)));
  let energy = 1.0 / (1.0 + alpha * alpha * 3.6);
  let normPos = plane / halfBox;
  let core = 0.80 + 0.20 * exp(-dot(normPos, normPos) * 0.6);
  return clamp(softMask * energy * core, 0.0, 1.0);
}

fn rigStripDiffuseTap(
  pos: vec3f,
  nn: vec3f,
  tapPos: vec3f,
  t: f32,
  weight: f32,
  screenScale: f32,
) -> vec3f {
  let lVec = tapPos - pos;
  let lDist = length(lVec);
  let lDir = lVec / max(lDist, 0.0001);
  // Upward light-elevation bias supplies a smooth top-face spatial gradient
  // alongside the grazing bevel boost so horizontal tops and rims stay cohesive.
  let elevVec = lVec + vec3f(0.0, 0.0, 140.0 / max(screenScale, 0.25));
  let elevDir = elevVec / max(length(elevVec), 0.0001);
  let ndlGrazing = max(dot(nn, lDir), 0.0);
  let ndlElev = max(dot(nn, elevDir), 0.0);
  if (ndlGrazing <= 0.0 && ndlElev <= 0.0) {
    return vec3f(0.0);
  }
  let distScreen = lDist * screenScale;
  let atten = 1.0 / (1.0 + rigSafePow(distScreen / 1350.0, 1.5));
  let horizAlign = max(dot(nn.xy, lDir.xy), 0.0);
  let grazeBoost = 0.26 + 1.45 * rigSafePow(horizAlign, 1.25);
  let topGrad = ndlElev * 0.22 * max(nn.z, 0.0);
  let tint = mix(RIG_STRIP_COOL, RIG_STRIP_WARM, t);
  return tint * (weight * (ndlGrazing * grazeBoost + topGrad) * atten);
}

// Unified Nocturne 2-light dark-studio Linear-HDR evaluator shared across desk surfaces:
// 1. Soft overhead neutral-cool studio fill (~0.19 linear on +Z, modulated by softbox).
// 2. 3-point Gauss-Legendre horizon tube diffuse [stripA -> stripB] with soft top gradient.
// 3. Karis representative-point GGX tube specular (D_GGX * V_SmithApprox * F_Schlick).
// 4. Pure-specular 45° overhead studio softbox sheen (0% diffuse).
fn evalNocturneIrradiance(
  p: vec2f,
  zr: f32,
  n: vec3f,
  v: vec3f,
  rig: StudioRig,
  roughness: f32,
  f0: vec3f,
  shadowVis: f32,
) -> StudioLighting {
  let nn = normalize(n);
  let vv = normalize(v);
  let pos = vec3f(p, zr);
  let screenScale = max(rig.softbox.w, 0.01);
  let vis = clamp(shadowVis, 0.0, 1.0);

  // 1. Soft overhead dark-studio fill (~0.19 linear on +Z, deepening in crevices).
  let skyFactor = 0.55 + 0.45 * clamp(nn.z, -1.0, 1.0);
  let softboxFill = 0.72 + 0.28 * max(dot(nn, normalize(rig.softbox.xyz)), 0.0);
  let ambient = RIG_NOCTURNE_AMBIENT * (skyFactor * softboxFill);

  // 2. 3-point Gauss-Legendre quadrature along [stripA, stripB] (unrolled).
  let sA = rig.stripA.xyz;
  let sB = rig.stripB.xyz;
  let tap0 = mix(sA, sB, 0.11270167);
  let tap1 = mix(sA, sB, 0.5);
  let tap2 = mix(sA, sB, 0.88729833);
  let rawDirect =
    rigStripDiffuseTap(pos, nn, tap0, 0.11270167, 0.27777778, screenScale) +
    rigStripDiffuseTap(pos, nn, tap1, 0.5, 0.44444444, screenScale) +
    rigStripDiffuseTap(pos, nn, tap2, 0.88729833, 0.27777778, screenScale);
  let directDiffuse = rawDirect * vis * rigStripTint(rig);

  // 3. Karis linear-tube GGX specular along [stripA, stripB].
  let l0 = sA - pos;
  let ld = sB - sA;
  let refl = reflect(-vv, nn);
  let rDotLd = dot(refl, ld);
  let rDotL0 = dot(refl, l0);
  let l0DotLd = dot(l0, ld);
  let ldDotLd = max(dot(ld, ld), 0.0001);
  let denom = max(ldDotLd - rDotLd * rDotLd, 0.0001);
  var tSpec = clamp((rDotL0 * rDotLd - l0DotLd) / denom, 0.0, 1.0);
  // If reflection ray points away from the closest point, fall back to nearest segment point.
  if (rDotL0 + tSpec * rDotLd < 0.0) {
    tSpec = clamp(-l0DotLd / ldDotLd, 0.0, 1.0);
  }
  let lSpecVec = l0 + ld * tSpec;
  let lSpecDist = length(lSpecVec);
  let lSpec = lSpecVec / max(lSpecDist, 0.0001);
  let ndlSpec = max(dot(nn, lSpec), 0.0);
  let ndv = max(dot(nn, vv), 0.001);

  var stripSpec = vec3f(0.0);
  if (ndlSpec > 0.0 && vis > 0.001) {
    let halfVec = normalize(lSpec + vv);
    let ndh = max(dot(nn, halfVec), 0.0);
    let vdh = max(dot(vv, halfVec), 0.0);
    let rough = clamp(roughness, 0.04, 1.0);
    let alpha = max(rough * rough, 0.02);
    let distScreen = lSpecDist * screenScale;
    let tubeAlpha = clamp(alpha + 20.0 / max(distScreen, 40.0), 0.02, 1.0);
    let tA2 = tubeAlpha * tubeAlpha;
    let dDenom = ndh * ndh * (tA2 - 1.0) + 1.0;
    let dGgx = tA2 / max(RIG_PI * dDenom * dDenom, 0.00001) * (alpha / tubeAlpha);
    let ggxV = ndlSpec * (ndv * (1.0 - alpha) + alpha);
    let ggxL = ndv * (ndlSpec * (1.0 - alpha) + alpha);
    let vSmith = 0.5 / max(ggxV + ggxL, 0.0001);
    let fresnel = f0 + (vec3f(1.0) - f0) * rigPow5(1.0 - vdh);
    let specAtten = 1.0 / (1.0 + rigSafePow(distScreen / 1350.0, 1.5));
    let specTint = mix(RIG_STRIP_COOL, RIG_STRIP_WARM, tSpec);
    stripSpec = dGgx * vSmith * fresnel * ndlSpec * specTint * rigStripTint(rig) * (2.6 * specAtten * vis);
  }

  // 4. 45° overhead rectangular studio softbox pure specular (0% diffuse).
  let sbMask = evalStudioSoftboxDir(nn, vv, rig.softbox.xyz, roughness);
  let sbFresnel = f0 + (vec3f(1.0) - f0) * rigPow5(1.0 - ndv);
  let softboxSpec =
    RIG_SOFTBOX_RADIANCE * sbMask * sbFresnel * mix(0.35, 1.0, vis);

  var result: StudioLighting;
  result.diffuse = ambient + directDiffuse;
  result.specular = stripSpec + softboxSpec;
  result.directDiffuse = directDiffuse;
  result.ambient = ambient;
  return result;
}

// The horizon tube's average colour, its three diffuse taps weighted alike.
const RIG_STRIP_MID = vec3f(0.94, 0.92, 0.89);

// Unit 2D direction from p toward the horizon tube, weighted like its diffuse taps.
fn rigStripDir2D(p: vec2f, rig: StudioRig) -> vec2f {
  let sA = rig.stripA.xy;
  let sB = rig.stripB.xy;
  let d0 = mix(sA, sB, 0.11270167) - p;
  let d1 = mix(sA, sB, 0.5) - p;
  let d2 = mix(sA, sB, 0.88729833) - p;
  let d = d0 / max(length(d0), 0.0001) * 0.27777778
    + d1 / max(length(d1), 0.0001) * 0.44444444
    + d2 / max(length(d2), 0.0001) * 0.27777778;
  return d / max(length(d), 0.0001);
}

// How far the horizon light has crossed a box's top to reach p: the distance
// from p back to the box's edge, looking toward the tube, in local px. Zero
// on the edges facing the tube, growing toward the far ones. Folder covers
// glow along their lit edges and darken inward; the other desk objects take
// the same fall-off from this, so the whole desk reads as lit from one side.
fn rigEdgeLitDistance(p: vec2f, boxMin: vec2f, boxMax: vec2f, dir: vec2f) -> f32 {
  let tx = select(
    (boxMax.x - p.x) / max(dir.x, 0.0001),
    (p.x - boxMin.x) / max(-dir.x, 0.0001),
    dir.x < 0.0,
  );
  let ty = select(
    (boxMax.y - p.y) / max(dir.y, 0.0001),
    (p.y - boxMin.y) / max(-dir.y, 0.0001),
    dir.y < 0.0,
  );
  return max(min(tx, ty), 0.0);
}

fn rigCutRimTap(
  edgeN: vec2f,
  p: vec2f,
  zr: f32,
  tapPos: vec3f,
  t: f32,
  weight: f32,
  screenScale: f32,
) -> vec3f {
  let toTap2 = tapPos.xy - p;
  let dist2 = length(toTap2);
  let toStrip2 = toTap2 / max(dist2, 0.0001);
  // Strictly zero on opposite/shadow-facing edges so back edges melt into obsidian.
  let facing = max(dot(edgeN, toStrip2), 0.0);
  if (facing <= 0.0) {
    return vec3f(0.0);
  }
  let catchTerm = rigSafePow(facing, 2.0);
  let distScreen = length(vec3f(toTap2, tapPos.z - zr)) * screenScale;
  let atten = 1.0 / (1.0 + rigSafePow(distScreen / 1450.0, 1.4));
  let tint = mix(RIG_STRIP_COOL, RIG_STRIP_WARM, t);
  return tint * (weight * catchTerm * atten);
}

// Directional 1px cut-edge illumination along the horizon tube [stripA, stripB].
// Returns refined optical glints strictly on edges whose outward 2D normal
// faces the horizon light, and exact vec3f(0.0) on opposite shadow-facing edges.
fn evalDirectionalCutRim(
  edgeOutwardNormal: vec2f,
  p: vec2f,
  zr: f32,
  rig: StudioRig,
  shadowVis: f32,
) -> vec3f {
  let nLen = length(edgeOutwardNormal);
  let vis = clamp(shadowVis, 0.0, 1.0);
  if (nLen <= 0.0001 || vis <= 0.001) {
    return vec3f(0.0);
  }
  let edgeN = edgeOutwardNormal / nLen;
  let screenScale = max(rig.softbox.w, 0.01);
  let sA = rig.stripA.xyz;
  let sB = rig.stripB.xyz;
  let tap0 = mix(sA, sB, 0.11270167);
  let tap1 = mix(sA, sB, 0.5);
  let tap2 = mix(sA, sB, 0.88729833);
  let accum =
    rigCutRimTap(edgeN, p, zr, tap0, 0.11270167, 0.27777778, screenScale) +
    rigCutRimTap(edgeN, p, zr, tap1, 0.5, 0.44444444, screenScale) +
    rigCutRimTap(edgeN, p, zr, tap2, 0.88729833, 0.27777778, screenScale);
  let glowGain = 0.65 + 0.35 * clamp(rig.stripB.w, 0.0, 2.0);
  return accum * rigStripTint(rig) * (0.48 * glowGain * vis);
}
`;
