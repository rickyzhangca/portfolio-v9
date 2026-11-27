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
`;
