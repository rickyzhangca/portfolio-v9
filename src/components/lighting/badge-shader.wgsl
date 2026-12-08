// Draws the profile picture as a round pin badge under the desk lamp: a disc
// with real thickness, both faces gently domed under a glossy film, a photo
// on each face, and the white rim rolled over the edge. The disc is ray
// marched, so it turns in 3D as it flips and shows its edge band side on,
// and it casts its own soft shadow onto the desk below.
// Units are the card's untransformed CSS px ("local px"); x runs right, y
// down and z out of the desk, towards the viewer, as in CSS 3D.

struct Badge {
  size: vec2f,
  // 0 leaves the badge unlit, 1 is the full lamp.
  intensity: f32,
  _pad: f32,
  // xyz: lamp position relative to the card's top left, z above its plane;
  // w: the canvas margin around the card for the shadow, in local px.
  light: vec4f,
  // x: radius, y: half the thickness at the rim, z: dome height of each
  // face, w: width of the white rim on the face.
  shape: vec4f,
  // x: height of the badge's middle above the desk, y: perspective distance
  // (CSS perspective), z: photo layer on the front, w: on the back.
  params: vec4f,
  // x: 1 to draw the badge's own z = 0 desk shadow, yzw: unused.
  shadowFlags: vec4f,
  // Orthonormal 3x3 rotation matrix R (local -> world), stored by rows in xyz.
  rotX: vec4f,
  rotY: vec4f,
  rotZ: vec4f,
  // World-consistent StudioRig in surface-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the badge.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> badge: Badge;
@group(0) @binding(1) var photos: texture_2d_array<f32>;
@group(0) @binding(2) var photoSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let margin = badge.light.w;
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * (badge.size + vec2f(margin * 2.0)) - vec2f(margin);
  return out;
}

const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
// Shadows lean cool: where the warm lamp is blocked, only the room's light
// is left. A tint darkens less than black, so its opacity is raised to keep
// shadows as deep. Both match the DOM shadows (lamp-shadow.ts).
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
// The rolled edge, in local px.
const EDGE_ROUND = 3.0;
const MARCH_STEPS = 64;
const SHADOW_STEPS = 40;
// Penumbra: lower is softer; 1 / the lamp's apparent radius. The penumbra
// widens with the distance from the desk to the badge along the shadow ray,
// so with the lamp overhead (it follows the pointer, so on hover) the shadow
// stays a narrow contact shadow tucked under the badge rather than a halo.
const SHADOW_SOFTNESS = 2.5;
// Penumbra limits, in local px. The minimum keeps the umbra's edge from
// reading as an outline; the maximum bounds how far the blur spreads.
const MIN_PENUMBRA = 3.0;
const MAX_PENUMBRA = 16.0;
// Shadow length cap, as a multiple of the badge's height above the desk: the
// DOM shadows' (lamp-shadow.ts), so the badge's shadow matches the cards'.
const MAX_REACH_PER_LIFT = 1.6;
// Room kept between the blurred shadow's end and the canvas edge, in local px.
const EDGE_CLEARANCE = 4.0;
const RIM_WHITE = vec3f(1.0);
// Tamed brushed silver-enamel rim in Nocturne so curved edge highlights stay
// sculptural instead of clipping into a flat white ring.
const NOCTURNE_RIM_SILVER = vec3f(0.88, 0.90, 0.94);

// Transforms a vector from the badge's local frame into world space (R * v).
fn toWorld(v: vec3f) -> vec3f {
  return vec3f(
    dot(badge.rotX.xyz, v),
    dot(badge.rotY.xyz, v),
    dot(badge.rotZ.xyz, v),
  );
}

// Transforms a vector from world space into the badge's local frame (R^T * v).
fn toLocal(v: vec3f) -> vec3f {
  return badge.rotX.xyz * v.x + badge.rotY.xyz * v.y + badge.rotZ.xyz * v.z;
}

fn smoothMax(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}

// Signed distance to the badge in its own frame (faces along z): a cylinder
// cut by two large spheres, one per domed face, with the edge rolled round.
fn badgeDistance(p: vec3f) -> f32 {
  let radius = badge.shape.x;
  let rim = badge.shape.y;
  let dome = max(badge.shape.z, 0.01);
  // The sphere through the rim (at z = rim) and the dome's crown.
  let sphere = (radius * radius + dome * dome) / (2.0 * dome);
  let side = length(p.xy) - radius;
  let mirrored = vec3f(p.xy, abs(p.z));
  let face = length(mirrored - vec3f(0.0, 0.0, rim + dome - sphere)) - sphere;
  return smoothMax(side, face, EDGE_ROUND);
}

fn normalAt(p: vec3f) -> vec3f {
  let e = vec2f(0.05, -0.05);
  return normalize(
    e.xyy * badgeDistance(p + e.xyy) + e.yyx * badgeDistance(p + e.yyx)
      + e.yxy * badgeDistance(p + e.yxy) + e.xxx * badgeDistance(p + e.xxx),
  );
}

// Where a ray from `origin` enters and leaves a sphere `slack` px wider than
// the badge, or x > y when it misses.
fn bounds(origin: vec3f, direction: vec3f, slack: f32) -> vec2f {
  let reach = badge.shape.x + slack;
  let b = dot(origin, direction);
  let c = dot(origin, origin) - reach * reach;
  let disc = b * b - c;
  if (disc < 0.0) {
    return vec2f(1.0, 0.0);
  }
  let root = sqrt(disc);
  return vec2f(max(-b - root, 0.0), -b + root);
}

// The surface colour at a point of the badge, in its own frame: a photo on
// each face inside the white rim, and white over the rolled edge.
fn albedo(local: vec3f, footprint: f32) -> vec3f {
  let inner = badge.shape.x - badge.shape.w;
  let r = length(local.xy);
  let photo = 1.0 - smoothstep(inner - footprint, inner, r);
  // Seen from behind, the back's x runs the other way.
  let front = local.z >= 0.0;
  let x = select(-local.x, local.x, front);
  let uv = vec2f(x, local.y) / (2.0 * inner) + 0.5;
  let layer = i32(select(badge.params.w, badge.params.z, front));
  let texels = f32(textureDimensions(photos).x) / (2.0 * inner);
  let lod = log2(max(texels * footprint, 1.0));
  let color = textureSampleLevel(photos, photoSampler, uv, layer, lod).rgb;
  return mix(RIM_WHITE, color, photo);
}

// The lamp position relative to the badge's middle.
fn lampAt() -> vec3f {
  return badge.light.xyz - vec3f(badge.size * 0.5, 0.0);
}

// The lamp as the shadow sees it. A far, low lamp throws a long shadow, which
// would run past the canvas margin and end in a square cut. Like the DOM
// shadows, its length is capped: the lamp keeps its direction and height but
// comes in close enough that the badge's highest point, which rises to the
// rim side on, throws no further than the cap or the margin allows.
fn shadowLampAt() -> vec3f {
  let lamp = lampAt();
  let nocturne = clamp(badge.rig.stripA.w, 0.0, 1.0);
  let lift = badge.params.x;
  let maxExtentZ = badge.shape.x * length(badge.rotZ.xy);
  let top = lift + maxExtentZ + badge.shape.y + badge.shape.z;
  let reach = min(
    lift * mix(MAX_REACH_PER_LIFT, 3.8, nocturne),
    badge.light.w - MAX_PENUMBRA - EDGE_CLEARANCE
  );
  // Similar triangles: a point `top` above the desk, under a lamp `lampZ`
  // above it at horizontal distance d, throws a shadow d * top / (lampZ - top).
  // The edge furthest from the lamp is a radius further away than the middle.
  let lampZ = lamp.z + lift;
  let maxDistance = reach * max(lampZ - top, 1.0) / top - badge.shape.x;
  let distance = length(lamp.xy);
  if (distance <= maxDistance) {
    return lamp;
  }
  return vec3f(lamp.xy * (max(maxDistance, 0.0) / distance), lamp.z);
}

fn falloffAt(p: vec3f) -> f32 {
  let lamp = lampAt();
  let nocturne = clamp(badge.rig.stripA.w, 0.0, 1.0);
  let span = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  return 1.0 / (1.0 + pow(length(lamp - p) / max(span, 1.0), 2.0));
}

// The badge lit at a point of its surface, in world space.
fn shade(world: vec3f, eye: vec3f, footprint: f32) -> vec3f {
  let local = toLocal(world);
  let n = toWorld(normalAt(local));
  if (rigIsNormalsPass(badge.rig)) {
    return rigNormalColor(n);
  }
  let lamp = lampAt();
  if (rigIsClayPass(badge.rig)) {
    return rigClayColor(badge.rig, n, world, lamp);
  }
  let nocturne = clamp(badge.rig.stripA.w, 0.0, 1.0);
  let nocturneGlow = max(badge.rig.stripB.w, 0.0);
  let l = normalize(lamp - world);
  let v = normalize(eye - world);
  let falloff = falloffAt(world);
  let cardPoint = world.xy + badge.size * 0.5;
  let cardZ = max(badge.params.x + world.z, 0.0);
  let rShadow = evalReceiverShadowNocturne(cardPoint, cardZ, badge.light.xyz, badge.casters, nocturne);
  let baseAlbedo = albedo(local, footprint);
  if (rigIsDebugPass(badge.rig)) {
    return rigDebugColor(badge.rig, baseAlbedo, 1.0 - rShadow.y, cardZ);
  }

  // Desk Lamp path (preserved for nocturne == 0).
  var lampLit = baseAlbedo;
  if (nocturne < 0.999) {
    let flatLight = normalize(lamp - vec3f(world.xy, 0.0));
    let delta = (max(dot(n, l), 0.0) - flatLight.z) * rShadow.x;
    let lampTone = max(0.97 + delta * falloff * 0.5, 0.82) * (1.0 - rShadow.y);
    let halfway = normalize(l + v);
    let nh = max(dot(n, halfway), 0.0);
    let film = (pow(nh, 90.0) * 0.16 + pow(nh, 12.0) * 0.02) * falloff * rShadow.x;
    lampLit = baseAlbedo * lampTone + LAMP_COLOR * film;
  }

  // Nocturne 2-light dark-studio Linear-HDR + AgX path: Ricky's portrait sits
  // at warm, crisp ~64-72% studio exposure with a 0.8px inner bezel shadow,
  // curved acrylic crescent softbox reflection, and brushed silver-enamel rim.
  var lit = lampLit;
  if (nocturne > 0.001) {
    let inner = badge.shape.x - badge.shape.w;
    let r = length(local.xy);
    let isRim = smoothstep(inner - footprint, inner + 1.0, r);
    let rimEdge = smoothstep(0.16, 0.88, length(n.xy));
    let glowGain = 0.72 + 0.28 * clamp(nocturneGlow, 0.0, 2.0);
    let nocturneAlbedo = baseAlbedo * mix(vec3f(1.0), NOCTURNE_RIM_SILVER, isRim);
    let albedoLin = rigSrgbToLinear(nocturneAlbedo);

    // Subtle 0.8px inner bezel micro-step shadow between metal/enamel rim and
    // the inset portrait print beneath the domed acrylic cover.
    let distInsideBezel = inner - r;
    let inBezelCrevice = exp(-max(distInsideBezel, 0.0) / 0.85)
      * smoothstep(-0.25, 0.35, distInsideBezel)
      * (1.0 - isRim);
    let bezelShadow = 1.0 - 0.34 * inBezelCrevice;

    let studio = evalNocturneIrradiance(
      cardPoint,
      cardZ,
      n,
      v,
      badge.rig,
      mix(0.11, 0.24, isRim),
      mix(vec3f(0.045), vec3f(0.18, 0.20, 0.23), isRim),
      rShadow.x,
    );

    // Exaggerate dome tangent curvature for the glossy acrylic clear-coat so a
    // photographic crescent softbox sweeps cleanly across the curved lens.
    let faceAxis = toWorld(vec3f(0.0, 0.0, select(-1.0, 1.0, local.z >= 0.0)));
    let domeTangent = n - faceAxis * dot(n, faceAxis);
    let domeCoatN = normalize(n + domeTangent * 0.48);
    let sbFilm = evalStudioSoftboxDir(domeCoatN, v, badge.rig.softbox.xyz, 0.08);
    let ndv = max(dot(domeCoatN, v), 0.001);
    let filmFresnel = 0.045 + 0.955 * rigPow5(1.0 - ndv);
    let domeSoftbox = vec3f(0.92, 0.96, 1.0)
      * sbFilm
      * (0.09 + 0.38 * filmFresnel)
      * (1.0 - isRim * 0.62)
      * (0.35 + 0.65 * rShadow.x);

    // Warm flattering studio portrait fill on the inset photo (~64-72% sRGB)
    // paired with smooth satin silver-enamel shading on the rolled rim.
    let portraitKey = mix(vec3f(1.05, 1.00, 0.94) * 1.52, vec3f(0.76), isRim);
    let directTint = mix(vec3f(1.03, 1.00, 0.96), vec3f(1.0), isRim);
    let directScale = mix(1.18, 0.72 * glowGain, max(isRim, rimEdge));
    let specScale = mix(0.82, 0.76 * glowGain, isRim);
    let hdr = albedoLin * bezelShadow * (
      studio.ambient * portraitKey * (1.0 - rShadow.y)
      + studio.directDiffuse * directTint * directScale
    )
      + studio.specular * specScale
      + domeSoftbox;
    let nocturneLit = rigToneMapLinearToSrgb(hdr);
    lit = mix(lampLit, nocturneLit, nocturne);
  }
  return mix(baseAlbedo, lit, badge.intensity);
}

// How much of the lamp the badge hides from a point on the desk, softened by
// how near the shadow ray passes to its surface for how far it has come.
fn shadowAt(desk: vec3f) -> f32 {
  let nocturne = clamp(badge.rig.stripA.w, 0.0, 1.0);
  let toLamp = normalize(shadowLampAt() - desk);
  // Rays that pass within a penumbra of the badge still darken the desk; a
  // tighter bound would cut the falloff off in a hard edge.
  let span = bounds(desk, toLamp, MAX_PENUMBRA);
  if (span.x > span.y) {
    return 0.0;
  }
  var visible = 1.0;
  var t = span.x;
  for (var i = 0; i < SHADOW_STEPS; i++) {
    let d = badgeDistance(toLocal(desk + toLamp * t));
    let penumbra = clamp(t / SHADOW_SOFTNESS, MIN_PENUMBRA, MAX_PENUMBRA);
    visible = min(visible, d / penumbra);
    if (visible < 0.001 || t > span.y) {
      break;
    }
    t += max(d, 0.3);
  }
  // Fainter further from the lamp, as the DOM shadows are (lamp-shadow.ts),
  // and matched to DeskShadowPlane's deep #020408 Nocturne umbra.
  let lampStrength = (0.08 + 0.16 * falloffAt(desk)) * 0.75;
  let nocturneStrength = clamp(0.32 + 0.44 * falloffAt(desk), 0.0, 0.84);
  let strength = mix(lampStrength, nocturneStrength, nocturne);
  // Eased at the umbra's edge, so it leaves no crease, and quickly faded
  // after it, so the darkness gathers at the badge's edge, not in a halo.
  let hidden = 1.0 - smoothstep(0.0, 1.0, visible);
  return hidden * hidden * strength;
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  // Local px under one device pixel; changes with camera zoom and DPR.
  let footprint = max(fwidth(in.local.x), fwidth(in.local.y));
  // CSS perspective: the eye sits above the card's middle, and each pixel
  // looks at its own point of the card's plane.
  let eye = vec3f(0.0, 0.0, badge.params.y);
  let onPlane = vec3f(in.local - badge.size * 0.5, 0.0);
  let direction = normalize(onPlane - eye);

  var coverage = 0.0;
  var color = vec3f(0.0);
  let span = bounds(eye, direction, 1.0);
  if (span.x <= span.y) {
    var t = span.x;
    var nearest = 1e4;
    var nearestT = t;
    var hit = false;
    for (var i = 0; i < MARCH_STEPS; i++) {
      let d = badgeDistance(toLocal(eye + direction * t));
      if (d < nearest) {
        nearest = d;
        nearestT = t;
      }
      if (d < 0.01) {
        hit = true;
        break;
      }
      t += d;
      if (t > span.y) {
        break;
      }
    }
    // Missing by less than a pixel still covers part of it: smooth edges.
    coverage = select(1.0 - smoothstep(0.0, footprint, nearest), 1.0, hit);
    if (coverage > 0.0) {
      color = shade(eye + direction * select(nearestT, t, hit), eye, footprint);
    }
  }

  // The desk lies below the badge; where the view reaches it, the badge may
  // hide the lamp (only while flipping or when DeskShadowPlane is inactive).
  var shadow = 0.0;
  if (coverage < 1.0 && badge.shadowFlags.x > 0.5 && !rigIsNormalsPass(badge.rig)) {
    let deskZ = -badge.params.x;
    let desk = eye + direction * ((deskZ - eye.z) / direction.z);
    shadow = shadowAt(desk) * badge.intensity;
  }
  // Premultiplied: the badge over its shadow.
  let nocturne = clamp(badge.rig.stripA.w, 0.0, 1.0);
  let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
  let tinted = min(shadow * SHADOW_DEPTH, 1.0) * (1.0 - coverage);
  return vec4f(color * coverage + shadowTint * tinted, coverage + tinted);
}
