/**
 * WGSL shaders for Moss World v3's 3-pass 120Hz WebGPU pipeline:
 *
 * Pass 1A (`FLOOR_WGSL`): Dual-RGB 6K Cycles relighting (`shade + sun * canopy`)
 *   with physically scaled dual-height swaying forest canopy shadows, subtle
 *   iPad edge bounce, drifting spores, and AgX tone mapping into `sceneTex`.
 * Pass 1B (`SCREEN_WGSL`): Full-laminated Space Gray iPad Pro obsidian bezel,
 *   letterbox-safe Retina XDR screen with horizontal crossfade glide, iPadOS
 *   home indicator, low-reflectance AR glass coating, and 2.5D curved meniscus
 *   under the Cycles moss overhang mask.
 * Pass 2 (`DOWNSAMPLE_WGSL`, `BLUR_H_WGSL`, `BLUR_V_WGSL`): Fast quarter-res
 *   separable 17-tap Gaussian frosted backdrop generation (`frostedTex`).
 * Pass 3 (`COMPOSITE_WGSL`): Fullscreen composite with native GPU-source Liquid
 *   Glass lens refraction, Snell curved-bevel pull, RGB chromatic dispersion,
 *   clear optical rim vs frosted interior, 1.55x chroma boost, restrained dark
 *   crystal tint, and directional Fresnel specular rim.
 */

const FRAME_STRUCT = /* wgsl */ `
struct Frame {
  viewport: vec2f,
  cam: vec2f,
  scale: f32,
  time: f32,
  dpr: f32,
  reducedMotion: f32,
  worldSize: vec2f,
  maxShade: f32,
  maxSun: f32,
  sunDir: vec2f,
  elong: f32,
  texturesReady: f32,
  pointer: vec2f,
  exposure: f32,
  previewReady: f32,
  ipadCenter: vec2f,
  ipadCos: f32,
  ipadSin: f32,
  screenHalf: vec2f,
  glassHalf: vec2f,
  glowColor: vec3f,
  glowStrength: f32,
  cornerParams: vec4f,
  maskRect: vec4f,
  fitCur: vec2f,
  fitPrev: vec2f,
  screenFlags: vec4f,
  lens0Rect: vec4f,
  lens0Style: vec4f,
  lens1Rect: vec4f,
  lens1Style: vec4f,
};
`;

/** Float offsets into the `Frame` uniform buffer (kept in exact step with WGSL). */
export const FRAME = {
  cam: 2,
  cornerParams: 32,
  dpr: 6,
  elong: 14,
  exposure: 18,
  fitCur: 40,
  fitPrev: 42,
  glassHalf: 26,
  glowColor: 28,
  glowStrength: 31,
  ipadCenter: 20,
  ipadCos: 22,
  ipadSin: 23,
  lens0Rect: 48,
  lens0Style: 52,
  lens1Rect: 56,
  lens1Style: 60,
  maskRect: 36,
  maxShade: 10,
  maxSun: 11,
  pointer: 16,
  previewReady: 19,
  reducedMotion: 7,
  scale: 4,
  screenFlags: 44,
  screenHalf: 24,
  sunDir: 12,
  texturesReady: 15,
  time: 5,
  viewport: 0,
  worldSize: 8,
} as const;

export const FRAME_FLOATS = 64;

const COMMON_SDF_AND_NOISE = /* wgsl */ `
fn hash1(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

fn hash3(p: vec2f) -> vec3f {
  let q = vec3f(
    dot(p, vec2f(127.1, 311.7)),
    dot(p, vec2f(269.5, 183.3)),
    dot(p, vec2f(419.2, 371.9))
  );
  return fract(sin(q) * 43758.5453);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash1(i);
  let b = hash1(i + vec2f(1.0, 0.0));
  let c = hash1(i + vec2f(0.0, 1.0));
  let d = hash1(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbm2(p: vec2f) -> f32 {
  let rot = mat2x2f(vec2f(0.8, 0.6), vec2f(-0.6, 0.8));
  return 0.65 * vnoise(p) + 0.35 * vnoise(rot * p * 2.03 + vec2f(17.3, 9.2));
}

fn sdRoundBox(p: vec2f, b: vec2f, r: f32) -> f32 {
  let cr = min(r, min(b.x, b.y));
  let q = abs(p) - b + vec2f(cr);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - cr;
}

fn sdRoundBoxNormal(p: vec2f, b: vec2f, r: f32, eps: f32) -> vec2f {
  let e = vec2f(eps, 0.0);
  let gx = sdRoundBox(p + e.xy, b, r) - sdRoundBox(p - e.xy, b, r);
  let gy = sdRoundBox(p + e.yx, b, r) - sdRoundBox(p - e.yx, b, r);
  let g = vec2f(gx, gy);
  let len = length(g);
  return select(vec2f(0.0, -1.0), g / len, len > 1e-5);
}
`;

export const FLOOR_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${COMMON_SDF_AND_NOISE}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var shadeTex: texture_2d<f32>;
@group(0) @binding(2) var sunTex: texture_2d<f32>;
@group(0) @binding(3) var previewTex: texture_2d<f32>;
@group(0) @binding(4) var anisoSamp: sampler;
@group(0) @binding(5) var linSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VOut;
  o.pos = vec4f(xy, 0.0, 1.0);
  return o;
}

fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

// Organic multi-lobed maple/fern leaf cluster silhouettes for the ~1.8 m
// understory canopy (solar penumbra ~16 mm = 40 world px at 0.40 mm/px).
fn understoryLeafOcclusion(p: vec2f, cell: f32, t: f32, gust: f32, seed: f32) -> f32 {
  let g = p / cell;
  let id = floor(g);
  let f = g - id;
  var occ = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let o = vec2f(f32(i), f32(j));
      let h = hash3(id + o + vec2f(seed, seed * 1.91));
      // Leave natural clearings between leaf clusters.
      if (h.z < 0.34) {
        continue;
      }
      // Sway 12-28 world px in slow breathing woodland breeze.
      let swayAmp = (12.0 + 16.0 * h.x) * gust / cell;
      let sway = vec2f(
        sin(t * (0.48 + 0.32 * h.x) + h.y * 6.2831),
        cos(t * (0.39 + 0.28 * h.y) + h.x * 6.2831)
      ) * swayAmp;
      let center = o + 0.18 + 0.64 * h.xy + sway;
      let rel = (f - center) * cell;
      let theta = atan2(rel.y, rel.x) + h.z * 6.2831 + 0.09 * sin(t * 0.55 + h.x * 11.0);
      // 3 to 5 organic maple/fern lobes around an elongated phyllotaxis contour.
      let lobes = 3.0 + floor(fract(h.z * 11.37) * 3.0);
      let lobeShape = 0.72 + 0.24 * cos(lobes * theta) + 0.10 * cos(2.0 * lobes * theta + 0.9);
      let baseR = (42.0 + 34.0 * fract(h.z * 5.71)) * lobeShape;
      let dist = length(rel) - baseR;
      // ~40 world px solar penumbra softness.
      let leafMask = 1.0 - smoothstep(-22.0, 22.0, dist);
      occ = max(occ, leafMask * smoothstep(0.34, 0.52, h.z));
    }
  }
  return occ;
}

// Physically scaled dual-height forest canopy transmittance (0.40 mm / world px).
fn canopyTransmittance(world: vec2f, t: f32) -> f32 {
  let sd = frame.sunDir;
  let perp = vec2f(-sd.y, sd.x);
  let ptr = frame.pointer * 12.0 * (1.0 - frame.reducedMotion);
  let w = world + ptr;
  // Stretch canopy shadows by 1 / sin(elevation) along the sun's azimuth.
  let q = vec2f(dot(w, sd) / frame.elong, dot(w, perp));

  let gust = 0.65 + 0.35 * sin(t * 0.19) * cos(t * 0.083 + 1.1);

  // Layer 1: Upper canopy (~6 m high, penumbra ~55 mm = 138 world px).
  // Broad dappled sunlit clearings across the mossy boulders & stream bed.
  let upperDrift = vec2f(sin(t * 0.14) * 26.0, cos(t * 0.11 + 0.8) * 22.0) * gust;
  let uWarp = vec2f(
    vnoise((q + upperDrift) / 560.0 + vec2f(2.1, 7.4)),
    vnoise((q + upperDrift) / 560.0 + vec2f(13.7, 3.2))
  ) * 145.0;
  let upperField = fbm2((q + upperDrift + uWarp) / 480.0 + vec2f(1.4, 3.8));
  let upperOpen = smoothstep(0.32, 0.70, upperField);

  // Layer 2: Understory maple/fern foliage (~1.8 m high, penumbra ~16 mm = 40 world px).
  let breezeWarp = vec2f(
    sin(t * 0.62 + vnoise(q / 340.0) * 6.2831),
    cos(t * 0.49 + vnoise(q / 290.0 + vec2f(5.3, 1.9)) * 6.2831)
  ) * (15.0 * gust);
  let qLeaf = q + breezeWarp;
  let leavesA = understoryLeafOcclusion(qLeaf, 210.0, t, gust, 3.7);
  let leavesB = understoryLeafOcclusion(qLeaf + vec2f(95.0, 58.0), 156.0, t * 1.12, gust, 9.2);
  let leafOcc = max(leavesA, leavesB * 0.82);

  // Slender swaying fern fronds & branch filaments across the clearing.
  let twigNoise = fbm2(qLeaf / 135.0 + vec2f(8.4, 2.7));
  let twigRidge = 1.0 - abs(twigNoise * 2.0 - 1.0);
  let branchOcc = smoothstep(0.74, 0.93, twigRidge) * 0.64;

  let understoryTrans = clamp(1.0 - max(leafOcc * 0.86, branchOcc), 0.06, 1.0);
  // Deep woodland shade contrasted with crisp dappled sun pools.
  return mix(0.035, 1.0, upperOpen * understoryTrans);
}

fn motes(world: vec2f, t: f32, parallax: f32, cell: f32, seed: f32) -> f32 {
  var p = (world - frame.cam) * parallax + frame.cam;
  p += vec2f(t * 2.8, -t * 1.9) * (0.6 + parallax);
  let g = p / cell;
  let id = floor(g);
  let f = g - id;
  let h = hash3(id + vec2f(seed, seed * 0.37));
  if (h.z < 0.62) {
    return 0.0;
  }
  let c = 0.25 + 0.5 * h.xy + 0.1 * vec2f(sin(t * 0.43 + h.x * 21.0), cos(t * 0.37 + h.y * 17.0));
  let d = length((f - c) * cell);
  let size = 0.65 + 1.05 * fract(h.z * 13.1);
  let twinkle = 0.55 + 0.45 * sin(t * (1.2 + h.y) + h.x * 31.0);
  return exp(-d * d / (size * size)) * twinkle;
}

// AgX (Troy Sobotka), fitted by Benjamin Wrensch, tuned for vibrant wet moss.
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

fn agx(c: vec3f) -> vec3f {
  let inset = mat3x3f(
    vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051),
    vec3f(0.0784335999999992, 0.878468636469772, 0.0784336),
    vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104)
  );
  var v = inset * c;
  v = clamp(log2(max(v, vec3f(1e-10))), vec3f(-12.47393), vec3f(4.026069));
  v = (v + 12.47393) / 16.500999;
  v = agxContrast(v);
  v = pow(max(v, vec3f(0.0)), vec3f(1.16));
  let l = luminance(v);
  v = l + 1.12 * (v - l);
  let outset = mat3x3f(
    vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
    vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
    vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116)
  );
  return clamp(outset * v, vec3f(0.0), vec3f(1.0));
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let frag = in.pos.xy;
  let world = frame.cam + (frag - frame.viewport * 0.5) / frame.scale;
  let uv = clamp(world / frame.worldSize, vec2f(0.0002), vec2f(0.9998));
  let t = frame.time;

  // Always sample in uniform control flow for anisotropic mipmap filtering.
  let shadeS = textureSample(shadeTex, anisoSamp, uv).rgb;
  let sunS = textureSample(sunTex, anisoSamp, uv).rgb;
  let prevS = textureSampleLevel(previewTex, linSamp, uv, 0.0).rgb;

  let shadeHi = shadeS * shadeS * frame.maxShade;
  let sunHi = sunS * sunS * frame.maxSun;

  // Instant preview fallback while 6K shade + sun WebPs finish decoding.
  let prevLin = prevS * prevS * max(frame.maxShade, 1.25);
  let shadeLo = prevLin * 0.56 * frame.previewReady;
  let sunLo = prevLin * 1.18 * frame.previewReady;

  let shadeRgb = mix(shadeLo, shadeHi, frame.texturesReady);
  let sunRgb = mix(sunLo, sunHi, frame.texturesReady);

  let rel = world - frame.ipadCenter;
  let local = vec2f(
    rel.x * frame.ipadCos + rel.y * frame.ipadSin,
    -rel.x * frame.ipadSin + rel.y * frame.ipadCos
  );
  let dGlass = sdRoundBox(local, frame.glassHalf, frame.cornerParams.y);
  let bodyHalf = frame.glassHalf + vec2f(3.48);
  let bodyCorner = frame.cornerParams.y + 3.48;
  let dBody = sdRoundBox(local, bodyHalf, bodyCorner);

  let light = canopyTransmittance(world, t);

  // Separate neutral/achromatic rock & metal from chlorophyll moss cushions.
  let rawLum = max(luminance(shadeRgb), 0.008);
  let greenExcess = (shadeRgb.g - max(shadeRgb.r, shadeRgb.b) * 0.90) / rawLum;
  let isStone = 1.0 - smoothstep(0.03, 0.19, greenExcess);
  let outsideBody = smoothstep(-0.4, 2.2, dBody);

  // Sub-millimeter crystalline basalt porosity, fracture veins & dampness for macro 2.1x zoom.
  let poreCoarse = fbm2(world * 0.55 + vec2f(4.2, 9.1));
  let poreFine = vnoise(world * 2.35 + vec2f(17.3, 5.8));
  let poreMicro = vnoise(world * 6.40 + vec2f(3.7, 29.4));
  let mineralGrain = mix(0.78, 1.20, 0.45 * poreFine + 0.35 * poreMicro + 0.20 * poreCoarse);
  let veinField = 1.0 - abs(fbm2(world / 42.0 + vec2f(11.4, 2.6)) * 2.0 - 1.0);
  let wetCrevice = smoothstep(0.68, 0.95, veinField);
  let dampMask = clamp(0.45 + 0.40 * (1.0 - poreCoarse) + 0.35 * wetCrevice, 0.0, 1.0);

  // Dark wet stream basalt vs fresh cool woodland emerald moss.
  let stoneShade = shadeRgb * vec3f(0.21, 0.25, 0.31) * mineralGrain * mix(1.0, 0.68, wetCrevice);
  let stoneSun = sunRgb * vec3f(0.25, 0.29, 0.34) * mineralGrain;
  let mossShade = shadeRgb * vec3f(0.84, 1.05, 0.94);
  let mossSun = sunRgb * vec3f(0.75, 1.06, 0.90);

  let rockWeight = isStone * outsideBody;
  let litShade = mix(mossShade, stoneShade, rockWeight);
  let litSun = mix(mossSun, stoneSun, rockWeight);
  var color = litShade + litSun * light;

  // Wet water-film specular micro-glints on sunlit basalt facets.
  let crystalCell = hash1(floor(world * 3.1));
  let wetGlint = smoothstep(0.82, 0.99, poreMicro * 0.62 + crystalCell * 0.38) * dampMask * light;
  let broadWetSheen = pow(max(0.0, 1.0 - abs(poreCoarse - 0.42) * 3.0), 2.0) * dampMask * light * 0.045;
  color += vec3f(0.86, 0.94, 1.0) * (wetGlint * 0.16 + broadWetSheen) * rockWeight;

  // Precision Space Gray anodized CNC aluminum iPad Pro rim + directional 45-deg diamond chamfer.
  let inRimBand = smoothstep(-1.2, -0.1, dGlass) * (1.0 - smoothstep(0.0, 1.1, dBody)) * isStone;
  if (inRimBand > 0.001) {
    let nRim = sdRoundBoxNormal(local, bodyHalf, bodyCorner, 0.8);
    let keySpec = pow(max(0.0, dot(nRim, -frame.sunDir)), 3.0);
    let skyFill = 0.35 + 0.65 * max(0.0, dot(nRim, normalize(vec2f(-0.35, -0.94))));
    let envLum = clamp(rawLum * 2.2, 0.35, 1.25);
    let spaceGrayBase = vec3f(0.020, 0.023, 0.028) * envLum * skyFill;
    let chamferLine = exp(-abs(dGlass - 0.85) / 0.62);
    let diamondGlint = vec3f(0.52, 0.58, 0.65) * chamferLine * (0.08 + 0.68 * keySpec * (0.35 + 0.65 * light));
    color = mix(color, spaceGrayBase + diamondGlint, inRimBand);
  }

  // Subtle iPad screen edge bounce pooling into moss tufts hugging the bezel.
  let outsidePx = max(dBody, 0.0);
  let edgeBounce = frame.glowStrength * exp(-outsidePx / 65.0) * smoothstep(0.0, 3.0, dBody);
  color += (litShade + vec3f(0.024)) * frame.glowColor * edgeBounce * 2.2;

  // Subtle sun-lit woodland spores drifting above the moss floor.
  let animWeight = 1.0 - frame.reducedMotion;
  let m = motes(world, t, 1.16, 72.0, 11.0) + 0.65 * motes(world, t * 0.82, 1.28, 98.0, 27.0);
  color += vec3f(1.0, 0.94, 0.78) * m * (0.03 + 1.1 * light * light) * animWeight;

  var out = agx(color * frame.exposure);

  // Subtle optical vignette toward the screen corners.
  let n = (frag / frame.viewport) * 2.0 - 1.0;
  out *= mix(1.0, 0.82, smoothstep(0.62, 1.52, length(n * vec2f(0.9, 1.0))));

  // Dither against 8-bit banding in deep shadowed moss & slate.
  out += (hash1(frag + fract(t) * 91.0) - 0.5) / 255.0;
  return vec4f(clamp(out, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

export const SCREEN_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${COMMON_SDF_AND_NOISE}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var curTex: texture_2d<f32>;
@group(0) @binding(2) var prevTex: texture_2d<f32>;
@group(0) @binding(3) var maskTex: texture_2d<f32>;
@group(0) @binding(4) var anisoSamp: sampler;
@group(0) @binding(5) var linSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0)
  );
  let local = corners[i] * (frame.glassHalf + vec2f(4.0));
  let world = frame.ipadCenter + vec2f(
    local.x * frame.ipadCos - local.y * frame.ipadSin,
    local.x * frame.ipadSin + local.y * frame.ipadCos
  );
  let ndc = (world - frame.cam) * frame.scale / (frame.viewport * 0.5);
  var o: VOut;
  o.pos = vec4f(ndc.x, -ndc.y, 0.0, 1.0);
  o.world = world;
  return o;
}

const OBSIDIAN = vec3f(0.0157, 0.0196, 0.0275); // #040507

fn sampleLetterboxSafe(
  tex: texture_2d<f32>,
  uv: vec2f,
  fit: vec2f,
  hasTex: f32
) -> vec3f {
  let texUv = (uv - vec2f(0.5)) * fit + vec2f(0.5);
  let clampedUv = clamp(texUv, vec2f(0.001), vec2f(0.999));
  let sharp = textureSample(tex, anisoSamp, clampedUv).rgb;
  let echo = textureSampleLevel(tex, linSamp, clamp(texUv, vec2f(0.02), vec2f(0.98)), 4.0).rgb;
  let margin = max(abs(texUv.x - 0.5), abs(texUv.y - 0.5)) - 0.5;
  let inside = 1.0 - smoothstep(-0.0025, 0.0025, margin);
  let letterbox = OBSIDIAN + echo * 0.025;
  return mix(OBSIDIAN, mix(letterbox, sharp, inside), hasTex);
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let d = in.world - frame.ipadCenter;
  let local = vec2f(
    d.x * frame.ipadCos + d.y * frame.ipadSin,
    -d.x * frame.ipadSin + d.y * frame.ipadCos
  );
  let uv = local / (frame.screenHalf * 2.0) + vec2f(0.5);

  let slideMix = clamp(frame.cornerParams.z, 0.0, 1.0);
  let slideDir = frame.cornerParams.w;
  let invW = 1.0 / max(frame.screenHalf.x * 2.0, 1.0);
  let curUv = uv + vec2f(slideDir * 14.0 * (1.0 - slideMix) * invW, 0.0);
  let prevUv = uv + vec2f(-slideDir * 14.0 * slideMix * invW, 0.0);

  // Sample all textures in uniform control flow.
  let curRgb = sampleLetterboxSafe(curTex, curUv, frame.fitCur, frame.screenFlags.x);
  let prevRgb = sampleLetterboxSafe(prevTex, prevUv, frame.fitPrev, frame.screenFlags.y);

  let muv = (in.world - frame.maskRect.xy) / max(frame.maskRect.zw, vec2f(1.0));
  let inMaskRect = step(0.0, muv.x) * step(muv.x, 1.0) * step(0.0, muv.y) * step(muv.y, 1.0);
  let maskSample = textureSampleLevel(maskTex, linSamp, clamp(muv, vec2f(0.0), vec2f(1.0)), 0.0).r;
  let maskCov = mix(1.0, maskSample * inMaskRect, frame.screenFlags.z);

  let aa = max(0.75 / frame.scale, 0.35);
  let dGlass = sdRoundBox(local, frame.glassHalf, frame.cornerParams.y);
  let inGlass = 1.0 - smoothstep(-aa, aa, dGlass);
  let dScreen = sdRoundBox(local, frame.screenHalf, frame.cornerParams.x);
  let inScreen = 1.0 - smoothstep(-aa, aa, dScreen);

  // Active Liquid Retina XDR screen with smooth iPadOS crossfade & slide glide.
  var screenColor = mix(prevRgb, curRgb, slideMix) * frame.screenFlags.w;

  // Subtle translucent white iPadOS Home Indicator bar near bottom edge.
  let homePos = local - vec2f(0.0, frame.screenHalf.y - 9.0);
  let dHome = sdRoundBox(homePos, vec2f(58.0, 1.65), 1.65);
  let homeMask = (1.0 - smoothstep(-aa, aa, dHome)) * inScreen;
  screenColor = mix(screenColor, vec3f(1.0), homeMask * 0.28);

  // Unified laminated obsidian bezel + active screen.
  var surface = mix(OBSIDIAN, screenColor, inScreen);

  // Subtle ~1.2% low-reflectance AR glass coating across unified bezel + screen.
  let parallax = frame.pointer * 24.0 * (1.0 - frame.reducedMotion) + (frame.cam - frame.ipadCenter) * 0.06;
  let reflCoord = (local + parallax) / 260.0;
  let normLocal = local / max(frame.glassHalf, vec2f(1.0));
  let diagSweep = smoothstep(0.12, 0.96, 0.50 - dot(normLocal, vec2f(0.56, 0.83)) * 0.42);
  let skyStreak = 0.55 + 0.45 * fbm2(reflCoord * 2.1 + vec2f(2.4, 5.1));
  let canopyRefl = diagSweep * skyStreak;
  surface += canopyRefl * vec3f(0.008, 0.015, 0.018);

  // Delicate directional 2.5D curved cover-glass meniscus at the Space Gray chamfer.
  let nEdge = sdRoundBoxNormal(local, frame.glassHalf, frame.cornerParams.y, 1.0);
  let keySpec = pow(max(0.0, dot(nEdge, -frame.sunDir)), 3.2);
  let meniscus = exp(-abs(dGlass + 0.62) / 0.46) * (0.010 + 0.13 * keySpec);
  surface += vec3f(0.76, 0.86, 0.92) * meniscus;

  let cov = inGlass * maskCov;
  return vec4f(clamp(surface, vec3f(0.0), vec3f(1.0)) * cov, cov);
}
`;

export const MIPMAP_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  return textureSampleLevel(src, samp, in.uv, 0.0);
}
`;

export const DOWNSAMPLE_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src, 0));
  let h = 0.5 / max(dims, vec2f(1.0));
  let c0 = textureSampleLevel(src, samp, in.uv + vec2f(-h.x, -h.y), 0.0);
  let c1 = textureSampleLevel(src, samp, in.uv + vec2f(h.x, -h.y), 0.0);
  let c2 = textureSampleLevel(src, samp, in.uv + vec2f(-h.x, h.y), 0.0);
  let c3 = textureSampleLevel(src, samp, in.uv + vec2f(h.x, h.y), 0.0);
  return (c0 + c1 + c2 + c3) * 0.25;
}
`;

const makeBlurWgsl = (axisExpr: string) => /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

// 17-tap Gaussian (sigma ~ 4.2 at 1/4 res) in 9 bilinear hardware taps.
@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src, 0));
  let stepUv = ${axisExpr} / max(dims, vec2f(1.0));
  var acc = textureSampleLevel(src, samp, in.uv, 0.0) * 0.09920;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 1.47876, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 1.47876, 0.0)
  ) * 0.18499;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 3.45056, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 3.45056, 0.0)
  ) * 0.13989;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 5.42270, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 5.42270, 0.0)
  ) * 0.08459;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 7.39538, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 7.39538, 0.0)
  ) * 0.04092;
  return acc;
}
`;

export const BLUR_H_WGSL = makeBlurWgsl("vec2f(1.0, 0.0)");
export const BLUR_V_WGSL = makeBlurWgsl("vec2f(0.0, 1.0)");

export const COMPOSITE_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${COMMON_SDF_AND_NOISE}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var sceneTex: texture_2d<f32>;
@group(0) @binding(2) var frostedTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VOut;
  o.pos = vec4f(xy, 0.0, 1.0);
  return o;
}

fn sampleChromatic(tex: texture_2d<f32>, uv: vec2f, disp: vec2f) -> vec3f {
  let uvR = clamp(uv + disp, vec2f(0.001), vec2f(0.999));
  let uvG = clamp(uv, vec2f(0.001), vec2f(0.999));
  let uvB = clamp(uv - disp, vec2f(0.001), vec2f(0.999));
  let r = textureSampleLevel(tex, linSamp, uvR, 0.0).r;
  let g = textureSampleLevel(tex, linSamp, uvG, 0.0).g;
  let b = textureSampleLevel(tex, linSamp, uvB, 0.0).b;
  return vec3f(r, g, b);
}

fn applyGlassLens(
  baseColor: vec3f,
  fragCss: vec2f,
  uv: vec2f,
  viewportCss: vec2f,
  rect: vec4f,
  style: vec4f
) -> vec3f {
  if (style.w < 0.5 || rect.z <= 1.0 || rect.w <= 1.0) {
    return baseColor;
  }

  let halfSize = rect.zw * 0.5;
  let center = rect.xy + halfSize;
  let p = fragCss - center;
  let radius = min(style.x, min(halfSize.x, halfSize.y));
  let d = sdRoundBox(p, halfSize, radius);

  // Quick reject well beyond drop-shadow reach.
  if (d > 84.0) {
    return baseColor;
  }

  var color = baseColor;

  // Soft outer elevation drop shadow + tight contact shadow around the glass lens.
  let dShadow = sdRoundBox(p - vec2f(0.0, 12.0), max(halfSize - vec2f(2.0), vec2f(1.0)), max(radius - 2.0, 1.0));
  let outerMask = smoothstep(-1.5, 1.5, d);
  let softShadow = 0.34 * exp(-max(dShadow, 0.0) / 19.0) * outerMask;
  let contactShadow = 0.20 * exp(-max(d, 0.0) / 3.5) * smoothstep(-0.5, 1.0, d);
  color *= 1.0 - clamp(softShadow + contactShadow, 0.0, 0.52);

  if (d > 1.2) {
    return color;
  }

  // Inside the curved Liquid Glass lens.
  let inset = max(0.0, -d);
  let bevelWidth = max(style.y, 2.0);
  let refractStrength = style.z;
  let grad = sdRoundBoxNormal(p, halfSize, radius, 0.75);

  let tEdge = clamp(1.0 - inset / bevelWidth, 0.0, 1.0);
  let edgeFactor = pow(tEdge, 2.0);

  // Interior dome magnification + broad curved-bevel Snell radial pull.
  let domePull = -p * 0.026;
  let bevelPull = -grad * (edgeFactor * refractStrength);
  let refractedUv = clamp(uv + (bevelPull + domePull) / viewportCss, vec2f(0.001), vec2f(0.999));

  // RGB chromatic prism dispersion along the curved glass lip (+/-3.4 CSS px).
  let disp = grad * (pow(tEdge, 1.85) * 3.4) / viewportCss;
  let frostedRgb = sampleChromatic(frostedTex, refractedUv, disp * 0.45);
  let sharpRgb = sampleChromatic(sceneTex, refractedUv, disp * 1.15);

  // Crystal-clear optical lip bending sharp moss/boulders vs frosted legible interior.
  let sharpMix = pow(edgeFactor, 1.28) * 0.92;
  var glassCol = mix(frostedRgb, sharpRgb, sharpMix);

  // 1.65x chroma saturation boost so emerald moss & sunlit stone glow through.
  let luma = dot(glassCol, vec3f(0.2126, 0.7152, 0.0722));
  glassCol = clamp(vec3f(luma) + (glassCol - vec3f(luma)) * 1.65, vec3f(0.0), vec3f(1.0));

  // Translucent dark-crystal tint (~0.28 alpha) keeping crisp legibility while showing refraction.
  let verticalFrac = clamp(p.y / max(halfSize.y, 1.0) * 0.5 + 0.5, 0.0, 1.0);
  let tintAlpha = mix(0.24, 0.33, verticalFrac) * (1.0 - 0.38 * sharpMix);
  let crystalTint = vec3f(10.0 / 255.0, 16.0 / 255.0, 13.0 / 255.0);
  glassCol = mix(glassCol, crystalTint, tintAlpha);

  // Directional Fresnel specular rim (sunlit upper-left white-emerald -> mid -> lower-right bounce).
  let lightDir = normalize(vec2f(-0.72, -0.69));
  let ndotl = dot(grad, lightDir);
  let upperSpec = pow(max(0.0, ndotl), 1.8);
  let lowerBounce = pow(max(0.0, -ndotl), 2.2);
  let rimStrength = 0.12 + 0.43 * upperSpec + 0.18 * lowerBounce;
  let rimColor = mix(vec3f(0.92, 0.99, 0.95), vec3f(0.74, 0.96, 0.84), lowerBounce);

  // Crisp 1.0 px anti-aliased inner specular rim + subtle inner top sheen.
  let rimBand = smoothstep(2.1, 0.9, inset) * smoothstep(0.0, 0.6, inset);
  let innerSheen = exp(-inset / 14.0) * upperSpec * 0.085;
  glassCol = mix(glassCol, rimColor, clamp(rimBand * rimStrength + innerSheen, 0.0, 0.72));

  // Delicate dark outer hairline right on the glass silhouette edge.
  let outerOutline = smoothstep(0.95, 0.0, inset) * 0.22;
  glassCol *= 1.0 - outerOutline;

  let lensMask = 1.0 - smoothstep(-0.65, 0.65, d);
  return mix(color, clamp(glassCol, vec3f(0.0), vec3f(1.0)), lensMask);
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let uv = in.pos.xy / frame.viewport;
  let viewportCss = frame.viewport / max(frame.dpr, 1.0);
  let fragCss = in.pos.xy / max(frame.dpr, 1.0);

  var color = textureSampleLevel(sceneTex, linSamp, uv, 0.0).rgb;
  color = applyGlassLens(color, fragCss, uv, viewportCss, frame.lens0Rect, frame.lens0Style);
  color = applyGlassLens(color, fragCss, uv, viewportCss, frame.lens1Rect, frame.lens1Style);

  return vec4f(color, 1.0);
}
`;
