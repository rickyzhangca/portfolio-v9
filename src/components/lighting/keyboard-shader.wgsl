// Draws the socials keyboard under the desk lamp: an aluminium chassis with
// three keycaps (low-profile, or sculpted mechanical caps with sloped sides),
// legends printed on their tops, and a toggle whose
// cylindrical knob slides between three stops in a groove milled into the
// chassis, each marked beside it. The DOM
// keyboard is drawn in an oblique view, where a height of z lifts a point z px
// up the screen, so its front faces show; the shader keeps that view. Every
// part is an extruded rounded rectangle (the knob a round one, the groove a
// rounded pocket), so a view ray is intersected with each analytically, and
// shadows test the same shapes. The keyboard casts its own shadow onto the
// desk around it.
// Units are the card's untransformed CSS px ("local px"); x runs right, y
// down and z up out of the desk. A footprint is where a part stands in the
// desk's plane: a point drawn at screen y on a face at height z has y + z.

struct Keyboard {
  size: vec2f,
  // 0 leaves the keyboard unlit, 1 is the full lamp.
  intensity: f32,
  // The look, as the toggle's position: 0 Logitech (round, dished caps),
  // 1 Apple (flat caps), 2 mechanical (tall, sloped, sculpted caps).
  mode: f32,
  // xyz: lamp position relative to the card's top left, z above the desk;
  // w: the canvas margin around the card for the shadow, in local px.
  light: vec4f,
  // The chassis's top face as drawn (screen px, at the chassis's height).
  chassis: vec4f,
  // Each key's slot as drawn on the chassis's top face.
  keys: array<vec4f, 3>,
  // The toggle's track and its knob at rest, as drawn on the top face.
  track: vec4f,
  knob: vec4f,
  // xyz: each keycap's height above the chassis; w: the knob's travel down
  // the track.
  travel: vec4f,
  // x: chassis height, y: chassis corner radius, z: keycap corner radius,
  // w: depth of the caps' round dish.
  shape: vec4f,
  // x: how far a keycap's top is inset from its foot (its sloped sides),
  // y: depth of the cylindrical dish across its top, z: 1 to draw desk shadow.
  cap: vec4f,
  // World-consistent StudioRig in surface-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the keyboard.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> kb: Keyboard;
@group(0) @binding(1) var legends: texture_2d_array<f32>;
@group(0) @binding(2) var legendSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let margin = kb.light.w;
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * (kb.size + vec2f(margin * 2.0)) - vec2f(margin);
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
// Rounded edges, in local px.
const CHASSIS_BEVEL = 2.0;
const KEY_BEVEL = 1.5;
// Steps down a keycap's height when looking for its sloped side.
const CAP_STEPS = 16;
// Tick marks printed beside the groove at each stop, as the DOM draws them:
// their gap from the groove, length and width, in local px.
const TICK_GAP = 4.0;
const TICK_LENGTH = 6.0;
const TICK_WIDTH = 1.5;
// A legend's box on its keycap, in local px.
const LEGEND_SIZE = 24.0;
const LEGEND_COLOR = vec3f(0.906);
// The dish stops this far inside the keycap's edge.
const DISH_INSET = 4.0;
// The toggle's groove, sunk into the chassis's top face.
const GROOVE_DEPTH = 4.0;
const GROOVE_LIP = 1.2;
// The knob: a short steel cylinder standing on the groove's floor, nearly as
// wide as the groove, and rising above the face.
const KNOB_RADIUS = 9.0;
const KNOB_RISE = 5.0;
const KNOB_BEVEL = 1.2;
// Shadows: penumbra growth with distance (1 / the lamp's apparent radius)
// and its limits, as the badge's (badge-shader.wgsl).
const SHADOW_SOFTNESS = 2.5;
const MIN_PENUMBRA = 2.0;
const MAX_PENUMBRA = 16.0;
const SHADOW_STEPS = 6;
// Light the room gives every face, and how much the lamp adds.
// Lit as the email card is (email-shader.wgsl): summed in linear light,
// tone mapped, and encoded back to sRGB, so metal stays clean away from the
// lamp, and shadows and turned faces give the dark.
const ROOM_LIGHT = 0.95;
const LAMP_LIGHT = 0.8;
const EXPOSURE = 1.5;
const WHITE_POINT = 2.0;
// Analytical 1-bounce reflections on the bead-blasted anodised aluminium
// chassis and toggle groove: crispest at a part's foot and softly blurred out
// by satin roughness within ~14-22 local px.
const REFL_MAX_DIST = 22.0;
const REFL_KEY_FADE = 22.0;
const REFL_KNOB_FADE = 18.0;
const REFL_ROUGH_BASE = 0.45;
const REFL_ROUGH_SPREAD = 0.26;
const KNOB_GLINT_COLOR = vec3f(0.62, 0.65, 0.70);

const PART_DESK = 0;
const PART_CHASSIS = 1;
const PART_KEY = 2;
const PART_KNOB = 3;

fn sdRoundRect(p: vec2f, rect: vec4f, radius: f32) -> f32 {
  let half = rect.zw * 0.5;
  let r = min(radius, min(half.x, half.y));
  let q = abs(p - (rect.xy + half)) - half + vec2f(r);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Signed distance (.x) and analytical outward unit normal (.yz) of a rounded
// rectangle, without finite differences.
fn sdRoundRectGrad(p: vec2f, rect: vec4f, radius: f32) -> vec3f {
  let half = rect.zw * 0.5;
  let r = min(radius, min(half.x, half.y));
  let rel = p - (rect.xy + half);
  let sgn = vec2f(select(-1.0, 1.0, rel.x >= 0.0), select(-1.0, 1.0, rel.y >= 0.0));
  let q = abs(rel) - half + vec2f(r);
  let mq = max(q, vec2f(0.0));
  let ml = length(mq);
  let sd = ml + min(max(q.x, q.y), 0.0) - r;
  var g: vec2f;
  if (ml > 1e-5) {
    g = (mq / ml) * sgn;
  } else {
    g = select(vec2f(0.0, sgn.y), vec2f(sgn.x, 0.0), q.x > q.y);
  }
  return vec3f(sd, g);
}

// Ray interval [tMin, tMax] where pz + rz * t lies in [z0, z1] within
// [0, maxRange]; tMin >= tMax indicates a miss.
fn zSlab(pz: f32, rz: f32, z0: f32, z1: f32, maxRange: f32) -> vec2f {
  if (abs(rz) <= 1e-4) {
    if (pz < z0 || pz > z1) {
      return vec2f(1.0, 0.0);
    }
    return vec2f(0.0, maxRange);
  }
  let tA = (z0 - pz) / rz;
  let tB = (z1 - pz) / rz;
  return vec2f(max(min(tA, tB), 0.0), min(max(tA, tB), maxRange));
}

// The outward direction of a rounded rectangle's edge nearest p.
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
// the top face and 1 on the front wall. The ray falls as it runs up the
// footprint, so the first face it meets is the highest.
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

fn chassisHeight() -> f32 {
  return kb.shape.x;
}

// Footprints in the desk's plane.
fn chassisRect() -> vec4f {
  return kb.chassis + vec4f(0.0, chassisHeight(), 0.0, 0.0);
}

fn keyRect(i: i32) -> vec4f {
  return kb.keys[i] + vec4f(0.0, chassisHeight(), 0.0, 0.0);
}

fn trackRect() -> vec4f {
  return kb.track + vec4f(0.0, chassisHeight(), 0.0, 0.0);
}

fn keyTop(i: i32) -> f32 {
  return chassisHeight() + kb.travel[i];
}

// A keycap's outline at its inset: its sides slope in towards the top.
fn capRect(i: i32, inset: f32) -> vec4f {
  return keyRect(i) + vec4f(vec2f(inset), vec2f(-2.0 * inset));
}

fn capRadius(inset: f32) -> f32 {
  return max(kb.shape.z - inset * 0.5, 1.0);
}

fn capInsetAt(i: i32, z: f32) -> f32 {
  let rise = max(keyTop(i) - chassisHeight(), 0.01);
  return kb.cap.x * clamp((z - chassisHeight()) / rise, 0.0, 1.0);
}

fn insideCap(s: vec2f, i: i32, z: f32) -> bool {
  let inset = capInsetAt(i, z);
  return sdRoundRect(vec2f(s.x, s.y + z), capRect(i, inset), capRadius(inset)) <= 0.0;
}

// The view ray through s against keycap i, whose sides may slope: x is the
// height it meets it at (-1 for a miss), y is 0 on the top and 1 on a side.
// It steps down the cap's height, then bisects the step it entered in.
fn keyHit(s: vec2f, i: i32) -> vec2f {
  let foot = chassisHeight();
  let top = keyTop(i);
  let span = column(s.x, keyRect(i), kb.shape.z);
  if (span.x > span.y || s.y + foot > span.y || s.y + top < span.x) {
    return vec2f(-1.0, 0.0);
  }
  if (insideCap(s, i, top)) {
    return vec2f(top, 0.0);
  }
  var above = top;
  for (var k = 1; k <= CAP_STEPS; k++) {
    let z = mix(top, foot, f32(k) / f32(CAP_STEPS));
    if (insideCap(s, i, z)) {
      var inside = z;
      var outside = above;
      for (var b = 0; b < 6; b++) {
        let middle = 0.5 * (inside + outside);
        if (insideCap(s, i, middle)) {
          inside = middle;
        } else {
          outside = middle;
        }
      }
      return vec2f(inside, 1.0);
    }
    above = z;
  }
  return vec2f(-1.0, 0.0);
}

// A value for each look, blended along the toggle's travel.
fn byLook(logi: vec3f, apple: vec3f, mech: vec3f) -> vec3f {
  return mix(mix(logi, apple, clamp(kb.mode, 0.0, 1.0)), mech, clamp(kb.mode - 1.0, 0.0, 1.0));
}

fn grooveRadius() -> f32 {
  return min(kb.track.z, kb.track.w) * 0.5;
}

fn grooveFloor() -> f32 {
  return chassisHeight() - GROOVE_DEPTH;
}

fn knobTop() -> f32 {
  return chassisHeight() + KNOB_RISE;
}

// The knob's round footprint, centred where the DOM draws the knob.
fn knobRect() -> vec4f {
  let rest = kb.knob.xy + kb.knob.zw * 0.5;
  let center = vec2f(rest.x, rest.y + kb.travel.w + chassisHeight());
  return vec4f(center - vec2f(KNOB_RADIUS), vec2f(KNOB_RADIUS * 2.0));
}

// The chassis's surface through screen point s, with the groove cut into
// it: x is the height (-1 for a miss), y the face: 0 top, 1 front wall,
// 2 groove floor, 3 the groove's far wall (the near one faces away).
fn chassisSurface(s: vec2f) -> vec2f {
  let outer = extrusion(s, chassisRect(), kb.shape.y, 0.0, chassisHeight());
  if (outer.x < 0.0 || outer.y > 0.5) {
    return outer;
  }
  let groove = trackRect();
  if (sdRoundRect(vec2f(s.x, s.y + chassisHeight()), groove, grooveRadius()) > 0.0) {
    return outer;
  }
  // Inside the groove the ray falls on towards its far wall.
  let span = column(s.x, groove, grooveRadius());
  if (s.y + grooveFloor() >= span.x) {
    return vec2f(grooveFloor(), 2.0);
  }
  return vec2f(span.x - s.y, 3.0);
}

// A rounded edge between a top face and a wall: `along` runs from 0 (facing
// straight up) to 1 (facing straight out, along `outward`).
fn bevel(outward: vec2f, along: f32) -> vec3f {
  let angle = clamp(along, 0.0, 1.0) * 1.5707963;
  return vec3f(outward * sin(angle), cos(angle));
}

// How much of the lamp reaches p past one extruded part, softened by how
// near the shadow ray passes to it for how far it has come.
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

// The lamp as shadows see it from p: no further off than casts a shadow 1.6
// times as long as the caster is tall, as the DOM shadows are capped
// (lamp-shadow.ts), so a distant lamp does not stretch them across the desk.
fn shadowLamp(p: vec3f) -> vec3f {
  let lamp = kb.light.xyz;
  let nocturne = clamp(kb.rig.stripA.w, 0.0, 1.0);
  let away = lamp.xy - p.xy;
  let reach = mix(1.6, 3.8, nocturne) * (lamp.z - p.z);
  let distance = length(away);
  if (distance <= reach) {
    return lamp;
  }
  return vec3f(p.xy + away * (reach / distance), lamp.z);
}

// How much of the lamp reaches p past every part but the one it lies on.
fn visibility(p: vec3f, part: i32, index: i32) -> f32 {
  let lamp = shadowLamp(p);
  var visible = 1.0;
  if (part != PART_CHASSIS) {
    visible = min(visible, visiblePast(p, lamp, chassisRect(), kb.shape.y, 0.0, chassisHeight()));
  }
  for (var i = 0; i < 3; i++) {
    if (part != PART_KEY || index != i) {
      visible = min(
        visible,
        visiblePast(
          p,
          lamp,
          capRect(i, kb.cap.x * 0.5),
          capRadius(kb.cap.x * 0.5),
          chassisHeight(),
          keyTop(i),
        ),
      );
    }
  }
  if (part != PART_KNOB) {
    visible = min(
      visible,
      visiblePast(p, lamp, knobRect(), KNOB_RADIUS, grooveFloor(), knobTop()),
    );
  }
  return smoothstep(0.0, 1.0, clamp(visible, 0.0, 1.0));
}

fn falloffAt(p: vec3f) -> f32 {
  let lamp = kb.light.xyz;
  let nocturne = clamp(kb.rig.stripA.w, 0.0, 1.0);
  let span = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  return 1.0 / (1.0 + pow(length(lamp - p) / max(span, 1.0), 2.0));
}

struct Finish {
  albedo: vec3f,
  // Strength and shininess of a tight highlight (xy) and a wide sheen (zw).
  lobes: vec4f,
}

// Below the chassis's face only the groove's opening lets the lamp in: how
// much of it reaches p past the groove's rim.
fn grooveLight(p: vec3f) -> f32 {
  let face = chassisHeight();
  if (p.z >= face - 0.01) {
    return 1.0;
  }
  let toLamp = kb.light.xyz - p;
  if (toLamp.z <= 0.0) {
    return 0.0;
  }
  let opening = p.xy + toLamp.xy * (face - p.z) / toLamp.z;
  return 1.0 - smoothstep(-1.0, 1.0, sdRoundRect(opening, trackRect(), grooveRadius()));
}

// A surface lit by the room and the lamp.
fn toLinear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

fn toSrgb(c: vec3f) -> vec3f {
  return pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
}

// Bead-blasted aluminium anodised a deep, cool graphite: dark enough to read
// as metal rather than grey plastic, with a broad sheen of the lamp and a
// brighter, tighter one.
fn chassisFinish() -> Finish {
  let albedo = byLook(vec3f(0.3, 0.31, 0.335), vec3f(0.26, 0.27, 0.295), vec3f(0.28, 0.29, 0.315));
  return Finish(albedo, vec4f(0.3, 40.0, 0.18, 8.0));
}

// Matte keycap plastic.
fn capFinish() -> Finish {
  let albedo = byLook(vec3f(0.2, 0.205, 0.215), vec3f(0.16, 0.162, 0.17), vec3f(0.19, 0.192, 0.2));
  return Finish(albedo, vec4f(0.05, 24.0, 0.02, 5.0));
}

struct Reflection {
  // Linear light reflected from nearby parts (keycaps and steel knob).
  radiance: vec3f,
  // Share of the chassis's open room/environment lobe occluded by reflected
  // parts (0..1), so dark matte keycaps naturally darken and ground the metal.
  block: f32,
}

// Analytical 1-bounce metallic reflection on the bead-blasted anodised
// aluminium chassis (top face, bevel, groove floor, and machined groove far
// wall) against the three keycaps and the brushed-steel toggle knob.
fn chassisReflection(
  p: vec3f,
  n: vec3f,
  face: i32,
  lamp: vec3f,
  rShadow: vec2f,
) -> Reflection {
  let r = normalize(reflect(-VIEW, n));
  let nv = clamp(dot(n, VIEW), 0.0, 1.0);
  // Roughness-aware Schlick Fresnel: bare machined aluminium on the groove's
  // far wall reflects slightly more crisply than the anodised satin top.
  var f0 = 0.24;
  var roughness = 0.35;
  if (face == 3) {
    f0 = 0.32;
    roughness = 0.28;
  } else if (face == 2) {
    f0 = 0.22;
    roughness = 0.34;
  }
  let fresnel = f0 + (max(1.0 - roughness, f0) - f0) * pow(1.0 - nv, 5.0);

  var radiance = vec3f(0.0);
  var block = 0.0;

  // 1. Three keycaps: trace from chassisHeight() to keyTop(i) with two
  //    analytical directional SDF steps (handling both vertical and sloped
  //    mechanical walls) on the chassis top face and bevel (face == 0).
  if (face == 0) {
    let z0 = chassisHeight();
    let capLinear = toLinear(capFinish().albedo);
    for (var i = 0; i < 3; i++) {
      let z1 = keyTop(i);
      let capHeight = z1 - z0;
      if (capHeight <= 0.25) {
        continue;
      }
      let slab = zSlab(p.z, r.z, z0, z1, REFL_MAX_DIST);
      if (slab.x >= slab.y) {
        continue;
      }
      let slope = kb.cap.x / max(capHeight, 0.01);

      // Step 1: analytical cone-edge approach from the height slab entry.
      let q0 = p + r * slab.x;
      let inset0 = capInsetAt(i, q0.z);
      let g0 = sdRoundRectGrad(q0.xy, capRect(i, inset0), capRadius(inset0));
      let dd0 = dot(r.xy, g0.yz) + r.z * slope;
      var tHit = slab.x;
      if (g0.x > 0.0) {
        let rate = REFL_ROUGH_SPREAD - dd0;
        tHit = select(slab.y, clamp(slab.x + g0.x / rate, slab.x, slab.y), rate > 1e-4);
      }

      // Step 2: continuous Newton refinement onto curved corners and sloped walls.
      let q1 = p + r * tHit;
      let inset1 = capInsetAt(i, q1.z);
      let g1 = sdRoundRectGrad(q1.xy, capRect(i, inset1), capRadius(inset1));
      let dd1 = dot(r.xy, g1.yz) + r.z * slope;
      if (g1.x > 0.0) {
        let pull = smoothstep(0.0, -0.15, dd1);
        tHit = clamp(tHit + pull * (-g1.x / min(dd1, -0.05)), slab.x, slab.y);
      }

      // Satin roughness cone: probe slightly past entry (clamped to the cap's
      // height slab) so square wall hits saturate while corners, rims and
      // grazing sides soften naturally with travel distance tHit.
      let coneR = REFL_ROUGH_BASE + REFL_ROUGH_SPREAD * tHit;
      let tProbe = min(tHit + coneR, slab.y);
      let qProbe = p + r * tProbe;
      let insetP = capInsetAt(i, qProbe.z);
      let gProbe = sdRoundRectGrad(qProbe.xy, capRect(i, insetP), capRadius(insetP));
      let cov = 1.0 - smoothstep(-coneR * 0.35, coneR, gProbe.x);
      if (cov <= 0.001) {
        continue;
      }

      let tNorm = tHit / 9.0;
      let distFade = (1.0 / (1.0 + tNorm * tNorm))
        * (1.0 - smoothstep(13.0, REFL_KEY_FADE, tHit));
      let heightBoost = mix(0.85, 1.25, smoothstep(5.0, 18.0, capHeight));
      let weight = fresnel * cov * distFade * heightBoost;

      let qHit = p + r * tHit;
      let topEdge = smoothstep(z1 - KEY_BEVEL * 2.0, z1, qHit.z);
      let capN = normalize(vec3f(gProbe.yz, slope + topEdge * 0.55));
      let lCap = normalize(lamp - qHit);
      let capFalloff = falloffAt(qHit);
      let capDiff = max(dot(capN, lCap), 0.0) * capFalloff * rShadow.x;
      let capRoom = (0.55 + 0.45 * capN.z) * (1.0 - rShadow.y);
      let capRad = capLinear * (ROOM_LIGHT * capRoom + LAMP_LIGHT * capDiff);

      block += weight * 1.3;
      radiance += capRad * weight * 0.75;
    }
  }

  // 2. Brushed-steel toggle knob: closed-form cylinder ray-slab test from
  //    grooveFloor() to knobTop().
  let kSlab = zSlab(p.z, r.z, grooveFloor(), knobTop(), REFL_KNOB_FADE);
  if (kSlab.x < kSlab.y) {
    let kRect = knobRect();
    let kc = kRect.xy + kRect.zw * 0.5;
    let oc = p.xy - kc;
    let d = r.xy;
    let a = dot(d, d);
    var tKnob = kSlab.x;
    if (a > 1e-6) {
      let b = dot(oc, d);
      let c = dot(oc, oc) - KNOB_RADIUS * KNOB_RADIUS;
      let disc = b * b - a * c;
      if (disc >= 0.0) {
        let root = sqrt(disc);
        let tEnter = (-b - root) / a;
        let tExit = (-b + root) / a;
        if (tExit >= kSlab.x && tEnter <= kSlab.y) {
          tKnob = clamp(tEnter, kSlab.x, kSlab.y);
        } else {
          tKnob = clamp(-b / a, kSlab.x, kSlab.y);
        }
      } else {
        tKnob = clamp(-b / a, kSlab.x, kSlab.y);
      }
    }

    let coneR = REFL_ROUGH_BASE + (REFL_ROUGH_SPREAD * 0.92) * tKnob;
    let tProbe = min(tKnob + coneR, kSlab.y);
    let sdProbe = min(length(oc + d * tKnob), length(oc + d * tProbe)) - KNOB_RADIUS;
    let cov = 1.0 - smoothstep(-coneR * 0.35, coneR, sdProbe);

    if (cov > 0.001) {
      let tNorm = tKnob / 7.5;
      let distFade = (1.0 / (1.0 + tNorm * tNorm))
        * (1.0 - smoothstep(10.0, REFL_KNOB_FADE, tKnob));
      let faceGain = select(0.46, 0.58, face == 3);
      let weight = fresnel * cov * distFade;

      let qKnob = p + r * tKnob;
      let radial = qKnob.xy - kc;
      let radialLen = length(radial);
      let knobOut = select(vec2f(0.0, 1.0), radial / radialLen, radialLen > 1e-4);
      let topRim = smoothstep(knobTop() - KNOB_BEVEL * 2.0, knobTop(), qKnob.z);
      let knobN = normalize(vec3f(knobOut, topRim * 0.65));
      let lKnob = normalize(lamp - qKnob);
      let knobFalloff = falloffAt(qKnob);
      let knobDiff = max(dot(knobN, lKnob), 0.0);
      let hKnob = lKnob - r;
      let hKnobLen = length(hKnob);
      let knobHalf = select(vec3f(0.0), hKnob / hKnobLen, hKnobLen > 1e-4);
      let knobSpec = pow(max(dot(knobN, knobHalf), 0.0), 24.0) * 0.75;
      let knobRoom = ROOM_LIGHT * 0.34 * (1.0 - rShadow.y);
      let knobLamp = (LAMP_LIGHT * (0.28 + 0.72 * knobDiff) + knobSpec) * knobFalloff * rShadow.x;
      let knobRad = toLinear(KNOB_GLINT_COLOR) * (knobRoom + knobLamp);

      block += weight * 0.35;
      radiance += knobRad * weight * faceGain;
    }
  }

  return Reflection(radiance, clamp(block, 0.0, 0.5));
}

fn lit(
  p: vec3f,
  n: vec3f,
  finish: Finish,
  part: i32,
  index: i32,
  face: i32,
  occlusion: f32,
) -> vec3f {
  let lamp = kb.light.xyz;
  let nocturne = clamp(kb.rig.stripA.w, 0.0, 1.0);
  let nocturneGlow = max(kb.rig.stripB.w, 0.0);
  let l = normalize(lamp - p);
  let falloff = falloffAt(p);
  let rShadow = evalReceiverShadowNocturne(p.xy, p.z, lamp, kb.casters, nocturne);
  let shadow = visibility(p, part, index) * grooveLight(p) * rShadow.x;
  var refl = Reflection(vec3f(0.0), 0.0);
  if (part == PART_CHASSIS && face != 1) {
    refl = chassisReflection(p, n, face, lamp, rShadow);
  }

  // Desk Lamp path (preserved for nocturne == 0).
  var lampColor = finish.albedo;
  if (nocturne < 0.999) {
    let room = (0.55 + 0.45 * n.z) * occlusion * (1.0 - rShadow.y);
    let diffuse = max(dot(n, l), 0.0) * falloff * shadow;
    let nh = max(dot(n, normalize(l + VIEW)), 0.0);
    let lobes = finish.lobes;
    let shine = (pow(nh, lobes.y) * lobes.x + pow(nh, lobes.w) * lobes.z) * falloff * shadow;
    let albedoLin = toLinear(finish.albedo);
    let base = albedoLin * (ROOM_LIGHT * room * (1.0 - refl.block) + LAMP_LIGHT * diffuse);
    let spec = toLinear(LAMP_COLOR) * shine * (1.0 - refl.block * 0.45);
    let light = (base + spec + refl.radiance) * EXPOSURE;
    lampColor = toSrgb(light * (1.0 + light / (WHITE_POINT * WHITE_POINT)) / (1.0 + light));
  }

  // Nocturne Linear-HDR StudioRig + AgX path: sleek dark gunmetal aluminium
  // chassis, razor-sharp metallic glints on the bevel, milled groove lip, and
  // cylindrical brushed-steel knob, and sculpted low-key keycaps.
  var nocturneColor = lampColor;
  if (nocturne > 0.001) {
    let albedoLin = rigSrgbToLinear(finish.albedo);
    var roughness = 0.28;
    var metallic = 0.78;
    var f0 = mix(vec3f(0.04), clamp(albedoLin * 1.45 + vec3f(0.18), vec3f(0.0), vec3f(0.95)), 0.78);
    if (part == PART_CHASSIS && face == 3) {
      roughness = 0.14;
      metallic = 0.92;
      f0 = vec3f(0.68, 0.71, 0.76);
    } else if (part == PART_CHASSIS && face == 2) {
      roughness = 0.36;
      metallic = 0.55;
      f0 = mix(vec3f(0.04), clamp(albedoLin * 1.3 + vec3f(0.08), vec3f(0.0), vec3f(0.95)), 0.55);
    } else if (part == PART_KNOB) {
      roughness = 0.16;
      metallic = 0.94;
      f0 = vec3f(0.72, 0.75, 0.80);
    } else if (part == PART_KEY) {
      roughness = 0.34;
      metallic = 0.0;
      f0 = vec3f(0.045);
    }
    let studio = evalNocturneIrradiance(
      p.xy,
      p.z,
      n,
      VIEW,
      kb.rig,
      roughness,
      f0,
      shadow,
    );
    let glowGain = 0.72 + 0.28 * clamp(nocturneGlow, 0.0, 2.0);
    // Clean overhead dark-studio environment sheen on anodized graphite chassis
    // and brushed-steel knob (0 on matte keycaps where metallic == 0).
    let metalEnv = f0 * (0.068 * metallic * occlusion * (1.0 - rShadow.y) * (1.0 - refl.block));
    // Keep printed keycap legends & stop tick marks cleanly legible, and lift
    // matte charcoal keycaps subtly so sculpted dishes stay distinct from black.
    let legendLuma = dot(finish.albedo, vec3f(0.299, 0.587, 0.114));
    let legendLift = albedoLin * smoothstep(0.55, 0.85, legendLuma) * 0.042 * (1.0 - rShadow.y);
    let keyDiffLift = select(1.0, 1.18, part == PART_KEY);
    let diffWeight = (1.0 - metallic * 0.58) * keyDiffLift;
    let hdr = albedoLin * diffWeight * (
      studio.ambient * occlusion * (1.0 - rShadow.y) * (1.0 - refl.block)
      + studio.directDiffuse * select(1.0, 0.84, part == PART_KEY)
    )
      + metalEnv
      + studio.specular * (0.85 * glowGain) * (1.0 - refl.block * 0.45) * (0.45 + 0.55 * occlusion)
      + refl.radiance * 0.22
      + legendLift;
    nocturneColor = rigToneMapLinearToSrgb(hdr);
  }

  let color = mix(lampColor, nocturneColor, nocturne);
  return mix(finish.albedo, color, kb.intensity);
}

fn legendAt(p: vec2f, i: i32, footprint: f32) -> f32 {
  let rect = keyRect(i);
  let uv = (p - (rect.xy + rect.zw * 0.5)) / LEGEND_SIZE + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) {
    return 0.0;
  }
  let texels = f32(textureDimensions(legends).x) / LEGEND_SIZE;
  let lod = log2(max(texels * footprint, 1.0));
  return textureSampleLevel(legends, legendSampler, uv, i, lod).a;
}

// How much of a tick mark covers p on the chassis's face.
fn tickMarks(p: vec2f) -> f32 {
  let rest = kb.knob.xy + kb.knob.zw * 0.5;
  let travelRange = kb.track.w - kb.knob.w;
  let start = kb.track.x + kb.track.z + TICK_GAP + TICK_WIDTH * 0.5;
  let end = start + TICK_LENGTH - TICK_WIDTH;
  var mark = 0.0;
  for (var k = 0; k < 3; k++) {
    // Level with the middle of the knob as it is seen, which its rise lifts
    // up the screen.
    let y = rest.y + chassisHeight() + f32(k) * travelRange * 0.5 - KNOB_RISE * 0.5;
    let d = length(p - vec2f(clamp(p.x, start, end), y)) - TICK_WIDTH * 0.5;
    mark = max(mark, 1.0 - smoothstep(-0.4, 0.4, d));
  }
  return mark;
}

// The chassis at p, on the given face (chassisSurface).
fn shadeChassis(p: vec3f, face: i32) -> vec3f {
  let rect = chassisRect();
  let radius = kb.shape.y;
  let outward = edgeNormal(p.xy, rect, radius);
  let groove = sdRoundRect(p.xy, trackRect(), grooveRadius());
  let intoGroove = -edgeNormal(p.xy, trackRect(), grooveRadius());
  var n: vec3f;
  var finish = chassisFinish();
  var occlusion = 1.0;
  if (face == 1) {
    n = bevel(outward, 1.0 - 0.5 * clamp(1.0 - (chassisHeight() - p.z) / CHASSIS_BEVEL, 0.0, 1.0));
    // The desk's edge hides the foot of the wall from the room.
    occlusion = mix(0.75, 1.0, smoothstep(0.0, chassisHeight(), p.z));
  } else if (face == 2) {
    // The groove's floor: anodised dark, hidden from the room near its walls
    // and around the knob's foot.
    n = vec3f(0.0, 0.0, 1.0);
    finish.albedo = vec3f(0.11, 0.112, 0.12);
    finish.lobes = vec4f(0.06, 40.0, 0.02, 6.0);
    let knob = sdRoundRect(p.xy, knobRect(), KNOB_RADIUS);
    occlusion = mix(0.45, 0.85, smoothstep(0.0, 5.0, -groove))
      * (1.0 - (1.0 - smoothstep(0.0, 3.0, knob)) * 0.35);
  } else if (face == 3) {
    // The groove's far wall, machined bare, darker towards the floor.
    n = bevel(intoGroove, 1.0 - 0.5 * clamp(1.0 - (chassisHeight() - p.z) / GROOVE_LIP, 0.0, 1.0));
    finish.albedo *= 0.8;
    occlusion = mix(0.5, 0.9, smoothstep(grooveFloor(), chassisHeight(), p.z));
  } else {
    let edge = sdRoundRect(p.xy, rect, radius);
    n = bevel(outward, 0.5 * clamp(1.0 + edge / CHASSIS_BEVEL, 0.0, 1.0));
    // The stops' tick marks, printed light beside the groove.
    finish.albedo = mix(finish.albedo, vec3f(0.78), tickMarks(p.xy) * 0.8);
    // The groove's lip rolls down into it.
    if (groove < GROOVE_LIP) {
      n = bevel(intoGroove, 0.5 * clamp(1.0 - groove / GROOVE_LIP, 0.0, 1.0));
    }
    // Raised parts hide the face around their feet from the room.
    for (var i = 0; i < 3; i++) {
      let nearKey = 1.0 - smoothstep(0.0, 5.0, sdRoundRect(p.xy, keyRect(i), kb.shape.z));
      occlusion *= 1.0 - nearKey * 0.35 * smoothstep(0.0, 3.0, kb.travel[i]);
    }
  }
  return lit(p, n, finish, PART_CHASSIS, 0, face, occlusion);
}

// Keycap i at p: its top (dished, with its legend) or its front wall.
fn shadeKey(p: vec3f, i: i32, wall: bool, footprint: f32) -> vec3f {
  let inset = capInsetAt(i, p.z);
  let rect = capRect(i, inset);
  let radius = capRadius(inset);
  let outward = edgeNormal(p.xy, rect, radius);
  var finish = capFinish();
  var n: vec3f;
  if (wall) {
    // Sloped sides lean back by the inset over the cap's height.
    let slope = kb.cap.x / max(keyTop(i) - chassisHeight(), 0.01);
    let side = normalize(vec3f(outward, slope));
    let edge = clamp(1.0 - (keyTop(i) - p.z) / KEY_BEVEL, 0.0, 1.0);
    n = normalize(mix(side, normalize(side + vec3f(0.0, 0.0, 1.0)), edge));
  } else {
    let edge = sdRoundRect(p.xy, rect, radius);
    n = bevel(outward, 0.5 * clamp(1.0 + edge / KEY_BEVEL, 0.0, 1.0));
    // A mechanical cap's top is a shallow cylinder across its width.
    let trough = kb.cap.y;
    if (trough > 0.0) {
      let halfWidth = rect.z * 0.5 - 2.0;
      let across = p.x - (rect.x + rect.z * 0.5);
      let inTrough = 1.0 - smoothstep(halfWidth - 0.75, halfWidth, abs(across));
      let cylinder = halfWidth * halfWidth / (2.0 * trough);
      n = normalize(n + vec3f(-across / cylinder * inTrough, 0.0, 0.0));
    }
    // A shallow spherical dish: the surface rises towards its rim.
    let center = rect.xy + rect.zw * 0.5;
    let dishRadius = min(rect.z, rect.w) * 0.5 - DISH_INSET;
    let depth = kb.shape.w;
    if (depth > 0.0) {
      let d = p.xy - center;
      let inDish = 1.0 - smoothstep(dishRadius - 0.75, dishRadius, length(d));
      let sphere = dishRadius * dishRadius / (2.0 * depth);
      n = normalize(n + vec3f(-d / sphere * inDish, 0.0));
      // The dish's floor is moulded a shade darker than the flat around it.
      finish.albedo *= 1.0 - 0.05 * inDish * smoothstep(0.0, 1.0, depth);
    }
    let legend = legendAt(p.xy, i, footprint);
    finish.albedo = mix(finish.albedo, LEGEND_COLOR, legend);
  }
  return lit(p, n, finish, PART_KEY, i, 0, 1.0);
}

// The knob at p: brushed steel, a flat top with a rounded edge over a
// polished side.
fn shadeKnob(p: vec3f, wall: bool) -> vec3f {
  let rect = knobRect();
  let outward = edgeNormal(p.xy, rect, KNOB_RADIUS);
  var n: vec3f;
  if (wall) {
    n = bevel(outward, 1.0 - 0.5 * clamp(1.0 - (knobTop() - p.z) / KNOB_BEVEL, 0.0, 1.0));
  } else {
    let edge = sdRoundRect(p.xy, rect, KNOB_RADIUS);
    n = bevel(outward, 0.5 * clamp(1.0 + edge / KNOB_BEVEL, 0.0, 1.0));
  }
  let finish = Finish(vec3f(0.6, 0.62, 0.66), vec4f(0.5, 80.0, 0.12, 10.0));
  return lit(p, n, finish, PART_KNOB, 0, 0, 1.0);
}

// The keyboard's shadow on the desk at p: the lamp's, and the soft dark at
// the chassis's foot where the room's light cannot reach.
fn deskShadow(p: vec3f) -> f32 {
  let nocturne = clamp(kb.rig.stripA.w, 0.0, 1.0);
  let hidden = 1.0 - visibility(p, PART_DESK, 0);
  let lampStrength = (0.08 + 0.16 * falloffAt(p)) * 0.9;
  let nocturneStrength = clamp(0.32 + 0.44 * falloffAt(p), 0.0, 0.86);
  let lamp = hidden * hidden * mix(lampStrength, nocturneStrength, nocturne);
  let foot = (1.0 - smoothstep(0.0, 7.0, sdRoundRect(p.xy, chassisRect(), kb.shape.y)))
    * mix(0.16, 0.34, nocturne);
  return (1.0 - (1.0 - lamp) * (1.0 - foot)) * kb.intensity;
}

struct Hit {
  z: f32,
  part: i32,
  index: i32,
  wall: i32,
  face: i32,
}

fn hitAt(s: vec2f) -> Hit {
  var hit = Hit(-1.0, PART_DESK, 0, 0, 0);

  let chassis = chassisSurface(s);
  if (chassis.x > hit.z) {
    hit = Hit(chassis.x, PART_CHASSIS, 0, 0, i32(chassis.y + 0.5));
  }
  for (var i = 0; i < 3; i++) {
    let key = keyHit(s, i);
    // A key pressed flush with the chassis still shows over it.
    if (key.x >= 0.0 && key.x >= hit.z) {
      hit = Hit(key.x, PART_KEY, i, select(0, 1, key.y > 0.5), 0);
    }
  }
  let knob = extrusion(s, knobRect(), KNOB_RADIUS, grooveFloor(), knobTop());
  if (knob.x > hit.z) {
    hit = Hit(knob.x, PART_KNOB, 0, select(0, 1, knob.y > 0.5), 0);
  }

  return hit;
}

// Premultiplied colour at screen point s, for what the ray there meets.
fn shade(s: vec2f, hit: Hit, footprint: f32) -> vec4f {
  if (hit.part == PART_DESK) {
    if (kb.cap.z < 0.5) {
      return vec4f(0.0);
    }
    let nocturne = clamp(kb.rig.stripA.w, 0.0, 1.0);
    let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
    let shadow = min(deskShadow(vec3f(s, 0.0)) * SHADOW_DEPTH, 1.0);
    return vec4f(shadowTint * shadow, shadow);
  }
  let p = vec3f(s.x, s.y + hit.z, hit.z);
  if (hit.part == PART_CHASSIS) {
    return vec4f(shadeChassis(p, hit.face), 1.0);
  }
  if (hit.part == PART_KEY) {
    return vec4f(shadeKey(p, hit.index, hit.wall != 0, footprint), 1.0);
  }
  return vec4f(shadeKnob(p, hit.wall != 0), 1.0);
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
    same = same
      && hits[i].part == center.part
      && hits[i].index == center.index
      && hits[i].wall == center.wall
      && hits[i].face == center.face;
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
