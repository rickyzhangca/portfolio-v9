// Unified z = 0 bare-desk shadow plane rendered behind all cards.
// Prepended with `STUDIO_RIG_WGSL` by `desk-shadow-plane.ts` for shared
// Linear-HDR + AgX Punchy tone-mapping and horizon strip temperature constants.
// In Desk Lamp mode, draws analytic Gaussian soft shadows + contact shadows
// with multiplicative light transmission. In Nocturne Backlit Mode, renders
// the physical matte architectural linoleum / obsidian desk mat with
// anti-aliased 2-octave micro-grain, grazing horizon strip sheen falling off
// into #06070a void, crisp dark contact AO, smooth long low-angle shadows
// (zero outer colour smudges on the desk), AgX tonemapping, and IGN dither.
// All coordinates are in viewport CSS px ("screen px").

const MAX_DESK_CASTERS = 64u;

struct DeskCaster {
  // xy: center in screen px, zw: oriented half-size in screen px.
  box: vec4f,
  // xy: orientation (cosA, sinA), z: corner radius in screen px, w: opacity * depth.
  axes: vec4f,
  // x: bottomZ, y: topZ, z: extraLift (above rest, for contact fade), w: glass (0 opaque, 1 frosted glass).
  heights: vec4f,
  // xyz: backlit caustic sRGB tint (0..1), w: caustic strength (0 = none, 1 = active).
  caustic: vec4f,
}

struct Globals {
  // xy: viewport size in screen px, z: active caster count, w: intensity (0..1 fade).
  viewport: vec4f,
  // xyz: primary light position in screen px (z = effectiveHeightPx), w: cameraScale.
  light: vec4f,
  // x: nocturneMix (0..1), y: nocturneGlow (0..2), z: horizon azimuth radians,
  // w: render pass (0 = final picture, 1 = shading normals as colour).
  nocturne: vec4f,
  // xy: camera origin in screen px (world-locks desk micro-grain),
  // zw: horizon strip colour-temperature tint (red, green).
  desk: vec4f,
  // xyz: horizon strip endpoint A in screen px (z = nocturneElevationPx),
  // w: horizon strip colour-temperature tint (blue).
  stripA: vec4f,
  // xyz: horizon strip endpoint B in screen px (z = nocturneElevationPx), w: unused.
  stripB: vec4f,
  casters: array<DeskCaster, 64>,
}

@group(0) @binding(0) var<uniform> g: Globals;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) screen: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.screen = corner * g.viewport.xy;
  return out;
}

// Shadows shift subtly in colour temperature with lamp proximity: warmer
// desk bounce fills shadows directly under the pool, while distant shadows
// settle into deeper cool nocturnal slate matching the outer room ambient.
const SHADOW_TINT_NEAR = vec3f(0.145, 0.142, 0.19);
const SHADOW_TINT_FAR = vec3f(0.085, 0.125, 0.245);
const SHADOW_DEPTH = 1.16;
// Frosted emerald glass transmits a deep forest-green tinted shadow rather
// than pure cool grey (kept dark so it reads as tinted shadow, not a glow).
const GLASS_TRANSMISSION_SCALE = 0.80;
const GLASS_SHADOW_TINT = vec3f(0.04, 0.25, 0.19);
// Deep nocturnal void linear radiance (maps cleanly to #06070a through AgX).
const NOCTURNE_VOID_LINEAR = vec3f(0.0022, 0.0026, 0.0036);
const CONTACT_OPACITY = 0.20;
const CONTACT_BLUR = 3.0;
const CONTACT_FADE = 0.15;
const CONTACT_SPREAD = 0.6;

fn fastErf(x: f32) -> f32 {
  let s = select(-1.0, 1.0, x >= 0.0);
  let x2 = x * x;
  let k = 0.14001229 * x2;
  return s * sqrt(max(1.0 - exp(-x2 * (1.27323954 + k) / (1.0 + k)), 0.0));
}

fn sdRoundBox(p: vec2f, halfSize: vec2f, radius: f32) -> f32 {
  let r = min(radius, min(halfSize.x, halfSize.y));
  let q = abs(p) - (halfSize - vec2f(r));
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

fn casterLocal(point: vec2f, caster: DeskCaster) -> vec2f {
  let d = point - caster.box.xy;
  return vec2f(
    d.x * caster.axes.x + d.y * caster.axes.y,
    -d.x * caster.axes.y + d.y * caster.axes.x,
  );
}

// How much of a soft light a caster hides at `point`, for a Gaussian penumbra
// of `sigma`. A box-like caster uses the exact convolution of its rectangle,
// which is separable: at a corner only a quarter of the light is hidden, so
// corners fade round. erf of the signed distance (kept for round casters,
// where it is close to exact) hides half at a corner as along an edge, and
// boxes got a stamped-out, square-cornered shadow.
fn casterCoverage(point: vec2f, caster: DeskCaster, sigma: f32) -> f32 {
  let local = casterLocal(point, caster);
  let half = caster.box.zw;
  let k = 0.70710678 / max(sigma, 0.5);
  let rect = 0.25
    * (fastErf((half.x - local.x) * k) + fastErf((half.x + local.x) * k))
    * (fastErf((half.y - local.y) * k) + fastErf((half.y + local.y) * k));
  let roundness = clamp(caster.axes.z / max(min(half.x, half.y), 1.0) * 2.0, 0.0, 1.0);
  if (roundness <= 0.001) {
    return clamp(rect, 0.0, 1.0);
  }
  let sd = sdRoundBox(local, half, caster.axes.z);
  let energy = fastErf(half.x * k) * fastErf(half.y * k);
  let rounded = 0.5 * (1.0 - fastErf(sd * k)) * energy;
  return clamp(mix(rect, rounded, roundness), 0.0, 1.0);
}

fn shadowCoverageAt(
  p: vec2f,
  lamp: vec3f,
  caster: DeskCaster,
  h: f32,
  maxReachMult: f32,
  nocturne: f32,
) -> f32 {
  let toLamp = lamp.xy - p;
  let dist = length(toLamp);
  let dir = toLamp / max(dist, 0.0001);
  let rawReach = dist * h / max(lamp.z - h, 1.0);
  let reach = min(rawReach, h * maxReachMult);
  let q = p + dir * reach;
  let sigma = max(
    1.5 + h * (0.45 + nocturne * 0.16) + reach * (0.15 + nocturne * 0.06),
    1.0,
  );
  return casterCoverage(q, caster, sigma);
}

// Trig-free hash for world-locked procedural matte linoleum desk micro-grain.
fn deskHash(cell: vec2f) -> f32 {
  var p3 = fract(vec3f(cell.x, cell.y, cell.x) * 0.1031);
  p3 += vec3f(dot(p3, p3.yzx + vec3f(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

// Smooth C1 value noise with analytic 2D gradient: vec3f(value, dVal/dx, dVal/dy).
fn deskNoiseGrad(pos: vec2f) -> vec3f {
  let i = floor(pos);
  let f = fract(pos);
  let u = f * f * (3.0 - 2.0 * f);
  let du = 6.0 * f * (1.0 - f);
  let a = deskHash(i);
  let b = deskHash(i + vec2f(1.0, 0.0));
  let c = deskHash(i + vec2f(0.0, 1.0));
  let d = deskHash(i + vec2f(1.0, 1.0));
  let ab = b - a;
  let ac = c - a;
  let abcd = a - b - c + d;
  let val = a + ab * u.x + ac * u.y + abcd * u.x * u.y;
  let gx = (ab + abcd * u.y) * du.x;
  let gy = (ac + abcd * u.x) * du.y;
  return vec3f(val, gx, gy);
}

// Evaluates one Gauss-Legendre horizon strip tap on the micro-textured z = 0 desk mat.
fn deskStripTap(
  p: vec2f,
  nDesk: vec3f,
  tapPos: vec3f,
  t: f32,
  weight: f32,
  vpSpan: f32,
) -> vec3f {
  let lVec = tapPos - vec3f(p, 0.0);
  let lDist = length(lVec);
  let lDir = lVec / max(lDist, 0.0001);
  let ndl = max(dot(nDesk, lDir), 0.0);
  if (ndl <= 0.0) {
    return vec3f(0.0);
  }
  let atten = 1.0 / (1.0 + rigSafePow(lDist / (vpSpan * 0.44), 2.05));
  let halfVec = normalize(lDir + vec3f(0.0, 0.0, 1.0));
  let ndh = max(dot(nDesk, halfVec), 0.0);
  // Broad matte linoleum GGX lobe (roughness ~0.60, a = 0.36) catches subtle
  // micro-grain grazing sheen near the horizon strip without plastic shine.
  let a2 = 0.36 * 0.36;
  let dDenom = ndh * ndh * (a2 - 1.0) + 1.0;
  let ggx = a2 / max(RIG_PI * dDenom * dDenom, 0.0001);
  let tint = mix(RIG_STRIP_COOL, RIG_STRIP_WARM, t) * vec3f(g.desk.zw, g.stripA.w);
  return tint * (weight * atten * (ndl * 0.048 + ggx * ndl * 0.015));
}

// Interleaved gradient noise dither (+/-0.6 LSB in 8-bit sRGB) prevents dark banding.
fn ignDither(fragCoord: vec2f) -> f32 {
  let n = fract(52.9829189 * fract(dot(fragCoord, vec2f(0.06711056, 0.00583715))));
  return (n - 0.5) * (1.2 / 255.0);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  // Normals pass: the desk is one flat plane facing straight up, and shadows
  // are lighting, not geometry, so none are drawn.
  if (abs(g.nocturne.w - 1.0) < 0.5) {
    return vec4f(rigNormalColor(vec3f(0.0, 0.0, 1.0)), 1.0);
  }
  // Albedo: no light, so no shadows. Height: the desk is z = 0. Occlusion
  // keeps the shadows, which are what it shows (below).
  if (abs(g.nocturne.w - 3.0) < 0.5) {
    return vec4f(0.0);
  }
  if (abs(g.nocturne.w - 5.0) < 0.5) {
    return vec4f(rigHeightColor(0.0), 1.0);
  }
  let p = in.screen;
  let scale = max(g.light.w, 0.01);
  // Compute world-locked desk coordinates and Nyquist filter width in uniform
  // control flow so fwidth never violates WebGPU uniformity rules.
  let worldP = (p - g.desk.xy) / scale;
  let fw = fwidth(worldP);
  let pxStep = max(max(fw.x, fw.y), 0.001);

  let lamp = g.light.xyz;
  let count = min(u32(g.viewport.z + 0.5), MAX_DESK_CASTERS);
  let nocturne = clamp(g.nocturne.x, 0.0, 1.0);
  let nocturneGlow = max(g.nocturne.y, 0.0);
  let maxReachMult = mix(1.6, 3.8, nocturne);
  let vpSpan = max(max(g.viewport.x, g.viewport.y), 1.0);
  let falloffSpan = mix(lamp.z * 1.9, vpSpan * 0.95, nocturne);

  var transmission = 1.0;
  var totalShadowAccum = 0.0;
  var glassShadowAccum = 0.0;
  var glassTintAccum = 0.0;

  for (var i = 0u; i < count; i++) {
    let caster = g.casters[i];
    if (caster.axes.w <= 0.001) {
      continue;
    }
    let hTop = caster.heights.y;
    if (hTop <= 0.1) {
      continue;
    }
    let hBottom = caster.heights.x;
    // Quick bounding-circle reject before evaluating SDF/erf.
    let maxReach = hTop * maxReachMult + 1.5 + hTop * (0.45 + nocturne * 0.16) + hTop * maxReachMult * 0.21;
    let boundR = length(caster.box.zw) + maxReach * 2.5 + 24.0 * scale;
    let deltaC = p - caster.box.xy;
    if (dot(deltaC, deltaC) > boundR * boundR) {
      continue;
    }

    let centerDist = length(caster.box.xy - lamp.xy);
    let falloff = 1.0 / (1.0 + pow(centerDist / max(falloffSpan, 1.0), 2.0));
    let rawOpacity = (0.1 + 0.16 * falloff) / (1.0 + hTop * 0.008) * mix(1.0, 2.35, nocturne);
    let isGlass = caster.heights.w > 0.5;

    var cov = shadowCoverageAt(p, lamp, caster, hTop, maxReachMult, nocturne);
    if (hTop - hBottom > 4.0 * scale) {
      let hMid = mix(hBottom, hTop, 0.45);
      cov = max(cov, shadowCoverageAt(p, lamp, caster, hMid, maxReachMult, nocturne));
      if (hBottom < 2.0 * scale) {
        cov = max(cov, shadowCoverageAt(p, lamp, caster, 2.0 * scale, maxReachMult, nocturne));
      }
    }
    let dirShadow = cov * rawOpacity * caster.axes.w * select(1.0, GLASS_TRANSMISSION_SCALE, isGlass);

    // Subtle ambient contact shadow under the caster's footprint.
    let extraLift = max(caster.heights.z, 0.0);
    let contactBlur = (CONTACT_BLUR + extraLift * CONTACT_SPREAD) * scale;
    let contactAlpha = CONTACT_OPACITY * mix(1.0, 2.8, nocturne) * exp(-extraLift * CONTACT_FADE) * min(caster.axes.w, 1.0);
    var contactShadow = 0.0;
    if (contactAlpha > 0.003) {
      contactShadow = casterCoverage(p, caster, max(contactBlur, 1.0)) * contactAlpha;
    }

    let combined = 1.0 - (1.0 - clamp(dirShadow, 0.0, 0.95)) * (1.0 - clamp(contactShadow, 0.0, 0.95));
    transmission *= 1.0 - combined;
    totalShadowAccum += combined;
    if (isGlass) {
      glassShadowAccum += dirShadow;
      // Smoothly tint the glass shadow's transmitted core emerald-green,
      // stronger where direct lamp light passes through the glass.
      glassTintAccum += dirShadow * (0.45 + 0.55 * falloff);
    }
  }

  let shadow = (1.0 - transmission) * g.viewport.w;
  let tinted = min(shadow * SHADOW_DEPTH, 1.0);
  let lampDist = length(p - lamp.xy);
  let lampNear = 1.0 / (1.0 + pow(lampDist / max(lamp.z * 1.6, 1.0), 2.0));
  let baseShadowTint = mix(SHADOW_TINT_FAR, SHADOW_TINT_NEAR, lampNear);
  var lampTint = baseShadowTint;
  if (glassShadowAccum > 0.0001) {
    let denom = max(totalShadowAccum, 0.0001);
    let tintMix = clamp(glassTintAccum / denom, 0.0, 1.0);
    lampTint = mix(baseShadowTint, GLASS_SHADOW_TINT, tintMix);
  }
  let lampOut = vec4f(lampTint * tinted, tinted);
  // Occlusion: a white desk under its shadows in grey, day or night (the
  // dark Nocturne desk hid them).
  if (abs(g.nocturne.w - 4.0) < 0.5) {
    return vec4f(vec3f(1.0 - min(shadow * SHADOW_DEPTH, 1.0)), 1.0);
  }
  if (nocturne <= 0.001) {
    return lampOut;
  }

  // Anti-aliased 2-octave architectural linoleum / matte anodized desk-mat grain,
  // world-locked to canvas coordinates and Nyquist-faded by fwidth during zoom.
  let freq1 = 1.0 / 6.0;
  let freq2 = 1.0 / 18.0;
  let aa1 = 1.0 - smoothstep(0.28, 0.52, pxStep * freq1);
  let aa2 = 1.0 - smoothstep(0.28, 0.52, pxStep * freq2);
  let n1 = deskNoiseGrad(worldP * freq1);
  let n2 = deskNoiseGrad(worldP * freq2 + vec2f(17.3, -9.1));
  let microSlope = n1.yz * (0.044 * aa1) + n2.yz * (0.026 * aa2);
  let nDesk = normalize(vec3f(microSlope.x, microSlope.y, 1.0));
  let albedoGrain = 1.0 + (n1.x - 0.5) * (0.08 * aa1) + (n2.x - 0.5) * (0.05 * aa2);

  // 3-point Gauss-Legendre grazing sheen from the world horizon strip [stripA, stripB],
  // falling off cleanly into deep #06070a void across the desk.
  let sA = g.stripA.xyz;
  let sB = g.stripB.xyz;
  let tap0 = mix(sA, sB, 0.11270167);
  let tap1 = mix(sA, sB, 0.5);
  let tap2 = mix(sA, sB, 0.88729833);
  let glowGain = 0.72 + 0.28 * clamp(nocturneGlow, 0.0, 2.0);
  let deskGraze = (
    deskStripTap(p, nDesk, tap0, 0.11270167, 0.27777778, vpSpan) +
    deskStripTap(p, nDesk, tap1, 0.5, 0.44444444, vpSpan) +
    deskStripTap(p, nDesk, tap2, 0.88729833, 0.27777778, vpSpan)
  ) * glowGain;

  let deskHdr =
    NOCTURNE_VOID_LINEAR * albedoGrain * (0.24 + 0.76 * transmission) +
    deskGraze * albedoGrain * transmission;

  let dither = vec3f(ignDither(in.position.xy));
  let nocturneColor = clamp(
    rigToneMapLinearToSrgb(deskHdr) + dither,
    vec3f(0.0),
    vec3f(1.0),
  );
  // Premultiplied output strictly satisfies 0 <= rgb <= alpha on all compositors.
  let nocturneOut = vec4f(nocturneColor * g.viewport.w, g.viewport.w);
  return mix(lampOut, nocturneOut, nocturne);
}
