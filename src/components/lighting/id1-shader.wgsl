// Draws ID-9 under the desk lamp and Nocturne in true 90° top-down plan view,
// matching every other card on the portfolio desk. Its structure is baked in
// Cycles (`tools/blender/id1-bake.py`) and relit here across two layers:
//   0  the chassis: bright natural clear-anodized CNC aluminium framed by a
//      crisp 1.55px 45° perimeter chamfer (11.5px concentric corners), a 1.4px
//      diamond-cut display chamfer cradling curved 2.5D cover glass over a
//      recessed OLED silicon die, two stacked 30px TX-6 circular bores
//      receiving their proud buttons' directional cast shadows, and the dark
//      3-paddle pocket;
//   1  the movers: three equal-width bottom-flush hinged aluminium paddles
//      (8px top cylindrical specular roll, 1px inter-key slits) and the
//      vertical TX-6 column of two proud (+2.5px) circular CNC aluminium
//      buttons (Copy on top, Mail below, each with a 1.3px 45° machined bevel).
// Units are the card's untransformed CSS px ("local px"); x runs right, y
// down and z up out of the desk.

struct Id1 {
  size: vec2f,
  // 0 leaves the unit unlit, 1 is the full lamp.
  intensity: f32,
  // The display brightening: 0 at rest, 1 under the pointer.
  glow: f32,
  // xyz: lamp position relative to the card's top left, z above the desk;
  // w: the canvas margin around the card for the shadow, in local px.
  light: vec4f,
  // The baked frames: their top left and size, in local px.
  frame: vec4f,
  // xy: top proud TX-6 Copy button centre in plan, z: bore radius, w: cap radius.
  copy: vec4f,
  // xy: bottom proud TX-6 Mail button centre in plan, z: bore radius, w: cap radius.
  mail: vec4f,
  // x: the paddles' left edge, y: their hinge line, z: a paddle's width,
  // w: the pitch from one paddle to the next.
  paddles: vec4f,
  // xyz: how far the 3 paddles' free edges have depressed in 3D z;
  // w: how far the bottom TX-6 mail button has depressed in 3D z.
  drops: vec4f,
  // The display window as the DOM lays it out in plan.
  screen: vec4f,
  // x: physical 3D slab elevation above z = 0, y: outer corner radius,
  // z: display corner radius, w: 1 to draw own z = 0 desk shadow.
  shape: vec4f,
  // x: how far the top TX-6 copy button has depressed in 3D z,
  // y: resting proud height (+2.5px), z: 45° button bevel width (1.3px), w: unused.
  extra: vec4f,
  // World-consistent StudioRig in surface-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto ID-9.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> id1: Id1;
@group(0) @binding(1) var mapsTex: texture_2d_array<f32>;
@group(0) @binding(2) var prtTex: texture_2d_array<f32>;
@group(0) @binding(3) var bakeSampler: sampler;
@group(0) @binding(4) var studioTex: texture_2d_array<f32>;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let margin = id1.light.w;
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * (id1.size + vec2f(margin * 2.0)) - vec2f(margin);
  return out;
}

const PI_ID1 = 3.14159265;
const TAU_ID1 = 6.28318531;
const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
// Cool anodized CNC aluminium oxide tint (zero yellow cast).
const ALUMINUM_TINT = vec3f(0.94, 0.97, 1.0);
// Shadows lean cool, as every lit surface's do (lamp-shadow.ts).
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
// Overhead top-left cool architectural studio softbox & directional key bias.
const STUDIO_SOFTBOX = vec3f(-0.28, -0.42, 0.863);
const STUDIO_KEY_2D = vec2f(-0.5547, -0.8321);
// The bake's texels per local px, and its irradiance encoding.
const BAKE_DENSITY = 3.0;
const PRT_MAX = 1.35;
const PRT_RING_EL = 0.52359878;
const PRT_RING_SIN = 0.5;
// 2.5D curved obsidian cover glass, inner OLED silicon die, icy-cyan rim glint.
const GLASS_MASK_COLOR = vec3f(0.0012, 0.0016, 0.0024);
const GLASS_OLED_COLOR = vec3f(0.0046, 0.0058, 0.0082);
const GLASS_GLINT_TINT = vec3f(0.76, 0.94, 1.0);
const PHOSPHOR = vec3f(0.90, 0.94, 1.0);
// Pure metallic clear-anodized CNC aluminium Fresnel & diamond-cut chamfer.
const METAL_F0 = 0.80;
const POLISHED_F0 = 0.95;
// Crisp 1.55px 45° CNC outer perimeter chamfer.
const OUTER_CHAMFER_W = 1.55;
// Ultra-fine micro-bead blasting grain scale, in local px.
const GRAIN = 0.4;
// Shadows, soft at their narrowest: a slab's tight shadow reads as an outline.
const SHADOW_SOFTNESS = 2.5;
const MIN_PENUMBRA = 5.0;
const MAX_PENUMBRA = 18.0;
const SHADOW_STEPS = 6;

// Lamp mode: calibrated soft-shoulder response so clear-anodized CNC silver
// stays bright and luminous (~82-88% sRGB, never crushed into gunmetal grey!)
// while rolling specular highlights smoothly to pure white.
const ROOM_LIGHT = 0.82;
const LAMP_LIGHT = 0.72;
const EXPOSURE = 1.06;

fn thickness() -> f32 {
  return id1.shape.x;
}

// Per-pixel 3D perspective view ray across the 394 x 86 billet so the flat
// CNC silver faceplate naturally sweeps through the overhead studio softbox
// gradient instead of flattening to one constant RGB value.
fn viewDir(q: vec2f) -> vec3f {
  return normalize(vec3f((id1.size * 0.5 - q) / 520.0, 1.0));
}

fn sdRoundRect(p: vec2f, rect: vec4f, radius: f32) -> f32 {
  let half = rect.zw * 0.5;
  let r = min(radius, min(half.x, half.y));
  let q = abs(p - (rect.xy + half)) - half + vec2f(r);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

fn ggx(nh: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  let d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (PI_ID1 * d * d);
}

fn fresnelSchlick(cosTheta: f32, f0: f32) -> f32 {
  let m = clamp(1.0 - cosTheta, 0.0, 1.0);
  let m2 = m * m;
  return f0 + (1.0 - f0) * m2 * m2 * m;
}

// Analytical outward 2D unit gradient of sdRoundRect(p, rect, radius), smooth
// around all 4 concentric corners with zero grid discretization.
fn roundRectOutDir(p: vec2f, rect: vec4f, radius: f32) -> vec2f {
  let half = rect.zw * 0.5;
  let r = min(radius, min(half.x, half.y));
  let rel = p - (rect.xy + half);
  let q = abs(rel) - half + vec2f(r);
  let raw = sign(rel) * select(
    vec2f(step(q.y, q.x), step(q.x, q.y)),
    normalize(max(q, vec2f(0.0)) + vec2f(1e-5)),
    q.x > 0.0 && q.y > 0.0,
  );
  return normalize(raw + vec2f(1e-6, -1e-6));
}

// Live 2D light vector in [-1..1]^2 from the real active light source (the
// handheld mouse DeskLamp by day, the StudioRig horizon tube in Nocturne).
// Ramps smoothly through (0, 0) when the bulb is directly overhead so crossing
// over ID-1 never snaps 180°, and reaches full sculptural contrast by ~110px
// lateral offset in all 360° — keeping every bevel highlight, seam bounce, and
// proud-button cast shadow 100% locked to the same light as DeskShadowPlane.
fn activeKey2D(s: vec2f) -> vec2f {
  let dayVec = id1.light.xy - s;
  let dayLen = length(dayVec);
  let dayKey = (dayVec / max(dayLen, 1.0)) * smoothstep(0.0, 42.0, dayLen);

  let stripMid = (id1.rig.stripA.xyz + id1.rig.stripB.xyz) * 0.5;
  let nightVec = stripMid.xy - s;
  let nightLen = length(nightVec);
  let nightKey = (nightVec / max(nightLen, 1.0)) * smoothstep(0.0, 42.0, nightLen);

  return mix(dayKey, nightKey, nocturneMix());
}

// Bright architectural silver studio mirrored by clear-anodized CNC aluminium:
// luminous cool-white ceiling so natural silver reads crisp and bright (~RGB 215)
// rather than dark gunmetal, with subtle directional softbox sweep.
fn roomReflection(r: vec3f) -> vec3f {
  let ceiling = mix(0.68, 0.88, smoothstep(-0.25, 0.85, r.z));
  let dirTone = mix(0.92, 1.08, smoothstep(-0.65, 0.65, dot(r.xy, STUDIO_KEY_2D)));
  let softbox = pow(max(dot(r, STUDIO_SOFTBOX), 0.0), 6.0) * 0.14;
  let energy = ceiling * dirTone + softbox;
  return ALUMINUM_TINT * energy;
}

fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn toLinear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

fn toSrgb(c: vec3f) -> vec3f {
  return pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
}

// Soft-shoulder tone curve: preserves true bright silver midtones linearly up
// to `knee` (avoiding Reinhard's `x / (1 + x)` midtone gunmetal darkening!)
// and rolls intense specular highlights smoothly toward 1.0 without clipping.
fn expose(albedo: vec3f, room: f32, lamp: f32, reflected: vec3f) -> vec3f {
  let x = max((toLinear(albedo) * (ROOM_LIGHT * room + LAMP_LIGHT * lamp) + reflected) * EXPOSURE, vec3f(0.0));
  let knee = vec3f(0.56);
  let over = max(x - knee, vec3f(0.0));
  let mapped = min(x, knee) + (1.0 - knee) * (over / (over + (1.0 - knee) * 1.45));
  return toSrgb(mapped);
}

fn nocturneMix() -> f32 {
  return clamp(id1.rig.stripA.w, 0.0, 1.0);
}

fn falloffAt(p: vec3f) -> f32 {
  let lamp = id1.light.xyz;
  let span = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturneMix());
  return 1.0 / (1.0 + pow(length(lamp - p) / max(span, 1.0), 2.0));
}

// --- The bake ---------------------------------------------------------------

struct Surface {
  n: vec3f,
  // sRGB grey class tag.
  albedo: f32,
  coverage: f32,
  // Irradiance under the ring's six suns, then overhead and the sky.
  ring0: vec4f,
  ring1: vec4f,
  // Cycles path-traced studio luminance modulation (normalized ~1.0 on open metal).
  studioMod: f32,
}

fn sampleLayer(q: vec2f, layer: i32, lod: f32) -> Surface {
  let uv = (q - id1.frame.xy) / id1.frame.zw;
  // Mipmapped premultiplied: undo it before reading normals, albedo and studio.
  let raw = textureSampleLevel(mapsTex, bakeSampler, uv, layer, lod);
  var surface: Surface;
  surface.coverage = raw.a;
  let rgb = raw.rgb / max(raw.a, 1e-3);
  let nxy = rgb.xy * 2.0 - 1.0;
  surface.n = normalize(vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.0))));
  surface.albedo = rgb.z;
  let p0 = textureSampleLevel(prtTex, bakeSampler, uv, layer * 2, 0.0);
  let p1 = textureSampleLevel(prtTex, bakeSampler, uv, layer * 2 + 1, 0.0);
  surface.ring0 = p0 * p0 * PRT_MAX;
  surface.ring1 = p1 * p1 * PRT_MAX;
  let sRaw = textureSampleLevel(studioTex, bakeSampler, uv, layer, lod);
  let sRgb = sRaw.rgb / max(sRaw.a, 1e-3);
  let sLin = toLinear(sRgb);
  let sLuma = dot(sLin, vec3f(0.2126, 0.7152, 0.0722));
  let sModRaw = clamp(sLuma / 0.48, 0.86, 1.35);
  surface.studioMod = mix(1.0, sModRaw, smoothstep(0.45, 0.9, sRaw.a));
  return surface;
}

fn ringAt(surface: Surface, index: u32) -> f32 {
  switch index {
    case 0u: { return surface.ring0.x; }
    case 1u: { return surface.ring0.y; }
    case 2u: { return surface.ring0.z; }
    case 3u: { return surface.ring0.w; }
    case 4u: { return surface.ring1.x; }
    default: { return surface.ring1.y; }
  }
}

// Baked irradiance from a sun of strength 1 in direction l: shadowed by the
// unit's own lips, walls and neighbours, with the light they bounce.
fn bakedIrradiance(surface: Surface, l: vec3f) -> f32 {
  var phi = atan2(l.y, l.x);
  if (phi < 0.0) {
    phi += TAU_ID1;
  }
  let sector = phi * (6.0 / TAU_ID1);
  let i0 = u32(floor(sector)) % 6u;
  let ring = mix(ringAt(surface, i0), ringAt(surface, (i0 + 1u) % 6u), fract(sector));
  let el = asin(clamp(l.z, 0.0, 1.0));
  if (el < PRT_RING_EL) {
    return ring * sin(el) / PRT_RING_SIN;
  }
  return mix(ring, surface.ring1.z, (el - PRT_RING_EL) / (PI_ID1 * 0.5 - PRT_RING_EL));
}

// How much of a sun in direction l reaches the face: the bake against an
// open face's cosine.
fn bakedVisibility(surface: Surface, l: vec3f) -> f32 {
  let cosine = dot(surface.n, l);
  if (cosine <= 0.0) {
    return 0.0;
  }
  return clamp(bakedIrradiance(surface, l) / max(cosine, 0.08), 0.0, 1.0);
}

// --- Light sources inside the unit ------------------------------------------

// Subtle cool-white OLED pixel spill catching on the 1.4px inner chamfer.
fn phosphorSpill(q: vec2f) -> vec3f {
  let inScreen = sdRoundRect(q, id1.screen, id1.shape.z);
  if (inScreen > 2.2) {
    return vec3f(0.0);
  }
  let chamfer = 1.0 - smoothstep(-0.4, 0.4, abs(inScreen + 0.7) - 0.7);
  return toLinear(PHOSPHOR) * chamfer * (0.008 + 0.016 * id1.glow);
}

// --- Shading ----------------------------------------------------------------

// Bright clear-anodized CNC aluminium (or dark pocket interior, or 1.4px
// diamond-cut screen chamfer) at plan point q, relit from the Cycles bake.
fn shadeMetal(
  q: vec2f,
  surface: Surface,
  emit: vec3f,
  footprint: f32,
  zOffset: f32,
  localOcc: f32,
) -> vec3f {
  let base = surface.n;
  let z = max(thickness() + zOffset, 0.0);
  let p = vec3f(q, z);
  let v = viewDir(q);
  let lamp = id1.light.xyz;
  let nocturne = nocturneMix();
  let rShadow = evalReceiverShadowNocturne(p.xy, p.z, lamp, id1.casters, nocturne);
  let shadow = rShadow.x * localOcc;
  let sky = clamp(surface.ring1.w, 0.0, 1.0) * mix(1.0, localOcc, 0.65);
  let metal = smoothstep(0.62, 0.78, surface.albedo);
  let polished = smoothstep(0.91, 0.955, surface.albedo);
  let blasted = metal * (1.0 - polished);
  let edge = smoothstep(0.03, 0.24, 1.0 - base.z) * smoothstep(0.06, 0.45, base.z);
  // Ultra-fine silky micro-bead satin grain (zero concrete grit or sparkle).
  let cell = floor(q / GRAIN);
  let grainSeen = clamp(GRAIN * 1.4 / max(footprint, 1e-3), 0.0, 1.0);
  let grain = (hash(cell) + hash(cell + 41.7) - 1.0) * grainSeen * blasted;
  let jitter = (vec2f(hash(cell + 7.1), hash(cell + 19.19)) - 0.5) * 0.016 * grainSeen * blasted * mix(1.0, 0.4, nocturne);
  let n = normalize(base + vec3f(jitter, 0.0));
  let albedoIn = vec3f(surface.albedo) * ALUMINUM_TINT;
  // Clear-anodized satin aluminium keeps bright micro-facet diffuse + high metallic Fresnel.
  let diffuseAlbedo = albedoIn * mix(1.0, 0.60, metal) * (1.0 + grain * 0.012);
  let baseF0 = mix(mix(0.04, METAL_F0, metal), POLISHED_F0, polished);
  let nv = max(dot(n, v), 0.0);
  let fresnel = fresnelSchlick(nv, baseF0);
  let l = normalize(lamp - p);
  let falloff = falloffAt(p);
  let halfway = normalize(l + v);
  let nh = max(dot(n, halfway), 0.0);
  let nl = max(dot(n, l), 0.0);
  let mirrored = reflect(-v, n);
  let cyclesMod = mix(1.0, surface.studioMod, mix(0.20, 0.40, edge) * metal);

  var lampLit = albedoIn;
  if (nocturne < 0.999) {
    let irradiance = bakedIrradiance(surface, l);
    let visible = bakedVisibility(surface, l);
    // Gentle room proximity matching DeskLampRoom (~20% dim away from lamp) so
    // the chassis stays bright natural silver (~RGB 212) everywhere on the desk.
    let roomProximity = mix(0.78, 1.0, falloff);
    let room = (0.62 + 0.38 * sky) * sky * (1.0 - rShadow.y) * roomProximity;
    let diffuse = irradiance * falloff * shadow * 1.12;
    let envCol = roomReflection(mirrored) * sky * (1.0 - 0.28 * rShadow.y) * cyclesMod * roomProximity;
    // Live directional specular on 45° chamfers, bore rims & 8px paddle hinge rolls.
    let key2D = activeKey2D(q);
    let bevelDir = base.xy / max(length(base.xy), 1e-4);
    let bevelFacing = dot(bevelDir, key2D);
    let litFacet = smoothstep(-0.12, 0.82, bevelFacing);
    let bevelSpec = (pow(max(dot(mirrored, l), 0.0), 2.8) * 0.45 * falloff + 0.36 * litFacet * mix(0.65, 1.0, falloff))
      * edge * metal * shadow * mix(0.55, 1.0, visible) * sky;
    let chamferGlint = (pow(max(dot(mirrored, l), 0.0), 5.5) * 0.65 * falloff + 0.44 * litFacet * mix(0.65, 1.0, falloff))
      * polished * shadow * sky;
    let env = envCol * fresnel * mix(0.84, 0.94, polished) * (1.0 + grain * 0.016);
    // Focused cursor-reactive metallic sheen gliding right under the DeskLamp.
    let cursorSheen = (pow(nh, 6.5) * 0.14 + pow(nh, 24.0) * 0.26 + pow(nh, 72.0) * 0.16 * polished)
      * fresnel * nl * falloff * shadow * visible;
    let lampTint = mix(LAMP_COLOR, ALUMINUM_TINT, 0.62);
    let reflected = toLinear(ALUMINUM_TINT) * (bevelSpec + chamferGlint)
      + env
      + toLinear(lampTint) * cursorSheen
      + emit;
    lampLit = expose(diffuseAlbedo, room, diffuse, reflected);
  }

  var nocturneLit = lampLit;
  if (nocturne > 0.001) {
    let stripMid = (id1.rig.stripA.xyz + id1.rig.stripB.xyz) * 0.5;
    let toStrip = normalize(stripMid - p);
    let stripVisible = mix(1.0, bakedVisibility(surface, toStrip), 0.85);
    let glowGain = 0.68 + 0.36 * clamp(max(id1.rig.stripB.w, 0.0), 0.0, 2.0);
    let albedoLin = rigSrgbToLinear(albedoIn * mix(1.0, 0.68, metal));
    let roughness = mix(mix(0.32, 0.15, edge), 0.07, polished);
    let studio = evalNocturneIrradiance(p.xy, p.z, n, v, id1.rig, roughness, albedoLin, shadow * stripVisible);
    let nightMod = mix(1.0, clamp(surface.studioMod, 0.72, 1.28), 0.22 * metal);
    let hdr = albedoLin * 0.72 * (studio.ambient * sky * (1.0 - rShadow.y) + studio.directDiffuse)
      + studio.specular * toLinear(ALUMINUM_TINT) * (0.68 + 0.68 * edge + 0.85 * polished) * glowGain * sky * nightMod * mix(0.30, 1.0, metal)
      + emit;
    nocturneLit = rigToneMapLinearToSrgb(hdr);
  }

  let lit = mix(lampLit, nocturneLit, nocturne);
  return mix(albedoIn, lit, id1.intensity);
}

// Analytical TX-6 1.55px 45° CNC outer perimeter chamfer: luminous silver-white
// facet (near white where the key faces it) along top & left studio-lit
// edges (plus live additive glint wherever the mouse DeskLamp approaches),
// smooth metallic wrap around the 11.5px concentric corners, and a razor-thin
// ~0.65px cool gunmetal cut ONLY on the opposite shadow-facing edges.
struct PerimeterResult {
  surface: Surface,
  emit: vec3f,
  occ: f32,
  postHighlight: f32,
}

fn applyOuterChamfer(
  s: vec2f,
  pHeight: f32,
  surfaceIn: Surface,
) -> PerimeterResult {
  let outerRect = vec4f(0.0, 0.0, id1.size);
  let dIn = -sdRoundRect(s, outerRect, id1.shape.y);
  var res: PerimeterResult;
  res.surface = surfaceIn;
  res.emit = vec3f(0.0);
  res.occ = 1.0;
  res.postHighlight = 0.0;
  if (dIn >= OUTER_CHAMFER_W + 0.50) {
    return res;
  }
  let outDir = roundRectOutDir(s, outerRect, id1.shape.y);
  let p = vec3f(s, pHeight);
  let nocturne = nocturneMix();
  let falloff = falloffAt(p);

  // Exterior top chamfer has 100% open sky visibility (undo baked silhouette PRT dip).
  let facet = 1.0 - smoothstep(OUTER_CHAMFER_W - 0.20, OUTER_CHAMFER_W + 0.26, dIn);
  let nxy = outDir * (0.42 * facet);
  let analyticalN = normalize(vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.1))));
  res.surface.n = normalize(mix(res.surface.n, analyticalN, facet));
  res.surface.ring1.w = mix(res.surface.ring1.w, max(res.surface.ring1.w, 0.98), facet);
  res.surface.studioMod = mix(res.surface.studioMod, 1.0, facet);

  // 100% live light polarity: follows the mouse DeskLamp by day and the
  // StudioRig horizon strip in Nocturne across all 360° (overhead -> gentle
  // uniform halo, lateral -> bright silver-white lit facet + thin gunmetal opposite cut).
  let key2D = activeKey2D(s);
  let keyMag = length(key2D);
  let keyUnit = key2D / max(keyMag, 1e-4);
  let facing = dot(outDir, keyUnit);
  let overheadHalo = (1.0 - keyMag) * 0.36;

  let litArc = smoothstep(-0.08, 0.76, facing) * keyMag + overheadHalo;
  let shadowArc = smoothstep(-0.02, 0.80, -facing) * keyMag;

  let litBand = smoothstep(0.0, 0.20, dIn) * (1.0 - smoothstep(OUTER_CHAMFER_W - 0.10, OUTER_CHAMFER_W + 0.30, dIn));
  let dayGain = mix(0.68, 1.0, falloff);
  let litStrength = litArc * litBand;
  res.emit = toLinear(ALUMINUM_TINT) * (1.6 * litStrength * mix(dayGain, 0.36, nocturne));
  res.postHighlight = clamp(litStrength * mix(0.92 * dayGain, 0.26, nocturne), 0.0, 0.9);

  // Delicate inner machining crease + razor-thin ~0.65px cool gunmetal cut on shadow edges only.
  let innerCrease = smoothstep(OUTER_CHAMFER_W - 0.30, OUTER_CHAMFER_W, dIn)
    * (1.0 - smoothstep(OUTER_CHAMFER_W, OUTER_CHAMFER_W + 0.38, dIn));
  let outerShadowCut = 1.0 - smoothstep(0.22, 0.78, dIn);
  let bevelShade = 1.0 - 0.08 * shadowArc * facet
    - 0.44 * shadowArc * outerShadowCut * mix(1.0, 0.52, nocturne)
    - 0.035 * innerCrease * litArc;
  res.occ = clamp(bevelShade, 0.44, 1.0);
  return res;
}

// Thick 2.5D curved-edge obsidian cover glass over a recessed OLED active
// silicon die: crisp icy-cyan/white rim refraction along the curved 2.6px
// glass meniscus, dead-black outer mask stepping down to a slightly charcoal
// OLED die with subtle 1.5px dot-matrix cells, and a curved diagonal glass
// studio reflection sweeping above the matrix.
fn shadeGlass(q: vec2f, surface: Surface, footprint: f32) -> vec3f {
  let rect = id1.screen;
  let chamfer = 1.4;
  let glassRect = vec4f(rect.x + chamfer, rect.y + chamfer, rect.z - chamfer * 2.0, rect.w - chamfer * 2.0);
  let oledInset = 3.5;
  let oledRect = vec4f(
    glassRect.x + oledInset,
    glassRect.y + oledInset,
    glassRect.z - oledInset * 2.0,
    glassRect.w - oledInset * 2.0,
  );
  let p = vec3f(q, thickness() - chamfer - 0.15);
  let v = viewDir(q);
  let lamp = id1.light.xyz;
  let nocturne = nocturneMix();
  let rShadow = evalReceiverShadowNocturne(p.xy, p.z, lamp, id1.casters, nocturne);
  let shadow = rShadow.x;

  // Cycles-baked curved 2.5D perimeter meniscus normal blended with gentle
  // optical pillowing across the center.
  let center = glassRect.xy + glassRect.zw * 0.5;
  let rel = (q - center) / max(glassRect.zw * 0.5, vec2f(1.0));
  let nGlass = normalize(surface.n + vec3f(rel * vec2f(0.018, 0.035), 0.0));
  let meniscus = clamp(1.0 - surface.n.z, 0.0, 1.0);
  let meniscusRim = smoothstep(0.015, 0.24, meniscus);
  let mirrored = reflect(-v, nGlass);
  let nv = max(dot(nGlass, v), 0.0);
  let fresnel = fresnelSchlick(nv, 0.048);

  // Outer black glass mask vs recessed inner OLED active silicon die.
  let dOled = sdRoundRect(q, oledRect, 1.6);
  let aa = max(footprint * 0.75, 0.35);
  let inOled = 1.0 - smoothstep(-aa, aa, dOled);
  let dieStep = 1.0 - smoothstep(0.0, 0.75, abs(dOled));
  // Subtle physical 1.5px pitch dot-matrix pixel grid inside the active die.
  let gridPhase = fract((q - oledRect.xy) / 1.5);
  let cellLine = smoothstep(0.10, 0.26, gridPhase.x) * smoothstep(0.10, 0.26, gridPhase.y)
    * (1.0 - smoothstep(0.78, 0.92, gridPhase.x)) * (1.0 - smoothstep(0.78, 0.92, gridPhase.y));
  let gridDetail = clamp(1.2 / max(footprint, 0.5), 0.0, 1.0);

  let ground = toLinear(PHOSPHOR) * (0.0022 * inOled * id1.glow);
  let substrate = mix(GLASS_MASK_COLOR, GLASS_OLED_COLOR, inOled) + vec3f(0.0028) * dieStep * (1.0 - 0.5 * nocturne);

  // Curved 2.5D icy-cyan/white rim refraction & meniscus crescent: strongest
  // along the curved left & top-left rim (matching real TP-7 curved glass)
  // plus a crisp faint internal bounce on the opposite curved edge.
  let leftTopDir = normalize(vec2f(-0.88, -0.47));
  let rimFacing = smoothstep(-0.18, 0.88, dot(normalize(surface.n.xy + vec2f(1e-4)), leftTopDir));
  let oppRim = smoothstep(0.25, 0.95, dot(normalize(surface.n.xy + vec2f(1e-4)), -leftTopDir));
  let cyanGlint = toLinear(GLASS_GLINT_TINT) * meniscusRim * (
    (0.20 + 0.52 * fresnel) * rimFacing + 0.06 * oppRim
  );

  // Curved diagonal studio window reflection band across the cover glass.
  let diag = rel.x * 0.52 + rel.y * 0.85 + (rel.x * rel.x) * 0.08;
  let band = smoothstep(-0.85, -0.22, diag) * (1.0 - smoothstep(0.04, 0.42, diag));
  let glassBand = toLinear(GLASS_GLINT_TINT) * band * 0.025 * (1.0 - 0.55 * rShadow.y);

  var lampLit = toSrgb(substrate + ground);
  if (nocturne < 0.999) {
    let l = normalize(lamp - p);
    let nh = max(dot(nGlass, normalize(l + v)), 0.0);
    let falloff = falloffAt(p);
    let specSharp = pow(nh, 220.0) * 0.42 * falloff * shadow;
    let specSoft = pow(nh, 28.0) * 0.028 * falloff * shadow;
    let rimLamp = pow(max(dot(mirrored, l), 0.0), 12.0) * meniscusRim * 0.58 * falloff * shadow;
    // Light sweeping across the glass softly reveals the recessed pixel matrix.
    let gridReveal = inOled * cellLine * gridDetail * (0.0038 + 0.016 * pow(nh, 10.0) * falloff * shadow);
    let reflection = toLinear(LAMP_COLOR) * (specSharp + specSoft)
      + toLinear(GLASS_GLINT_TINT) * rimLamp
      + cyanGlint * (1.0 - 0.4 * rShadow.y) * mix(0.55, 1.0, falloff)
      + glassBand * mix(0.55, 1.0, falloff)
      + vec3f(0.75, 0.88, 1.0) * gridReveal;
    lampLit = toSrgb(substrate + ground + reflection);
  }

  var nocturneLit = lampLit;
  if (nocturne > 0.001) {
    let studio = evalNocturneIrradiance(p.xy, p.z, nGlass, v, id1.rig, 0.05, vec3f(0.006), shadow);
    let nightRim = cyanGlint * 0.20;
    let nightGrid = inOled * cellLine * gridDetail * 0.0022;
    nocturneLit = rigToneMapLinearToSrgb(
      substrate * 0.55 + ground * 1.15 + studio.specular * (0.04 + 0.10 * meniscusRim) + nightRim + vec3f(0.7, 0.86, 1.0) * nightGrid
    );
  }

  let lit = mix(lampLit, nocturneLit, nocturne);
  return mix(toSrgb(substrate + ground + cyanGlint * 0.45 + glassBand), lit, id1.intensity);
}

// Live directional cast shadow thrown onto the silver chassis by a proud TX-6
// circular aluminium button (`+2.5px` proud at rest, retracting as `dip` rises).
fn evalProudButtonShadow(s: vec2f, center: vec2f, btnR: f32, dip: f32) -> f32 {
  let proudRest = id1.extra.y;
  let proudH = max(proudRest - dip, 0.22);
  let distFromCenter = length(s - center);
  if (distFromCenter < btnR - 0.35 || distFromCenter >= btnR + 4.8) {
    return 1.0;
  }
  let nocturne = nocturneMix();
  let key2D = activeKey2D(center);
  let keyMag = length(key2D);
  let keyUnit = key2D / max(keyMag, 1e-4);
  let shadowShift = -key2D * (proudH * mix(1.05, 1.32, nocturne));
  let dShadow = length(s - (center + shadowShift)) - btnR;
  let radDir = (s - center) / max(distFromCenter, 1e-4);
  let shadowSide = smoothstep(-0.12, 0.62, dot(radDir, -keyUnit)) * keyMag;
  let castShadow = (1.0 - smoothstep(-0.22, 2.10, dShadow))
    * shadowSide
    * clamp(proudH / max(proudRest, 0.1), 0.0, 1.0);
  return 1.0 - mix(0.46, 0.60, nocturne) * castShadow;
}

// Analytical CNC circular bore + chamfer for both stacked 30px TX-6 holes,
// with directional seam illumination (`litSeamFloor`) so a proud button's
// light-facing clearance gleams bright silver instead of forming a 360° black ring.
fn applyBore(
  s: vec2f,
  center: vec2f,
  holeR: f32,
  chamferW: f32,
  litSeamFloor: f32,
  footprint: f32,
  surfaceIn: Surface,
) -> Surface {
  let dVec = s - center;
  let r = length(dVec);
  let outerR = holeR + chamferW + 0.55;
  if (r >= outerR) {
    return surfaceIn;
  }
  var surface = surfaceIn;
  let aa = max(footprint * 0.65, 0.25);
  let radDir = dVec / max(r, 1e-4);
  let t = clamp((r - holeR) / max(chamferW, 0.1), 0.0, 1.0);
  let slope = sin(t * PI_ID1) * 0.52 * step(holeR - aa, r);
  let nxy = -radDir * slope;
  let analyticalN = normalize(vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.01))));
  let inMetal = smoothstep(holeR - aa, holeR + aa, r);
  let blend = 1.0 - smoothstep(holeR + chamferW, outerR, r);
  let key2D = activeKey2D(center);
  let keyMag = length(key2D);
  let keyUnit = key2D / max(keyMag, 1e-4);
  let seamLight = clamp(
    smoothstep(-0.18, 0.68, dot(radDir, keyUnit)) * keyMag + (1.0 - keyMag) * 0.48,
    0.0,
    1.0,
  );
  let seamFloor = mix(0.06, litSeamFloor, seamLight);
  surface.n = normalize(mix(surface.n, analyticalN, blend));
  surface.albedo = mix(surface.albedo, mix(seamFloor, 0.87, inMetal), blend);
  let openSeam = mix(0.35, 0.98, seamLight);
  let seamMask = blend * (1.0 - inMetal);
  surface.ring0 = mix(surface.ring0, vec4f(openSeam * 0.85), seamMask * seamLight);
  surface.ring1 = mix(surface.ring1, vec4f(openSeam * 0.85, openSeam * 0.85, openSeam, openSeam), seamMask * seamLight);
  surface.studioMod = mix(surface.studioMod, 1.0, blend);
  return surface;
}

// Analytical 1.4px 45° diamond-cut display window chamfer so the screen boundary
// has zero baked heightfield speckles in Nocturne or DeskLamp modes.
fn applyScreenChamfer(s: vec2f, footprint: f32, surfaceIn: Surface) -> Surface {
  let chamferW = 1.4;
  let dScreen = -sdRoundRect(s, id1.screen, id1.shape.z);
  if (dScreen <= -0.5 || dScreen >= chamferW + 0.6) {
    return surfaceIn;
  }
  var surface = surfaceIn;
  let aa = max(footprint * 0.65, 0.25);
  let inCut = smoothstep(-aa, aa, dScreen) * (1.0 - smoothstep(chamferW - aa, chamferW + aa, dScreen));
  let inDir = -roundRectOutDir(s, id1.screen, id1.shape.z);
  let nxy = inDir * 0.68;
  let analyticalN = normalize(vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.05))));
  surface.n = normalize(mix(surface.n, analyticalN, inCut));
  surface.albedo = mix(surface.albedo, 0.96, inCut);
  surface.ring1.w = mix(surface.ring1.w, 0.94, inCut);
  surface.studioMod = mix(surface.studioMod, 1.0, inCut);
  return surface;
}

// The chassis at plan point s: bright clear-anodized CNC silver with analytical
// TX-6 perimeter chamfer, directional cast shadows from both stacked proud TX-6
// circular buttons, and 2.5D curved obsidian display glass.
fn shadeChassis(s: vec2f, surfaceIn: Surface, footprint: f32) -> vec3f {
  var surface = applyBore(s, id1.copy.xy, id1.copy.z, 0.45, 0.82, footprint, surfaceIn);
  surface = applyBore(s, id1.mail.xy, id1.mail.z, 0.45, 0.82, footprint, surface);
  surface = applyScreenChamfer(s, footprint, surface);

  let inPocket = s.x >= id1.paddles.x - 2.6 && s.y >= id1.paddles.y - 2.2;
  var perimEmit = vec3f(0.0);
  var perimHighlight = 0.0;
  var localOcc = 1.0;
  if (!inPocket) {
    let perim = applyOuterChamfer(s, thickness(), surface);
    surface = perim.surface;
    perimEmit = perim.emit;
    perimHighlight = perim.postHighlight;
    localOcc *= perim.occ;
  }

  // Both stacked proud TX-6 circular buttons (Copy top, Mail bottom) throw live
  // directional crescent shadows onto the silver faceplate.
  localOcc *= evalProudButtonShadow(s, id1.copy.xy, id1.copy.w, id1.extra.x);
  localOcc *= evalProudButtonShadow(s, id1.mail.xy, id1.mail.w, id1.drops.w);

  let emit = phosphorSpill(s) + perimEmit;
  var color = shadeMetal(s, surface, emit, footprint, 0.0, localOcc);
  if (perimHighlight > 0.0) {
    color = mix(color, vec3f(0.985, 0.992, 1.0), perimHighlight);
  }

  let glassRect = vec4f(
    id1.screen.x + 1.4,
    id1.screen.y + 1.4,
    id1.screen.z - 2.8,
    id1.screen.w - 2.8,
  );
  let dGlass = sdRoundRect(s, glassRect, max(id1.shape.z - 1.4, 1.5));
  let glass = 1.0 - smoothstep(-footprint * 0.65, footprint * 0.35, dGlass);
  if (glass > 0.0) {
    color = mix(color, shadeGlass(s, surface, footprint), glass);
  }
  return color;
}

// Shared shader for both stacked proud TX-6 circular CNC aluminium buttons
// (Copy on top, Mail below): +2.5px proud cap with a razor-crisp 1.3px 45°
// diamond-turned perimeter chamfer.
fn shadeProudTx6Button(
  s: vec2f,
  q: vec2f,
  center: vec2f,
  btnR: f32,
  dip: f32,
  surfaceIn: Surface,
  footprint: f32,
) -> vec3f {
  var surface = surfaceIn;
  let bevelW = id1.extra.z;
  let proudRest = id1.extra.y;
  let dVec = s - center;
  let rPx = length(dVec);
  let radDir = dVec / max(rPx, 1e-4);
  let dEdge = max(btnR - rPx, 0.0);
  let zOffset = max(proudRest - dip, 0.22);

  let bevelFacet = 1.0 - smoothstep(bevelW - 0.18, bevelW + 0.22, dEdge);
  let nxy = radDir * (0.44 * bevelFacet);
  surface.n = normalize(vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.1))));
  surface.albedo = mix(0.875, 0.94, bevelFacet * 0.55);
  surface.ring1.w = 0.99;
  surface.studioMod = 1.0;

  let nocturne = nocturneMix();
  let p = vec3f(s, thickness() + zOffset);
  let falloff = falloffAt(p);
  let key2D = activeKey2D(center);
  let keyMag = length(key2D);
  let keyUnit = key2D / max(keyMag, 1e-4);
  let facing = dot(radDir, keyUnit);
  let overheadHalo = (1.0 - keyMag) * 0.36;

  let litArc = smoothstep(-0.10, 0.78, facing) * keyMag + overheadHalo;
  let shadowArc = smoothstep(-0.04, 0.78, -facing) * keyMag;

  let bevelBand = smoothstep(0.03, 0.24, dEdge) * (1.0 - smoothstep(bevelW - 0.20, bevelW + 0.15, dEdge));
  let innerCrease = smoothstep(bevelW - 0.26, bevelW, dEdge)
    * (1.0 - smoothstep(bevelW, bevelW + 0.34, dEdge));
  let outerRimCut = 1.0 - smoothstep(0.16, 0.64, dEdge);
  let dayGain = mix(0.76, 1.0, falloff);
  let litStrength = litArc * 1.04 * bevelBand;
  let bevelEmit = toLinear(ALUMINUM_TINT) * (0.56 * litStrength * mix(dayGain, 0.28, nocturne));

  let flatSweep = 1.0 + 0.030 * dot(radDir, key2D) * (1.0 - bevelFacet);
  let pressOcc = 1.0 - 0.04 * (dip / 2.1);
  let localOcc = clamp(
    (flatSweep - 0.12 * shadowArc * bevelBand - 0.26 * shadowArc * outerRimCut * mix(1.0, 0.52, nocturne) - 0.035 * innerCrease * litArc) * pressOcc,
    0.52,
    1.05,
  );
  var btnCol = shadeMetal(q, surface, bevelEmit, footprint, zOffset, localOcc);
  let postGleam = clamp(litStrength * mix(0.58 * dayGain, 0.18, nocturne), 0.0, 0.74);
  btnCol = mix(btnCol, vec3f(0.988, 0.994, 1.0), postGleam);
  return btnCol;
}

// Identifies which mover occupies plan point s (`-1` for the top proud TX-6
// copy button, `3` for the bottom proud TX-6 mail button, `0..2` for the three
// bottom-flush hinged paddles).
struct MoverSample {
  q: vec2f,
  index: i32,
  drop: f32,
}

fn moverSample(s: vec2f) -> MoverSample {
  if (length(s - id1.copy.xy) < id1.copy.z + 1.5) {
    return MoverSample(s, -1, id1.extra.x);
  }
  if (length(s - id1.mail.xy) < id1.mail.z + 1.5) {
    return MoverSample(s, 3, id1.drops.w);
  }
  let local = s.x - id1.paddles.x;
  let index = clamp(i32(floor(local / id1.paddles.w)), 0, 2);
  return MoverSample(s, index, id1.drops[index]);
}

fn shadeMover(s: vec2f, mover: MoverSample, surfaceIn: Surface, footprint: f32) -> vec3f {
  var surface = surfaceIn;
  var zOffset = 0.0;
  var localOcc = 1.0;

  if (mover.index < 0) {
    return shadeProudTx6Button(s, mover.q, id1.copy.xy, id1.copy.w, mover.drop, surface, footprint);
  }

  if (mover.index == 3) {
    return shadeProudTx6Button(s, mover.q, id1.mail.xy, id1.mail.w, mover.drop, surface, footprint);
  }

  // Apply the matching 1.55px outer perimeter chamfer where the 3 paddles
  // meet the chassis's right (x -> W) and bottom (y -> H) edges.
  let perimPaddle = applyOuterChamfer(s, max(thickness() - mover.drop, 0.0), surface);
  surface = perimPaddle.surface;
  let paddleEmit = perimPaddle.emit;
  let paddleHighlight = perimPaddle.postHighlight;
  localOcc *= perimPaddle.occ;

  if (mover.drop > 0.0) {
    // Plan-view hinge tilt physics for the 3 bottom-flush paddles: pressing
    // the free edge pitches the normal around the top hinge so the cool-silver
    // reflection & 8px cylindrical highlight band shift relative to neighbors,
    // while lowering 3D z and deepening slit occlusion from higher neighbors.
    let hinge = id1.paddles.y;
    let span = max(id1.size.y - hinge, 1.0);
    let t = clamp((s.y - hinge) / span, 0.0, 1.0);
    let pitch = atan2(mover.drop * 1.4, span);
    let cosP = cos(pitch);
    let sinP = sin(pitch);
    let n = surface.n;
    surface.n = normalize(vec3f(n.x, n.y * cosP + n.z * sinP, n.z * cosP - n.y * sinP));
    zOffset = -mover.drop * t;

    let x0 = id1.paddles.x + f32(mover.index) * id1.paddles.w;
    let x1 = x0 + id1.paddles.z;
    var leftStep = mover.drop;
    if (mover.index > 0) {
      leftStep = max(mover.drop - id1.drops[mover.index - 1], 0.0);
    }
    var rightStep = 0.0;
    if (mover.index < 2) {
      rightStep = max(mover.drop - id1.drops[mover.index + 1], 0.0);
    }
    let leftAO = (leftStep / 2.4) * (1.0 - smoothstep(0.0, 2.2, max(s.x - x0, 0.0))) * t;
    let rightAO = (rightStep / 2.4) * (1.0 - smoothstep(0.0, 2.2, max(x1 - s.x, 0.0))) * t;
    let hingeAO = (mover.drop / 2.4) * (1.0 - smoothstep(0.0, 6.0, max(s.y - hinge, 0.0))) * 0.08;
    let recessAO = (mover.drop / 2.4) * (0.045 * t);
    localOcc *= clamp(1.0 - 0.22 * (leftAO + rightAO) - hingeAO - recessAO, 0.65, 1.0);
  }
  var paddleCol = shadeMetal(mover.q, surface, paddleEmit, footprint, zOffset, localOcc);
  if (paddleHighlight > 0.0) {
    paddleCol = mix(paddleCol, vec3f(0.965, 0.978, 0.995), paddleHighlight);
  }
  return paddleCol;
}

// The lamp as shadows see it from p: no further off than casts a shadow 1.6
// times as long as the caster is tall (3.8 in Nocturne).
fn shadowLamp(p: vec3f) -> vec3f {
  let lamp = id1.light.xyz;
  let away = lamp.xy - p.xy;
  let reach = mix(1.6, 3.8, nocturneMix()) * (lamp.z - p.z);
  let distance = length(away);
  if (distance <= reach) {
    return lamp;
  }
  return vec3f(p.xy + away * (reach / distance), lamp.z);
}

fn chassisFootprint() -> vec4f {
  return vec4f(0.0, 0.0, id1.size);
}

fn visiblePast(p: vec3f, lamp: vec3f, rect: vec4f, radius: f32, z0: f32, z1: f32) -> f32 {
  let toLamp = lamp - p;
  if (z1 <= p.z + 0.01 || toLamp.z <= 0.0) {
    return 1.0;
  }
  let start = max(z0 - p.z, 0.0) / toLamp.z;
  let end = (z1 - p.z) / toLamp.z;
  let reach = length(toLamp);
  var visible = 1.0;
  for (var i = 0; i < SHADOW_STEPS; i++) {
    let t = mix(start, end, f32(i) / f32(SHADOW_STEPS - 1));
    let q = p + toLamp * t;
    let penumbra = clamp(t * reach / SHADOW_SOFTNESS, MIN_PENUMBRA, MAX_PENUMBRA);
    visible = min(visible, sdRoundRect(q.xy, rect, radius) / penumbra);
  }
  return smoothstep(0.0, 1.0, clamp(visible, 0.0, 1.0));
}

// The desk at s: the unit's own shadow while DeskShadowPlane is not ready.
fn shadeDesk(s: vec2f) -> vec4f {
  let nocturne = nocturneMix();
  var alpha = 0.0;
  let rect = chassisFootprint();
  if (id1.shape.w > 0.5) {
    let p = vec3f(s, 0.0);
    let hidden = 1.0 - visiblePast(p, shadowLamp(p), rect, id1.shape.y, 0.0, thickness());
    let strength = mix((0.08 + 0.16 * falloffAt(p)) * 0.6, clamp(0.3 + 0.42 * falloffAt(p), 0.0, 0.84), nocturne);
    let foot = (1.0 - smoothstep(0.0, 14.0, sdRoundRect(s, rect, id1.shape.y)))
      * mix(0.07, 0.26, nocturne);
    alpha = 1.0 - (1.0 - hidden * hidden * strength) * (1.0 - foot);
  }
  alpha = min(alpha * SHADOW_DEPTH * id1.intensity, 1.0);
  let tint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
  return vec4f(tint * alpha, alpha);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let s = in.local;
  // Local px under one device pixel; changes with camera zoom and DPR.
  let footprint = max(fwidth(s.x), fwidth(s.y));
  let lod = max(log2(footprint * BAKE_DENSITY), 0.0);

  var out = shadeDesk(s);

  let outerSd = sdRoundRect(s, vec4f(0.0, 0.0, id1.size), id1.shape.y);
  let outerClip = 1.0 - smoothstep(-footprint * 0.55, footprint * 0.45, outerSd);

  var chassis = sampleLayer(s, 0, lod);
  chassis.coverage *= outerClip;
  let mover = moverSample(s);
  var moving = sampleLayer(mover.q, 1, lod);
  if (mover.index < 0) {
    let btnR = id1.copy.w - 0.04;
    moving.coverage = 1.0 - smoothstep(
      btnR - footprint * 0.85,
      btnR + footprint * 0.15,
      length(s - id1.copy.xy),
    );
  } else if (mover.index == 3) {
    let btnR = id1.mail.w - 0.04;
    moving.coverage = 1.0 - smoothstep(
      btnR - footprint * 0.85,
      btnR + footprint * 0.15,
      length(s - id1.mail.xy),
    );
  } else {
    moving.coverage *= outerClip;
  }

  // Normals pass: the baked surface normals of both layers, no desk shadow.
  if (rigIsNormalsPass(id1.rig)) {
    let chassisA = chassis.coverage * (1.0 - moving.coverage);
    let movingA = moving.coverage;
    return vec4f(
      rigNormalColor(chassis.n) * chassisA + rigNormalColor(moving.n) * movingA,
      chassisA + movingA,
    );
  }
  // Albedo, occlusion, height: the bake's grey classes, its sky irradiance
  // (Cycles AO) under the neighbours' shadow, and the faceplate's and each
  // mover's height as it is pressed.
  if (rigIsDebugPass(id1.rig)) {
    let nocturne = clamp(id1.rig.stripA.w, 0.0, 1.0);
    var debugOut = select(vec4f(0.0), out, rigPassIs(id1.rig, 4.0));
    let top = thickness();
    if (chassis.coverage > 0.002 && moving.coverage < 0.998) {
      let a = chassis.coverage;
      let rShadow = evalReceiverShadowNocturne(s, top, id1.light.xyz, id1.casters, nocturne);
      let color = rigDebugColor(
        id1.rig,
        vec3f(chassis.albedo) * ALUMINUM_TINT,
        clamp(chassis.ring1.w, 0.0, 1.0) * (1.0 - rShadow.y),
        top,
      );
      debugOut = vec4f(color * a, a) + debugOut * (1.0 - a);
    }
    if (moving.coverage > 0.002) {
      let a = moving.coverage;
      let height = top + 2.5 - mover.drop;
      let rShadow = evalReceiverShadowNocturne(s, height, id1.light.xyz, id1.casters, nocturne);
      let color = rigDebugColor(
        id1.rig,
        vec3f(moving.albedo) * ALUMINUM_TINT,
        clamp(moving.ring1.w, 0.0, 1.0) * (1.0 - rShadow.y),
        height,
      );
      debugOut = vec4f(color * a, a) + debugOut * (1.0 - a);
    }
    return debugOut;
  }
  // Clay pass: both layers in matte clay over the desk shadow, the movers
  // lifted to their proud height so the light reads their bevels.
  if (rigIsClayPass(id1.rig)) {
    let lamp = id1.light.xyz;
    let top = thickness();
    if (chassis.coverage > 0.002 && moving.coverage < 0.998) {
      let a = chassis.coverage;
      out = vec4f(rigClayColor(id1.rig, chassis.n, vec3f(s, top), lamp) * a, a) + out * (1.0 - a);
    }
    if (moving.coverage > 0.002) {
      let a = moving.coverage;
      out = vec4f(rigClayColor(id1.rig, moving.n, vec3f(s, top + 2.5), lamp) * a, a) + out * (1.0 - a);
    }
    return out;
  }
  if (chassis.coverage > 0.002 && moving.coverage < 0.998) {
    let a = chassis.coverage;
    out = vec4f(shadeChassis(s, chassis, footprint) * a, a) + out * (1.0 - a);
  }
  if (moving.coverage > 0.002) {
    let a = moving.coverage;
    out = vec4f(shadeMover(s, mover, moving, footprint) * a, a) + out * (1.0 - a);
  }
  return out;
}
