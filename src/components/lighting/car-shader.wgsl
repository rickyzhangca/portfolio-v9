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
  let projected = lamp.xy + (p - lamp.xy) * (lamp.z - lift) / max(lamp.z, lift + 1.0);
  let delta = projected - p;
  let len = length(delta);
  let lampDelta = delta * min(1.0, lift * 1.6 / max(len, 0.0001));
  let offset = mix(vec2f(0.0, -domBlur * 0.6), lampDelta, g.intensity);
  let radius = mix(domBlur, 1.5 + lift * 0.45 + len * 0.15, g.intensity);
  let opacity = mix(0.14, strength, g.intensity);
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

// Directional self-shadowing visibility derived from Cycles PRT irradiance vs
// unoccluded Lambertian, so specular glints never leak through solid panels.
fn selfVisibility(irradiance: f32, ao: f32, nl: f32) -> f32 {
  let direct = max(irradiance - ao * 0.12, 0.0);
  let ratio = direct / max(PRT_CLAY_ALBEDO * nl, 0.14);
  return smoothstep(0.08, 0.58, clamp(ratio, 0.0, 1.0));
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

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let uv = toUv(p);
  let cover = inside(uv);
  let photo = textureSample(maps, linearSampler, uv, 0) * cover;
  let normalTexel = textureSample(maps, linearSampler, uv, 1) * cover;
  let surfaceTexel = textureSample(maps, linearSampler, uv, 2) * cover;
  let prtUv = clamp((p - g.photoRect.xy) / g.photoRect.zw, vec2f(0.0), vec2f(1.0));
  let prt0Raw = textureSample(prt, prtSampler, prtUv, 0);
  let prt1Raw = textureSample(prt, prtSampler, prtUv, 1);
  let prt0 = prt0Raw * prt0Raw * PRT_MAX_IRRADIANCE;
  let prt1 = prt1Raw * prt1Raw * PRT_MAX_IRRADIANCE;

  let a = photo.a;
  let unpremultiply = 1.0 / max(a, 0.0001);
  let base = photo.rgb * unpremultiply;
  let n = normalize(normalTexel.rgb * unpremultiply * 2.0 - 1.0 + vec3f(0.0, 0.0, 1e-4));
  let t = brushTangent(n);
  let b = cross(n, t);
  let surface = clamp(surfaceTexel.rgb * unpremultiply, vec3f(0.0), vec3f(1.0));
  let metal = surface.r;
  let roughness = max(surface.g, 0.05);
  let glass = surface.b;
  let steel = metal * (1.0 - glass);

  let lamp = g.light.xyz;
  let toLight = lamp - vec3f(p, g.surfaceHeight);
  let dist = length(toLight);
  let l = toLight / dist;
  let falloff = 1.0 / (1.0 + pow(dist / (lamp.z * 1.9), 2.0));
  let h = normalize(l + VIEW);
  let nl = max(dot(n, l), 0.0);
  let lh = max(dot(l, h), 0.0);

  let prtLamp = prtAt(l, prt0, prt1);
  let ao = prt1.w;
  let rShadow = evalReceiverShadow(p, g.surfaceHeight, lamp, g.casters);
  let specVis = selfVisibility(prtLamp, ao, nl) * rShadow.x;

  // Anisotropic GGX highlight along the brushed stainless steel grain with
  // Schlick Fresnel; steel tints it, glass stays isotropic and untinted.
  // Occluded by Cycles self-shadowing and elevated neighbor proxies.
  let alpha = roughness * roughness;
  let d = ggxBrushed(n, t, b, h, alpha, steel);
  let f0 = mix(vec3f(0.04), clamp(base * 1.25, vec3f(0.0), vec3f(1.0)), metal);
  let fresnel = f0 + (vec3f(1.0) - f0) * pow(1.0 - lh, 5.0);
  let visibility = 1.0 / (4.0 * max(lh * lh, 0.1));
  // Kept below a soft ceiling: a mirror-sharp glint would alias.
  let glint = min(d * visibility * nl, 24.0) * specVis;
  let specular = fresnel * glint * falloff * mix(0.45, 0.58, glass);
  // Brushed steel also spreads the lamp into a wide sheen across its grain.
  let sheen = brushedSheen(n, t, b, h) * nl * falloff * steel * 0.34 * specVis;

  // Cycles multi-bounce ambient occlusion keeps crevices cool and deep while
  // directional PRT brings real self-shadows and desk bounce across the body.
  // Neighbor proxies block direct lamp light without hiding the car's own glow.
  let aoNorm = clamp(ao / PRT_CLAY_ALBEDO, 0.0, 1.15);
  let roomFill = (0.32 + 0.22 * aoNorm) * (1.0 - rShadow.y * 0.65);
  let prtContrast = pow(clamp(prtLamp / PRT_CLAY_ALBEDO, 0.0, 1.4), 1.15);
  let lampDiffuse = prtContrast * falloff * 1.25 * rShadow.x;
  let diffuseLight = (ROOM_TINT * roomFill + LAMP_COLOR * lampDiffuse) * mix(1.0, 0.94, metal);
  let glow = glowAt(g.glowA, g.glowAColor.rgb, p, n, t, b, base, metal, roughness, glass, prt0, prt1)
    + glowAt(g.glowB, g.glowBColor.rgb, p, n, t, b, base, metal, roughness, glass, prt0, prt1);
  let litRaw = base * diffuseLight + LAMP_COLOR * (specular + sheen) + glow;
  // Soft highlight shoulder above 0.85 preserves brushed-steel grain instead of hard clipping.
  let excess = max(litRaw - vec3f(0.85), vec3f(0.0));
  let lit = litRaw - excess + excess / (vec3f(1.0) + excess / 0.15) * 0.15;
  let rgb = min(mix(base, lit, g.intensity), vec3f(1.0));

  // A tight contact shadow under the wheels and sills; the wide body shadow is
  // drawn by DeskShadowPlane when active (`g.light.w == 0`).
  let contact = shadowAt(p, 3.0, 0.42, 6.0);
  let body = select(0.0, shadowAt(p, 22.0, 0.26, 16.0), g.light.w > 0.5);
  let shadow = 1.0 - (1.0 - contact) * (1.0 - body);
  let shadowAlpha = min(shadow * SHADOW_DEPTH, 1.0);

  var apronRgb = SHADOW_TINT * shadowAlpha;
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
