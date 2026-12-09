// Draws the fun-project icons under the desk lamp as plastic keycaps lying on
// the desk, each with its icon printed on its top. The DOM draws the icons in
// the desk's oblique view (as id1-shader.wgsl does), where a height
// of z lifts a point z px up the screen: a cap's top shows above its front.
// A cap is a rounded square extruded into a soft pillow: its top rolls over
// into its sides along a quarter circle and its foot tucks under along a
// smaller one, so the ray is marched down the cap's height. Caps the pointer lifts float off the desk, and shade the
// desk and their neighbours.
// Units are the card's untransformed CSS px ("local px"); x runs right, y
// down and z up out of the desk. A footprint is where a cap stands in the
// desk's plane: a point drawn at screen y on a face at height z has y + z.

const MAX_CAPS = 12;

struct Cap {
  // Where the cap's top edge is drawn at rest, and its footprint's size.
  top: vec4f,
  // x: the underside's height above the desk (the cap's lift), y: the cap's
  // thickness, z: unused, w: how far it has popped in, which
  // scales its rounded edges (its box comes scaled); 0 leaves it undrawn.
  shape: vec4f,
  // The plastic's colour (sRGB) at the cap's far edge and at its foot;
  // near.w carries the normalized press depth (0 at rest, 1 at bottom-out).
  far: vec4f,
  near: vec4f,
}

struct Scene {
  size: vec2f,
  // 0 leaves the caps unlit, 1 is the full lamp.
  intensity: f32,
  count: f32,
  // xyz: lamp position relative to the card's top left, z above the desk;
  // w: the canvas margin around the card for shadows, in local px.
  light: vec4f,
  // x: the footprint's corner radius, y: the radius the top rolls over
  // with, z: the radius the foot tucks under with. w: unused.
  shape: vec4f,
  // World-consistent StudioRig in local px (stripA, stripB, softbox).
  rig: StudioRig,
  caps: array<Cap, MAX_CAPS>,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the keycaps.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var glyphs: texture_2d_array<f32>;
@group(0) @binding(2) var glyphSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let margin = scene.light.w;
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * (scene.size + vec2f(margin * 2.0)) - vec2f(margin);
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
// Shadows: penumbra growth with distance (1 / the lamp's apparent radius)
// and its limits. Soft, so a lifted cap's shadow
// spreads into a wide, faint haze rather than a dark copy of the cap.
const SHADOW_SOFTNESS = 1.4;
const MIN_PENUMBRA = 2.0;
const MAX_PENUMBRA = 40.0;
// How much a cap's shadow pales as it lifts: by half at this height.
const SHADOW_FADE_LIFT = 20.0;
const SHADOW_STEPS = 6;
// How far before the canvas edge a cap's shadow starts fading out, in px.
const SHADOW_EDGE_FADE = 40.0;
// Summed in linear light, tone mapped, and encoded
// back to sRGB.
const ROOM_LIGHT = 0.95;
const LAMP_LIGHT = 0.8;
const EXPOSURE = 1.5;
const WHITE_POINT = 2.0;
// Soft-touch plastic: a faint, broad sheen of the lamp, no sharp glint.
const PLASTIC_LOBES = vec4f(0.05, 20.0, 0.04, 3.0);
// Subtle double-shot PBT/ABS subsurface transmission through thin rolled
// shoulders and upper sidewalls when backlit or side-lit by the desk lamp.
const SSS_WRAP = 0.24;
const SSS_FRESNEL = 0.12;
// How far the top domes: the tilt at its edge, as a share of its width.
const DOME = 0.12;
// The print's size on the cap's top, as a share of the footprint's width.
const GLYPH_SCALE = 0.8;
// Steps down a cap's height when looking for its rounded side.
const CAP_STEPS = 16;

fn sdRoundRect(p: vec2f, rect: vec4f, radius: f32) -> f32 {
  let half = rect.zw * 0.5;
  let r = min(radius, min(half.x, half.y));
  let q = abs(p - (rect.xy + half)) - half + vec2f(r);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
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

fn capCount() -> i32 {
  return min(i32(scene.count + 0.5), MAX_CAPS);
}

fn capScale(i: i32) -> f32 {
  return scene.caps[i].shape.w;
}

// Caps still waiting to pop onto the card.
fn isHidden(i: i32) -> bool {
  return capScale(i) <= 0.0;
}

fn cornerRadius(i: i32) -> f32 {
  return scene.shape.x * capScale(i);
}

fn rollRadius(i: i32) -> f32 {
  return scene.shape.y * capScale(i);
}

fn capPress(i: i32) -> f32 {
  return clamp(scene.caps[i].near.w, 0.0, 1.0);
}

fn footRadius(i: i32) -> f32 {
  // As a pressed cap sinks into its housing, its bottom tuck disappears
  // before meeting the top roll so the two quarter circles never overlap.
  return min(
    scene.shape.z * capScale(i),
    max(scene.caps[i].shape.y - rollRadius(i), 0.0),
  );
}

fn footprint(i: i32) -> vec4f {
  return scene.caps[i].top + vec4f(0.0, scene.caps[i].shape.y, 0.0, 0.0);
}

fn capBottom(i: i32) -> f32 {
  return scene.caps[i].shape.x;
}

fn capTop(i: i32) -> f32 {
  return scene.caps[i].shape.x + scene.caps[i].shape.y;
}

// How far in from its footprint cap i's outline is at height z: the top's
// roll and the foot's tuck are quarter circles.
fn insetAt(i: i32, z: f32) -> f32 {
  let roll = rollRadius(i);
  let fromTop = z - (capTop(i) - roll);
  if (fromTop > 0.0) {
    return roll - sqrt(max(roll * roll - fromTop * fromTop, 0.0));
  }
  let foot = footRadius(i);
  let fromFoot = capBottom(i) + foot - z;
  if (fromFoot > 0.0) {
    return foot - sqrt(max(foot * foot - fromFoot * fromFoot, 0.0));
  }
  return 0.0;
}

fn outline(i: i32, inset: f32) -> vec4f {
  return footprint(i) + vec4f(vec2f(inset), vec2f(-2.0 * inset));
}

fn outlineRadius(i: i32, inset: f32) -> f32 {
  return max(cornerRadius(i) - inset, 0.5);
}

fn insideCap(s: vec2f, i: i32, z: f32) -> bool {
  let inset = insetAt(i, z);
  return sdRoundRect(vec2f(s.x, s.y + z), outline(i, inset), outlineRadius(i, inset)) <= 0.0;
}

// The height the view ray through s meets cap i at, or -1 for a miss. It
// steps down the cap's height, then bisects the step it entered in.
fn capHit(s: vec2f, i: i32) -> f32 {
  let bottom = capBottom(i);
  let top = capTop(i);
  let fp = footprint(i);
  if (
    s.x < fp.x ||
    s.x > fp.x + fp.z ||
    s.y < fp.y - top ||
    s.y > fp.y + fp.w - bottom
  ) {
    return -1.0;
  }
  let span = column(s.x, fp, cornerRadius(i));
  if (span.x > span.y || s.y + bottom > span.y || s.y + top < span.x) {
    return -1.0;
  }
  if (insideCap(s, i, top)) {
    return top;
  }
  var above = top;
  for (var k = 1; k <= CAP_STEPS; k++) {
    let z = mix(top, bottom, f32(k) / f32(CAP_STEPS));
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
      return inside;
    }
    above = z;
  }
  return -1.0;
}

struct Hit {
  z: f32,
  // -1 for the desk.
  index: i32,
}

// What the view ray through s meets first: nearer the viewer is higher,
// since the ray falls as it runs up the desk.
fn hitAt(s: vec2f) -> Hit {
  var hit = Hit(-1.0, -1);
  for (var i = 0; i < capCount(); i++) {
    if (isHidden(i)) {
      continue;
    }
    let z = capHit(s, i);
    if (z >= 0.0 && z > hit.z) {
      hit = Hit(z, i);
    }
  }
  return hit;
}

// How much of the lamp reaches p past one cap, softened by how near the
// shadow ray passes to it for how far it has come.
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
// (lamp-shadow.ts).
fn shadowLamp(p: vec3f) -> vec3f {
  let lamp = scene.light.xyz;
  let nocturne = clamp(scene.rig.stripA.w, 0.0, 1.0);
  let away = lamp.xy - p.xy;
  let reach = mix(1.6, 3.8, nocturne) * (lamp.z - p.z);
  let distance = length(away);
  if (distance <= reach) {
    return lamp;
  }
  return vec3f(p.xy + away * (reach / distance), lamp.z);
}

// How much of the lamp reaches p past every cap but its own (-1 for none):
// a cap is convex, so it never shades itself. Shadows are cast by the
// cap's body, its rounded edges taken in a little, and pale as it lifts:
// further from what it shades, it blocks less of the lamp's glow.
fn visibility(p: vec3f, own: i32) -> f32 {
  let lamp = shadowLamp(p);
  let nocturne = clamp(scene.rig.stripA.w, 0.0, 1.0);
  let reachMult = mix(1.6, 3.8, nocturne);
  var visible = 1.0;
  for (var i = 0; i < capCount(); i++) {
    let top = capTop(i);
    if (i == own || isHidden(i) || top <= p.z + 0.01) {
      continue;
    }
    let inset = rollRadius(i) * 0.3;
    let rect = outline(i, inset);
    let radius = outlineRadius(i, inset);
    // No shadow reaches further than its length plus its blur.
    let maxReach = reachMult * top + MAX_PENUMBRA;
    if (
      p.x < rect.x - maxReach ||
      p.x > rect.x + rect.z + maxReach ||
      p.y < rect.y - maxReach ||
      p.y > rect.y + rect.w + maxReach
    ) {
      continue;
    }
    if (sdRoundRect(p.xy, rect, radius) > maxReach) {
      continue;
    }
    // Before the canvas ends, the shadow fades out along the cap's own
    // outline: a lifted cap's shadow in Nocturne (3.8 times its height)
    // outruns the margin, and the canvas edge cut it into a hard-edged
    // block where it fell across a neighbouring card.
    let edge = sdRoundRect(p.xy, footprint(i), cornerRadius(i));
    let keep = 1.0 - smoothstep(scene.light.w - SHADOW_EDGE_FADE, scene.light.w - 2.0, edge);
    let past = mix(1.0, visiblePast(p, lamp, rect, radius, capBottom(i), top), keep);
    let lift = max(capBottom(i) - p.z, 0.0);
    visible = min(visible, mix(past, 1.0, lift / (lift + SHADOW_FADE_LIFT) * 0.5));
  }
  return smoothstep(0.0, 1.0, clamp(visible, 0.0, 1.0));
}

fn falloffAt(p: vec3f) -> f32 {
  let lamp = scene.light.xyz;
  let nocturne = clamp(scene.rig.stripA.w, 0.0, 1.0);
  let span = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  return 1.0 / (1.0 + pow(length(lamp - p) / max(span, 1.0), 2.0));
}

fn toLinear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

fn toSrgb(c: vec3f) -> vec3f {
  return pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
}

// A point on cap `own` lit by the room and the lamp, or in Nocturne mode by
// the unified 2-light dark-studio Linear-HDR StudioRig + AgX pipeline.
fn lit(
  p: vec3f,
  n: vec3f,
  albedo: vec3f,
  own: i32,
  occlusion: f32,
  thinness: f32,
  dishRimMask: f32,
) -> vec3f {
  let lamp = scene.light.xyz;
  let nocturne = clamp(scene.rig.stripA.w, 0.0, 1.0);
  let nocturneGlow = max(scene.rig.stripB.w, 0.0);
  let l = normalize(lamp - p);
  let falloff = falloffAt(p);
  let rShadow = evalReceiverShadowNocturne(p.xy, p.z, lamp, scene.casters, nocturne);
  let shadow = visibility(p, own) * rShadow.x;

  // Desk Lamp path (preserved for nocturne == 0).
  var lampColor = albedo;
  if (nocturne < 0.999) {
    let room = (0.55 + 0.45 * n.z) * occlusion * (1.0 - rShadow.y);
    let diffuse = max(dot(n, l), 0.0) * falloff * shadow;
    let nh = max(dot(n, normalize(l + VIEW)), 0.0);
    let lobes = PLASTIC_LOBES;
    let shine = (pow(nh, lobes.y) * lobes.x + pow(nh, lobes.w) * lobes.z) * falloff * shadow;
    let albedoLin = toLinear(albedo);
    let lampLin = toLinear(LAMP_COLOR);
    let wrapBack = pow(clamp(dot(-n, l) * 0.5 + 0.5, 0.0, 1.0), 2.4);
    let fresnel = pow(clamp(1.0 - max(dot(n, VIEW), 0.0), 0.0, 1.0), 1.8);
    let sssTint = albedoLin * (vec3f(0.45) + 0.55 * albedoLin) * lampLin;
    let lampSubsurface = sssTint * (wrapBack * SSS_WRAP + fresnel * SSS_FRESNEL)
      * falloff * thinness * rShadow.x * scene.intensity;
    let light = (albedoLin * (ROOM_LIGHT * room + LAMP_LIGHT * diffuse)
      + lampLin * shine
      + lampSubsurface) * EXPOSURE;
    lampColor = toSrgb(light * (1.0 + light / (WHITE_POINT * WHITE_POINT)) / (1.0 + light));
  }

  // Nocturne 2-light dark-studio Linear-HDR + AgX path: concave top dish and
  // printed glyphs sit at vivid ~62-72% studio exposure with tactile PBT
  // micro-texture, side-wall highlights stay proportional to the cap's plastic
  // colour (zero harsh white ring), a refined 0.8px catch-light traces the
  // horizon-facing dish rim, and coloured skirts glow softly on the lit side.
  var nocturneColor = lampColor;
  if (nocturne > 0.001) {
    let albedoLin = rigSrgbToLinear(albedo);
    let rimEdge = smoothstep(0.18, 0.88, length(n.xy));
    let capLocal = (p.xy - footprint(own).xy) * 1.35;
    let pbtCell = floor(capLocal);
    let pbtJitter = (vec2f(hash(pbtCell), hash(pbtCell + vec2f(17.3, 9.1))) - 0.5) * 0.045;
    let nPbt = normalize(n + vec3f(pbtJitter * (1.0 - rimEdge * 0.5), 0.0));
    let roughness = mix(0.42, 0.32, rimEdge);
    let studio = evalNocturneIrradiance(
      p.xy,
      p.z,
      nPbt,
      VIEW,
      scene.rig,
      roughness,
      vec3f(0.04),
      shadow,
    );

    let stripMid = (scene.rig.stripA.xyz + scene.rig.stripB.xyz) * 0.5;
    let toStripVec = stripMid - p;
    let toStripDist = length(toStripVec);
    let toStrip = toStripVec / max(toStripDist, 0.0001);
    let distScreen = toStripDist * max(scene.rig.softbox.w, 0.01);
    let stripAtten = 1.0 / (1.0 + rigSafePow(distScreen / 1350.0, 1.5));
    let sideFacing = max(dot(n.xy, toStrip.xy), 0.0);
    let backWrap = rigSafePow(clamp(dot(-n, toStrip) * 0.5 + 0.5, 0.0, 1.0), 2.8);

    // Keep white/neutral caps free of white edge blowout while giving coloured
    // translucent skirts a subtle horizon-facing subsurface glow.
    let chroma = max(albedo.r, max(albedo.g, albedo.b)) - min(albedo.r, min(albedo.g, albedo.b));
    let chromaWeight = 0.24 + 0.76 * smoothstep(0.05, 0.45, chroma);
    let sssTint = albedoLin * (vec3f(0.18) + 1.15 * albedoLin)
      * (mix(RIG_STRIP_COOL, RIG_STRIP_WARM, 0.5) * rigStripTint(scene.rig));
    let litSkirt = (sideFacing * 0.85 + backWrap * 0.22) * thinness * rimEdge;
    let sssLinear = sssTint * litSkirt * chromaWeight * stripAtten * (0.34 * nocturneGlow)
      * (0.25 + 0.75 * shadow);

    // Refined 0.8px concave dish-rim catch-light strictly on the horizon-lit arc.
    let capCenter = footprint(own).xy + footprint(own).zw * 0.5;
    let fromCenter = p.xy - capCenter;
    let outRadial = fromCenter / max(length(fromCenter), 1e-4);
    let dishFacing = max(dot(outRadial, toStrip.xy), 0.0);
    let dishCatch = (mix(RIG_STRIP_COOL, RIG_STRIP_WARM, 0.5) * rigStripTint(scene.rig))
      * mix(vec3f(1.0), albedoLin, 0.28)
      * dishRimMask
      * (0.06 + 0.20 * dishFacing)
      * stripAtten
      * (0.35 + 0.65 * shadow);

    let topAmbientLift = mix(vec3f(1.02, 1.00, 0.97) * 1.58, vec3f(0.86), rimEdge);
    let directScale = mix(1.22, 0.66, rimEdge);
    let plasticSpecTint = mix(vec3f(1.0), albedoLin * 0.50 + vec3f(0.50), 0.42);
    let hdr = albedoLin * (
      studio.ambient * topAmbientLift * occlusion * (1.0 - rShadow.y)
      + studio.directDiffuse * directScale
    )
      + studio.specular * plasticSpecTint * mix(0.68, 0.46, rimEdge) * (0.40 + 0.60 * occlusion)
      + dishCatch
      + sssLinear;
    nocturneColor = rigToneMapLinearToSrgb(hdr);
  }

  let color = mix(lampColor, nocturneColor, nocturne);
  return mix(albedo, color, scene.intensity);
}

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

// Glyph texels per local px across cap i.
fn texelsPerPx(i: i32) -> f32 {
  return f32(textureDimensions(glyphs).x) / scene.caps[i].top.z;
}

// The plastic of cap i drawn at screen y `drawnY`: a
// gradient down the cap as it is seen.
fn plastic(i: i32, drawnY: f32) -> vec3f {
  let cap = scene.caps[i];
  let drawnTop = cap.top.y - cap.shape.x;
  let t = clamp((drawnY - drawnTop) / (cap.top.w + cap.shape.y), 0.0, 1.0);
  return mix(cap.far.rgb, cap.near.rgb, t);
}

// Cap i's print at footprint point q, premultiplied.
fn glyphAt(i: i32, q: vec2f, pixel: f32) -> vec4f {
  let rect = footprint(i);
  let uv = (q - (rect.xy + rect.zw * 0.5)) / (rect.zw * GLYPH_SCALE) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) {
    return vec4f(0.0);
  }
  let lod = log2(max(texelsPerPx(i) / GLYPH_SCALE * pixel, 1.0));
  return textureSampleLevel(glyphs, glyphSampler, uv, i, lod);
}

// Cap i at p: the printed top, which domes gently and rolls over into the
// sides, or the foot tucking under towards the desk.
fn shadeCap(p: vec3f, i: i32, pixel: f32, drawnY: f32) -> vec3f {
  let rect = footprint(i);
  let center = rect.xy + rect.zw * 0.5;
  let dome = -(p.xy - center) * (DOME * 2.0) / rect.z;
  let top = capTop(i);
  let roll = rollRadius(i);
  let foot = footRadius(i);
  var n = normalize(vec3f(dome, 1.0));
  // Thin-wall mask: quiet on the thick flat top center, stronger along the
  // rolled top shoulder and upper sidewalls, and tapering towards the foot.
  let dishSd = sdRoundRect(p.xy, outline(i, roll), outlineRadius(i, roll));
  let topRim = smoothstep(-roll * 1.5, 0.0, dishSd);
  let dishRimMask = exp(-(dishSd * dishSd) / (0.8 * 0.8))
    * smoothstep(top - roll * 0.35, top - 0.05, p.z);
  var thinness = mix(0.16, 0.85, topRim);
  if (p.z < top - 0.01) {
    let inset = insetAt(i, p.z);
    let outward = edgeNormal(p.xy, outline(i, inset), outlineRadius(i, inset));
    let fromTop = p.z - (top - roll);
    let fromFoot = capBottom(i) + foot - p.z;
    if (fromTop > 0.0) {
      // The roll: turning from the dome at its crest to the side.
      let up = clamp(fromTop / roll, 0.0, 1.0);
      n = normalize(vec3f(outward * sqrt(1.0 - up * up) + dome * up, up));
      thinness = 0.85 + 0.15 * sin(up * 3.14159265);
    } else if (fromFoot > 0.0) {
      let down = clamp(fromFoot / foot, 0.0, 1.0);
      n = vec3f(outward * sqrt(1.0 - down * down), -down);
      thinness = mix(0.42, 0.18, down);
    } else {
      n = vec3f(outward, 0.0);
      let sideSpan = max((top - roll) - (capBottom(i) + foot), 0.001);
      let sideT = clamp((p.z - (capBottom(i) + foot)) / sideSpan, 0.0, 1.0);
      thinness = mix(0.42, 0.85, sideT);
    }
  }
  // A resting cap's foot is hidden from the room by the desk, and deepens
  // slightly when pressed to bottom-out.
  let resting = 1.0 - smoothstep(0.0, 6.0, max(capBottom(i), 0.0));
  let footAo = mix(0.7, 0.58, capPress(i) * resting);
  let occlusion = mix(1.0, mix(footAo, 1.0, smoothstep(0.0, roll, p.z)), resting);
  var albedo = plastic(i, drawnY);
  var glyphAlpha = 0.0;
  if (p.z > top - roll) {
    let glyph = glyphAt(i, p.xy, pixel);
    albedo = albedo * (1.0 - glyph.a) + glyph.rgb;
    glyphAlpha = glyph.a;
  }
  thinness *= 1.0 - glyphAlpha * 0.75;
  if (rigIsNormalsPass(scene.rig)) {
    return rigNormalColor(n);
  }
  if (rigIsClayPass(scene.rig)) {
    return rigClayColor(scene.rig, n, p, scene.light.xyz);
  }
  if (rigIsDebugPass(scene.rig)) {
    return rigDebugColor(scene.rig, albedo, occlusion, p.z);
  }
  return lit(p, n, albedo, i, occlusion, thinness, dishRimMask);
}

// The caps' shadow on the desk at p: the lamp's, and the soft dark where a
// cap meets the desk, which fades and spreads as the cap lifts off it.
fn deskShadow(p: vec3f) -> f32 {
  let nocturne = clamp(scene.rig.stripA.w, 0.0, 1.0);
  let hidden = 1.0 - visibility(p, -1);
  let lampStrength = (0.08 + 0.16 * falloffAt(p)) * 0.9;
  let nocturneStrength = clamp(0.32 + 0.44 * falloffAt(p), 0.0, 0.86);
  let strength = mix(lampStrength, nocturneStrength, nocturne);
  let lamp = hidden * hidden * strength;
  var contact = 0.0;
  for (var i = 0; i < capCount(); i++) {
    if (isHidden(i)) {
      continue;
    }
    let rect = footprint(i);
    let lift = max(capBottom(i), 0.0);
    let pad = 5.0 + lift + 1.0;
    if (
      p.x < rect.x - pad ||
      p.x > rect.x + rect.z + pad ||
      p.y < rect.y - pad ||
      p.y > rect.y + rect.w + pad
    ) {
      continue;
    }
    let seat = capPress(i) * (1.0 - smoothstep(0.0, 1.5, lift));
    let d = sdRoundRect(p.xy, rect, cornerRadius(i));
    // A cap still popping in presses less of the desk; a pressed cap at
    // bottom-out tightens and deepens its contact shadow.
    let inner = mix(-4.0, -2.5, seat);
    let outer = mix(5.0, 2.6, seat) + lift;
    let depth = mix(0.2, 0.34, seat) * mix(1.0, 1.85, nocturne);
    let footShadow = (1.0 - smoothstep(inner, outer, d)) * depth / (1.0 + lift * 0.15)
      * min(capScale(i), 1.0);
    contact = max(contact, footShadow);
  }
  return (1.0 - (1.0 - lamp) * (1.0 - contact)) * scene.intensity;
}

// Premultiplied colour at screen point s, for what the ray there meets.
fn shade(s: vec2f, hit: Hit, pixel: f32) -> vec4f {
  if (hit.index < 0) {
    // Normals, albedo and height: shadows are lighting, not geometry or
    // colour. Occlusion keeps them.
    if (
      rigIsNormalsPass(scene.rig)
      || (rigIsDebugPass(scene.rig) && !rigPassIs(scene.rig, 4.0))
    ) {
      return vec4f(0.0);
    }
    let nocturne = clamp(scene.rig.stripA.w, 0.0, 1.0);
    let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
    let shadow = min(deskShadow(vec3f(s, 0.0)) * SHADOW_DEPTH, 1.0);
    return vec4f(shadowTint * shadow, shadow);
  }
  let p = vec3f(s.x, s.y + hit.z, hit.z);
  return vec4f(shadeCap(p, hit.index, pixel, s.y), 1.0);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  // Local px under one device pixel; changes with camera zoom and DPR.
  let pixel = max(fwidth(in.local.x), fwidth(in.local.y));
  // Quick-reject pixels in the shadow apron outside the union screen bounds
  // of all active caps so they skip all 5 ray-march passes and 4x SSAA.
  var minBound = vec2f(1e9);
  var maxBound = vec2f(-1e9);
  var hasVisibleCap = false;
  for (var i = 0; i < capCount(); i++) {
    if (isHidden(i)) {
      continue;
    }
    hasVisibleCap = true;
    let fp = footprint(i);
    minBound = min(minBound, vec2f(fp.x, fp.y - capTop(i)));
    maxBound = max(maxBound, vec2f(fp.x + fp.z, fp.y + fp.w - capBottom(i)));
  }
  let pad = pixel + 2.0;
  if (
    !hasVisibleCap ||
    in.local.x < minBound.x - pad ||
    in.local.x > maxBound.x + pad ||
    in.local.y < minBound.y - pad ||
    in.local.y > maxBound.y + pad
  ) {
    return shade(in.local, Hit(-1.0, -1), pixel);
  }
  // Four samples smooth the silhouettes the ray cast leaves hard. Finding
  // what each sample meets is cheap and lighting it is not, so a pixel
  // whose samples all meet the same thing is lit once.
  let center = hitAt(in.local);
  var hits: array<Hit, 4>;
  var same = true;
  for (var i = 0; i < 4; i++) {
    let offset = (vec2f(f32(i & 1), f32(i >> 1u)) - 0.5) * 0.5 * pixel;
    hits[i] = hitAt(in.local + offset);
    same = same && hits[i].index == center.index;
  }
  if (same) {
    return shade(in.local, center, pixel);
  }
  var sum = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let offset = (vec2f(f32(i & 1), f32(i >> 1u)) - 0.5) * 0.5 * pixel;
    sum += shade(in.local + offset, hits[i], pixel);
  }
  return sum * 0.25;
}
