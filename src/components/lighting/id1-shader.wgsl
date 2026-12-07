// Draws ID-1 under the desk lamp and Nocturne in true 90° top-down plan view,
// matching every other card on the portfolio desk. Its structure is baked in
// Cycles (`tools/blender/id1-bake.py`) and relit here across two layers:
//   0  the chassis: cool-silver anodized CNC aluminium framed by a crisp 1.55px
//      45° perimeter chamfer (11.5px concentric corners), a 1.4px diamond-cut
//      display chamfer cradling curved 2.5D cover glass over a recessed OLED
//      silicon die, a flush ringless 8.5px matte telemetry LED diffuser, a
//      22px copy button bore, a 42px TX-6 circular mail bore receiving the
//      proud button's directional cast shadow, and the dark 3-paddle pocket;
//   1  the movers: three equal-width bottom-flush hinged aluminium paddles
//      (8px top cylindrical specular roll, 1px inter-key slits), the proud
//      TX-6 circular CNC aluminium mail button (+2.6px proud, 1.4px 45° bevel),
//      and the 22px concave copy button.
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
  // xy: the copy button's centre in plan, z: the copy button's own radius,
  // w: how far the button has dipped in 3D z.
  copy: vec4f,
  // xy: the LED's centre in plan, z: its level, w: 1 to draw the
  // unit's own z = 0 desk shadow (0 when DeskShadowPlane owns it).
  led: vec4f,
  // x: the paddles' left edge, y: their hinge line, z: a paddle's width,
  // w: the pitch from one paddle to the next.
  paddles: vec4f,
  // xyz: how far the 3 paddles' free edges have depressed in 3D z;
  // w: how far the TX-6 circular mail cap has depressed in 3D z.
  drops: vec4f,
  // The display window as the DOM lays it out in plan.
  screen: vec4f,
  // x: physical 3D slab elevation above z = 0, y: outer corner radius,
  // z: display corner radius, w: flush LED diffuser radius.
  shape: vec4f,
  // xy: TX-6 circular mail button centre in plan, z: bore radius,
  // w: button cap radius.
  mail: vec4f,
  // World-consistent StudioRig in surface-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto ID-1.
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
// Flush matte LED diffuser: calm neutral grey off, TE vermilion lit.
const LED_OFF_ALBEDO = vec3f(0.56, 0.58, 0.605);
const LED_COLOR = vec3f(1.0, 0.23, 0.08);
const LED_CORE = vec3f(1.0, 0.49, 0.27);
// Pure metallic CNC anodized aluminium Fresnel & diamond-cut chamfer.
const METAL_F0 = 0.78;
const POLISHED_F0 = 0.94;
// Crisp 1.55px 45° CNC outer perimeter chamfer & TX-6 proud button constants.
const OUTER_CHAMFER_W = 1.55;
const MAIL_PROUD_REST = 2.6;
const MAIL_BEVEL_W = 1.4;
// Ultra-fine micro-bead blasting grain scale, in local px.
const GRAIN = 0.4;
// Shadows, soft at their narrowest: a slab's tight shadow reads as an outline.
const SHADOW_SOFTNESS = 2.5;
const MIN_PENUMBRA = 5.0;
const MAX_PENUMBRA = 18.0;
const SHADOW_STEPS = 6;

// Lamp mode: linear HDR summed and tone-mapped so cool CNC silver gleams with
// focused cursor-reactive sheen and crisp TX-6 directional chamfer polarity.
const ROOM_LIGHT = 0.76;
const LAMP_LIGHT = 0.78;
const EXPOSURE = 1.16;
const WHITE_POINT = 2.6;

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

// Live 2D key light direction at plan point s: blends the upper-left studio
// window bias with the live mouse DeskLamp horizontal vector so CNC chamfers
// and the proud TX-6 button's cast shadow dynamically orbit with the cursor
// while keeping crisp TX-6 top-left definition even when the lamp is overhead.
fn liveKeyDir2D(s: vec2f, p: vec3f) -> vec2f {
  let toLamp = id1.light.xy - s;
  let dist2D = length(toLamp);
  let lampDir = toLamp / max(dist2D, 1.0);
  let steer = clamp(dist2D / 85.0, 0.0, 1.0) * mix(0.45, 1.0, falloffAt(p));
  let dayKey = normalize(mix(STUDIO_KEY_2D, lampDir, clamp(0.24 + 0.72 * steer, 0.0, 0.94)));
  let stripMid = (id1.rig.stripA.xyz + id1.rig.stripB.xyz) * 0.5;
  let nightVec = stripMid.xy - s;
  let nightKey = select(STUDIO_KEY_2D, nightVec / max(length(nightVec), 1.0), length(nightVec) > 1.0);
  return normalize(mix(dayKey, nightKey, nocturneMix()));
}

// Architectural cool-silver studio mirrored by CNC anodized aluminium:
// directional upper-left ceiling gradient so flat surfaces sweep cool metallic
// sheen and tilted facets differentiate cleanly without dark all-around rings.
fn roomReflection(r: vec3f) -> vec3f {
  let ceiling = mix(0.56, 0.78, smoothstep(-0.25, 0.85, r.z));
  let dirTone = mix(0.84, 1.14, smoothstep(-0.65, 0.65, dot(r.xy, STUDIO_KEY_2D)));
  let softbox = pow(max(dot(r, STUDIO_SOFTBOX), 0.0), 6.0) * 0.18;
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

// A surface of the given sRGB colour under the room's light and the lamp's,
// plus reflected specular light, in linear HDR.
fn expose(albedo: vec3f, room: f32, lamp: f32, reflected: vec3f) -> vec3f {
  let light = (toLinear(albedo) * (ROOM_LIGHT * room + LAMP_LIGHT * lamp) + reflected) * EXPOSURE;
  let mapped = light * (1.0 + light / (WHITE_POINT * WHITE_POINT)) / (1.0 + light);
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

fn ledColor(level: f32) -> vec3f {
  return mix(LED_COLOR, mix(LED_COLOR, LED_CORE, 0.35), smoothstep(0.6, 1.0, level));
}

// Whisper-tight physical rim spill onto the metal immediately hugging the
// flush LED diffuser (<= 3px reach; zero blurry airbrush smudge).
fn ledSpill(q: vec2f) -> vec3f {
  let level = id1.led.z;
  if (level <= 0.001) {
    return vec3f(0.0);
  }
  let rimDist = max(length(q - id1.led.xy) - id1.shape.w, 0.0);
  let reach = 1.0 - smoothstep(0.0, 3.2, rimDist);
  return toLinear(ledColor(level)) * level * 0.11 * reach * reach;
}

// Whisper-tight optical rim glow hugging the 8.5px circular LED perimeter.
fn ledBloom(q: vec2f) -> vec3f {
  let level = id1.led.z;
  if (level <= 0.001) {
    return vec3f(0.0);
  }
  let rimDist = max(length(q - id1.led.xy) - id1.shape.w, 0.0);
  let halo = exp(-rimDist * rimDist / (2.0 * 0.9 * 0.9));
  let gain = mix(0.09, 0.16, nocturneMix());
  return ledColor(level) * level * halo * gain;
}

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

// Cool-silver anodized CNC aluminium (or dark pocket interior, or 1.4px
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
  // 2.2px 45° CNC perimeter bevels, bore chamfers, and paddle hinge rolls.
  let edge = smoothstep(0.03, 0.24, 1.0 - base.z) * smoothstep(0.06, 0.45, base.z);
  // Ultra-fine silky micro-bead satin grain (zero concrete grit or sparkle).
  let cell = floor(q / GRAIN);
  let grainSeen = clamp(GRAIN * 1.4 / max(footprint, 1e-3), 0.0, 1.0);
  let grain = (hash(cell) + hash(cell + 41.7) - 1.0) * grainSeen * blasted;
  let jitter = (vec2f(hash(cell + 7.1), hash(cell + 19.19)) - 0.5) * 0.018 * grainSeen * blasted * mix(1.0, 0.4, nocturne);
  let n = normalize(base + vec3f(jitter, 0.0));
  let albedoIn = vec3f(surface.albedo) * ALUMINUM_TINT;
  // Responsive bead-blasted satin aluminum body + high metallic Fresnel specular.
  let diffuseAlbedo = albedoIn * mix(1.0, 0.52, metal) * (1.0 + grain * 0.012);
  let baseF0 = mix(mix(0.04, METAL_F0, metal), POLISHED_F0, polished);
  let nv = max(dot(n, v), 0.0);
  let fresnel = fresnelSchlick(nv, baseF0);
  let l = normalize(lamp - p);
  let falloff = falloffAt(p);
  let halfway = normalize(l + v);
  let nh = max(dot(n, halfway), 0.0);
  let nl = max(dot(n, l), 0.0);
  let mirrored = reflect(-v, n);
  // Subtle Cycles path-traced bevel & cavity bounce modulation (never darkens perimeter).
  let cyclesMod = mix(1.0, surface.studioMod, mix(0.24, 0.45, edge) * metal);

  var lampLit = albedoIn;
  if (nocturne < 0.999) {
    let irradiance = bakedIrradiance(surface, l);
    let visible = bakedVisibility(surface, l);
    // Modulate studio room light by lamp proximity so ID-1 visibly cools into
    // soft studio shadow when the cursor moves away and blooms alive under the lamp.
    let roomProximity = mix(0.50, 0.96, falloff);
    let room = (0.54 + 0.46 * sky) * sky * (1.0 - rShadow.y) * mix(0.64, 1.0, falloff);
    let diffuse = irradiance * falloff * shadow * 1.18;
    let envCol = roomReflection(mirrored) * sky * (1.0 - 0.30 * rShadow.y) * cyclesMod * roomProximity;
    // Live directional specular on 45° chamfers, bore rims & 8px paddle hinge rolls.
    let key2D = liveKeyDir2D(q, p);
    let bevelDir = base.xy / max(length(base.xy), 1e-4);
    let bevelFacing = dot(bevelDir, key2D);
    let litFacet = smoothstep(-0.12, 0.82, bevelFacing);
    let bevelSpec = (pow(max(dot(mirrored, l), 0.0), 2.8) * 0.45 * falloff + 0.34 * litFacet * mix(0.55, 1.0, falloff))
      * edge * metal * shadow * mix(0.55, 1.0, visible) * sky;
    let chamferGlint = (pow(max(dot(mirrored, l), 0.0), 5.5) * 0.65 * falloff + 0.42 * litFacet * mix(0.6, 1.0, falloff))
      * polished * shadow * sky;
    let env = envCol * fresnel * mix(0.80, 0.92, polished) * (1.0 + grain * 0.018);
    // Focused cursor-reactive metallic sheen: normalized power lobes so moving
    // the mouse across ID-1 glides an unmistakable liquid-silver highlight pool
    // right under the cursor without clipping or flattening across the billet.
    let cursorSheen = (pow(nh, 6.5) * 0.14 + pow(nh, 24.0) * 0.24 + pow(nh, 72.0) * 0.14 * polished)
      * fresnel * nl * falloff * shadow * visible;
    let lampTint = mix(LAMP_COLOR, ALUMINUM_TINT, 0.58);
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

// Analytical TX-6 1.55px 45° CNC outer perimeter chamfer: crisp silver-white
// highlight along light-facing edges (top & left at rest, orbiting live with
// the mouse lamp), smooth metallic wrap around the 11.5px concentric corners,
// and a razor-thin ~0.7px cool gunmetal machined cut on the opposite shadow
// edge (matching TX-6 macro photography with zero all-around dark border).
struct PerimeterResult {
  surface: Surface,
  emit: vec3f,
  occ: f32,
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
  if (dIn >= OUTER_CHAMFER_W + 0.45) {
    return res;
  }
  let outDir = roundRectOutDir(s, outerRect, id1.shape.y);
  let p = vec3f(s, pHeight);
  let key2D = liveKeyDir2D(s, p);
  let nocturne = nocturneMix();
  let falloff = falloffAt(p);

  // Crisp 45° machined facet across [0 .. OUTER_CHAMFER_W], easing cleanly into
  // the dead-flat faceplate with a delicate inner machining crease.
  let facet = 1.0 - smoothstep(OUTER_CHAMFER_W - 0.22, OUTER_CHAMFER_W + 0.28, dIn);
  let nxy = outDir * (0.72 * facet);
  let analyticalN = normalize(vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.05))));
  res.surface.n = normalize(mix(res.surface.n, analyticalN, facet * 0.92));
  res.surface.studioMod = mix(res.surface.studioMod, 1.0, facet);

  let facing = dot(outDir, key2D);
  let litArc = smoothstep(-0.10, 0.80, facing);
  let shadowArc = smoothstep(-0.04, 0.82, -facing);

  // Brilliant white-silver CNC facet gleam on light-facing edges.
  let litBand = smoothstep(0.06, 0.36, dIn) * (1.0 - smoothstep(OUTER_CHAMFER_W - 0.25, OUTER_CHAMFER_W + 0.18, dIn));
  let dayGain = mix(0.62, 1.0, falloff);
  res.emit = toLinear(ALUMINUM_TINT) * (0.34 * litArc * litBand * mix(dayGain, 0.22, nocturne));

  // Delicate inner crease just inside the lit chamfer + razor-thin ~0.7px cool
  // gunmetal rim ONLY on the shadow-facing outer cut (never all 4 sides!).
  let innerCrease = smoothstep(OUTER_CHAMFER_W - 0.35, OUTER_CHAMFER_W, dIn)
    * (1.0 - smoothstep(OUTER_CHAMFER_W, OUTER_CHAMFER_W + 0.40, dIn));
  let outerShadowCut = 1.0 - smoothstep(0.28, 0.92, dIn);
  let bevelShade = 1.0 - 0.10 * shadowArc * facet - 0.38 * shadowArc * outerShadowCut * mix(1.0, 0.55, nocturne) - 0.035 * innerCrease * litArc;
  res.occ = clamp(bevelShade, 0.46, 1.0);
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
    let nightRim = cyanGlint * 0.34;
    let nightGrid = inOled * cellLine * gridDetail * 0.0022;
    nocturneLit = rigToneMapLinearToSrgb(
      substrate * 0.55 + ground * 1.15 + studio.specular * (0.045 + 0.22 * meniscusRim) + nightRim + vec3f(0.7, 0.86, 1.0) * nightGrid
    );
  }

  let lit = mix(lampLit, nocturneLit, nocturne);
  return mix(toSrgb(substrate + ground + cyanGlint * 0.45 + glassBand), lit, id1.intensity);
}

// Flush matte neutral grey LED diffuser off; uniform rich vermilion when blipping/flashing.
fn shadeLedDiffuser(s: vec2f, surface: Surface, ledDistance: f32) -> vec3f {
  let radius = id1.shape.w;
  let level = id1.led.z;
  let p = vec3f(s, thickness());
  let v = viewDir(s);
  let lamp = id1.light.xyz;
  let nocturne = nocturneMix();
  let rShadow = evalReceiverShadowNocturne(p.xy, p.z, lamp, id1.casters, nocturne);
  let sky = clamp(surface.ring1.w, 0.0, 1.0);

  var offColor = LED_OFF_ALBEDO;
  if (nocturne < 0.999) {
    let l = normalize(lamp - p);
    let diffuse = bakedIrradiance(surface, l) * falloffAt(p) * rShadow.x;
    let room = (0.58 + 0.42 * sky) * sky * (1.0 - rShadow.y);
    offColor = expose(LED_OFF_ALBEDO, room, diffuse, vec3f(0.0));
  }
  if (nocturne > 0.001) {
    let albedoLin = rigSrgbToLinear(LED_OFF_ALBEDO);
    let studio = evalNocturneIrradiance(p.xy, p.z, vec3f(0.0, 0.0, 1.0), v, id1.rig, 0.85, albedoLin, rShadow.x);
    let darkOff = rigToneMapLinearToSrgb(albedoLin * 0.78 * (studio.ambient * sky * (1.0 - rShadow.y) + studio.directDiffuse));
    offColor = mix(offColor, darkOff, nocturne);
  }
  offColor = mix(LED_OFF_ALBEDO, offColor, id1.intensity);

  // Steady hover (0.52) reads as a calm warm TE vermilion glow; switch wink
  // (0.06) dips crisply toward grey; switch peak (0.95) and click flash (1.0)
  // flare brightly with a hot luminous core.
  let on = smoothstep(0.015, 0.24, level);
  let radial = clamp(ledDistance / max(radius, 1.0), 0.0, 1.0);
  let diffuserFalloff = 1.0 - 0.08 * radial * radial * radial;
  let core = 1.0 - smoothstep(0.0, 0.78, radial);
  let intensity = mix(0.62, 1.16, smoothstep(0.20, 1.0, level));
  let hotCore = mix(0.28, 0.85, smoothstep(0.52, 0.96, level));
  let litDisc = mix(LED_COLOR, LED_CORE, core * hotCore)
    * diffuserFalloff
    * intensity;
  return mix(offColor, clamp(litDisc, vec3f(0.0), vec3f(1.0)), on);
}

// Analytical CNC circular bore + chamfer for the copy and TX-6 mail holes,
// replacing the Cartesian heightfield rim so Nocturne has zero staircase pixels.
fn applyBore(
  s: vec2f,
  center: vec2f,
  holeR: f32,
  chamferW: f32,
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
  surface.n = normalize(mix(surface.n, analyticalN, blend));
  surface.albedo = mix(surface.albedo, mix(0.09, 0.85, inMetal), blend);
  surface.studioMod = mix(surface.studioMod, 1.0, blend);
  return surface;
}

// The chassis at plan point s: cool CNC silver with analytical TX-6 perimeter
// chamfer, directional proud-button cast shadow outside the 42px mail bore,
// 2.5D curved obsidian display glass, and flush matte telemetry LED diffuser.
fn shadeChassis(s: vec2f, surfaceIn: Surface, footprint: f32) -> vec3f {
  var surface = applyBore(s, id1.copy.xy, id1.copy.z + 0.65, 0.55, footprint, surfaceIn);
  surface = applyBore(s, id1.mail.xy, id1.mail.z, 0.50, footprint, surface);

  // Outside the 3-paddle corner pocket, apply the analytical 1.55px TX-6 outer chamfer.
  let inPocket = s.x >= id1.paddles.x - 2.6 && s.y >= id1.paddles.y - 2.2;
  var perimEmit = vec3f(0.0);
  var localOcc = 1.0;
  if (!inPocket) {
    let perim = applyOuterChamfer(s, thickness(), surface);
    surface = perim.surface;
    perimEmit = perim.emit;
    localOcc *= perim.occ;
  }

  // Live directional cast shadow thrown onto the silver chassis by the +2.6px
  // proud TX-6 aluminium mail button (orbits opposite the mouse lamp and
  // physically retracts into the bore as the button is pressed down).
  let proudH = max(MAIL_PROUD_REST - id1.drops.w, 0.25);
  let key2D = liveKeyDir2D(s, vec3f(s, thickness()));
  let nocturne = nocturneMix();
  let shadowShift = -key2D * (proudH * mix(0.88, 1.32, nocturne));
  let distFromShiftedBtn = length(s - (id1.mail.xy + shadowShift)) - id1.mail.w;
  let distFromMailCenter = length(s - id1.mail.xy);
  if (distFromMailCenter >= id1.mail.w - 0.3 && distFromShiftedBtn < 2.4) {
    let proudShadow = (1.0 - smoothstep(-0.35, 1.95, distFromShiftedBtn))
      * clamp(proudH / MAIL_PROUD_REST, 0.0, 1.0);
    localOcc *= 1.0 - mix(0.50, 0.62, nocturne) * proudShadow;
  }

  let emit = ledSpill(s) + phosphorSpill(s) + perimEmit;
  var color = shadeMetal(s, surface, emit, footprint, 0.0, localOcc);
  let inScreen = sdRoundRect(s, id1.screen, id1.shape.z);
  if (inScreen < 0.0) {
    let glass = 1.0 - smoothstep(0.055, 0.072, surface.albedo);
    if (glass > 0.0) {
      color = mix(color, shadeGlass(s, surface, footprint), glass);
    }
  }
  let radius = id1.shape.w;
  let ledDistance = length(s - id1.led.xy);
  let aa = max(footprint * 0.6, 0.35);
  let disc = 1.0 - smoothstep(radius - aa, radius + aa * 0.4, ledDistance);
  if (disc > 0.0) {
    color = mix(color, shadeLedDiffuser(s, surface, ledDistance), disc);
  }
  return color;
}

// Identifies which mover occupies plan point s (`-1` for the 22px concave
// copy button, `3` for the proud TX-6 circular CNC aluminium mail button,
// `0..2` for the three bottom-flush hinged paddles).
struct MoverSample {
  q: vec2f,
  index: i32,
  drop: f32,
}

fn moverSample(s: vec2f) -> MoverSample {
  if (length(s - id1.copy.xy) < id1.copy.z + 2.0) {
    return MoverSample(s, -1, id1.copy.w);
  }
  if (length(s - id1.mail.xy) < id1.mail.w + 2.0) {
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
    // 22px concave copy button: 100% analytical spherical dish + smooth 0.4px
    // outer bevel taper masked inside btnR so Nocturne has zero jagged rim pixels.
    let btnR = max(id1.copy.z, 1.0);
    let rel = (s - id1.copy.xy) / btnR;
    let r = length(rel);
    let rPx = r * btnR;
    let radDir = rel / max(r, 1e-4);
    let dishMask = 1.0 - smoothstep(btnR - 0.9, btnR - 0.4, rPx);
    let rimTaper = smoothstep(btnR - 0.55, btnR - 0.15, rPx);
    let nxy = -radDir * (0.38 * r * dishMask) + radDir * (0.34 * rimTaper);
    surface.n = normalize(vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.01))));
    surface.albedo = 0.85;
    surface.studioMod = mix(surface.studioMod, 1.0, smoothstep(btnR - 1.2, btnR - 0.3, rPx));
    if (mover.drop > 0.0) {
      zOffset = -mover.drop;
      let rimProx = smoothstep(0.55, 1.0, r);
      localOcc = 1.0 - (0.06 + 0.12 * rimProx) * (mover.drop / 1.8);
    }
    let nocturne = nocturneMix();
    let p = vec3f(s, max(thickness() + zOffset, 0.0));
    let lampDir = normalize(id1.light.xyz - p);
    let stripDir = normalize((id1.rig.stripA.xyz + id1.rig.stripB.xyz) * 0.5 - p);
    let keyDir = normalize(mix(lampDir, stripDir, nocturne));
    let rimRing = smoothstep(0.72, 0.84, r) * (1.0 - smoothstep(0.88, 0.95, r));
    let rimFacing = smoothstep(-0.2, 0.85, dot(-radDir, keyDir.xy));
    let rimCatch = toLinear(ALUMINUM_TINT)
      * (0.16 * rimRing * rimFacing * localOcc * mix(falloffAt(p), 0.15, nocturne));
    return shadeMetal(mover.q, surface, ledSpill(s) * 0.6 + rimCatch, footprint, zOffset, localOcc);
  }

  if (mover.index == 3) {
    // Proud TX-6 circular CNC aluminium mail button (+2.6px proud above the
    // faceplate): 100% cool-silver bead-blasted metal with a razor-crisp 1.4px
    // 45° diamond-turned perimeter chamfer that gleams pure silver-white on
    // the light-facing arc and shades into sculpted gunmetal opposite.
    let btnR = max(id1.mail.w, 1.0);
    let dVec = s - id1.mail.xy;
    let rPx = length(dVec);
    let radDir = dVec / max(rPx, 1e-4);
    let dEdge = max(btnR - rPx, 0.0);
    let proudH = max(MAIL_PROUD_REST - mover.drop, 0.25);
    zOffset = proudH;

    // Analytical 1.4px 45° CNC perimeter chamfer around the flat silver top face.
    let bevelFacet = 1.0 - smoothstep(MAIL_BEVEL_W - 0.20, MAIL_BEVEL_W + 0.22, dEdge);
    let nxy = radDir * (0.76 * bevelFacet);
    surface.n = normalize(vec3f(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.05))));
    surface.albedo = mix(0.855, 0.93, bevelFacet * 0.55);
    surface.studioMod = 1.0;

    let nocturne = nocturneMix();
    let p = vec3f(s, thickness() + zOffset);
    let key2D = liveKeyDir2D(s, p);
    let facing = dot(radDir, key2D);
    let litArc = smoothstep(-0.12, 0.82, facing);
    let shadowArc = smoothstep(-0.05, 0.80, -facing);

    // Brilliant pure-white silver crescent along the light-facing 1.4px bevel
    // + delicate inner machining crease + crisp sculpted gunmetal shadow bevel.
    let bevelBand = smoothstep(0.05, 0.30, dEdge) * (1.0 - smoothstep(MAIL_BEVEL_W - 0.22, MAIL_BEVEL_W + 0.16, dEdge));
    let innerCrease = smoothstep(MAIL_BEVEL_W - 0.32, MAIL_BEVEL_W, dEdge)
      * (1.0 - smoothstep(MAIL_BEVEL_W, MAIL_BEVEL_W + 0.38, dEdge));
    let outerRimCut = 1.0 - smoothstep(0.22, 0.72, dEdge);
    let dayGain = mix(0.66, 1.0, falloffAt(p));
    let bevelEmit = toLinear(ALUMINUM_TINT) * (0.44 * litArc * bevelBand * mix(dayGain, 0.26, nocturne));

    // Subtle directional metallic sheen across the flat bead-blasted plateau + bevel shade.
    let flatSweep = 1.0 + 0.035 * (-facing) * (1.0 - bevelFacet);
    let pressOcc = 1.0 - 0.04 * (mover.drop / 2.2);
    localOcc = clamp(
      (flatSweep - 0.14 * shadowArc * bevelBand - 0.26 * shadowArc * outerRimCut * mix(1.0, 0.55, nocturne) - 0.045 * innerCrease) * pressOcc,
      0.52,
      1.04,
    );
    return shadeMetal(mover.q, surface, bevelEmit, footprint, zOffset, localOcc);
  }

  // Apply the matching 1.55px outer perimeter chamfer where the 3 paddles
  // meet the chassis's right (x -> W) and bottom (y -> H) edges.
  var paddleEmit = vec3f(0.0);
  let perimPaddle = applyOuterChamfer(s, max(thickness() - mover.drop, 0.0), surface);
  surface = perimPaddle.surface;
  paddleEmit = perimPaddle.emit;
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
  return shadeMetal(mover.q, surface, paddleEmit, footprint, zOffset, localOcc);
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
  if (id1.led.w > 0.5) {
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
    let btnR = id1.copy.z - 0.08;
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

  if (chassis.coverage > 0.002 && moving.coverage < 0.998) {
    let a = chassis.coverage;
    out = vec4f(shadeChassis(s, chassis, footprint) * a, a) + out * (1.0 - a);
  }
  if (moving.coverage > 0.002) {
    let a = moving.coverage;
    out = vec4f(shadeMover(s, mover, moving, footprint) * a, a) + out * (1.0 - a);
  }
  // Tight optical rim glow around the flush telemetry LED diffuser, clamped to the unit.
  let bloom = ledBloom(s) * id1.intensity * out.a;
  out = vec4f(min(out.rgb + bloom, vec3f(out.a)), out.a);
  return out;
}
