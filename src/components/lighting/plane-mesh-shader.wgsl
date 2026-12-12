// Real 3D constructive rigid-origami paper airplane renderer:
//   - Pass 0 (`vsShadowAtlas` / `fsShadowAtlas`): projects the live 3D origami
//     triangle buffer onto z = 0 from 16 Vogel-disk area-light samples into a
//     4 x 4 depth-tested r8unorm shadow atlas — zero multi-layer over-darkening,
//     zero variant jumps, continuous soft shadows through every fold step!
//   - Pass 1 (`vsShadow` / `fsShadow`): composites the 16-tile filtered area-
//     light shadow onto the main 4x MSAA canvas.
//   - Pass 2 (`vsMesh` / `fsMesh`): 4x MSAA depth-tested double-sided 3D origami
//     mesh with one shared crisp-white graph-paper sheet, Cycles UV camber/AO/PRT,
//     Day desk lamp & Nocturne StudioRig HDR + AgX, and all 6 Render passes.

struct PlaneUniforms {
  // xy: canvas origin in world px, zw: canvas span in world px.
  viewport: vec4f,
  // xy: perspective eye XY in world px, z: eye Z (1000), w: uniform model scale.
  camera: vec4f,
  // xyz: plane pivot in world px (z = altitude above desk), w: lamp intensity.
  planePos: vec4f,
  // xyz: desk lamp position in world px, w: shadow reach cap (> 0 for card canvas, 0 for full viewport).
  light: vec4f,
  // x: body opacity (0..1), y: shadow opacity (0..1), z: shadow margin edge fade (> 0 on card), w: foldProgress (0..1).
  params: vec4f,
  // Orthonormal rotation rows in xyz; rotX.w is the mesh's maximum world height.
  rotX: vec4f,
  rotY: vec4f,
  rotZ: vec4f,
  // World-consistent StudioRig in canvas world px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the plane.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> u: PlaneUniforms;
// Single physical 8.5 x 11 sheet: Layer 0 = front (with fixed handwriting), Layer 1 = back.
@group(0) @binding(1) var sheetTex: texture_2d_array<f32>;
@group(0) @binding(2) var sheetSampler: sampler;
// Variant Cycles UV maps (faded smoothly by foldWeight so foldProgress = 0 is 100% seamless).
@group(0) @binding(3) var mapsTex: texture_2d_array<f32>;
@group(0) @binding(4) var prtTex: texture_2d_array<f32>;

// Bound only in the main render pass (after the offscreen shadow atlas pass finishes).
@group(1) @binding(0) var shadowAtlasTex: texture_2d<f32>;

const PRT_MAX: f32 = 1.35;
const PRT_RING_EL: f32 = 0.52359878; // 30°
const PRT_RING_SIN: f32 = 0.5;
const PRT_CLAY_ALBEDO: f32 = 0.85;

const LAMP_COLOR = vec3f(1.0, 0.985, 0.96);
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
const MAX_REACH_PER_LIFT = 1.65;

// Sheet physical dimensions in local px (8.5 x 11" at 36 px/in).
const SHEET_W: f32 = 306.0;
const SHEET_L: f32 = 396.0;

fn toWorld(v: vec3f) -> vec3f {
  return vec3f(
    dot(u.rotX.xyz, v),
    dot(u.rotY.xyz, v),
    dot(u.rotZ.xyz, v),
  );
}

fn toLocal(v: vec3f) -> vec3f {
  return u.rotX.xyz * v.x + u.rotY.xyz * v.y + u.rotZ.xyz * v.z;
}

fn projectWorld(worldP: vec3f) -> vec4f {
  let eye = u.camera.xyz;
  let nearDz = 80.0;
  let farDz = eye.z + 200.0;
  let dz = max(eye.z - worldP.z, nearDz);
  let w = dz / eye.z;
  let projXY = eye.xy + (worldP.xy - eye.xy) / w;
  let ndcXY = ((projXY - u.viewport.xy) / u.viewport.zw) * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let zClip = ((dz - nearDz) / (farDz - nearDz)) * (farDz / eye.z);
  return vec4f(ndcXY * w, zClip, w);
}

fn hash21(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn noised(p: vec2f) -> vec3f {
  let i = floor(p);
  let f = fract(p);
  let u2 = f * f * (3.0 - 2.0 * f);
  let du = 6.0 * f * (1.0 - f);
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  let k = a - b - c + d;
  return vec3f(
    a + (b - a) * u2.x + (c - a) * u2.y + k * u2.x * u2.y,
    du * vec2f(b - a + k * u2.y, c - a + k * u2.x),
  );
}

fn lampFalloff(worldP: vec3f) -> f32 {
  let lamp = u.light.xyz;
  let nocturne = clamp(u.rig.stripA.w, 0.0, 1.0);
  let span = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  return 1.0 / (1.0 + pow(length(lamp - worldP) / max(span, 1.0), 2.0));
}

// Variant-independent smooth lamp clamp so shadows never jump during unfold/refold
// and never clip against the card canvas overhang when the mouse is far away.
fn shadowLampAt() -> vec3f {
  let lamp = u.light.xyz;
  let margin = u.light.w;
  if (margin <= 0.5) {
    return lamp;
  }
  let center = u.planePos.xy;
  let rel = lamp.xy - center;
  let nocturne = clamp(u.rig.stripA.w, 0.0, 1.0);
  let scale = max(u.camera.w, 0.1);
  let foldProg = clamp(u.params.w, 0.0, 1.0);
  let halfExtent = 200.0 * scale;
  let top = max(u.planePos.z, 0.0) + mix(4.0, 74.0, foldProg) * scale;
  let maxReach = max(margin - 52.0, 24.0);
  let reach = min(top * mix(MAX_REACH_PER_LIFT, 2.8, nocturne), maxReach);
  let maxDist = reach * max(lamp.z - top, 1.0) / max(top, 1.0) - halfExtent;
  let dist = length(rel);
  if (dist <= maxDist || dist < 1e-4) {
    return lamp;
  }
  return vec3f(center + rel * (max(maxDist, 0.0) / dist), lamp.z);
}

// ---------------------------------------------------------------------------
// Pass 0: 16-Sample Vogel-Disk Area-Light 3D Mesh Projection into 4x4 Atlas
// ---------------------------------------------------------------------------
struct MeshVertexIn {
  @location(0) localPos: vec3f,
  @location(1) localNormal: vec3f,
  @location(2) uv: vec2f,
  @location(3) panelInfo: vec4f,
}

@vertex
fn vsShadowAtlas(
  in: MeshVertexIn,
  @builtin(instance_index) inst: u32,
) -> @builtin(position) vec4f {
  let scale = max(u.camera.w, 0.1);
  let worldPos = u.planePos.xyz + toWorld(in.localPos * scale);
  let sLamp = shadowLampAt();
  let nocturne = clamp(u.rig.stripA.w, 0.0, 1.0);

  // 16-point golden-angle Vogel disk across the lamp's physical diffuser.
  let idx = f32(inst & 15u);
  let r = sqrt((idx + 0.5) / 16.0);
  let theta = idx * 2.39996323;
  let disk = vec2f(cos(theta), sin(theta)) * r;

  let lightRadius = mix(64.0, 96.0, nocturne) * scale;
  let lampSampleXY = sLamp.xy + disk * lightRadius;
  let h = max(worldPos.z, 0.0);
  let dz = max(sLamp.z - h, 28.0);
  // Exact ray projection from area-light sample onto z = 0, plus a 1.8px micro-
  // kernel so z = 0 contact edges stay anti-aliased and velvety smooth.
  let projXY = worldPos.xy + (worldPos.xy - lampSampleXY) * (h / dz) + disk * (1.8 * scale);

  let ndcXY = ((projXY - u.viewport.xy) / u.viewport.zw) * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  // Constant depth 0.5 with depthCompare = "less" (cleared to 1.0) ensures even
  // 16 overlapping paper layers write 1.0 at most ONCE per light sample!
  return vec4f(ndcXY, 0.5, 1.0);
}

@fragment
fn fsShadowAtlas() -> @location(0) f32 {
  return 1.0;
}

// ---------------------------------------------------------------------------
// Pass 1: Composite 16-Tile Area-Light Shadow onto Main Canvas
// ---------------------------------------------------------------------------
struct ShadowVertexOut {
  @builtin(position) position: vec4f,
  @location(0) worldXY: vec2f,
}

@vertex
fn vsShadow(@builtin(vertex_index) index: u32) -> ShadowVertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  var out: ShadowVertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.999, 1.0);
  out.worldXY = u.viewport.xy + corner * u.viewport.zw;
  return out;
}

// Reconstruct each light sample before averaging: bilinear filtering alone
// leaves sixteen distinct silhouette steps across a wide penumbra.
fn filterShadowTile(pixel: vec2f, axis: vec2f) -> f32 {
  let atlasDim = vec2f(textureDimensions(shadowAtlasTex));
  let tileDim = atlasDim * 0.25;
  let tileOrigin = floor(pixel / tileDim) * tileDim;
  let lo = tileOrigin + vec2f(0.5);
  let hi = tileOrigin + tileDim - vec2f(0.5);
  let scale = max(u.camera.w, 0.1);
  let height = max(u.rotX.w, 0.0);
  let nocturne = clamp(u.rig.stripA.w, 0.0, 1.0);
  let radius = mix(64.0, 96.0, nocturne) * scale;
  let spread = radius * height / max(u.light.z - height, 28.0) + 1.8 * scale;
  // Sample spacing grows with projected source size, not output resolution.
  let sigma = max(vec2f(0.65), spread * 0.25 * tileDim / u.viewport.zw);
  var coverage = 0.0;
  var weightSum = 0.0;
  for (var i = -4; i <= 4; i++) {
    let distance = f32(i) * 0.75;
    let weight = exp(-0.5 * distance * distance);
    let uv = clamp(pixel + axis * sigma * distance, lo, hi) / atlasDim;
    coverage += textureSampleLevel(shadowAtlasTex, sheetSampler, uv, 0.0).r * weight;
    weightSum += weight;
  }
  return coverage / weightSum;
}

@fragment
fn fsShadowFilterX(@builtin(position) pixel: vec4f) -> @location(0) f32 {
  return filterShadowTile(pixel.xy, vec2f(1.0, 0.0));
}

@fragment
fn fsShadowFilterY(@builtin(position) pixel: vec4f) -> @location(0) f32 {
  return filterShadowTile(pixel.xy, vec2f(0.0, 1.0));
}

@fragment
fn fsShadow(in: ShadowVertexOut) -> @location(0) vec4f {
  let hideShadow = rigIsNormalsPass(u.rig)
    || rigPassIs(u.rig, 3.0)
    || rigPassIs(u.rig, 5.0);
  if (hideShadow || u.params.y <= 0.001) {
    return vec4f(0.0);
  }

  let atlasDim = vec2f(textureDimensions(shadowAtlasTex));
  let tileDim = atlasDim * 0.25;
  let pad = vec2f(1.5) / tileDim;
  let localUv = clamp(
    (in.worldXY - u.viewport.xy) / u.viewport.zw,
    pad,
    vec2f(1.0) - pad,
  );
  var occ = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let tileOrigin = vec2f(f32(i & 3u), f32(i >> 2u)) * 0.25;
    let uv = tileOrigin + localUv * 0.25;
    occ += textureSampleLevel(shadowAtlasTex, sheetSampler, uv, 0.0).r;
  }
  occ *= 1.0 / 16.0;

  let deskWorld = vec3f(in.worldXY, 0.0);
  let nocturne = clamp(u.rig.stripA.w, 0.0, 1.0);
  let lift = max(u.planePos.z, 0.0);
  let falloff = lampFalloff(deskWorld);
  let altitudeFade = 1.0 / (1.0 + lift * 0.0085);
  let dayStrength = (0.115 + 0.185 * falloff) * 0.96;
  let nightStrength = clamp(0.32 + 0.44 * falloff, 0.0, 0.82);
  let strength = mix(dayStrength, nightStrength, nocturne) * altitudeFade;

  var borderFade = 1.0;
  if (u.params.z > 0.5) {
    let edgeX = min(in.worldXY.x - u.viewport.x, u.viewport.x + u.viewport.z - in.worldXY.x);
    let edgeY = min(in.worldXY.y - u.viewport.y, u.viewport.y + u.viewport.w - in.worldXY.y);
    borderFade = smoothstep(0.0, 60.0, min(edgeX, edgeY));
  }

  let shadow = occ * strength * borderFade * u.params.y * u.planePos.w;
  let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
  let alpha = min(shadow * SHADOW_DEPTH, 1.0);
  return vec4f(shadowTint * alpha, alpha);
}

// ---------------------------------------------------------------------------
// Pass 2: Hardware 4x MSAA 3D Rigid-Origami Triangle Mesh
// ---------------------------------------------------------------------------
struct MeshVertexOut {
  @builtin(position) position: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNormal: vec3f,
  @location(2) uv: vec2f,
  @location(3) panelInfo: vec4f,
}

@vertex
fn vsMesh(in: MeshVertexIn) -> MeshVertexOut {
  let scale = max(u.camera.w, 0.1);
  let worldPos = u.planePos.xyz + toWorld(in.localPos * scale);
  let worldNormal = normalize(toWorld(in.localNormal));
  var out: MeshVertexOut;
  out.position = projectWorld(worldPos);
  out.worldPos = worldPos;
  out.worldNormal = worldNormal;
  out.uv = in.uv;
  out.panelInfo = in.panelInfo;
  return out;
}

fn evalPlanePrt(uv: vec2f, layer: i32, lLocal: vec3f) -> vec2f {
  let raw0 = textureSampleLevel(prtTex, sheetSampler, uv, layer * 2, 0.0);
  let raw1 = textureSampleLevel(prtTex, sheetSampler, uv, layer * 2 + 1, 0.0);
  let p0 = raw0 * raw0 * PRT_MAX;
  let p1 = raw1 * raw1 * PRT_MAX;

  let az = atan2(lLocal.y, lLocal.x);
  let sector = fract(az / (RIG_PI * 2.0)) * 6.0;
  let i0 = u32(floor(sector)) % 6u;
  let i1 = (i0 + 1u) % 6u;
  let frac = fract(sector);

  var r0 = p0.x;
  switch i0 {
    case 0u: { r0 = p0.x; }
    case 1u: { r0 = p0.y; }
    case 2u: { r0 = p0.z; }
    case 3u: { r0 = p0.w; }
    case 4u: { r0 = p1.x; }
    default: { r0 = p1.y; }
  }
  var r1 = p0.x;
  switch i1 {
    case 0u: { r1 = p0.x; }
    case 1u: { r1 = p0.y; }
    case 2u: { r1 = p0.z; }
    case 3u: { r1 = p0.w; }
    case 4u: { r1 = p1.x; }
    default: { r1 = p1.y; }
  }
  let ring = mix(r0, r1, frac);
  let el = asin(clamp(lLocal.z, -1.0, 1.0));
  var direct = ring;
  if (el <= 0.0) {
    direct = ring * 0.15;
  } else if (el < PRT_RING_EL) {
    direct = ring * (sin(el) / PRT_RING_SIN);
  } else {
    direct = mix(ring, p1.z, (el - PRT_RING_EL) / (RIG_PI * 0.5 - PRT_RING_EL));
  }
  return vec2f(direct, p1.w);
}

fn perturbedPaperNormal(
  uv: vec2f,
  worldPos: vec3f,
  faceNormal: vec3f,
  bakedSlope: vec2f,
  foldWeight: f32,
  footprint: f32,
) -> vec3f {
  let dPdx = dpdx(worldPos);
  let dPdy = dpdy(worldPos);
  let dUVdx = dpdx(uv);
  let dUVdy = dpdy(uv);
  let det = dUVdx.x * dUVdy.y - dUVdx.y * dUVdy.x;
  let invDet = select(0.0, 1.0 / det, abs(det) > 1e-8);

  var tU = (dPdx * dUVdy.y - dPdy * dUVdx.y) * invDet;
  var tV = (-dPdx * dUVdx.x + dPdy * dUVdx.x) * invDet;
  tU = tU - faceNormal * dot(tU, faceNormal);
  let lenU = length(tU);
  let up = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(faceNormal.z) > 0.92);
  tU = select(normalize(cross(up, faceNormal)), tU / lenU, lenU > 1e-5);
  tV = tV - faceNormal * dot(tV, faceNormal);
  let lenV = length(tV);
  tV = select(cross(faceNormal, tU), tV / lenV, lenV > 1e-5);

  let sheetPx = uv * vec2f(SHEET_W, SHEET_L);
  let res1 = smoothstep(1.0, 2.4, 2.6 / max(footprint, 0.1));
  let res2 = smoothstep(1.0, 2.4, 6.0 / max(footprint, 0.1));
  var pulp = vec2f(0.0);
  if (res1 > 0.001) {
    let n1 = noised(sheetPx / 2.6 + vec2f(4.1, 13.7));
    pulp += (n1.yz / 2.6) * (0.036 * res1);
  }
  if (res2 > 0.001) {
    let n2 = noised(sheetPx / 6.0 + vec2f(29.3, 6.2));
    pulp += (n2.yz / 6.0) * (0.024 * res2);
  }

  let slope = bakedSlope * (0.58 * foldWeight) + pulp;
  return normalize(faceNormal + tU * slope.x + tV * slope.y);
}

@fragment
fn fsMesh(in: MeshVertexOut) -> @location(0) vec4f {
  let alpha = u.params.x;
  if (alpha <= 0.001) {
    discard;
  }

  let footprint = max(length(dpdx(in.worldPos.xy)), length(dpdy(in.worldPos.xy)));
  let eye = u.camera.xyz;
  let v = normalize(eye - in.worldPos);
  // World-space front-facing check smoothly tracks physical sheet front (Layer 0)
  // vs back (Layer 1) continuously through every 180° fold without jumps!
  let isFront = dot(in.worldNormal, v) >= 0.0;
  let faceNormal = normalize(select(-in.worldNormal, in.worldNormal, isFront));
  let layer = select(1, 0, isFront);

  // Smoothly fade folded-pose Cycles camber, AO, and PRT to 0 before the 3D
  // fuselage opens flat (foldProgress <= 0.65) so flat unfolding & variant swap
  // at foldProgress = 0 are 100.000% seamless!
  let foldWeight = smoothstep(0.65, 1.0, clamp(u.params.w, 0.0, 1.0));

  let maps = textureSampleLevel(mapsTex, sheetSampler, in.uv, layer, 0.0);
  let bakedSlope = (maps.rg - vec2f(0.5)) * 2.0;
  let opticalDensity = maps.b;
  let bakedAo = maps.a;

  let n = perturbedPaperNormal(
    in.uv,
    in.worldPos,
    faceNormal,
    bakedSlope,
    foldWeight,
    footprint,
  );

  if (rigIsNormalsPass(u.rig)) {
    return vec4f(rigNormalColor(n) * alpha, alpha);
  }
  let lamp = u.light.xyz;
  if (rigIsClayPass(u.rig)) {
    return vec4f(rigClayColor(u.rig, n, in.worldPos, lamp) * alpha, alpha);
  }

  let texels = f32(textureDimensions(sheetTex).x) / SHEET_W;
  let lod = log2(max(texels * footprint, 1.0));
  let baseAlbedo = textureSampleLevel(sheetTex, sheetSampler, in.uv, layer, lod).rgb;

  let nocturne = clamp(u.rig.stripA.w, 0.0, 1.0);
  let cardZ = max(in.worldPos.z, 0.0);
  let rShadow = evalReceiverShadowNocturne(
    in.worldPos.xy,
    cardZ,
    lamp,
    u.casters,
    nocturne,
  );

  let panelAo = mix(1.0, in.panelInfo.y, foldWeight);
  let cyclesAo = mix(1.0, mix(0.88, 1.0, bakedAo), foldWeight);
  let ao = clamp(panelAo * cyclesAo, 0.84, 1.0);

  if (rigIsDebugPass(u.rig)) {
    let dbg = rigDebugColor(u.rig, baseAlbedo, ao * (1.0 - rShadow.y), cardZ);
    return vec4f(dbg * alpha, alpha);
  }

  let l = normalize(lamp - in.worldPos);
  let lLocal = normalize(toLocal(l));
  let falloff = lampFalloff(in.worldPos);
  let prt = evalPlanePrt(in.uv, layer, lLocal);
  let prtNorm = clamp(prt.x / PRT_CLAY_ALBEDO, 0.0, 1.22);
  let prtSky = clamp(prt.y / PRT_CLAY_ALBEDO, 0.78, 1.05);
  let translucency = (1.0 - clamp(opticalDensity, 0.3, 1.0)) * 0.14;

  // Day Desk Lamp shading: crisp bright natural white bond/graph paper (zero
  // yellow cast!), soft Oren-Nayar diffuse wrap, and restrained tonal range.
  var lampLit = baseAlbedo;
  if (nocturne < 0.999) {
    let flatLight = normalize(lamp - vec3f(in.worldPos.xy, 0.0));
    let ndl = max(dot(n, l), 0.0);
    let wrap = max((dot(n, l) + 0.56) / 1.56, 0.0);
    let analytic = mix(ndl, wrap, 0.48 + translucency);
    let litResponse = mix(analytic, mix(analytic, prtNorm, 0.25), foldWeight);
    let delta = (litResponse - flatLight.z) * rShadow.x;
    let tone = clamp(0.985 + delta * (0.17 + 0.12 * falloff), 0.92, 1.012);
    let skyBounce = mix(1.0, 0.965 + 0.045 * prtSky, foldWeight);
    let shaded = tone * ao * skyBounce * (1.0 - rShadow.y);
    let halfway = normalize(l + v);
    let nh = max(dot(n, halfway), 0.0);
    let sheen = pow(nh, 12.0) * 0.008 * falloff * rShadow.x;
    let neutralTint = mix(
      vec3f(0.982, 0.986, 0.996),
      vec3f(1.0),
      clamp(litResponse + 0.25, 0.0, 1.0),
    );
    lampLit = clamp(baseAlbedo * shaded * neutralTint + LAMP_COLOR * sheen, vec3f(0.0), vec3f(0.992));
  }

  // Nocturne 2-light dark-studio Linear-HDR + AgX path (clean neutral white stock).
  var lit = lampLit;
  if (nocturne > 0.001) {
    let nocturneGlow = max(u.rig.stripB.w, 0.0);
    let glowGain = 0.76 + 0.24 * clamp(nocturneGlow, 0.0, 2.0);
    let albedoLin = rigSrgbToLinear(baseAlbedo);

    let stripDir2D = rigStripDir2D(in.worldPos.xy, u.rig);
    let stripDirLocal = normalize(toLocal(normalize(vec3f(stripDir2D, 0.28))));
    let prtStrip = evalPlanePrt(in.uv, layer, stripDirLocal);
    let prtVis = mix(1.0, clamp(prtStrip.x / (PRT_CLAY_ALBEDO * 0.65), 0.36, 1.15), foldWeight);

    let studio = evalNocturneIrradiance(
      in.worldPos.xy,
      cardZ,
      n,
      v,
      u.rig,
      0.78,
      vec3f(0.030),
      rShadow.x * prtVis,
    );

    let ndv = max(dot(n, v), 0.0);
    let fresnelEdge = pow(1.0 - ndv, 3.0) * 0.13 * glowGain * rShadow.x * prtVis;

    let hdr = albedoLin * ao * (
      studio.ambient * (0.64 * mix(1.0, prtSky, foldWeight * 0.45)) * (1.0 - rShadow.y)
      + studio.directDiffuse * (1.06 * glowGain)
    )
      + studio.specular * 0.42
      + rigStripTint(u.rig) * fresnelEdge * albedoLin;

    let nocturneLit = rigToneMapLinearToSrgb(hdr);
    lit = mix(lampLit, nocturneLit, nocturne);
  }

  let color = mix(baseAlbedo, lit, u.planePos.w);
  return vec4f(color * alpha, alpha);
}
