// Lights the MacBook lid and its stickers with one desk lamp.
// Everything is in the card's untransformed CSS pixels ("local px"), so the
// canvas inherits the canvas camera's transform like any other DOM child.

struct Globals {
  canvasSize: vec2f,
  // 0 reproduces the plain DOM look, 1 is the full lamp.
  intensity: f32,
  time: f32,
  // xyz: lamp position in local px (z is height above the desk).
  light: vec4f,
  // x: lid top height above z = 0 in local px, y: 1 to draw lid's z = 0 desk shadow,
  // z: canvas pixels per local px, w: unused.
  shadowParams: vec4f,
  // World-consistent StudioRig shifted into canvas-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the lid & stickers.
  casters: array<ShadowCaster, 4>,
}

struct Quad {
  // Image rectangle in canvas-local px.
  rect: vec4f,
  texSize: vec2f,
  // How far the quad extends past the image to make room for its shadow.
  pad: f32,
  // 0: aluminium lid, 1: vinyl sticker.
  kind: f32,
  // Height above the surface below, in local px.
  lift: f32,
  _pad0: f32,
  _pad1: f32,
  _pad2: f32,
  // Lid only: the Apple logo's box (mask texture included) in canvas-local px.
  logoRect: vec4f,
  // Lid only: the lid image's own box (no padding) in canvas-local px.
  lidRect: vec4f,
}

@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var linearSampler: sampler;
@group(1) @binding(0) var<uniform> q: Quad;
@group(1) @binding(1) var image: texture_2d<f32>;
// Pre-baked static lid micro-grain (a).
@group(1) @binding(2) var bakedLid: texture_2d<f32>;
// The Apple logo rasterised from its vector path, with a full mip chain.
@group(1) @binding(3) var logoMask: texture_2d<f32>;
// Top-down normals of the modelled lid (tools/blender/macbook-lid-normals.py):
// rg = xy * 0.5 + 0.5 in image space (y down), b = z. Full mip chain.
@group(1) @binding(4) var lidNormals: texture_2d<f32>;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let origin = q.rect.xy - vec2f(q.pad);
  let size = q.rect.zw + vec2f(q.pad * 2.0);
  let local = origin + corner * size;
  let clip = local / g.canvasSize * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  var out: VertexOut;
  out.position = vec4f(clip, 0.0, 1.0);
  out.local = local;
  return out;
}

@vertex
fn vsBake(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = q.rect.xy + corner * q.rect.zw;
  return out;
}

const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
const ALUMINUM_TINT = vec3f(0.92, 0.96, 1.0);
const CHAMFER_TINT = vec3f(0.97, 0.985, 1.0);
// Shadows lean cool: where the warm lamp is blocked, only the room's light
// is left. A tint darkens less than black, so its opacity is raised to keep
// shadows as deep. Both match the DOM shadows (lamp-shadow.ts).
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
const LUMA = vec3f(0.299, 0.587, 0.114);
// Steepest slope kept from the lid's rolled edge, where it turns vertical.
const MAX_LID_SLOPE = 4.0;
// Poisson disk for soft shadows.
const DISK = array<vec2f, 12>(
  vec2f(-0.326, -0.406), vec2f(-0.840, -0.074), vec2f(-0.696, 0.457),
  vec2f(-0.203, 0.621), vec2f(0.962, -0.195), vec2f(0.473, -0.480),
  vec2f(0.519, 0.767), vec2f(0.185, -0.893), vec2f(0.507, 0.064),
  vec2f(0.896, 0.412), vec2f(-0.322, -0.933), vec2f(-0.792, -0.598),
);

fn toUv(local: vec2f) -> vec2f {
  return (local - q.rect.xy) / q.rect.zw;
}

fn inside(uv: vec2f) -> f32 {
  let s = step(vec2f(0.0), uv) * step(uv, vec2f(1.0));
  return s.x * s.y;
}

fn withinRect(p: vec2f, pad: f32) -> bool {
  return p.x >= q.rect.x - pad
    && p.x <= q.rect.x + q.rect.z + pad
    && p.y >= q.rect.y - pad
    && p.y <= q.rect.y + q.rect.w + pad;
}

// Samples the premultiplied image at a local-px position, transparent outside
// its rect. Textures are premultiplied so their mipmaps filter without fringes.
fn tap(local: vec2f) -> vec4f {
  let uv = toUv(local);
  return textureSample(image, linearSampler, uv) * inside(uv);
}

// Explicit-LOD level-0 sample safe inside non-uniform control flow.
fn tapLevel0(local: vec2f) -> vec4f {
  let uv = toUv(local);
  return textureSampleLevel(image, linearSampler, uv, 0.0) * inside(uv);
}

// Alpha averaged over roughly `radius` local px, read from the mip level
// whose texels are that size, so wide shadows stay smooth with few taps.
fn blurredAlpha(local: vec2f, radius: f32) -> f32 {
  let texelsPerPx = q.texSize.x / q.rect.z;
  let lod = log2(max(radius * texelsPerPx, 1.0));
  var sum = 0.0;
  for (var i = 0; i < 12; i++) {
    let uv = toUv(local + DISK[i] * radius);
    sum += textureSampleLevel(image, linearSampler, uv, lod).a * inside(uv);
  }
  return sum / 12.0;
}

struct StickerBounceSample {
  color: vec4f,
  toSticker: vec2f,
}

// Premultiplied sticker color and inward coverage direction averaged over
// roughly `radius` local px using 8 Poisson taps from the matching mip level.
fn blurredColor(local: vec2f, radius: f32) -> StickerBounceSample {
  let texelsPerPx = q.texSize.x / q.rect.z;
  let lod = log2(max(radius * texelsPerPx * 0.75, 1.0));
  var sum = vec4f(0.0);
  var toSticker = vec2f(0.0);
  for (var i = 0; i < 8; i++) {
    let offset = DISK[i];
    let uv = toUv(local + offset * radius);
    let s = textureSampleLevel(image, linearSampler, uv, lod) * inside(uv);
    sum += s;
    toSticker += offset * s.a;
  }
  var out: StickerBounceSample;
  out.color = sum / 8.0;
  out.toSticker = toSticker;
  return out;
}

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn valueNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2f(1.0, 0.0)), u.x),
    mix(hash(i + vec2f(0.0, 1.0)), hash(i + vec2f(1.0, 1.0)), u.x),
    u.y,
  );
}

// Coverage of the occluder hovering `lift` px above `p`, as seen from `p`.
// The plain DOM look is a fixed drop shadow (0 16px 16px at 12%), which the
// lamp shadow replaces as intensity rises.
fn shadowAt(p: vec2f, lift: f32, strength: f32, isSticker: bool) -> f32 {
  let lamp = g.light.xyz;
  let nocturne = clamp(g.rig.stripA.w, 0.0, 1.0);
  let projected = lamp.xy + (p - lamp.xy) * (lamp.z - lift) / max(lamp.z, lift + 1.0);
  let delta = projected - p;
  let len = length(delta);
  // Stretch lid shadow up to 3.8x lift along the grazing horizon vector in
  // Nocturne mode while capping cleanly inside LID_PAD so edges never clip.
  let maxReachMult = select(mix(1.6, 3.8, nocturne), mix(1.6, 2.2, nocturne), isSticker);
  let maxReach = select(min(lift * maxReachMult, 128.0), lift * maxReachMult, isSticker);
  // Clamped without branching: textureSample needs uniform control flow.
  let lampDelta = delta * min(1.0, maxReach / max(len, 0.0001));
  let clampedLen = length(lampDelta);
  let domDelta = select(vec2f(0.0, -16.0), vec2f(0.0, -1.0), isSticker);
  let offset = mix(domDelta, lampDelta, g.intensity);
  // Stickers adhere flat to the lid: tight edge shadow rather than a wide puddle.
  // Use clampedLen so distant lamp positions never blow the blur past LID_PAD.
  let domRadius = select(16.0, 1.0, isSticker);
  let lampRadius = select(
    1.5 + lift * (0.45 + nocturne * 0.14) + clampedLen * (0.15 + nocturne * 0.05),
    0.4 + lift * 0.45 + clampedLen * 0.08,
    isSticker,
  );
  let radius = mix(domRadius, lampRadius, g.intensity);
  let samplePos = p + offset;
  if (!withinRect(samplePos, radius + 2.0)) {
    return 0.0;
  }
  let domOpacity = select(0.12, 0.14, isSticker);
  let nocturneStrength = min(
    strength * select(mix(1.0, 2.1, nocturne), mix(1.0, 1.55, nocturne), isSticker),
    0.88,
  );
  let opacity = mix(domOpacity, nocturneStrength, g.intensity);
  return blurredAlpha(samplePos, radius) * opacity;
}

// Coverage of the vector Apple logo. The mip level follows the canvas's
// own pixel size, so the edge is one smooth pixel wide at any zoom.
fn logoCoverage(p: vec2f) -> f32 {
  let rect = q.logoRect;
  if (rect.z <= 0.0) {
    return 0.0;
  }
  let uv = (p - rect.xy) / rect.zw;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) {
    return 0.0;
  }
  let texelsPerLocalPx = f32(textureDimensions(logoMask).y) / rect.w;
  let canvasPxPerLocalPx = max(g.shadowParams.z, 0.0001);
  let lod = max(log2(texelsPerLocalPx / canvasPxPerLocalPx), 0.0);
  return textureSampleLevel(logoMask, linearSampler, uv, lod).a;
}

// Surface slope (dz/dx, dz/dy) of the modelled lid: flat on top, rolling
// over within ~1 mm of the outline. The mip level follows the canvas's pixel
// size, so the roll stays one crisp line at rest and resolves when focused.
fn lidNormalSlope(p: vec2f) -> vec2f {
  let rect = q.lidRect;
  if (rect.z <= 0.0) {
    return vec2f(0.0);
  }
  let uv = (p - rect.xy) / rect.zw;
  let texelsPerLocalPx = f32(textureDimensions(lidNormals).x) / rect.z;
  let canvasPxPerLocalPx = max(g.shadowParams.z, 0.0001);
  let lod = max(log2(texelsPerLocalPx / canvasPxPerLocalPx), 0.0);
  let texel = textureSampleLevel(lidNormals, linearSampler, uv, lod);
  let n = vec3f(texel.rg * (255.0 / 127.5) - 1.0, texel.b);
  return clamp(n.xy / max(n.z, 0.2), vec2f(-MAX_LID_SLOPE), vec2f(MAX_LID_SLOPE));
}

// The horizon light on the lid, as on the folder covers: a glow hugging the
// tube-facing edges and, much fainter, a wash that fades across the whole
// lid. A single wide fall-off read as a bright band down one side.
const LID_GLOW_REACH = 9.0;
const LID_WASH_REACH = 260.0;

// x: the wash, y: the edge glow; both 1 on the lid's tube-facing edges.
// Stickers read the same lid box, so they sit in the same light.
fn lidEdgeLight(p: vec2f) -> vec2f {
  let rect = q.lidRect;
  if (rect.z <= 0.0) {
    return vec2f(0.0);
  }
  let dir = rigStripDir2D(p, g.rig);
  let distance = rigEdgeLitDistance(p, rect.xy, rect.xy + rect.zw, dir);
  return vec2f(exp(-distance / LID_WASH_REACH), exp(-distance / LID_GLOW_REACH));
}

// One-time bake of the lid's fine bead-blasted micro-grain (a).
@fragment
fn fsBake(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  // Ultra-fine isotropic bead-blasted aluminium micro-grain (stays silky even at 2x focus).
  let grain = valueNoise(p * 3.2) * 0.65 + valueNoise(p * 6.4) * 0.35;
  return vec4f(0.0, 0.0, 0.0, grain);
}

fn lidColor(p: vec2f, base: vec4f) -> vec3f {
  let lamp = g.light.xyz;
  let nocturne = clamp(g.rig.stripA.w, 0.0, 1.0);
  let uv = toUv(p);
  let baked = textureSampleLevel(bakedLid, linearSampler, uv, 0.0);
  let normalSlope = lidNormalSlope(p);
  let logo = logoCoverage(p);
  let grain = baked.a - 0.5;

  let n = normalize(vec3f(normalSlope, 1.0));
  if (rigIsNormalsPass(g.rig)) {
    return rigNormalColor(n);
  }
  if (rigIsClayPass(g.rig)) {
    return rigClayColor(g.rig, n, vec3f(p, 0.0), lamp);
  }
  let nFlat = vec3f(0.0, 0.0, 1.0);
  let toLight = lamp - vec3f(p, 0.0);
  let dist = length(toLight);
  let l = toLight / max(dist, 0.0001);
  let h = normalize(l + nFlat);
  let falloffSpan = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  let falloff = 1.0 / (1.0 + pow(dist / max(falloffSpan, 1.0), 2.0));

  let bodyAlbedo = base.rgb * (1.0 + grain * 0.006 * (1.0 - logo));
  let rShadow = evalReceiverShadowNocturne(p, g.shadowParams.x, lamp, g.casters, nocturne);
  let logoRel = (uv - vec2f(0.5, 0.5)) * vec2f(1.35, 1.0);
  let inlaySeam = logo * (1.0 - logo) * 4.0;
  let perimeterMask = smoothstep(0.42, 0.47, max(abs(uv.x - 0.5), abs(uv.y - 0.5)));
  let rimSlope = normalSlope * (1.0 - logo) * perimeterMask;
  let rimLen = length(rimSlope);
  let rimDir = rimSlope / max(rimLen, 1e-5);

  // Desk Lamp path (preserved for nocturne == 0).
  var lampLid = base.rgb;
  if (nocturne < 0.999) {
    let diffuse = dot(n, l) * 0.5 + 0.5;
    let nh = max(dot(n, h), 0.0);
    let nhFlat = max(dot(nFlat, h), 0.0);
    let wideLobe = pow(nh, 3.8);
    let sheenLobe = pow(nh, 16.0);
    let metalSpecTint = mix(LAMP_COLOR, ALUMINUM_TINT, 0.22);
    let roomFill = 0.84 * (1.0 - rShadow.y);
    let directLight = 0.24 * diffuse * falloff * rShadow.x;
    var bodyColor = bodyAlbedo * (roomFill + directLight);
    let bodySpec = wideLobe * 0.044 + sheenLobe * 0.022;
    bodyColor += metalSpecTint * bodySpec * falloff * rShadow.x;

    let skyGrad = clamp(0.55 - logoRel.y * 1.6 - logoRel.x * 0.9, 0.0, 1.0);
    let roomEnvBase = mix(vec3f(0.18, 0.21, 0.26), vec3f(0.32, 0.36, 0.42), skyGrad);
    let bandCoord = logoRel.x * 0.72 + logoRel.y * 0.68 - dot(l.xy, vec2f(0.07, 0.06));
    let windowBand = smoothstep(-0.075, -0.01, bandCoord) * (1.0 - smoothstep(0.025, 0.11, bandCoord));
    let secondaryStreak = smoothstep(0.09, 0.135, bandCoord) * (1.0 - smoothstep(0.145, 0.20, bandCoord)) * 0.35;
    let envReflect = mix(roomEnvBase, vec3f(0.68, 0.73, 0.80), clamp(windowBand * 0.58 + secondaryStreak, 0.0, 1.0));
    let logoFresnel = 0.68 + 0.32 * pow(1.0 - nhFlat, 5.0);
    let lampAreaReflect = (pow(nhFlat, 16.0) * 0.26 + pow(nhFlat, 52.0) * 0.38 + pow(nhFlat, 150.0) * 0.36) * logoFresnel;
    let logoSpecTint = mix(LAMP_COLOR, CHAMFER_TINT, 0.35);
    let logoColor = envReflect * (1.0 - rShadow.y * 0.65)
      + logoSpecTint * lampAreaReflect * falloff * rShadow.x;

    var color = mix(bodyColor, logoColor, logo) * (1.0 - inlaySeam * 0.06);

    let rimMag = smoothstep(0.06, 0.36, rimLen);
    let lxyLen = length(l.xy);
    let lDir = l.xy / max(lxyLen, 1e-4);
    let rimFacing = clamp(dot(rimDir, lDir), 0.0, 1.0)
      * smoothstep(0.02, 0.14, lxyLen);
    let chamferN = normalize(vec3f(rimDir * min(rimLen, 0.5), 1.0));
    let chamferNh = max(dot(chamferN, h), 0.0);
    let chamferGlint = pow(chamferNh, 64.0) * rimMag * (0.35 + 0.65 * rimFacing);
    let chamferRim = rimMag * pow(rimFacing, 1.5) * 0.05;
    let chamferColor = mix(LAMP_COLOR, CHAMFER_TINT, 0.5);
    color += chamferColor * (chamferGlint * 0.14 + chamferRim) * falloff * rShadow.x;
    lampLid = mix(color, SHADOW_TINT * 0.55 + color * 0.45, rShadow.y * 0.45);
  }

  // Nocturne 2-light dark-studio Linear-HDR + AgX path: sleek bead-blasted
  // anodized aluminium lid catching the overhead softbox sheen, refined single-
  // sided CNC diamond-cut chamfer on horizon-facing edges, and flush dark-chrome
  // mirror Apple logo catching the 45° softbox band.
  var nocturneLid = lampLid;
  if (nocturne > 0.001) {
    let bodyLin = rigSrgbToLinear(bodyAlbedo);
    let lidF0 = vec3f(0.76, 0.79, 0.82);
    let studioBody = evalNocturneIrradiance(
      p,
      g.shadowParams.x,
      n,
      nFlat,
      g.rig,
      0.34,
      lidF0,
      rShadow.x,
    );
    // The horizon light rakes in over the lid's tube-facing edges and fades
    // across it, as on the folder covers: a dark room, a lit side.
    let edgeLight = lidEdgeLight(p) * rShadow.x;
    let bodyHdr = bodyLin * 0.22 * (studioBody.ambient * (1.0 - rShadow.y) + studioBody.directDiffuse)
      + bodyLin * (RIG_STRIP_MID * rigStripTint(g.rig)) * (edgeLight.x * 0.075 + edgeLight.y * 0.20)
      + lidF0 * (RIG_STRIP_MID * rigStripTint(g.rig)) * (edgeLight.y * edgeLight.y * 0.05)
      + lidF0 * (0.004 * (1.0 - rShadow.y))
      // The softbox's sheen is flat across a flat lid: kept low, it reads
      // as a dim room rather than a grey film over the whole lid.
      + studioBody.specular * 0.32;

    var logoHdr = vec3f(0.0);
    if (logo > 0.001) {
      let logoStudio = evalNocturneIrradiance(
        p,
        g.shadowParams.x,
        nFlat,
        nFlat,
        g.rig,
        0.06,
        vec3f(0.88, 0.92, 0.98),
        rShadow.x,
      );
      let sbAxis = normalize(g.rig.softbox.xy + vec2f(1e-5, 0.0));
      let diagCoord = dot(logoRel, sbAxis);
      let diagBand = smoothstep(-0.085, -0.015, diagCoord)
        * (1.0 - smoothstep(0.015, 0.095, diagCoord));
      let sbLogo = evalStudioSoftboxDir(nFlat, nFlat, g.rig.softbox.xyz, 0.06);
      let darkChrome = vec3f(0.008, 0.010, 0.014) * (1.0 - rShadow.y * 0.7);
      // The mirror sits in the lid's light too: brightest toward the lit side.
      logoHdr = darkChrome
        + (logoStudio.specular
          + vec3f(0.86, 0.92, 1.0) * (sbLogo * 0.45 + diagBand * 0.34) * (0.35 + 0.65 * rShadow.x))
          * (0.6 + 0.4 * edgeLight.x);
    }

    // The rolled edge, masked in the lid's own box: the padded image's uv
    // (`uv`) puts the lid's outline inside its 0.43 band, so it never lit.
    let lidUv = (p - q.lidRect.xy) / max(q.lidRect.zw, vec2f(1.0));
    let tightPerimeter = smoothstep(0.43, 0.48, max(abs(lidUv.x - 0.5), abs(lidUv.y - 0.5)));
    let tightSlope = normalSlope * (1.0 - logo) * tightPerimeter;
    let tightRimLen = length(tightSlope);
    let tightRimDir = tightSlope / max(tightRimLen, 1e-5);
    let rimMag = smoothstep(0.09, 0.36, tightRimLen);
    var chamferHdr = vec3f(0.0);
    if (rimMag > 0.001) {
      // A bright diamond-cut line where the edge faces the tube, a faint
      // softbox line on the far edges, so the outline never goes missing.
      let cutCatch = evalDirectionalCutRim(tightRimDir, p, g.shadowParams.x, g.rig, rShadow.x) * rimMag;
      let chamferN = normalize(vec3f(tightRimDir * min(tightRimLen * 1.15, 0.65), 1.0));
      let chamferStudio = evalNocturneIrradiance(
        p,
        g.shadowParams.x,
        chamferN,
        nFlat,
        g.rig,
        0.08,
        vec3f(0.92, 0.95, 1.0),
        rShadow.x,
      );
      let farLine = (RIG_STRIP_MID * rigStripTint(g.rig)) * 0.022 * (0.4 + 0.6 * rShadow.x);
      chamferHdr = cutCatch * 4.0
        + (chamferStudio.directDiffuse * 0.45 + chamferStudio.specular * 0.65 + farLine) * rimMag;
    }

    let lidHdr = mix(bodyHdr, logoHdr, logo) * (1.0 - inlaySeam * 0.06) + chamferHdr;
    nocturneLid = rigToneMapLinearToSrgb(lidHdr);
    nocturneLid = mix(nocturneLid, NOCTURNE_SHADOW_TINT * 0.55 + nocturneLid * 0.45, rShadow.y * 0.35);
  }

  return mix(lampLid, nocturneLid, nocturne);
}

fn stickerColor(p: vec2f, base: vec4f, rShadow: vec2f) -> vec3f {
  let lamp = g.light.xyz;
  let nocturne = clamp(g.rig.stripA.w, 0.0, 1.0);
  // Vinyl curls slightly at its cut edge.
  let r = 2.5;
  let edge = vec2f(
    tapLevel0(p + vec2f(r, 0.0)).a - tapLevel0(p - vec2f(r, 0.0)).a,
    tapLevel0(p + vec2f(0.0, r)).a - tapLevel0(p - vec2f(0.0, r)).a,
  );
  let n = normalize(vec3f(-edge * 0.6, 1.0));
  if (rigIsNormalsPass(g.rig)) {
    return rigNormalColor(n);
  }
  if (rigIsClayPass(g.rig)) {
    return rigClayColor(g.rig, n, vec3f(p, 0.0), lamp);
  }
  let v = vec3f(0.0, 0.0, 1.0);

  // Desk Lamp path (preserved for nocturne == 0).
  var lampSticker = base.rgb;
  if (nocturne < 0.999) {
    let toLight = lamp - vec3f(p, q.lift);
    let dist = length(toLight);
    let l = toLight / max(dist, 0.0001);
    let h = normalize(l + v);
    let falloff = 1.0 / (1.0 + pow(dist / max(lamp.z * 1.9, 1.0), 2.0));
    let nh = max(dot(n, h), 0.0);
    let roomFill = 0.88 * (1.0 - rShadow.y);
    lampSticker = base.rgb * (roomFill + 0.18 * (dot(n, l) * 0.5 + 0.5) * falloff * rShadow.x)
      + LAMP_COLOR * pow(nh, 70.0) * 0.45 * falloff * rShadow.x;
  }

  // Nocturne Linear-HDR path: moody low-key exposure with directional
  // evalDirectionalCutRim ONLY on light-facing cut edges (zero on far edges).
  var nocturneSticker = lampSticker;
  if (nocturne > 0.001) {
    let stickerLin = rigSrgbToLinear(base.rgb);
    // Vinyl is a fraction of a millimetre thick: only its cut, under a pixel
    // wide, turns. The day's 2.5px curl, under the grazing tube, shaded the
    // whole white border as a bevel (bright out, dark in), so stickers read
    // as thick slabs with a line drawn inside their border.
    let rc = 0.6;
    let cut = vec2f(
      tapLevel0(p + vec2f(rc, 0.0)).a - tapLevel0(p - vec2f(rc, 0.0)).a,
      tapLevel0(p + vec2f(0.0, rc)).a - tapLevel0(p - vec2f(0.0, rc)).a,
    );
    let nCut = normalize(vec3f(-cut * 0.3, 1.0));
    let studio = evalNocturneIrradiance(
      p,
      g.shadowParams.x + q.lift,
      nCut,
      v,
      g.rig,
      0.24,
      vec3f(0.045),
      rShadow.x,
    );
    let edgeMask = smoothstep(0.1, 0.6, length(cut));
    let cutRim = evalDirectionalCutRim(-cut, p, g.shadowParams.x + q.lift, g.rig, rShadow.x) * edgeMask;
    // The lid's side light, gentler: printed vinyl stays legible far from it.
    let wash = lidEdgeLight(p).x * rShadow.x;
    let hdr = stickerLin * (studio.ambient * (1.0 - rShadow.y) * 0.48 + studio.directDiffuse)
      + stickerLin * (RIG_STRIP_MID * rigStripTint(g.rig)) * (wash * 0.14)
      + studio.specular * 0.85
      + cutRim * 0.5;
    nocturneSticker = rigToneMapLinearToSrgb(hdr);
  }

  return mix(lampSticker, nocturneSticker, nocturne);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let texel = tap(p);
  let base = vec4f(texel.rgb / max(texel.a, 0.0001), texel.a);
  let isSticker = q.kind > 0.5;
  // Normals pass: only the lid's and stickers' own surfaces, no shadows.
  if (rigIsNormalsPass(g.rig)) {
    let normalRgb = select(
      lidColor(p, base),
      stickerColor(p, base, vec2f(1.0, 0.0)),
      isSticker,
    );
    return vec4f(normalRgb * base.a, base.a);
  }
  let nocturne = clamp(g.rig.stripA.w, 0.0, 1.0);
  // Albedo, occlusion, height: the lid's and stickers' own picture, the
  // neighbours' shadow on them and how high they stand.
  if (rigIsDebugPass(g.rig)) {
    let height = g.shadowParams.x + q.lift * base.a;
    let rShadow = evalReceiverShadowNocturne(p, height, g.light.xyz, g.casters, nocturne);
    let debug = rigDebugColor(g.rig, base.rgb, 1.0 - rShadow.y, height);
    return vec4f(debug * base.a, base.a);
  }
  let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
  // A laptop lifted toward the camera casts a wider, softer, fainter shadow on
  // the distant desk below. When DeskShadowPlane owns the z = 0 shadow, skip
  // the lid's own desk shadow (stickers still cast onto the lid).
  let lidStrength = 0.24 / (1.0 + max(q.lift - 24.0, 0.0) * 0.015) * g.shadowParams.y;
  let strength = select(lidStrength, 0.22, isSticker);
  var shadow = 0.0;
  if (strength > 0.001) {
    shadow = shadowAt(p, q.lift, strength, isSticker);
  }

  if (!isSticker) {
    var rgb = vec3f(0.0);
    if (base.a > 0.0001) {
      let lit = lidColor(p, base);
      rgb = mix(base.rgb, lit, g.intensity);
    }
    // Soft resting contact shadow under the lid edge, fading smoothly as it lifts on focus.
    let lidContactFade = 1.0 - smoothstep(24.0, 35.0, q.lift);
    var lidContact = 0.0;
    if (
      g.shadowParams.y > 0.5 &&
      lidContactFade > 0.001 &&
      base.a < 0.999 &&
      withinRect(p, 8.0)
    ) {
      lidContact = blurredAlpha(p, 5.0) * mix(0.14, 0.34, nocturne) * lidContactFade * g.intensity;
    }
    let lidCombined = 1.0 - (1.0 - shadow) * (1.0 - lidContact);
    // Premultiplied: the image over its own cool shadow.
    let tinted = (1.0 - base.a) * min(lidCombined * SHADOW_DEPTH, 1.0);
    return vec4f(rgb * base.a + shadowTint * tinted, base.a + tinted);
  }

  let lamp = g.light.xyz;
  var rgb = vec3f(0.0);
  var rShadow = vec2f(1.0, 0.0);
  var hasRShadow = false;
  if (base.a > 0.0001) {
    rShadow = evalReceiverShadowNocturne(p, g.shadowParams.x + q.lift * base.a, lamp, g.casters, nocturne);
    hasRShadow = true;
    let lit = stickerColor(p, base, rShadow);
    rgb = mix(base.rgb, lit, g.intensity);
  }

  // Vinyl adhesive-edge contact AO right outside the cut edge; fades as the
  // sticker lifts on hover so it reads as physically stuck down at rest.
  let contactFade = 1.0 - smoothstep(0.45, 1.75, q.lift);
  var contactAo = 0.0;
  if (
    g.intensity > 0.001 &&
    base.a < 0.999 &&
    contactFade > 0.001 &&
    withinRect(p, 4.0)
  ) {
    let contactEdge = max(blurredAlpha(p, 1.35) - base.a, 0.0);
    contactAo = contactEdge * mix(0.16, 0.28, nocturne) * contactFade * g.intensity;
  }
  let combinedShadow = 1.0 - (1.0 - shadow) * (1.0 - contactAo);
  let shadowAlpha = min(combinedShadow * SHADOW_DEPTH, 1.0);

  // Subtle colored diffuse bounce from the illuminated sticker onto the
  // surrounding anodised aluminium lid (2..12px apron), stronger on the lit
  // edge and suppressed inside shadows and at the quad boundary.
  var bounceColor = vec3f(0.0);
  var bounceAlpha = 0.0;
  if (g.intensity > 0.001 && base.a < 0.999 && withinRect(p, 8.0)) {
    let bSample = blurredColor(p, 5.5);
    let bCov = bSample.color.a;
    if (bCov > 0.01) {
      if (!hasRShadow) {
        rShadow = evalReceiverShadowNocturne(p, g.shadowParams.x + q.lift * base.a, lamp, g.casters, nocturne);
      }
      let quadMin = q.rect.xy - vec2f(q.pad);
      let quadMax = q.rect.xy + q.rect.zw + vec2f(q.pad);
      let edgeDist = min(
        min(p.x - quadMin.x, quadMax.x - p.x),
        min(p.y - quadMin.y, quadMax.y - p.y),
      );
      let quadFade = smoothstep(0.0, 4.0, edgeDist);
      let rimFalloff = bCov * smoothstep(0.01, 0.08, bCov) * quadFade;

      let toLight = lamp - vec3f(p, g.shadowParams.x);
      let falloffSpan = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
      let falloff = 1.0 / (1.0 + pow(length(toLight) / max(falloffSpan, 1.0), 2.0));
      let toLamp2d = toLight.xy;
      let toLampLen = length(toLamp2d);
      let outDir = -bSample.toSticker / max(length(bSample.toSticker), 1e-5);
      let litFacing = dot(outDir, toLamp2d / max(toLampLen, 1e-4))
        * smoothstep(0.0, 40.0, toLampLen);
      let litSide = mix(0.25, 1.0, litFacing * 0.5 + 0.5);
      let shadowClear = 1.0 - smoothstep(0.03, 0.16, combinedShadow);
      let liftAtten = 1.0 / (1.0 + q.lift * 0.15);

      let rawBounce = bSample.color.rgb / max(bCov, 0.001);
      let bounceLuma = dot(rawBounce, LUMA);
      let chroma = max(rawBounce.r, max(rawBounce.g, rawBounce.b))
        - min(rawBounce.r, min(rawBounce.g, rawBounce.b));
      let colorEnergy = smoothstep(0.10, 0.45, bounceLuma)
        * (0.30 + 0.70 * smoothstep(0.05, 0.35, chroma));
      let liftedHue = mix(vec3f(bounceLuma), rawBounce, 1.15);
      bounceColor = clamp(mix(liftedHue, vec3f(1.0), 0.32), vec3f(0.0), vec3f(1.0)) * LAMP_COLOR;
      bounceAlpha = clamp(
        rimFalloff * 0.24 * colorEnergy * litSide * shadowClear * liftAtten * falloff * rShadow.x * g.intensity * mix(1.0, 0.55, nocturne),
        0.0,
        0.095,
      );
    }
  }

  // Premultiplied source-over: sticker over (subtle bounce over cool shadow).
  let apron = 1.0 - base.a;
  let apronAlpha = min(shadowAlpha + bounceAlpha * (1.0 - shadowAlpha), 1.0);
  let apronRgb = shadowTint * shadowAlpha * (1.0 - bounceAlpha) + bounceColor * bounceAlpha;
  return vec4f(rgb * base.a + apronRgb * apron, base.a + apronAlpha * apron);
}
