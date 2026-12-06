// Lights the folded Tiny Toronto street map cover using its Blender Cycles
// baked crease & tent-lift maps (src/assets/folders/streetmap-crease-maps.webp).
// Single premultiplied normal-blend canvas overhanging by a small margin for
// lifted-tent edge shadows and cut-edge backlight rims.
//
// Texture channels (decoded with premultiplyAlpha: "none", colorSpaceConversion: "none"):
// - R, G: 3-panel accordion mountain/valley crease & folded-edge normals (nxy * 0.5 + 0.5)
// - B: local tenting lift z above the desk normalized [0, 1] (scaled to 4.5 local px)
// - A: Cycles valley AO (< 0.50) and stretched mountain-fold translucency (> 0.50),
//      anchored at 0.50 for flat uncreased paper.

struct MapUniforms {
  // xy: map cover size in local px (120, 272), z: intensity (0..1), w: margin in local px.
  size: vec4f,
  // xyz: lamp/horizon position in local px (z = height above surface), w: receiverZ in local px.
  light: vec4f,
  // x: corner radius in local px, yzw: unused.
  params: vec4f,
  // World-consistent StudioRig in surface-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the map.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> map: MapUniforms;

// How far in from the cover's rim the bake's fold edges stay (local px).
const COVER_FOLD_EDGE_PX: f32 = 3.0;
@group(0) @binding(1) var creaseMap: texture_2d<f32>;
@group(0) @binding(2) var creaseSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let margin = map.size.w;
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * (map.size.xy + vec2f(margin * 2.0)) - vec2f(margin);
  return out;
}

const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
// Warm amber-gold subsurface glow through thinned yellow map paper along
// stretched mountain-fold ridges in Nocturne Backlit Mode.
const RIDGE_AMBER = vec3f(1.0, 0.82, 0.36);
const CUT_EDGE_WARM = vec3f(1.0, 0.93, 0.74);
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
const MAX_TENT_LIFT = 4.5;
const PULP_WAVELENGTH = 1.9;
const PULP_HEIGHT = 0.045;

fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn noised(p: vec2f) -> vec3f {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let du = 6.0 * f * (1.0 - f);
  let a = hash(i);
  let b = hash(i + vec2f(1.0, 0.0));
  let c = hash(i + vec2f(0.0, 1.0));
  let d = hash(i + vec2f(1.0, 1.0));
  let k = a - b - c + d;
  return vec3f(
    a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
    du * vec2f(b - a + k * u.y, c - a + k * u.x),
  );
}

fn resolved(size: f32, footprint: f32) -> f32 {
  return smoothstep(1.0, 2.5, size / max(footprint, 1e-4));
}

// Subtle fine paper-pulp tooth so grazing light catches micro-grain alongside
// the Cycles accordion creases without obscuring map typography.
fn pulpSlope(p: vec2f, footprint: f32) -> vec2f {
  var slope = vec2f(0.0);
  var amplitude = 0.55;
  var wavelength = PULP_WAVELENGTH;
  var offset = vec2f(41.7, 19.3);
  for (var i = 0; i < 2; i++) {
    let n = noised(p / wavelength + offset);
    slope += amplitude * n.yz / wavelength * resolved(wavelength, footprint);
    wavelength /= 2.03;
    amplitude *= 0.5;
    offset += vec2f(17.1, 9.2);
  }
  return slope * PULP_HEIGHT;
}

fn roundedBox(p: vec2f, size: vec2f, radius: f32) -> f32 {
  let half = size * 0.5;
  let q = abs(p - half) - half + vec2f(radius);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let footprint = max(fwidth(p.x), fwidth(p.y));
  let size = map.size.xy;
  let intensity = map.size.z;
  let radius = map.params.x;
  let nocturne = clamp(map.rig.stripA.w, 0.0, 1.0);
  let nocturneGlow = max(map.rig.stripB.w, 0.0);

  let sd = roundedBox(p, size, radius);
  let coverage = clamp(0.5 - sd, 0.0, 1.0);
  let uv = clamp(p / max(size, vec2f(1.0)), vec2f(0.0), vec2f(1.0));
  let tex = textureSampleLevel(creaseMap, creaseSampler, uv, 0.0);

  // Decode V2 Cycles 6-facet origami normals, tent lift, and AO / ultra-tight
  // 2px mountain-ridge thinning (anchored at 0.50 on flat planar panels).
  // The bake folds the sheet into a 2 x 3 grid of panels, but the folded
  // booklet shows only its outermost panel: a crease down or across the
  // cover's middle is where no fold lies. Only the rim keeps the bake's
  // rounded fold edges; inside it the cover is one flat panel.
  let rimDistance = min(min(p.x, size.x - p.x), min(p.y, size.y - p.y));
  let foldEdge = 1.0 - smoothstep(COVER_FOLD_EDGE_PX, COVER_FOLD_EDGE_PX * 2.0, rimDistance);
  let nxy = (tex.rg * 2.0 - vec2f(1.0)) * foldEdge;
  let nz = sqrt(max(1.0 - dot(nxy, nxy), 0.0));
  let lift = tex.b * MAX_TENT_LIFT * foldEdge;
  let aoAndThin = mix(0.50, tex.a, foldEdge);
  let valleyAo = clamp((0.50 - aoAndThin) / 0.14, 0.0, 1.0);
  let ridgeThin = clamp((aoAndThin - 0.502) / 0.26, 0.0, 1.0);

  let pulp = pulpSlope(p, footprint);
  let n = normalize(vec3f(nxy - pulp, max(nz, 0.08)));
  let v = vec3f(0.0, 0.0, 1.0);

  let lamp = map.light.xyz;
  let toLight = lamp - vec3f(p, lift);
  let dist = length(toLight);
  let l = toLight / max(dist, 0.0001);
  let flatLight = normalize(lamp - vec3f(p, 0.0));
  let falloffSpan = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  let falloff = 1.0 / (1.0 + pow(dist / max(falloffSpan, 1.0), 2.0));
  let rShadow = evalReceiverShadowNocturne(p, map.light.w + lift, lamp, map.casters, nocturne);

  // Desk Lamp path (preserved for nocturne == 0).
  var lampTone = 1.0;
  var lampLightRgb = vec3f(0.0);
  if (nocturne < 0.999) {
    let lHorizLen = length(l.xy);
    let lDir = l.xy / max(lHorizLen, 1e-4);
    let grazing = smoothstep(0.08, 0.68, 1.0 - max(l.z, 0.0));
    let halfVec = normalize(l + v);
    let nh = max(dot(n, halfVec), 0.0);
    let cutTop = (1.0 - smoothstep(0.0, 2.0, p.y)) * smoothstep(-1.0, 0.5, p.y);
    let cutRight = (1.0 - smoothstep(0.0, 2.0, size.x - p.x)) * smoothstep(-1.0, 0.5, size.x - p.x);
    let cutRim = evalCutEdgeRim(vec2f(cutRight, -cutTop), lDir, grazing, 0.0);
    let foldRim = evalCutEdgeRim(nxy * 0.72, lDir, grazing, 0.0);
    let delta = (max(dot(n, l), 0.0) - flatLight.z) * rShadow.x;
    lampTone = clamp((0.975 + delta * 1.25 * falloff) * (1.0 - valleyAo * 0.24), 0.45, 1.0);
    let lampSheen = (pow(nh, 34.0) * 0.16 + pow(nh, 10.0) * 0.045)
      * (0.35 + 0.95 * ridgeThin)
      * falloff
      * rShadow.x;
    let lampEdgeCatch = (cutRim * 0.16 + foldRim * 0.07) * falloff * rShadow.x;
    lampLightRgb = LAMP_COLOR * (lampSheen + lampEdgeCatch);
  }

  // Nocturne 2-light dark-studio Linear-HDR + AgX path calibrated to relaxed
  // resting paper facets (nx ≈ ±0.018) and localized 1.2px crease curls
  // (±0.27): keeps the yellow litho-printed map warm and cohesive (0.52-0.78
  // transmission, subtle ~12% facet steps, crisp crease ridges, zero vertical
  // black cliff) with fine offset-paper pulp tooth and refined single-sided rim.
  var nocturneTone = lampTone;
  var nocturneSpec = lampLightRgb;
  if (nocturne > 0.001 && coverage > 0.001) {
    let nRaking = normalize(vec3f(nxy * 1.15 - pulp, max(nz, 0.12)));
    let studio = evalNocturneIrradiance(
      p,
      map.light.w + lift,
      nRaking,
      v,
      map.rig,
      0.48,
      vec3f(0.038),
      rShadow.x,
    );
    let stripMid = (map.rig.stripA.xyz + map.rig.stripB.xyz) * 0.5;
    let toStrip = normalize(stripMid - vec3f(p, lift));
    // Subtle directional facet step (~10-12%) across the relaxed resting panels
    // while keeping crease curls tactile and preventing any 50/50 vertical cliff.
    let facetStep = 1.0 + clamp(dot(nxy, toStrip.xy) * 12.0, -0.18, 0.18);
    let baseLin = studio.diffuse * facetStep * (1.0 - valleyAo * 0.30) * 1.28;
    let baseSrgb = rigToneMapLinearToSrgb(baseLin);
    nocturneTone = clamp(dot(baseSrgb, vec3f(0.2126, 0.7152, 0.0722)), 0.52, 0.78);

    // Subtle directional mountain-ridge paper highlight strictly along 1.2px
    // mountain crease apexes.
    let ridgeDir = 0.35 + 0.65 * clamp(dot(-n.xy, toStrip.xy) * 0.5 + 0.5, 0.0, 1.0);
    let ridgeScale = min(
      ridgeThin * 0.10 * ridgeDir * clamp(nocturneGlow, 0.0, 2.0) * (0.35 + 0.65 * rShadow.x),
      0.12,
    );
    let ridgeHdr = rigSrgbToLinear(RIDGE_AMBER) * ridgeScale;

    // Refined 1px single-sided cut/spine rim strictly along horizon-facing
    // edges (exact 0.0 on opposite top/right edges).
    let edgeBand = smoothstep(-1.15, -0.10, sd) * coverage;
    var cutRimHdr = vec3f(0.0);
    if (edgeBand > 0.001) {
      let eps = 0.45;
      let edgeGrad = vec2f(
        roundedBox(p + vec2f(eps, 0.0), size, radius) - roundedBox(p - vec2f(eps, 0.0), size, radius),
        roundedBox(p + vec2f(0.0, eps), size, radius) - roundedBox(p - vec2f(0.0, eps), size, radius),
      );
      cutRimHdr = evalDirectionalCutRim(edgeGrad, p, map.light.w + lift, map.rig, rShadow.x)
        * edgeBand
        * rigSrgbToLinear(CUT_EDGE_WARM)
        * 0.62;
    }

    let addedHdr = studio.specular * (0.48 + 0.42 * ridgeThin) + ridgeHdr + cutRimHdr;
    nocturneSpec = max(
      rigToneMapLinearToSrgb(baseLin + addedHdr) - baseSrgb,
      vec3f(0.0),
    );
  }

  let tone = mix(lampTone, nocturneTone, nocturne);
  let litAdded = mix(lampLightRgb, nocturneSpec, nocturne);
  let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);

  let paperDark = (1.0 - tone) * intensity;
  let neighborDark = min(rShadow.y * intensity * SHADOW_DEPTH, 1.0);
  let darkOnPaper = clamp(1.0 - (1.0 - paperDark) * (1.0 - neighborDark), 0.0, 1.0);
  let lightRgb = clamp(litAdded * intensity, vec3f(0.0), vec3f(1.0));
  let lightBright = max(lightRgb.r, max(lightRgb.g, lightRgb.b));
  let onPaperAlpha = clamp(max(darkOnPaper, lightBright), 0.0, 1.0);
  let onPaperRgb = min(
    lightRgb + shadowTint * (neighborDark * (1.0 - lightBright)),
    vec3f(onPaperAlpha),
  );

  // Subtle lifted-tent edge shadow in the overhang margin from the Cycles
  // height field (strongest under the central mountain tent peak).
  let margin = map.size.w;
  let maxReachMult = mix(1.6, 3.8, nocturne);
  let toward = lamp.xy - p;
  let towardLen = length(toward);
  let softness = 1.0 + lift * (0.65 + nocturne * 0.25);
  let reach = min(
    min(towardLen * lift / max(lamp.z - lift, 1.0), lift * maxReachMult),
    max(margin - softness - 1.5, 0.0),
  );
  let shift = toward * reach / max(towardLen, 0.0001);
  let occluded = smoothstep(softness, -softness, roundedBox(p + shift, size, radius));
  let marginFade = 1.0 - smoothstep(max(margin - 3.5, 0.0), margin, max(sd, 0.0));
  let tentShadow = occluded
    * marginFade
    * smoothstep(0.05, 1.8, lift)
    * mix(0.08 + 0.16 * falloff, 0.26 + 0.30 * falloff, nocturne)
    * intensity;
  let offShadow = (1.0 - coverage) * min(tentShadow * SHADOW_DEPTH, 1.0);
  let offAlpha = clamp(offShadow, 0.0, 1.0);
  let offRgb = shadowTint * offAlpha;

  let alpha = clamp(onPaperAlpha * coverage + offAlpha, 0.0, 1.0);
  let rgb = min(onPaperRgb * coverage + offRgb, vec3f(alpha));
  return vec4f(rgb, alpha);
}
