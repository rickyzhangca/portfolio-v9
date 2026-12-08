// Lights the toy time machine with the desk lamp. The car is a rendered
// photo, shot orthographically from 26 degrees off straight down towards the
// screen's bottom; alongside it come its normals (in desk space: x
// right, y down the screen, z up) and its surface (metalness, roughness,
// glass), so the lamp can slide real highlights over the steel and glass.
// Everything is in the card's untransformed CSS px ("local px").

struct Globals {
  canvasSize: vec2f,
  // 0 reproduces the plain DOM look, 1 is the full lamp.
  intensity: f32,
  // How high the car's surfaces sit above the desk, on average, in local px.
  surfaceHeight: f32,
  // xyz: lamp position in local px (z is height above the desk).
  light: vec4f,
  // The photo's rectangle in canvas px, its transparent padding included.
  rect: vec4f,
  // The unpadded photo rectangle in canvas px, for the Cycles PRT maps.
  photoRect: vec4f,
  // The car's own lights (its charge's bolts or the flash it lands in, and
  // the fire it drove through): xyz position in local px, w intensity; and
  // each one's colour.
  glowA: vec4f,
  glowAColor: vec4f,
  glowB: vec4f,
  glowBColor: vec4f,
  // World-consistent StudioRig shifted into canvas-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the car.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var linearSampler: sampler;
// Layers: 0 the photo, 1 normals, 2 surface. All premultiplied by coverage.
@group(0) @binding(2) var maps: texture_2d_array<f32>;
// Cycles PRT irradiance basis (sqrt-encoded linear irradiance / MAX_IRRADIANCE):
// layer 0: ring 0..3 (0°, 60°, 120°, 180° at 32° elevation);
// layer 1: ring 4..5 (240°, 300°), zenith (90°), ambient sky AO.
@group(0) @binding(3) var prt: texture_2d_array<f32>;
@group(0) @binding(4) var prtSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let local = corner * g.canvasSize;
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = local;
  return out;
}

const PI = 3.14159265;
const TAU = 6.2831853;
const LAMP_COLOR = vec3f(1.0, 0.96, 0.89);
// Cool room ambient tint: where warm direct light is occluded by Cycles
// self-shadows, only the cooler ambient fill remains.
const ROOM_TINT = vec3f(0.84, 0.90, 1.0);
// Matches tools/render-car-prt.py: 32° ring elevation and linear ceiling.
const PRT_RING_EL = 0.55850536;
const PRT_MAX_IRRADIANCE = 1.35;
const PRT_CLAY_ALBEDO = 0.8;
// As the MacBook's: blocked lamp light leaves the room's cooler light.
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
// Towards the camera: 26 degrees off straight up, towards the screen's bottom.
const VIEW = vec3f(0.0, 0.4383711, 0.8987940);
const DISK = array<vec2f, 12>(
  vec2f(-0.326, -0.406), vec2f(-0.840, -0.074), vec2f(-0.696, 0.457),
  vec2f(-0.203, 0.621), vec2f(0.962, -0.195), vec2f(0.473, -0.480),
  vec2f(0.519, 0.767), vec2f(0.185, -0.893), vec2f(0.507, 0.064),
  vec2f(0.896, 0.412), vec2f(-0.322, -0.933), vec2f(-0.792, -0.598),
);

fn toUv(local: vec2f) -> vec2f {
  return (local - g.rect.xy) / g.rect.zw;
}

fn inside(uv: vec2f) -> f32 {
  let s = step(vec2f(0.0), uv) * step(uv, vec2f(1.0));
  return s.x * s.y;
}

// Coverage averaged over about `radius` local px, from the mip level whose
// texels are that size.
fn blurredAlpha(local: vec2f, radius: f32) -> f32 {
  let texelsPerPx = f32(textureDimensions(maps).x) / g.rect.z;
  let lod = log2(max(radius * texelsPerPx, 1.0));
  var sum = 0.0;
  for (var i = 0; i < 12; i++) {
    let uv = toUv(local + DISK[i] * radius);
    sum += textureSampleLevel(maps, linearSampler, uv, 0, lod).a * inside(uv);
  }
  return sum / 12.0;
}

// The car's silhouette `lift` px above the desk, cast away from the lamp. At
// intensity 0 it is the plain DOM drop shadow.
fn shadowAt(p: vec2f, lift: f32, strength: f32, domBlur: f32) -> f32 {
  let lamp = g.light.xyz;
  let nocturne = clamp(g.rig.stripA.w, 0.0, 1.0);
  let projected = lamp.xy + (p - lamp.xy) * (lamp.z - lift) / max(lamp.z, lift + 1.0);
  let delta = projected - p;
  let len = length(delta);
  let maxReachMult = mix(1.6, 3.8, nocturne);
  let marginBound = max(g.photoRect.x - 24.0, lift * 1.6);
  let maxReach = mix(lift * 1.6, min(lift * maxReachMult, marginBound), nocturne);
  let lampDelta = delta * min(1.0, maxReach / max(len, 0.0001));
  let clampedLen = length(lampDelta);
  let offset = mix(vec2f(0.0, -domBlur * 0.6), lampDelta, g.intensity);
  let lampRadius = 1.5 + lift * (0.45 + nocturne * 0.14) + clampedLen * (0.15 + nocturne * 0.04);
  let radius = mix(domBlur, lampRadius, g.intensity);
  let nocturneStrength = min(strength * mix(1.0, 2.35, nocturne), 0.86);
  let opacity = mix(0.14, nocturneStrength, g.intensity);
  return blurredAlpha(p + offset, radius) * opacity;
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

// Evaluates the Cycles upper-hemisphere irradiance transfer for any unit light
// direction in desk space (x right, y down, z up), linearly interpolating the
// spherical wedge between the two nearest 60° ring lights and zenith.
fn prtAt(l: vec3f, prt0: vec4f, prt1: vec4f) -> f32 {
  var phi = atan2(l.y, l.x);
  if (phi < 0.0) {
    phi += TAU;
  }
  let sector = phi * (6.0 / TAU);
  let i0 = u32(floor(sector)) % 6u;
  let i1 = (i0 + 1u) % 6u;
  let ring = mix(prtRing(i0, prt0, prt1), prtRing(i1, prt0, prt1), fract(sector));
  let el = asin(clamp(l.z, 0.0, 1.0));
  let zMix = clamp((el - PRT_RING_EL) / (PI * 0.5 - PRT_RING_EL), 0.0, 1.0);
  return mix(ring, prt1.z, zMix);
}

// 4-tap ±0.65-texel bilinear tent filter over the 496x235 Cycles PRT maps:
// melts 8x8 AVIF DCT macroblock boundaries on smooth stainless hood and roof
// panels into continuous irradiance while staying inside the texture L1 cache.
fn samplePrtSmooth(prtUv: vec2f, layer: i32) -> vec4f {
  let invSize = vec2f(1.0) / max(vec2f(textureDimensions(prt)), vec2f(1.0));
  let d = invSize * 1.65;
  let uv0 = clamp(prtUv + vec2f(-d.x, -d.y), vec2f(0.0), vec2f(1.0));
  let uv1 = clamp(prtUv + vec2f(d.x, -d.y), vec2f(0.0), vec2f(1.0));
  let uv2 = clamp(prtUv + vec2f(-d.x, d.y), vec2f(0.0), vec2f(1.0));
  let uv3 = clamp(prtUv + vec2f(d.x, d.y), vec2f(0.0), vec2f(1.0));
  return (
    textureSample(prt, prtSampler, uv0, layer) +
    textureSample(prt, prtSampler, uv1, layer) +
    textureSample(prt, prtSampler, uv2, layer) +
    textureSample(prt, prtSampler, uv3, layer)
  ) * 0.25;
}

// Directional self-shadowing visibility derived from Cycles PRT irradiance vs
// unoccluded Lambertian, so specular glints never leak through solid panels.
fn selfVisibility(irradiance: f32, ao: f32, nl: f32) -> f32 {
  let direct = max(irradiance - ao * 0.12, 0.0);
  let ratio = direct / max(PRT_CLAY_ALBEDO * nl, 0.14);
  return smoothstep(0.03, 0.36, clamp(ratio, 0.0, 1.0));
}

// Projects the DeLorean's longitudinal brushed-steel grain (nose-to-tail along
// local X) onto the pixel's tangent plane, falling back near ±X faces.
fn brushTangent(n: vec3f) -> vec3f {
  let axis = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(n.x) > 0.99);
  return normalize(axis - n * dot(axis, n));
}

// Anisotropic GGX NDF for brushed stainless steel (`ax` tight along grain,
// `ay` wider across grain), blending smoothly into isotropic GGX on glass
// and non-metal surfaces.
fn ggxBrushed(
  n: vec3f,
  t: vec3f,
  b: vec3f,
  h: vec3f,
  alpha: f32,
  steel: f32
) -> f32 {
  let nh = dot(n, h);
  if (nh <= 0.0) {
    return 0.0;
  }
  let th = dot(t, h);
  let bh = dot(b, h);
  let ax = mix(alpha, max(alpha * 0.48, 0.02), steel);
  let ay = mix(alpha, min(alpha * 1.75, 0.95), steel);
  let tx = th / ax;
  let by = bh / ay;
  let denom = tx * tx + by * by + nh * nh;
  return 1.0 / (PI * ax * ay * denom * denom);
}

// Wide satin sheen elongated across the brushed grain, matching pow(nh, 6.0)
// in the isotropic limit.
fn brushedSheen(n: vec3f, t: vec3f, b: vec3f, h: vec3f) -> f32 {
  if (dot(n, h) <= 0.0) {
    return 0.0;
  }
  let th = dot(t, h);
  let bh = dot(b, h);
  let s = max(1.0 - th * th * 1.45 - bh * bh * 0.55, 0.0);
  return s * s * s;
}

// Local inverse-square desk illumination at z = 0 from one of the car's own
// lights, weighted by Lambertian incidence on the horizontal desk plane.
fn floorBounceAt(glow: vec4f, color: vec3f, p: vec2f) -> vec3f {
  if (glow.w <= 0.0) {
    return vec3f(0.0);
  }
  let lz = max(glow.z, 12.0);
  let toLight = vec3f(glow.xy - p, lz);
  let dist = length(toLight);
  let cosTheta = lz / max(dist, 1.0);
  let dNorm = dist / 54.0;
  let falloff = glow.w / (1.0 + dNorm * dNorm);
  return color * (falloff * cosTheta);
}

// One of the car's own lights on a point of it: a nearby, small source, so
// it falls off over about a car's width, brightening what faces it and
// sliding a tinted highlight over the steel and glass, occluded by Cycles PRT.
fn glowAt(
  glow: vec4f,
  color: vec3f,
  p: vec2f,
  n: vec3f,
  t: vec3f,
  b: vec3f,
  base: vec3f,
  metal: f32,
  roughness: f32,
  glass: f32,
  prt0: vec4f,
  prt1: vec4f
) -> vec3f {
  if (glow.w <= 0.0) {
    return vec3f(0.0);
  }
  let toLight = glow.xyz - vec3f(p, g.surfaceHeight);
  let dist = length(toLight);
  let l = toLight / max(dist, 0.0001);
  let falloff = glow.w / (1.0 + pow(dist / 90.0, 2.0));
  let h = normalize(l + VIEW);
  let nl = max(dot(n, l), 0.0);
  let lh = max(dot(l, h), 0.0);
  let alpha = roughness * roughness;
  let steel = metal * (1.0 - glass);
  let d = ggxBrushed(n, t, b, h, alpha, steel);
  let f0 = mix(vec3f(0.04), clamp(base * 1.25, vec3f(0.0), vec3f(1.0)), metal);
  let fresnel = f0 + (vec3f(1.0) - f0) * pow(1.0 - lh, 5.0);
  let prtGlow = prtAt(l, prt0, prt1);
  let vis = selfVisibility(prtGlow, prt1.w, nl);
  let glint = min(d / (4.0 * max(lh * lh, 0.1)) * nl, 24.0) * vis;
  let specular = fresnel * glint * mix(0.3, 0.4, glass);
  let sheen = brushedSheen(n, t, b, h) * nl * steel * 0.3 * vis;
  let diffuse = base * prtGlow * mix(0.68, 0.38, metal);
  return color * (diffuse + specular + sheen) * falloff;
}

// One quadrature sample of the Cycles 8-basis PRT along the Nocturne horizon
// strip [stripA, stripB], combining genuine Cycles self-shadowing with the
// balanced top-face elevation gradient and grazing bevel boost of StudioRig.
fn carPrtStripTap(
  pos: vec3f,
  n: vec3f,
  tapPos: vec3f,
  t: f32,
  weight: f32,
  screenScale: f32,
  prt0: vec4f,
  prt1: vec4f,
) -> vec3f {
  let lVec = tapPos - pos;
  let lDist = length(lVec);
  let lDir = lVec / max(lDist, 0.0001);
  let elevVec = lVec + vec3f(0.0, 0.0, 140.0 / max(screenScale, 0.25));
  let elevDir = elevVec / max(length(elevVec), 0.0001);
  let nl = max(dot(n, lDir), 0.0);
  let nlElev = max(dot(n, elevDir), 0.0);
  if (nl <= 0.0 && nlElev <= 0.0) {
    return vec3f(0.0);
  }
  let prtIrr = prtAt(lDir, prt0, prt1);
  let prtElev = prtAt(elevDir, prt0, prt1);
  let prtNorm = clamp(prtIrr / PRT_CLAY_ALBEDO, 0.0, 1.35);
  let prtElevNorm = clamp(prtElev / PRT_CLAY_ALBEDO, 0.0, 1.35);
  let distScreen = lDist * screenScale;
  let atten = 1.0 / (1.0 + rigSafePow(distScreen / 1350.0, 1.5));
  let horizAlign = max(dot(n.xy, lDir.xy), 0.0);
  let grazeBoost = 0.26 + 1.45 * rigSafePow(horizAlign, 1.25);
  let topGrad = nlElev * prtElevNorm * 0.22 * max(n.z, 0.0);
  let tint = (mix(RIG_STRIP_COOL, RIG_STRIP_WARM, t) * rigStripTint(g.rig));
  return tint * (weight * (prtNorm * nl * grazeBoost + topGrad) * atten);
}

// How far the horizon light has crossed the car's silhouette to reach p, in
// local px: the first step toward the tube that leaves the car. The lit side
// of the body glows and the far side falls away, as on the folder covers.
const CAR_EDGE_STEP = 6.0;
const CAR_EDGE_STEPS = 12;
const CAR_EDGE_REACH = 34.0;

fn carEdgeLitDistance(p: vec2f, dir: vec2f) -> f32 {
  for (var i = 1; i <= CAR_EDGE_STEPS; i++) {
    let s = f32(i) * CAR_EDGE_STEP;
    let uv = toUv(p + dir * s);
    if (textureSampleLevel(maps, linearSampler, uv, 0, 1.5).a * inside(uv) < 0.5) {
      return s - CAR_EDGE_STEP * 0.5;
    }
  }
  return f32(CAR_EDGE_STEPS) * CAR_EDGE_STEP;
}

fn coverageAt(p: vec2f) -> f32 {
  let uv = toUv(p);
  return textureSampleLevel(maps, linearSampler, uv, 0, 0.0).a * inside(uv);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let uv = toUv(p);
  let cover = inside(uv);
  let photo = textureSample(maps, linearSampler, uv, 0) * cover;
  let photoCoarse = textureSampleLevel(maps, linearSampler, uv, 0, 2.8) * cover;
  let normalTexel = textureSample(maps, linearSampler, uv, 1) * cover;
  let normalCoarse = textureSampleLevel(maps, linearSampler, uv, 1, 3.2) * cover;
  let surfaceTexel = textureSample(maps, linearSampler, uv, 2) * cover;
  let prtUv = clamp((p - g.photoRect.xy) / g.photoRect.zw, vec2f(0.0), vec2f(1.0));
  let prt0Raw = samplePrtSmooth(prtUv, 0);
  let prt1Raw = samplePrtSmooth(prtUv, 1);
  let prt0 = prt0Raw * prt0Raw * PRT_MAX_IRRADIANCE;
  let prt1 = prt1Raw * prt1Raw * PRT_MAX_IRRADIANCE;

  let a = photo.a;
  let unpremultiply = 1.0 / max(a, 0.0001);
  let baseFine = photo.rgb * unpremultiply;
  let baseCoarse = photoCoarse.rgb / max(photoCoarse.a, 0.0001);
  let surface = clamp(surfaceTexel.rgb * unpremultiply, vec3f(0.0), vec3f(1.0));
  let metal = surface.r;
  let roughness = max(surface.g, 0.05);
  let glass = surface.b;
  let steel = metal * (1.0 - glass);
  let nFine = normalize(normalTexel.rgb * unpremultiply * 2.0 - 1.0 + vec3f(0.0, 0.0, 1e-4));
  let nSmooth = normalize(
    normalCoarse.rgb / max(normalCoarse.a, 0.0001) * 2.0 - 1.0 + vec3f(0.0, 0.0, 1e-4),
  );
  // Bilateral de-faceting on flat brushed-steel hood & roof panels: melts
  // low-poly GLTF quad faceting while keeping panel seams, wipers & louvers sharp.
  let normalDelta = length(nFine - nSmooth);
  let baseDelta = length(baseFine - baseCoarse);
  let panelSmooth = steel
    * (1.0 - smoothstep(0.05, 0.18, normalDelta))
    * (1.0 - smoothstep(0.035, 0.10, baseDelta))
    * smoothstep(0.65, 0.95, normalCoarse.a);
  let base = mix(baseFine, baseCoarse, panelSmooth * 0.82);
  let n = normalize(mix(nFine, nSmooth, panelSmooth * 0.94));
  let t = brushTangent(n);
  let b = cross(n, t);
  if (rigIsNormalsPass(g.rig)) {
    return vec4f(rigNormalColor(n) * a, a);
  }
  if (rigIsClayPass(g.rig)) {
    return vec4f(rigClayColor(g.rig, n, vec3f(p, 0.0), g.light.xyz) * a, a);
  }

  let lamp = g.light.xyz;
  let nocturne = clamp(g.rig.stripA.w, 0.0, 1.0);
  let nocturneGlow = max(g.rig.stripB.w, 0.0);
  let ao = prt1.w;
  let aoNorm = clamp(ao / PRT_CLAY_ALBEDO, 0.0, 1.15);
  let rShadow = evalReceiverShadowNocturne(p, g.surfaceHeight, lamp, g.casters, nocturne);
  // The car is a top-down bake: its albedo and Cycles AO are real, but it
  // carries no height field, so the height pass shows the plane it rests at.
  if (rigIsDebugPass(g.rig)) {
    let debug = rigDebugColor(g.rig, base, min(aoNorm, 1.0) * (1.0 - rShadow.y), g.surfaceHeight);
    return vec4f(debug * a, a);
  }
  let glow = glowAt(g.glowA, g.glowAColor.rgb, p, n, t, b, base, metal, roughness, glass, prt0, prt1)
    + glowAt(g.glowB, g.glowBColor.rgb, p, n, t, b, base, metal, roughness, glass, prt0, prt1);

  // Desk Lamp path (preserved for nocturne == 0).
  var lampLit = base;
  if (nocturne < 0.999 && a > 0.0001) {
    let toLight = lamp - vec3f(p, g.surfaceHeight);
    let dist = length(toLight);
    let l = toLight / max(dist, 0.0001);
    let falloff = 1.0 / (1.0 + pow(dist / max(lamp.z * 1.9, 1.0), 2.0));
    let h = normalize(l + VIEW);
    let nl = max(dot(n, l), 0.0);
    let lh = max(dot(l, h), 0.0);
    let prtLamp = prtAt(l, prt0, prt1);
    let specVis = selfVisibility(prtLamp, ao, nl) * rShadow.x;
    let alpha = roughness * roughness;
    let d = ggxBrushed(n, t, b, h, alpha, steel);
    let f0 = mix(vec3f(0.04), clamp(base * 1.25, vec3f(0.0), vec3f(1.0)), metal);
    let fresnel = f0 + (vec3f(1.0) - f0) * pow(1.0 - lh, 5.0);
    let visibility = 1.0 / (4.0 * max(lh * lh, 0.1));
    let glint = min(d * visibility * nl, 24.0) * specVis;
    let specular = fresnel * glint * falloff * mix(0.45, 0.58, glass);
    let sheen = brushedSheen(n, t, b, h) * nl * falloff * steel * 0.34 * specVis;
    let roomFill = (0.32 + 0.22 * aoNorm) * (1.0 - rShadow.y * 0.70);
    let prtContrast = pow(clamp(prtLamp / PRT_CLAY_ALBEDO, 0.0, 1.4), 1.15);
    let lampDiffuse = prtContrast * falloff * 1.25 * rShadow.x;
    let diffuseLight = (ROOM_TINT * roomFill + LAMP_COLOR * lampDiffuse) * mix(1.0, 0.94, metal);
    let litRaw = base * diffuseLight + LAMP_COLOR * (specular + sheen) + glow;
    let excess = max(litRaw - vec3f(0.85), vec3f(0.0));
    lampLit = litRaw - excess + excess / (vec3f(1.0) + excess / 0.15) * 0.15;
  }

  // Nocturne Linear-HDR StudioRig + Cycles PRT + AgX path: dramatic raking
  // contrast along the brushed stainless gullwing flank, deep 0.025 * AO shadow
  // on the roof & far flank, realistic obsidian rubber tires, and 45° diagonal
  // softbox reflections across the windshield.
  var nocturneLit = lampLit;
  if (nocturne > 0.001 && a > 0.0001) {
    let baseLin = rigSrgbToLinear(base);
    let pos = vec3f(p, g.surfaceHeight);
    let screenScale = max(g.rig.softbox.w, 0.01);
    let sA = g.rig.stripA.xyz;
    let sB = g.rig.stripB.xyz;
    let tap0 = mix(sA, sB, 0.11270167);
    let tap1 = mix(sA, sB, 0.5);
    let tap2 = mix(sA, sB, 0.88729833);
    let prtStripDiffuse = (
      carPrtStripTap(pos, n, tap0, 0.11270167, 0.27777778, screenScale, prt0, prt1) +
      carPrtStripTap(pos, n, tap1, 0.5, 0.44444444, screenScale, prt0, prt1) +
      carPrtStripTap(pos, n, tap2, 0.88729833, 0.27777778, screenScale, prt0, prt1)
    ) * rShadow.x;

    // Overhead dark-studio softbox fill modulated by Cycles AO keeps brushed
    // stainless panels crisp while rubber tires & deep louvers stay grounded.
    let skyFactor = 0.55 + 0.45 * clamp(n.z, -1.0, 1.0);
    let sbDir = normalize(g.rig.softbox.xyz);
    let softboxFill = 0.72 + 0.28 * max(dot(n, sbDir), 0.0);
    // A dim room: the tube's raking light, not the fill, shapes the car.
    let ambient = RIG_NOCTURNE_AMBIENT * 0.34
      * (aoNorm * skyFactor * softboxFill * (1.0 - rShadow.y * 0.78));

    // Karis representative-point anisotropic brushed-steel specular on [stripA, stripB].
    let l0 = sA - pos;
    let ld = sB - sA;
    let refl = reflect(-VIEW, n);
    let rDotLd = dot(refl, ld);
    let rDotL0 = dot(refl, l0);
    let l0DotLd = dot(l0, ld);
    let ldDotLd = max(dot(ld, ld), 0.0001);
    let denom = max(ldDotLd - rDotLd * rDotLd, 0.0001);
    var tSpec = clamp((rDotL0 * rDotLd - l0DotLd) / denom, 0.0, 1.0);
    if (rDotL0 + tSpec * rDotLd < 0.0) {
      tSpec = clamp(-l0DotLd / ldDotLd, 0.0, 1.0);
    }
    let lSpecVec = l0 + ld * tSpec;
    let lSpecDist = length(lSpecVec);
    let lSpec = lSpecVec / max(lSpecDist, 0.0001);
    let nlSpec = max(dot(n, lSpec), 0.0);
    let f0Lin = mix(vec3f(0.04), clamp(baseLin * 1.35 + vec3f(0.18), vec3f(0.0), vec3f(0.95)), metal);
    let glowGain = 0.75 + 0.25 * clamp(nocturneGlow, 0.0, 2.0);

    var stripSpec = vec3f(0.0);
    if (nlSpec > 0.0 && rShadow.x > 0.001) {
      let prtSpec = prtAt(lSpec, prt0, prt1);
      let specVisStrip = selfVisibility(prtSpec, ao, nlSpec) * rShadow.x;
      if (specVisStrip > 0.001) {
        let hSpec = normalize(lSpec + VIEW);
        let lhSpec = max(dot(lSpec, hSpec), 0.0);
        let alpha = max(roughness * roughness, 0.02);
        let distScreen = lSpecDist * screenScale;
        let tubeAlpha = clamp(alpha + 20.0 / max(distScreen, 40.0), 0.02, 1.0);
        let dAniso = ggxBrushed(n, t, b, hSpec, tubeAlpha, steel) * (alpha / tubeAlpha);
        let sheenAniso = brushedSheen(n, t, b, hSpec);
        let fresnelSpec = f0Lin + (vec3f(1.0) - f0Lin) * rigPow5(1.0 - lhSpec);
        let specAtten = 1.0 / (1.0 + rigSafePow(distScreen / 1350.0, 1.5));
        let specTint = (mix(RIG_STRIP_COOL, RIG_STRIP_WARM, tSpec) * rigStripTint(g.rig));
        let anisoGlint = min(dAniso / (4.0 * max(lhSpec * lhSpec, 0.12)) * nlSpec, 18.0)
          * mix(0.42, 0.70, glass);
        let anisoSheen = sheenAniso * nlSpec * steel * 0.48;
        stripSpec = specTint * fresnelSpec * (anisoGlint + anisoSheen)
          * (1.25 * specAtten * specVisStrip * glowGain);
      }
    }

    // 45° overhead diagonal studio softbox reflections on windshield & steel.
    let sbMask = evalStudioSoftboxDir(n, VIEW, g.rig.softbox.xyz, mix(roughness, 0.08, glass));
    let ndv = max(dot(n, VIEW), 0.001);
    let sbFresnel = f0Lin + (vec3f(1.0) - f0Lin) * rigPow5(1.0 - ndv);
    let softboxReflect = vec3f(0.88, 0.94, 1.0) * sbMask * sbFresnel
      * mix(0.28, 1.15, glass)
      * (0.25 + 0.75 * rShadow.x);

    // Overhead studio softbox brushed-stainless reflection (~0.18 * aoNorm linear,
    // 0 on rubber tires where metal == 0) so the die-cast hood, gullwing doors,
    // and wheel rims read as authentic studio-lit brushed stainless steel.
    let halfSb = normalize(sbDir + VIEW);
    let anisoEnv = 0.54 + 0.46 * brushedSheen(n, t, b, halfSb);
    let steelEnv = f0Lin * vec3f(0.92, 0.95, 1.0)
      * (0.045 * steel * aoNorm * anisoEnv * (0.45 + 0.55 * skyFactor) * (1.0 - rShadow.y * 0.78));
    let diffWeight = mix(1.0, 0.44, steel) * (1.0 - glass * 0.72);
    let glowHdr = rigSrgbToLinear(clamp(glow, vec3f(0.0), vec3f(1.0))) * 1.6
      + max(glow - vec3f(1.0), vec3f(0.0)) * 1.4;
    let stripDir = rigStripDir2D(p, g.rig);
    let edgeLit = exp(-carEdgeLitDistance(p, stripDir) / CAR_EDGE_REACH) * rShadow.x;
    let sideLight = baseLin * diffWeight * (RIG_STRIP_MID * rigStripTint(g.rig)) * (edgeLit * 0.22 + edgeLit * edgeLit * 0.20) * aoNorm
      + f0Lin * (RIG_STRIP_MID * rigStripTint(g.rig)) * (edgeLit * edgeLit * edgeLit * 0.10 * steel);

    // A hairline where the silhouette faces the tube.
    let er = 1.25;
    let edge = vec2f(
      coverageAt(p + vec2f(er, 0.0)) - coverageAt(p - vec2f(er, 0.0)),
      coverageAt(p + vec2f(0.0, er)) - coverageAt(p - vec2f(0.0, er)),
    );
    let edgeMask = smoothstep(0.08, 0.5, length(edge));
    let cutRim = evalDirectionalCutRim(-edge, p, g.surfaceHeight, g.rig, rShadow.x) * edgeMask;

    let hdr = baseLin * diffWeight * (ambient + prtStripDiffuse * 1.35)
      + sideLight
      + steelEnv
      + stripSpec
      + softboxReflect * 0.35
      + cutRim * 2.4
      + glowHdr;
    nocturneLit = rigToneMapLinearToSrgb(hdr);
  }

  let lit = mix(lampLit, nocturneLit, nocturne);
  let rgb = min(mix(base, lit, g.intensity), vec3f(1.0));

  // A tight contact shadow under the wheels and sills; the wide body shadow is
  // drawn by DeskShadowPlane when active (`g.light.w == 0`).
  let contact = shadowAt(p, 3.0, 0.42, 6.0);
  let body = select(0.0, shadowAt(p, 22.0, 0.26, 16.0), g.light.w > 0.5);
  let shadow = 1.0 - (1.0 - contact) * (1.0 - body);
  let shadowAlpha = min(shadow * SHADOW_DEPTH, 1.0);
  let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);

  var apronRgb = shadowTint * shadowAlpha;
  var apronAlpha = shadowAlpha;
  if (g.glowA.w > 0.0 || g.glowB.w > 0.0) {
    let rawBounce =
      floorBounceAt(g.glowA, g.glowAColor.rgb, p) +
      floorBounceAt(g.glowB, g.glowBColor.rgb, p);
    // Smooth window reaching exact 0 well inside SHADOW_MARGIN = 64px so
    // floor bounce never clips hard at the canvas border.
    let edgeX = smoothstep(8.0, 44.0, min(p.x, g.canvasSize.x - p.x));
    let edgeY = smoothstep(8.0, 44.0, min(p.y, g.canvasSize.y - p.y));
    let edgeWindow = edgeX * edgeY;
    // Slightly occlude directly beneath the chassis and contact shadow so
    // light spills out onto the desk without washing out grounded wheels.
    let chassisVis = 1.0 - blurredAlpha(p, 10.0) * 0.65;
    let contactVis = 1.0 - clamp(contact * 1.15, 0.0, 0.55);
    let bounceLight = rawBounce * (edgeWindow * chassisVis * contactVis * g.intensity);
    let peak = max(bounceLight.r, max(bounceLight.g, bounceLight.b));
    if (peak > 1e-4) {
      // Normalize to high-luminance tint so premultiplied source-over never
      // leaves a muddy grey halo over the light desk.
      let bounceTint = mix(bounceLight / peak, vec3f(1.0), 0.14);
      let bounceAlpha = min(peak * 0.48 / (1.0 + peak * 0.75), 0.34);
      apronRgb = bounceTint * bounceAlpha + apronRgb * (1.0 - bounceAlpha);
      apronAlpha = bounceAlpha + apronAlpha * (1.0 - bounceAlpha);
    }
  }

  let apron = 1.0 - a;
  return vec4f(rgb * a + apronRgb * apron, a + apronAlpha * apron);
}
