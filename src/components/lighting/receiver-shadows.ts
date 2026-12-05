import { STUDIO_RIG_WGSL } from "./studio-rig-wgsl";

export { STUDIO_RIG_WGSL } from "./studio-rig-wgsl";

/**
 * Shared WGSL helper prepended by lazy WebGPU renderers to compute analytic
 * soft shadows cast by up to 4 elevated neighbor proxies onto any lit surface.
 *
 * Kept separate from `desk-proxies.ts` so the WGSL text stays out of Home's
 * initial JS bundle and loads only with the lazy WebGPU renderers.
 */
export const RECEIVER_SHADOW_WGSL = /* wgsl */ `
struct ShadowCaster {
  // xy: center in receiver local px, zw: oriented half-size in local px.
  box: vec4f,
  // xy: local orientation (cosA, sinA), z: corner radius, w: opacity * depth (0 = unused).
  axes: vec4f,
  // x: bottomZ, y: topZ (in local px), z: shape (0 = rounded box/circle, 1 = folder), w: unused.
  heights: vec4f,
}

fn proxyErf(x: f32) -> f32 {
  let s = select(-1.0, 1.0, x >= 0.0);
  let x2 = x * x;
  let k = 0.14001229 * x2;
  return s * sqrt(max(1.0 - exp(-x2 * (1.27323954 + k) / (1.0 + k)), 0.0));
}

fn proxySdRoundBox(p: vec2f, halfSize: vec2f, radius: f32) -> f32 {
  let r = min(radius, min(halfSize.x, halfSize.y));
  let q = abs(p) - (halfSize - vec2f(r));
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Oriented signed distance to a rounded box (circles use radius = min(halfW, halfH)).
// Folders always have a solid rectangular back panel and papers behind their
// notched front cover, so their cast shadow is a clean rounded rectangle.
fn proxySdf(point: vec2f, caster: ShadowCaster) -> f32 {
  let d = point - caster.box.xy;
  let local = vec2f(
    d.x * caster.axes.x + d.y * caster.axes.y,
    -d.x * caster.axes.y + d.y * caster.axes.x,
  );
  return proxySdRoundBox(local, caster.box.zw, caster.axes.z);
}

// Soft Gaussian shadow occlusion of one caster evaluated at height h above zr.
fn proxyCoverageAt(
  p: vec2f,
  zr: f32,
  lamp: vec3f,
  caster: ShadowCaster,
  h: f32,
) -> f32 {
  let toLamp = lamp.xy - p;
  let dist = length(toLamp);
  let dir = toLamp / max(dist, 0.0001);
  let rawReach = dist * h / max(lamp.z - zr - h, 1.0);
  let reach = min(rawReach, h * 1.6);
  let q = p + dir * reach;
  let sd = proxySdf(q, caster);
  let sigma = max(1.5 + h * 0.45 + reach * 0.15, 1.0);
  let invSqrt2Sigma = 0.70710678 / sigma;
  let cov = 0.5 * (1.0 - proxyErf(sd * invSqrt2Sigma));
  // Finite-size energy conservation for small casters at large blur.
  let energy = proxyErf(caster.box.z * invSqrt2Sigma) * proxyErf(caster.box.w * invSqrt2Sigma);
  return clamp(cov * energy, 0.0, 1.0);
}

// Evaluates combined receiver occlusion from up to 4 elevated neighbor proxies.
// Returns vec2f(directVis, shadowAlpha):
// - directVis (0..1): direct lamp visibility (cuts specular, sheen, and lamp diffuse).
// - shadowAlpha (0..1): physical cool-tinted shadow opacity calibrated to match
//   DeskShadowPlane seamlessly across a card's edge.
fn evalReceiverShadow(
  p: vec2f,
  zr: f32,
  lamp: vec3f,
  casters: array<ShadowCaster, 4>,
) -> vec2f {
  let lampDist = length(lamp - vec3f(p, zr));
  let falloff = 1.0 / (1.0 + pow(lampDist / (lamp.z * 1.9), 2.0));
  var directTrans = 1.0;
  var surfaceTrans = 1.0;

  for (var i = 0; i < 4; i++) {
    let caster = casters[i];
    if (caster.axes.w <= 0.001) {
      continue;
    }
    let hTop = caster.heights.y - zr;
    if (hTop <= 0.5) {
      continue;
    }
    let hBottom = max(caster.heights.x - zr, 0.0);
    var cov = proxyCoverageAt(p, zr, lamp, caster, hTop);
    // Solid 3D objects resting near the receiver plane cast continuously from
    // their base to their top so the shadow never detaches from the object.
    if (hTop - hBottom > 4.0) {
      let hMid = mix(hBottom, hTop, 0.45);
      cov = max(cov, proxyCoverageAt(p, zr, lamp, caster, hMid));
      if (hBottom < 2.5) {
        cov = max(cov, proxyCoverageAt(p, zr, lamp, caster, 1.5));
      }
    }
    // Strong direct-light occlusion cuts metallic/glass specular cleanly.
    let directBlock = clamp(cov * (0.55 + 0.35 * falloff) * min(caster.axes.w, 1.2) / (1.0 + hBottom * 0.015), 0.0, 0.92);
    directTrans *= 1.0 - directBlock;

    // Surface darkening calibrated to match DeskShadowPlane's tone across edges.
    let dirOpacity = (0.10 + 0.16 * falloff) / (1.0 + hTop * 0.008) * caster.axes.w;
    let dirShadow = clamp(cov * dirOpacity, 0.0, 0.85);

    // Subtle contact darkening right under a resting/low-hovering card.
    let aoSigma = max(3.0 + hBottom * 0.55, 3.0);
    let aoSd = proxySdf(p, caster);
    let aoCov = 0.5 * (1.0 - proxyErf(aoSd * (0.70710678 / aoSigma)));
    let aoShadow = clamp(aoCov * 0.18 * exp(-hBottom * 0.12) * min(caster.axes.w, 1.0), 0.0, 0.5);

    let combined = 1.0 - (1.0 - dirShadow) * (1.0 - aoShadow);
    surfaceTrans *= 1.0 - combined;
  }

  return vec2f(clamp(directTrans, 0.0, 1.0), clamp(1.0 - surfaceTrans, 0.0, 0.85));
}

// Nocturne-aware receiver shadow helper with extended low-angle shadow reach.
fn evalReceiverShadowNocturne(
  p: vec2f,
  zr: f32,
  lamp: vec3f,
  casters: array<ShadowCaster, 4>,
  nocturne: f32,
) -> vec2f {
  if (nocturne <= 0.001) {
    return evalReceiverShadow(p, zr, lamp, casters);
  }
  let maxReachMult = mix(1.6, 3.8, nocturne);
  let lampDist = length(lamp - vec3f(p, zr));
  let falloffSpan = mix(lamp.z * 1.9, max(lamp.z * 6.4, 1100.0), nocturne);
  let falloff = 1.0 / (1.0 + pow(lampDist / max(falloffSpan, 1.0), 2.0));
  var directTrans = 1.0;
  var surfaceTrans = 1.0;

  for (var i = 0; i < 4; i++) {
    let caster = casters[i];
    if (caster.axes.w <= 0.001) {
      continue;
    }
    let hTop = caster.heights.y - zr;
    if (hTop <= 0.5) {
      continue;
    }
    let hBottom = max(caster.heights.x - zr, 0.0);
    let toLamp = lamp.xy - p;
    let dist = length(toLamp);
    let dir = toLamp / max(dist, 0.0001);

    var cov = 0.0;
    for (var s = 0; s < 2; s++) {
      let h = select(hTop, mix(hBottom, hTop, 0.45), s == 1);
      if (s == 1 && hTop - hBottom <= 4.0) {
        break;
      }
      let rawReach = dist * h / max(lamp.z - zr - h, 1.0);
      let reach = min(rawReach, h * maxReachMult);
      let q = p + dir * reach;
      let sd = proxySdf(q, caster);
      let sigma = max(1.5 + h * (0.45 + nocturne * 0.16) + reach * (0.15 + nocturne * 0.06), 1.0);
      let invSqrt2Sigma = 0.70710678 / sigma;
      let sampleCov = 0.5 * (1.0 - proxyErf(sd * invSqrt2Sigma));
      let energy = proxyErf(caster.box.z * invSqrt2Sigma) * proxyErf(caster.box.w * invSqrt2Sigma);
      cov = max(cov, clamp(sampleCov * energy, 0.0, 1.0));
    }

    let directBlock = clamp(cov * (0.62 + 0.32 * falloff) * min(caster.axes.w, 1.2) / (1.0 + hBottom * 0.015), 0.0, 0.94);
    directTrans *= 1.0 - directBlock;

    let dirOpacity = (0.10 + 0.16 * falloff) * mix(1.0, 2.2, nocturne) / (1.0 + hTop * 0.008) * caster.axes.w;
    let dirShadow = clamp(cov * dirOpacity, 0.0, 0.90);

    let aoSigma = max(3.0 + hBottom * 0.55, 3.0);
    let aoSd = proxySdf(p, caster);
    let aoCov = 0.5 * (1.0 - proxyErf(aoSd * (0.70710678 / aoSigma)));
    let aoShadow = clamp(aoCov * (0.18 + 0.20 * nocturne) * exp(-hBottom * 0.12) * min(caster.axes.w, 1.0), 0.0, 0.65);

    let combined = 1.0 - (1.0 - dirShadow) * (1.0 - aoShadow);
    surfaceTrans *= 1.0 - combined;
  }

  return vec2f(clamp(directTrans, 0.0, 1.0), clamp(1.0 - surfaceTrans, 0.0, 0.92));
}

// Analytic 45° diagonal overhead rectangular dark-studio softbox reflection.
// Produces a crisp diagonal studio sheen across glossy, metallic, and frosted
// surfaces without washing out the dark obsidian desk.
fn evalStudioSoftbox(n: vec3f, v: vec3f, roughness: f32) -> f32 {
  let nn = normalize(n);
  let vv = normalize(v);
  let refl = reflect(-vv, nn);
  if (refl.z <= 0.02) {
    return 0.0;
  }
  let plane = refl.xy / refl.z;
  // 45° diagonal studio ceiling strip: elongated along (+1, +1), narrow across (-1, +1).
  let diag = vec2f(
    (plane.x + plane.y) * 0.70710678,
    (-plane.x + plane.y) * 0.70710678,
  ) - vec2f(-0.08, -0.32);
  let halfBox = vec2f(0.95, 0.22);
  let q = abs(diag) - halfBox;
  let boxDist = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
  let alpha = clamp(roughness, 0.04, 1.0);
  let blur = 0.06 + alpha * alpha * 0.65;
  let softMask = 0.5 * (1.0 - proxyErf(boxDist * (0.70710678 / blur)));
  let energy = 1.0 / (1.0 + alpha * alpha * 3.8);
  let normPos = diag / halfBox;
  let core = 0.78 + 0.22 * exp(-dot(normPos, normPos) * 0.65);
  let ndv = clamp(dot(nn, vv), 0.0, 1.0);
  let fresnel = 0.35 + 0.65 * pow(1.0 - ndv, 3.0);
  return clamp(softMask * energy * core * fresnel, 0.0, 1.0);
}

// Evaluates an extended linear horizon tube light centered at keyPos
// (half-length 420px, tangent perpendicular to keyPos.xy - p) using Karis's
// representative-point specular (w) and dual-temperature grazing wrap diffuse
// (xyz: cool moonlit silver on one end blending subtly to warm tungsten-amber
// on the other for polychromatic dark-studio richness).
fn evalHorizonStripLight(
  p: vec2f,
  zr: f32,
  n: vec3f,
  v: vec3f,
  keyPos: vec3f,
  roughness: f32,
) -> vec4f {
  let nn = normalize(n);
  let vv = normalize(v);
  let pos = vec3f(p, zr);
  let toCenter2 = keyPos.xy - p;
  let centerDist2 = length(toCenter2);
  let radial = select(vec2f(-0.53, 0.848), toCenter2 / max(centerDist2, 0.0001), centerDist2 > 0.001);
  let tangent = vec2f(-radial.y, radial.x);
  let halfLen = 420.0;
  let axis = vec3f(tangent * halfLen, 0.0);

  let l0 = (keyPos - axis) - pos;
  let ld = axis * 2.0;

  // Karis closest-point-on-segment to reflection ray R for linear tube specular.
  let refl = reflect(-vv, nn);
  let rDotLd = dot(refl, ld);
  let rDotL0 = dot(refl, l0);
  let l0DotLd = dot(l0, ld);
  let ldDotLd = dot(ld, ld);
  let denom = ldDotLd - rDotLd * rDotLd;
  let tSpec = clamp((rDotL0 * rDotLd - l0DotLd) / max(denom, 0.0001), 0.0, 1.0);
  let lSpecVec = l0 + ld * tSpec;
  let lSpecDist = length(lSpecVec);
  let lSpec = lSpecVec / max(lSpecDist, 0.0001);
  let halfVec = normalize(lSpec + vv);
  let ndh = max(dot(nn, halfVec), 0.0);
  let ndlSpec = max(dot(nn, lSpec), 0.0);
  let alpha = clamp(roughness * roughness, 0.02, 1.0);
  let tubeAlpha = clamp(alpha + 18.0 / max(lSpecDist, 36.0), 0.02, 1.0);
  let a2 = tubeAlpha * tubeAlpha;
  let dDenom = ndh * ndh * (a2 - 1.0) + 1.0;
  let ggx = (a2 * a2) / max(dDenom * dDenom, 0.00001) * (alpha / tubeAlpha);
  let specAtten = 1.0 / (1.0 + pow(lSpecDist / 1150.0, 2.0));
  let spec = clamp(ggx * ndlSpec * (0.35 + 0.65 * (1.0 - clamp(roughness, 0.0, 1.0))) * specAtten, 0.0, 1.5);

  // Two-tap grazing wrap diffuse along the tube so cool-facing bevels pick up
  // moonlit silver and warm-facing bevels pick up subtle tungsten-amber.
  let coolTint = vec3f(0.90, 0.95, 1.00);
  let warmTint = vec3f(1.00, 0.91, 0.80);

  let lCoolVec = l0 + ld * 0.25;
  let lCoolDist = length(lCoolVec);
  let lCool = lCoolVec / max(lCoolDist, 0.0001);
  let ndlCool = dot(nn, lCool);
  let wrapCool = clamp((ndlCool + 0.22) / 1.22, 0.0, 1.0);
  let diffCool = (max(ndlCool, 0.0) * 0.72 + wrapCool * wrapCool * 0.28) / (1.0 + pow(lCoolDist / 1250.0, 1.8));

  let lWarmVec = l0 + ld * 0.75;
  let lWarmDist = length(lWarmVec);
  let lWarm = lWarmVec / max(lWarmDist, 0.0001);
  let ndlWarm = dot(nn, lWarm);
  let wrapWarm = clamp((ndlWarm + 0.22) / 1.22, 0.0, 1.0);
  let diffWarm = (max(ndlWarm, 0.0) * 0.72 + wrapWarm * wrapWarm * 0.28) / (1.0 + pow(lWarmDist / 1250.0, 1.8));

  let diffuse = (coolTint * diffCool + warmTint * diffWarm) * 0.5;
  return vec4f(diffuse, spec);
}

// Crisp cut-edge backlight catch for papers, stickers, and cardstock boards.
fn evalCutEdgeRim(
  edgeSlope: vec2f,
  lDir: vec2f,
  grazing: f32,
  nocturne: f32,
) -> f32 {
  let slopeLen = length(edgeSlope);
  if (slopeLen <= 0.0001) {
    return 0.0;
  }
  let edgeDir = edgeSlope / slopeLen;
  let edgeMask = clamp(slopeLen, 0.0, 1.0);
  let align = dot(edgeDir, lDir);
  let frontCatch = pow(max(align, 0.0), 1.6);
  let backWrap = pow(max(-align, 0.0), 2.4) * 0.28 * clamp(nocturne, 0.0, 1.0);
  let grazeGain = 0.35 + 0.65 * clamp(grazing, 0.0, 1.0);
  return clamp(edgeMask * (frontCatch + backWrap) * grazeGain * mix(0.45, 1.0, clamp(nocturne, 0.0, 1.0)), 0.0, 1.0);
}
`;

/**
 * Combined WGSL prelude for V2 Linear-HDR PBR + AgX + Receiver Shadow renderers.
 * Prepends both `RECEIVER_SHADOW_WGSL` and `STUDIO_RIG_WGSL` in one call so
 * lazy WebGPU renderers stay out of Home's initial JS bundle.
 */
export const buildLitShaderCode = (shaderSource: string): string =>
  `${RECEIVER_SHADOW_WGSL}\n${STUDIO_RIG_WGSL}\n${shaderSource}`;
