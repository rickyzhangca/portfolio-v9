// Unified z = 0 bare-desk shadow plane rendered behind all cards.
// Draws analytic Gaussian soft shadows + contact shadows for every plane-owned
// desk caster in one fullscreen quad pass with multiplicative light
// transmission, eliminating double shadows when elevated cards cross lower ones.
// All coordinates are in viewport CSS px ("screen px").

const MAX_DESK_CASTERS = 64u;

struct DeskCaster {
  // xy: center in screen px, zw: oriented half-size in screen px.
  box: vec4f,
  // xy: orientation (cosA, sinA), z: corner radius in screen px, w: opacity * depth.
  axes: vec4f,
  // x: bottomZ, y: topZ, z: extraLift (above rest, for contact fade), w: glass (0 opaque, 1 frosted glass).
  heights: vec4f,
}

struct Globals {
  // xy: viewport size in screen px, z: active caster count, w: intensity (0..1 fade).
  viewport: vec4f,
  // xyz: lamp position in screen px (z = heightPx), w: cameraScale.
  light: vec4f,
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

fn casterSdf(point: vec2f, caster: DeskCaster) -> f32 {
  let d = point - caster.box.xy;
  let local = vec2f(
    d.x * caster.axes.x + d.y * caster.axes.y,
    -d.x * caster.axes.y + d.y * caster.axes.x,
  );
  // Folders always have a full rectangular back panel (and papers when closed)
  // behind the notched front cover, so their silhouette on the desk is a clean
  // rounded rectangle with no notch cutout.
  return sdRoundBox(local, caster.box.zw, caster.axes.z);
}

fn shadowCoverageAt(
  p: vec2f,
  lamp: vec3f,
  caster: DeskCaster,
  h: f32,
) -> f32 {
  let toLamp = lamp.xy - p;
  let dist = length(toLamp);
  let dir = toLamp / max(dist, 0.0001);
  let rawReach = dist * h / max(lamp.z - h, 1.0);
  let reach = min(rawReach, h * 1.6);
  let q = p + dir * reach;
  let sd = casterSdf(q, caster);
  let sigma = max(1.5 + h * 0.45 + reach * 0.15, 1.0);
  let invSqrt2Sigma = 0.70710678 / sigma;
  let cov = 0.5 * (1.0 - fastErf(sd * invSqrt2Sigma));
  let energy = fastErf(caster.box.z * invSqrt2Sigma) * fastErf(caster.box.w * invSqrt2Sigma);
  return clamp(cov * energy, 0.0, 1.0);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let p = in.screen;
  let lamp = g.light.xyz;
  let count = min(u32(g.viewport.z + 0.5), MAX_DESK_CASTERS);
  let scale = max(g.light.w, 0.01);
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
    let maxReach = hTop * 1.6 + 1.5 + hTop * 0.45 + hTop * 0.24;
    let boundR = length(caster.box.zw) + maxReach * 2.5 + 16.0;
    let deltaC = p - caster.box.xy;
    if (dot(deltaC, deltaC) > boundR * boundR) {
      continue;
    }

    let centerDist = length(caster.box.xy - lamp.xy);
    let falloff = 1.0 / (1.0 + pow(centerDist / (lamp.z * 1.9), 2.0));
    let rawOpacity = (0.1 + 0.16 * falloff) / (1.0 + hTop * 0.008);
    let isGlass = caster.heights.w > 0.5;

    var cov = shadowCoverageAt(p, lamp, caster, hTop);
    if (hTop - hBottom > 4.0 * scale) {
      let hMid = mix(hBottom, hTop, 0.45);
      cov = max(cov, shadowCoverageAt(p, lamp, caster, hMid));
      if (hBottom < 2.0 * scale) {
        cov = max(cov, shadowCoverageAt(p, lamp, caster, 2.0 * scale));
      }
    }
    let dirShadow = cov * rawOpacity * caster.axes.w * select(1.0, GLASS_TRANSMISSION_SCALE, isGlass);

    // Subtle ambient contact shadow under the caster's footprint.
    let extraLift = max(caster.heights.z, 0.0);
    let contactBlur = (CONTACT_BLUR + extraLift * CONTACT_SPREAD) * scale;
    let contactAlpha = CONTACT_OPACITY * exp(-extraLift * CONTACT_FADE) * min(caster.axes.w, 1.0);
    var contactShadow = 0.0;
    if (contactAlpha > 0.003) {
      let cSd = casterSdf(p, caster);
      let invS = 0.70710678 / max(contactBlur, 1.0);
      contactShadow = 0.5 * (1.0 - fastErf(cSd * invS)) * contactAlpha;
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
  if (glassShadowAccum <= 0.0001) {
    return vec4f(baseShadowTint * tinted, tinted);
  }

  let denom = max(totalShadowAccum, 0.0001);
  let tintMix = clamp(glassTintAccum / denom, 0.0, 1.0);
  let finalTint = mix(baseShadowTint, GLASS_SHADOW_TINT, tintMix);
  return vec4f(finalTint * tinted, tinted);
}
