// Draws the email card's body under the desk lamp in the keyboard's oblique
// view (keyboard-shader.wgsl), where a height of z lifts a point z px up the
// screen, so front faces show: a white soft-touch pill lying on the desk,
// a small screen of dark glass set a little into it under the address, as
// on old electronics, with the scanlines of a tube across it, and a round
// button of bead-blasted orange aluminium that presses in like a key. The
// DOM draws the glowing address over the glass. The DOM keeps the address, its copy animation and the envelope
// icon on top; the pill's top face sits exactly where the DOM draws the card.
// The button shades the pill, and both cast their shadow onto the desk.
// Units are the card's untransformed CSS px ("local px"); x runs right, y
// down and z up out of the desk. A footprint is where a part stands in the
// desk's plane: a point drawn at screen y on a face at height z has y + z.

struct Email {
  size: vec2f,
  // 0 leaves the card unlit, 1 is the full lamp.
  intensity: f32,
  // How brightly the screen glows: 0 at rest, 1 under the pointer.
  glow: f32,
  // xyz: lamp position relative to the card's top left, z above the desk;
  // w: the canvas margin around the card for the shadow, in local px.
  light: vec4f,
  // The button's box as the DOM draws it, at rest.
  button: vec4f,
  // x: the pill's thickness, y: the button's height above the pill now,
  // z: its height at rest, w: how far the screen is set into the pill.
  shape: vec4f,
  // The screen, as the DOM lays it out on the top face.
  screen: vec4f,
  // x: 1 to draw the card's own z = 0 desk shadow, 0 when DeskShadowPlane owns it;
  // yzw: unused.
  shadowFlags: vec4f,
  // World-consistent StudioRig in surface-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the email card.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> email: Email;
@group(1) @binding(0) var externalTex: texture_2d<f32>;
@group(1) @binding(1) var externalSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let margin = email.light.w;
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * (email.size + vec2f(margin * 2.0)) - vec2f(margin);
  return out;
}

const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
// Shadows lean cool: where the warm lamp is blocked, only the room's light
// is left. A tint darkens less than black, so its opacity is raised to keep
// shadows as deep. Both match the DOM shadows (lamp-shadow.ts).
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
// Towards the viewer of the oblique view: up the screen as much as out of it.
const VIEW = vec3f(0.0, 0.70710678, 0.70710678);
// A clean, faintly cool white.
const PILL_COLOR = vec3f(0.965, 0.972, 0.98);
const PILL_BEVEL = 2.5;
// Anodised orange aluminium, bead-blasted: its colour, and the chamfer cut
// round the top of the button.
const BUTTON_COLOR = vec3f(0.9, 0.36, 0.14);
const BUTTON_BEVEL = 2.6;
// How wide the sloped wall round the screen is, in local px.
const SCREEN_WALL = 2.0;
// The screen's glass, nearly black, and the faint amber of its phosphor.
const GLASS_COLOR = vec3f(0.05, 0.048, 0.044);
const PHOSPHOR = vec3f(1.0, 0.62, 0.26);
// The tube's scanlines: a dark line this many local px apart.
const SCANLINE = 3.0;
// Shadows, as the keyboard's but softer at their narrowest: the pill is thin
// and white, and a tight shadow round it reads as a dark outline.
const SHADOW_SOFTNESS = 2.5;
const MIN_PENUMBRA = 5.0;
const MAX_PENUMBRA = 16.0;
const SHADOW_STEPS = 6;

// Light is summed in linear light, then tone mapped and encoded back to
// sRGB, as a camera would: highlights roll off near white instead of
// clipping, and faces turned from the lamp fall properly dark. The room's
// light from above keeps white plastic white away from the lamp (the page's
// room dimming already darkens it there); the lamp adds to it, fading with
// distance, and the dark comes from shadows and faces turned away.
const ROOM_LIGHT = 0.95;
const LAMP_LIGHT = 0.8;
const EXPOSURE = 1.5;
// The linear level that maps to full white.
const WHITE_POINT = 2.0;

const PART_DESK = 0;
const PART_PILL = 1;
const PART_BUTTON = 2;

fn sdRoundRect(p: vec2f, rect: vec4f, radius: f32) -> f32 {
  let half = rect.zw * 0.5;
  let r = min(radius, min(half.x, half.y));
  let q = abs(p - (rect.xy + half)) - half + vec2f(r);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

fn edgeNormal(p: vec2f, rect: vec4f, radius: f32) -> vec2f {
  let e = vec2f(0.25, 0.0);
  let g = vec2f(
    sdRoundRect(p + e.xy, rect, radius) - sdRoundRect(p - e.xy, rect, radius),
    sdRoundRect(p + e.yx, rect, radius) - sdRoundRect(p - e.yx, rect, radius),
  );
  return g / max(length(g), 1e-5);
}

// Where a rounded rectangle's column at x starts and ends in y, or x > y
// when x misses it.
fn column(x: f32, rect: vec4f, radius: f32) -> vec2f {
  let half = rect.zw * 0.5;
  let center = rect.xy + half;
  let r = min(radius, min(half.x, half.y));
  let dx = abs(x - center.x);
  if (dx > half.x) {
    return vec2f(1.0, 0.0);
  }
  let corner = dx - (half.x - r);
  var reach = half.y;
  if (corner > 0.0) {
    reach = half.y - r + sqrt(max(r * r - corner * corner, 0.0));
  }
  return vec2f(center.y - reach, center.y + reach);
}

// The view ray through screen point s against a footprint extruded from
// height z0 to z1: x is the height it meets it at (-1 for a miss), y is 0 on
// the top face and 1 on the front wall.
fn extrusion(s: vec2f, rect: vec4f, radius: f32, z0: f32, z1: f32) -> vec2f {
  let span = column(s.x, rect, radius);
  if (span.x > span.y) {
    return vec2f(-1.0, 0.0);
  }
  let yTop = s.y + z1;
  if (yTop >= span.x && yTop <= span.y) {
    return vec2f(z1, 0.0);
  }
  if (yTop > span.y) {
    let z = span.y - s.y;
    if (z >= z0 && z <= z1) {
      return vec2f(z, 1.0);
    }
  }
  return vec2f(-1.0, 0.0);
}

fn pillHeight() -> f32 {
  return email.shape.x;
}

fn buttonTop() -> f32 {
  return pillHeight() + email.shape.y;
}

// The pill's footprint: its top face lies where the DOM draws the card.
fn pillRect() -> vec4f {
  return vec4f(0.0, pillHeight(), email.size);
}

fn pillRadius() -> f32 {
  return email.size.y * 0.5;
}

// The button's round footprint. At rest its top face and the side below it
// together sit centred where the DOM draws the button; it sinks from there
// as it is pressed.
fn buttonRect() -> vec4f {
  let middle = email.button.xy + email.button.zw * 0.5 + vec2f(0.0, pillHeight() + email.shape.z * 0.5);
  let r = buttonRadius();
  return vec4f(middle - vec2f(r), vec2f(2.0 * r));
}

// The screen's footprint, on the pill's face.
fn screenRect() -> vec4f {
  return email.screen + vec4f(0.0, pillHeight(), 0.0, 0.0);
}

fn screenRadius() -> f32 {
  return min(email.screen.z, email.screen.w) * 0.5;
}

// The screen's glass at p, depth inside its edge: dark, darker towards its
// edge as a tube's face is, holding a warm amber CRT phosphor glow and
// reflecting the lamp or studio softbox.
fn shadeGlass(p: vec3f, depth: f32, footprint: f32) -> vec3f {
  let rect = screenRect();
  let lamp = email.light.xyz;
  let nocturne = clamp(email.rig.stripA.w, 0.0, 1.0);
  let nocturneGlow = max(email.rig.stripB.w, 0.0);
  let l = normalize(lamp - p);
  let falloff = falloffAt(p);
  let shadow = visibility(p, PART_PILL);
  let rShadow = evalReceiverShadowNocturne(p.xy, p.z, lamp, email.casters, nocturne);
  let nGlass = vec3f(0.0, 0.0, 1.0);
  let vignette = mix(0.55, 1.0, smoothstep(0.0, 10.0, depth));
  // A 1px dark line every SCANLINE, faded out where it would be finer than
  // the display's pixels.
  let fromLine = abs(fract((p.y - rect.y) / SCANLINE) - 0.5) * SCANLINE;
  let line = 1.0 - smoothstep(0.5 - footprint * 0.5, 0.5 + footprint * 0.5, fromLine);
  let scan = 1.0 - 0.45 * line * smoothstep(1.0, 2.0, SCANLINE / footprint);
  let baseRest = (GLASS_COLOR + PHOSPHOR * 0.025 * vignette) * scan;

  // Desk Lamp path (preserved for nocturne == 0; hover boost runs in fsComposite).
  var lampLit = baseRest;
  if (nocturne < 0.999) {
    let nh = max(dot(nGlass, normalize(l + VIEW)), 0.0);
    let glow = PHOSPHOR * 0.025 * vignette;
    let room = (1.0 - clamp((p.y - rect.y) / rect.w, 0.0, 1.0)) * 0.035 * (1.0 - rShadow.y);
    let reflection = (pow(nh, 40.0) * 0.18 + pow(nh, 8.0) * 0.03) * falloff * shadow * rShadow.x;
    lampLit = (GLASS_COLOR * vignette + glow) * scan + LAMP_COLOR * (reflection + room);
  }

  // Nocturne Linear-HDR smoked CRT path: deep smoked obsidian glass with crisp
  // scanlines, warm amber phosphor glow (1.4 at rest -> 3.2 on hover) backing
  // the dot-matrix address, and a subtle curved-glass studio softbox sheen.
  var nocturneLit = lampLit;
  if (nocturne > 0.001) {
    let glowGain = 0.65 + 0.35 * clamp(nocturneGlow, 0.0, 2.0);
    let crtPower = mix(1.4, 3.2, email.glow) * glowGain;
    let screenCenter = rect.xy + rect.zw * 0.5;
    let middle = 1.0 - smoothstep(0.0, rect.z * 0.5, abs(p.x - screenCenter.x));
    let glassLin = vec3f(0.0022, 0.0024, 0.0030) * vignette;
    let phosphorLin = rigSrgbToLinear(PHOSPHOR);
    let crtFaceplate = phosphorLin * crtPower * (0.006 + 0.011 * middle) * vignette;
    let scanNocturne = 1.0 - 0.52 * line * smoothstep(1.0, 2.0, SCANLINE / footprint);
    let screenRel = (p.xy - screenCenter) / max(rect.zw * 0.5, vec2f(1.0));
    let nGlassCurve = normalize(vec3f(screenRel * vec2f(0.06, 0.12), 1.0));
    let studioGlass = evalNocturneIrradiance(
      p.xy,
      p.z,
      nGlassCurve,
      VIEW,
      email.rig,
      0.10,
      vec3f(0.048),
      shadow * rShadow.x,
    );
    let sbGlass = evalStudioSoftboxDir(nGlassCurve, VIEW, email.rig.softbox.xyz, 0.085);
    let glassSoftbox = vec3f(0.90, 0.95, 1.0)
      * sbGlass
      * 0.065
      * (0.35 + 0.65 * shadow * rShadow.x);
    let hdrGlass = (glassLin + crtFaceplate) * scanNocturne
      + studioGlass.specular * 0.68
      + glassSoftbox;
    nocturneLit = rigToneMapLinearToSrgb(hdrGlass);
  }

  let lit = mix(lampLit, nocturneLit, nocturne);
  return mix(baseRest, lit, email.intensity);
}

// The button, face and side together, is as tall as the screen.
fn buttonRadius() -> f32 {
  return (email.screen.w - email.shape.z) * 0.5;
}

fn bevel(outward: vec2f, along: f32) -> vec3f {
  let angle = clamp(along, 0.0, 1.0) * 1.5707963;
  return vec3f(outward * sin(angle), cos(angle));
}

fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

// The lamp as shadows see it from p: no further off than casts a shadow 1.6
// times as long as the caster is tall, as the DOM shadows are capped.
fn shadowLamp(p: vec3f) -> vec3f {
  let lamp = email.light.xyz;
  let nocturne = clamp(email.rig.stripA.w, 0.0, 1.0);
  let away = lamp.xy - p.xy;
  let reach = mix(1.6, 3.8, nocturne) * (lamp.z - p.z);
  let distance = length(away);
  if (distance <= reach) {
    return lamp;
  }
  return vec3f(p.xy + away * (reach / distance), lamp.z);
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
  return visible;
}

// How much of the lamp reaches p past every part but the one it lies on.
fn visibility(p: vec3f, part: i32) -> f32 {
  let lamp = shadowLamp(p);
  var visible = 1.0;
  if (part != PART_PILL) {
    visible = min(visible, visiblePast(p, lamp, pillRect(), pillRadius(), 0.0, pillHeight()));
  }
  if (part != PART_BUTTON) {
    visible = min(
      visible,
      visiblePast(p, lamp, buttonRect(), buttonRadius(), pillHeight(), buttonTop()),
    );
  }
  return smoothstep(0.0, 1.0, clamp(visible, 0.0, 1.0));
}

fn toLinear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

fn toSrgb(c: vec3f) -> vec3f {
  return pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
}

// A surface of the given sRGB colour under the room's light (`room`: how
// much of it reaches the face) and the lamp's (`lamp`: facing, falloff and
// shadow), plus light it reflects, in linear light.
fn expose(albedo: vec3f, room: f32, lamp: f32, reflected: vec3f) -> vec3f {
  let light = (toLinear(albedo) * (ROOM_LIGHT * room + LAMP_LIGHT * lamp) + reflected) * EXPOSURE;
  let mapped = light * (1.0 + light / (WHITE_POINT * WHITE_POINT)) / (1.0 + light);
  return toSrgb(mapped);
}

fn falloffAt(p: vec3f) -> f32 {
  let lamp = email.light.xyz;
  let nocturne = clamp(email.rig.stripA.w, 0.0, 1.0);
  let span = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  return 1.0 / (1.0 + pow(length(lamp - p) / max(span, 1.0), 2.0));
}

// Spatial profile of CRT phosphor spill across the recessed screen wall and
// immediate white lip: strongest at the bottom of the recess right next to
// the glass (inScreen ≈ -SCREEN_WALL), tapering up the sloped wall and
// feathering faintly onto the first ~4 local px of the white pill rim.
fn screenWallSpill(inScreen: f32, glass: f32) -> f32 {
  let fromGlass = max(inScreen + SCREEN_WALL, 0.0);
  let innerWall = 1.0 - smoothstep(0.0, SCREEN_WALL * 1.15, fromGlass);
  let outerRim = (1.0 - smoothstep(0.0, 4.0, max(inScreen, 0.0))) * 0.22;
  return (innerWall * 0.85 + outerRim) * (1.0 - glass);
}

// The pill at p: soft-touch white, its edge gently rounded.
fn shadePill(p: vec3f, wall: bool, footprint: f32) -> vec3f {
  let rect = pillRect();
  let outward = edgeNormal(p.xy, rect, pillRadius());
  let btnRect = buttonRect();
  let btnR = buttonRadius();
  let dBtn = sdRoundRect(p.xy, btnRect, btnR);
  let scrRect = screenRect();
  let scrR = screenRadius();
  let inScreen = sdRoundRect(p.xy, scrRect, scrR);
  var n: vec3f;
  var occlusion = 1.0;
  if (wall) {
    n = bevel(outward, 1.0 - 0.5 * clamp(1.0 - (pillHeight() - p.z) / PILL_BEVEL, 0.0, 1.0));
    occlusion = mix(0.92, 1.0, smoothstep(0.0, pillHeight(), p.z));
  } else {
    let edge = sdRoundRect(p.xy, rect, pillRadius());
    n = bevel(outward, 0.5 * clamp(1.0 + edge / PILL_BEVEL, 0.0, 1.0));
    // The wall round the screen slopes down and in to the glass.
    if (inScreen < 0.0) {
      let t = clamp(-inScreen / SCREEN_WALL, 0.0, 1.0);
      let slope = email.shape.w * 6.0 * t * (1.0 - t) / SCREEN_WALL;
      let wallOut = edgeNormal(p.xy, scrRect, scrR);
      n = normalize(vec3f(-wallOut * slope, 1.0));
      occlusion *= 1.0 - 0.15 * t;
    }
    // The button's foot hides the face round it from the room.
    occlusion *= 1.0 - (1.0 - smoothstep(0.0, 4.0, dBtn)) * 0.2 * smoothstep(0.0, 2.0, email.shape.y);
  }
  let lamp = email.light.xyz;
  let nocturne = clamp(email.rig.stripA.w, 0.0, 1.0);
  let nocturneGlow = max(email.rig.stripB.w, 0.0);
  let l = normalize(lamp - p);
  let falloff = falloffAt(p);
  let rShadow = evalReceiverShadowNocturne(p.xy, p.z, lamp, email.casters, nocturne);
  let shadow = visibility(p, PART_PILL) * rShadow.x;
  let depth = -inScreen - SCREEN_WALL;
  let glass = smoothstep(-0.5, 0.5, depth);

  // 1-bounce colour bleeding from the lit orange anodised button wall onto the
  // surrounding white pill top face, bevel and nearby screen lip.
  var buttonBounce = vec3f(0.0);
  if (dBtn > 0.0 && dBtn < 26.0) {
    let dNorm = dBtn / 9.0;
    let distAtten = (1.0 / (1.0 + dNorm * dNorm)) * (1.0 - smoothstep(14.0, 26.0, dBtn));
    let btnCenter = btnRect.xy + btnRect.zw * 0.5;
    let toPoint = p.xy - btnCenter;
    let fromBtn = toPoint / max(length(toPoint), 1e-4);
    let btnToLamp = lamp.xy - btnCenter;
    let btnLampDir = btnToLamp / max(length(btnToLamp), 20.0);
    let btnLitSide = mix(0.35, 1.0, 0.5 + 0.5 * dot(fromBtn, btnLampDir));
    let btnFalloff = falloffAt(vec3f(btnCenter, pillHeight() + email.shape.y * 0.5));
    let btnExposed = smoothstep(0.0, 2.5, email.shape.y);
    let faceBtn = clamp(n.z * 0.85 + max(dot(n.xy, -fromBtn), 0.0) * 0.45, 0.0, 1.0);
    let topWeight = smoothstep(pillHeight() - PILL_BEVEL, pillHeight(), p.z);
    let bounceColor = toLinear(BUTTON_COLOR) * vec3f(1.0, 1.65, 0.65);
    buttonBounce = bounceColor * LAMP_LIGHT * 0.55 * distAtten * btnLitSide
      * btnFalloff * btnExposed * rShadow.x * faceBtn * topWeight;
  }

  // Desk Lamp path (preserved for nocturne == 0).
  var lampPill = PILL_COLOR;
  if (nocturne < 0.999) {
    let room = (0.55 + 0.45 * n.z) * occlusion * (1.0 - rShadow.y);
    let diffuse = max(dot(n, l), 0.0) * falloff * shadow;
    let nh = max(dot(n, normalize(l + VIEW)), 0.0);
    let sheen = toLinear(LAMP_COLOR) * pow(nh, 6.0) * 0.08 * falloff * shadow;
    var phosphorSpill = vec3f(0.0);
    if (!wall && inScreen < 4.0) {
      phosphorSpill = toLinear(PHOSPHOR) * (0.025 * 4.5) * screenWallSpill(inScreen, glass);
    }
    lampPill = expose(PILL_COLOR, room, diffuse, sheen + buttonBounce + phosphorSpill);
  }

  // Nocturne 2-light dark-studio Linear-HDR + AgX path: sleek bead-blasted
  // satin aluminum body (~55-66% smooth directional gradient, refined 75-88%
  // horizon chamfer catch without harsh wire outlines) and warm amber CRT spill
  // across the recessed chamfer wall.
  var nocturnePill = lampPill;
  if (nocturne > 0.001) {
    let pillLin = rigSrgbToLinear(PILL_COLOR);
    let glowGain = 0.65 + 0.35 * clamp(nocturneGlow, 0.0, 2.0);
    let pillCenter = rect.xy + rect.zw * 0.5;
    let relPill = (p.xy - pillCenter) / max(rect.zw * 0.5, vec2f(1.0));
    let nPill = select(
      normalize(n + vec3f(relPill * 0.055, 0.0)),
      n,
      wall || inScreen < 0.0,
    );
    let bevelMask = smoothstep(0.18, 0.88, length(n.xy));
    let studio = evalNocturneIrradiance(
      p.xy,
      p.z,
      nPill,
      VIEW,
      email.rig,
      mix(0.32, 0.26, bevelMask),
      vec3f(0.085, 0.090, 0.096),
      shadow,
    );
    // Inverse-square warm orange-amber light from the CRT screen (1.4 linear HDR
    // at rest, 3.2 on hover) onto the recessed SCREEN_WALL bevel and lip.
    var crtWallHdr = vec3f(0.0);
    if (!wall && inScreen < 6.0) {
      let crtPower = mix(1.4, 3.2, email.glow) * glowGain;
      let middle = 1.0 - smoothstep(0.0, scrRect.z * 0.5, abs(p.x - (scrRect.x + scrRect.z * 0.5)));
      let dFromGlass = max(inScreen + SCREEN_WALL, 0.0);
      let invSq = 1.0 / (1.0 + dFromGlass * dFromGlass * 0.42);
      let wallDir = -edgeNormal(p.xy, scrRect, scrR);
      let facingCrt = clamp(dot(n.xy, wallDir) * 0.65 + 0.35, 0.0, 1.0);
      let spillMask = screenWallSpill(inScreen, glass);
      crtWallHdr = rigSrgbToLinear(PHOSPHOR)
        * crtPower
        * 0.34
        * invSq
        * facingCrt
        * (0.68 + 0.32 * middle)
        * spillMask;
    }
    let bevelDiffScale = mix(1.04, 0.72, bevelMask);
    let bevelSpecScale = mix(0.85, 0.62, bevelMask);
    let hdrPill = pillLin * (
      studio.ambient * occlusion * (1.0 - rShadow.y)
      + studio.directDiffuse * bevelDiffScale
    )
      + studio.specular * bevelSpecScale * (0.45 + 0.55 * occlusion)
      + buttonBounce * 0.34
      + crtWallHdr;
    nocturnePill = rigToneMapLinearToSrgb(hdrPill);
  }

  let color = mix(lampPill, nocturnePill, nocturne);
  let pill = mix(PILL_COLOR, color, email.intensity);
  if (wall) {
    return pill;
  }
  if (glass <= 0.0) {
    return pill;
  }
  return mix(pill, shadeGlass(p, depth, footprint), glass);
}

// The button at p: bead-blasted anodised aluminium. Its fine grain gives a
// soft, wide sheen in its own colour with a few glints, and the chamfer
// round its top catches the lamp brightly, which is what reads as metal.
fn shadeButton(p: vec3f, wall: bool) -> vec3f {
  let rect = buttonRect();
  let outward = edgeNormal(p.xy, rect, buttonRadius());
  var n: vec3f;
  var chamfer = 0.0;
  if (wall) {
    let edge = clamp(1.0 - (buttonTop() - p.z) / BUTTON_BEVEL, 0.0, 1.0);
    n = bevel(outward, 1.0 - 0.5 * edge);
    chamfer = edge;
  } else {
    let edge = sdRoundRect(p.xy, rect, buttonRadius());
    let along = clamp(1.0 + edge / BUTTON_BEVEL, 0.0, 1.0);
    n = bevel(outward, 0.5 * along);
    chamfer = along;
  }
  let lamp = email.light.xyz;
  let nocturne = clamp(email.rig.stripA.w, 0.0, 1.0);
  let nocturneGlow = max(email.rig.stripB.w, 0.0);
  let l = normalize(lamp - p);
  let falloff = falloffAt(p);
  let rShadow = evalReceiverShadowNocturne(p.xy, p.z, lamp, email.casters, nocturne);
  let shadow = visibility(p, PART_BUTTON) * rShadow.x;
  // Each tiny dent in the blasted face is a facet tipped its own way.
  let cell = floor(p.xy / 0.7);
  let facet = normalize(n + vec3f((vec2f(hash(cell), hash(cell + 19.19)) - 0.5) * 0.25, 0.0));

  // Desk Lamp path (preserved for nocturne == 0).
  var lampBtn = BUTTON_COLOR;
  if (nocturne < 0.999) {
    let halfway = normalize(l + VIEW);
    let nh = max(dot(n, halfway), 0.0);
    let room = (0.55 + 0.45 * n.z) * (1.0 - rShadow.y);
    let diffuse = max(dot(n, l), 0.0) * falloff * shadow;
    let glint = pow(max(dot(facet, halfway), 0.0), 60.0) * pow(hash(cell + 3.7), 3.0) * 0.12;
    let tint = mix(vec3f(1.0), BUTTON_COLOR, 0.45);
    let sheen = (pow(nh, 10.0) * 0.35 + pow(nh, 36.0) * 0.15 + glint * 2.0) * falloff * shadow;
    let edgeLight = chamfer * pow(max(dot(n, l), 0.0), 2.0) * 0.5 * falloff * shadow;
    let reflected = toLinear(LAMP_COLOR * tint) * (sheen + edgeLight);
    lampBtn = expose(BUTTON_COLOR, room, diffuse, reflected);
  }

  // Nocturne Linear-HDR metallic aluminium path (`f0 = buttonLin`), plus
  // inverse-square warm amber CRT light spilling onto the screen-facing side.
  var nocturneBtn = lampBtn;
  if (nocturne > 0.001) {
    let buttonLin = rigSrgbToLinear(BUTTON_COLOR);
    let glowGain = 0.65 + 0.35 * clamp(nocturneGlow, 0.0, 2.0);
    let roughness = mix(0.26, 0.14, chamfer);
    let studio = evalNocturneIrradiance(
      p.xy,
      p.z,
      n,
      VIEW,
      email.rig,
      roughness,
      buttonLin,
      shadow,
    );
    let stripMid = (email.rig.stripA.xyz + email.rig.stripB.xyz) * 0.5;
    let toStrip = normalize(stripMid - p);
    let halfStrip = normalize(toStrip + VIEW);
    let microGlint = pow(max(dot(facet, halfStrip), 0.0), 48.0)
      * pow(hash(cell + 3.7), 3.0)
      * 0.28
      * shadow;
    // Realistic inverse-square CRT light on the button's screen-facing wall & chamfer.
    let scrRect = screenRect();
    let scrR = screenRadius();
    let dScr = max(sdRoundRect(p.xy, scrRect, scrR), 0.0);
    let toScr = -edgeNormal(p.xy, scrRect, scrR);
    let faceScr = clamp(dot(n.xy, toScr) * 0.85 + n.z * 0.22, 0.0, 1.0);
    let invSqScr = 1.0 / (1.0 + (dScr / 10.0) * (dScr / 10.0));
    let crtPower = mix(1.4, 3.2, email.glow) * glowGain;
    let crtBtnHdr = buttonLin * rigSrgbToLinear(PHOSPHOR) * crtPower * 0.42 * invSqScr * faceScr;
    let hdrBtn = buttonLin * 0.72 * (studio.ambient * (1.0 - rShadow.y) + studio.directDiffuse * 0.90)
      + buttonLin * (0.065 * (1.0 - rShadow.y))
      + studio.specular * (0.72 + 0.35 * chamfer) * glowGain
      + buttonLin * microGlint
      + crtBtnHdr;
    nocturneBtn = rigToneMapLinearToSrgb(hdrBtn);
  }

  let color = mix(lampBtn, nocturneBtn, nocturne);
  return mix(BUTTON_COLOR, color, email.intensity);
}

// The card's shadow on the desk at p: the lamp's, and the soft dark at the
// pill's foot where the room's light cannot reach.
fn deskShadow(p: vec3f) -> f32 {
  let nocturne = clamp(email.rig.stripA.w, 0.0, 1.0);
  let hidden = 1.0 - visibility(p, PART_DESK);
  let lampStrength = (0.08 + 0.16 * falloffAt(p)) * 0.55;
  let nocturneStrength = clamp(0.30 + 0.42 * falloffAt(p), 0.0, 0.84);
  let lampShadow = hidden * hidden * mix(lampStrength, nocturneStrength, nocturne);
  let foot = (1.0 - smoothstep(0.0, 10.0, sdRoundRect(p.xy, pillRect(), pillRadius())))
    * mix(0.06, 0.26, nocturne);
  return (1.0 - (1.0 - lampShadow) * (1.0 - foot)) * email.intensity;
}

struct Hit {
  z: f32,
  part: i32,
  wall: i32,
}

fn hitAt(s: vec2f) -> Hit {
  var hit = Hit(-1.0, PART_DESK, 0);
  let pill = extrusion(s, pillRect(), pillRadius(), 0.0, pillHeight());
  if (pill.x > hit.z) {
    hit = Hit(pill.x, PART_PILL, select(0, 1, pill.y > 0.5));
  }
  let button = extrusion(s, buttonRect(), buttonRadius(), pillHeight(), buttonTop());
  // A button pressed flush with the pill still shows over it.
  if (button.x >= 0.0 && button.x >= hit.z) {
    hit = Hit(button.x, PART_BUTTON, select(0, 1, button.y > 0.5));
  }
  return hit;
}

// Premultiplied colour at screen point s, for what the ray there meets.
fn shade(s: vec2f, hit: Hit, footprint: f32) -> vec4f {
  if (hit.part == PART_DESK) {
    if (email.shadowFlags.x < 0.5) {
      return vec4f(0.0);
    }
    let nocturne = clamp(email.rig.stripA.w, 0.0, 1.0);
    let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
    let shadow = min(deskShadow(vec3f(s, 0.0)) * SHADOW_DEPTH, 1.0);
    return vec4f(shadowTint * shadow, shadow);
  }
  let p = vec3f(s.x, s.y + hit.z, hit.z);
  if (hit.part == PART_PILL) {
    return vec4f(shadePill(p, hit.wall != 0, footprint), 1.0);
  }
  return vec4f(shadeButton(p, hit.wall != 0), 1.0);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  // Local px under one device pixel; changes with camera zoom and DPR.
  let footprint = max(fwidth(in.local.x), fwidth(in.local.y));
  // Four samples smooth the silhouettes the ray cast leaves hard. Finding
  // what each sample meets is cheap and lighting it is not, so a pixel
  // whose samples all meet the same thing is lit once.
  let center = hitAt(in.local);
  var hits: array<Hit, 4>;
  var same = true;
  for (var i = 0; i < 4; i++) {
    let offset = (vec2f(f32(i & 1), f32(i >> 1u)) - 0.5) * 0.5 * footprint;
    hits[i] = hitAt(in.local + offset);
    same = same && hits[i].part == center.part && hits[i].wall == center.wall;
  }
  if (same) {
    return shade(in.local, center, footprint);
  }
  var sum = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let offset = (vec2f(f32(i & 1), f32(i >> 1u)) - 0.5) * 0.5 * footprint;
    sum += shade(in.local + offset, hits[i], footprint);
  }
  return sum * 0.25;
}

// Cheap composite pass: samples the cached external lighting texture and adds
// dynamic CRT phosphor glow over the glass screen and recessed wall spill so
// hover glow animations never re-run the ray-marched external lighting pass.
@fragment
fn fsComposite(in: VertexOut) -> @location(0) vec4f {
  let footprint = max(fwidth(in.local.x), fwidth(in.local.y));
  let margin = email.light.w;
  let uv = (in.local + vec2f(margin)) / (email.size + vec2f(margin * 2.0));
  var out = textureSampleLevel(externalTex, externalSampler, uv, 0.0);
  let nocturne = clamp(email.rig.stripA.w, 0.0, 1.0);
  // In Nocturne mode the full Linear-HDR CRT phosphor (1.4 -> 3.2) and wall/
  // button spill are evaluated directly in fs() before AgX tone-mapping.
  // Desk Lamp mode keeps its zero-raymarch hover glow composite here.
  let lampHover = email.glow * (1.0 - nocturne);
  if (lampHover <= 0.001) {
    return out;
  }
  let rect = screenRect();
  let p = vec2f(in.local.x, in.local.y + pillHeight());
  let inScreen = sdRoundRect(p, rect, screenRadius());
  if (inScreen >= 4.0) {
    return out;
  }
  let depth = -inScreen - SCREEN_WALL;
  let glass = smoothstep(-0.5, 0.5, depth);
  let middle = 1.0 - smoothstep(0.0, rect.z * 0.5, abs(p.x - (rect.x + rect.z * 0.5)));
  // Dynamic phosphor spill onto the recessed screen wall and lip:
  // invert expose()'s tone curve so amber radiance adds in linear light and
  // rolls off naturally without clipping the white rim to flat white.
  if (out.a > 0.5 && glass < 1.0 && email.intensity > 0.001) {
    let btnHit = extrusion(in.local, buttonRect(), buttonRadius(), pillHeight(), buttonTop()).x;
    if (btnHit < 0.0) {
      let spill = screenWallSpill(inScreen, glass);
      if (spill > 0.0) {
        let wallGlow = 0.5 * lampHover * email.intensity * (0.65 + 0.35 * middle) * spill;
        let srgb = clamp(out.rgb / out.a, vec3f(0.0), vec3f(1.0));
        let mapped = toLinear(srgb);
        let b = vec3f(1.0) - mapped;
        let lin = 2.0 * (sqrt(max(b * b + mapped, vec3f(0.0))) - b)
          + toLinear(PHOSPHOR) * wallGlow * EXPOSURE;
        let reMapped = lin * (1.0 + lin / (WHITE_POINT * WHITE_POINT)) / (1.0 + lin);
        out = vec4f(toSrgb(reMapped) * out.a, out.a);
      }
    }
  }
  if (glass <= 0.0) {
    return out;
  }
  let vignette = mix(0.55, 1.0, smoothstep(0.0, 10.0, depth));
  let fromLine = abs(fract((p.y - rect.y) / SCANLINE) - 0.5) * SCANLINE;
  let line = 1.0 - smoothstep(0.5 - footprint * 0.5, 0.5 + footprint * 0.5, fromLine);
  let scan = 1.0 - 0.45 * line * smoothstep(1.0, 2.0, SCANLINE / footprint);
  let boost = PHOSPHOR * lampHover * (0.08 + 0.1 * middle) * vignette * scan * glass;
  out = vec4f(min(out.rgb + boost, vec3f(out.a)), out.a);
  return out;
}
