// Real 3D rigid-origami paper airplane renderer (Fold'N Fly #1 Basic Dart and
// future unfoldable/refoldable models) with two pipelines in one module:
//   1. `vsShadow` / `fsShadow`: analytical 3D Gaussian soft shadow + keel
//      contact shadow on the z = 0 desk, synced with the plane's exact 3D pose.
//   2. `vsMesh` / `fsMesh`: 4x MSAA depth-tested double-sided 3D triangle mesh
//      with unfolded-sheet graph paper + handwriting textures, pressed paper
//      tooth, Day desk lamp & Nocturne StudioRig HDR + AgX, receiver shadows,
//      and all 6 Playground render passes.

struct PlaneUniforms {
  // xy: canvas origin in world px, zw: canvas span in world px.
  viewport: vec4f,
  // xy: perspective eye XY in world px, z: eye Z (1000), w: uniform model scale.
  camera: vec4f,
  // xyz: plane pivot in world px (z = altitude above desk), w: lamp intensity.
  planePos: vec4f,
  // xyz: desk lamp position in world px, w: shadow reach cap (> 0 for card canvas, 0 for full viewport).
  light: vec4f,
  // x: body opacity (0..1), y: shadow opacity (0..1), z: shadow margin edge fade (> 0 on card), w: unused.
  params: vec4f,
  // Orthonormal 3x3 local-to-world rotation matrix R (row-major in xyz).
  rotX: vec4f,
  rotY: vec4f,
  rotZ: vec4f,
  // World-consistent StudioRig in canvas world px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the plane.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> u: PlaneUniforms;
// Layer 0 = unfolded sheet front face, Layer 1 = unfolded sheet back face (with upper-wing ink).
@group(0) @binding(1) var sheetTex: texture_2d_array<f32>;
@group(0) @binding(2) var sheetSampler: sampler;
// Layer 0 = front, Layer 1 = back: RG = tangent-space crease/camber normal slope,
// B = paper stack optical density (translucency), A = Cycles baked AO.
@group(0) @binding(3) var mapsTex: texture_2d_array<f32>;
// 4 layers (2 per sheet face): Cycles 8-tile local-frame PRT, sqrt(E / 1.35).
@group(0) @binding(4) var prtTex: texture_2d_array<f32>;

const PRT_MAX: f32 = 1.35;
const PRT_RING_EL: f32 = 0.52359878; // 30°
const PRT_RING_SIN: f32 = 0.5;
const PRT_CLAY_ALBEDO: f32 = 0.85;

const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
const SHADOW_SOFTNESS = 2.6;
const MIN_PENUMBRA = 2.2;
const MAX_PENUMBRA = 24.0;
const MAX_REACH_PER_LIFT = 1.65;
const EDGE_CLEARANCE = 6.0;

// Centered upper-half Basic Dart plan vertices (x right toward nose, |y| span)
// matching BASIC_DART_MESH from `src/lib/origami-plane.ts`.
const DART_NOSE = vec2f(133.5, 0.0);
const DART_TIP_FRONT = vec2f(-118.9, 53.9);
const DART_TIP_BACK = vec2f(-136.1, 50.6);
const DART_TAIL = vec2f(-128.0, 0.0);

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
  // Standard linear clip-space Z (z_ndc = zClip / w ∈ [0, 1]) guarantees
  // zero perspective depth bow across stacked origami layers of differing sizes.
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

fn segDist(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

fn cross2(a: vec2f, b: vec2f) -> f32 {
  return a.x * b.y - a.y * b.x;
}

fn pointInTri(p: vec2f, a: vec2f, b: vec2f, c: vec2f) -> bool {
  let c1 = cross2(b - a, p - a);
  let c2 = cross2(c - b, p - b);
  let c3 = cross2(a - c, p - c);
  let hasNeg = (c1 < 0.0) || (c2 < 0.0) || (c3 < 0.0);
  let hasPos = (c1 > 0.0) || (c2 > 0.0) || (c3 > 0.0);
  return !(hasNeg && hasPos);
}

// Exact signed distance to the symmetric Basic Dart outer wing silhouette.
fn sdBasicDart(p: vec2f) -> f32 {
  let q = vec2f(p.x, abs(p.y));
  let d1 = segDist(q, DART_NOSE, DART_TIP_FRONT);
  let d2 = segDist(q, DART_TIP_FRONT, DART_TIP_BACK);
  let d3 = segDist(q, DART_TIP_BACK, DART_TAIL);
  let dist = min(d1, min(d2, d3));
  let inside = pointInTri(q, DART_NOSE, DART_TIP_FRONT, DART_TIP_BACK)
    || pointInTri(q, DART_NOSE, DART_TIP_BACK, DART_TAIL);
  return select(dist, -dist, inside);
}

fn lampFalloff(worldP: vec3f) -> f32 {
  let lamp = u.light.xyz;
  let nocturne = clamp(u.rig.stripA.w, 0.0, 1.0);
  let span = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  return 1.0 / (1.0 + pow(length(lamp - worldP) / max(span, 1.0), 2.0));
}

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
  // Account for the plane's farthest elevated corner (tail at 136px from center)
  // so shadows from far mouse positions NEVER clip against the canvas overhang!
  let halfExtent = 136.0 * scale;
  let top = max(u.planePos.z, 0.0) + 56.0 * scale;
  let maxReach = max(margin - MAX_PENUMBRA - EDGE_CLEARANCE * 3.0, 20.0);
  let reach = min(top * mix(MAX_REACH_PER_LIFT, 3.0, nocturne), maxReach);
  let maxDist = reach * max(lamp.z - top, 1.0) / max(top, 1.0) - halfExtent;
  let dist = length(rel);
  if (dist <= maxDist || dist < 1e-4) {
    return lamp;
  }
  return vec3f(center + rel * (max(maxDist, 0.0) / dist), lamp.z);
}

// ---------------------------------------------------------------------------
// Pass 1: Analytical 3D Desk Shadow + Keel Contact Occlusion on z = 0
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

fn sdTri2D(p: vec2f, a: vec2f, b: vec2f, c: vec2f) -> f32 {
  let d = min(segDist(p, a, b), min(segDist(p, b, c), segDist(p, c, a)));
  return select(d, -d, pointInTri(p, a, b, c));
}

fn projectOntoDesk(pt: vec3f, lamp: vec3f) -> vec2f {
  let dz = max(lamp.z - pt.z, 20.0);
  return pt.xy + (pt.xy - lamp.xy) * (max(pt.z, 0.0) / dz);
}

@fragment
fn fsShadow(in: ShadowVertexOut) -> @location(0) vec4f {
  let hideShadow = rigIsNormalsPass(u.rig)
    || rigPassIs(u.rig, 3.0)
    || rigPassIs(u.rig, 5.0);
  if (hideShadow || u.params.y <= 0.001) {
    return vec4f(0.0);
  }

  let scale = max(u.camera.w, 0.1);
  let invScale = 1.0 / scale;
  let deskWorld = vec3f(in.worldXY, 0.0);
  let sLamp = shadowLampAt();
  let toLampWorld = normalize(sLamp - deskWorld);

  let ro = toLocal(deskWorld - u.planePos.xyz) * invScale;
  let rd = toLocal(toLampWorld);
  // Exact 1-step closed-form intersection with the Basic Dart's tilted wing
  // plane `z = A + B * x` (z ≈ 2.5 at nose x = +136, z ≈ 55.5 at tail x = -136).
  let planeA = 29.0;
  let planeB = -0.195;
  let denom = max(rd.z - planeB * rd.x, 0.16);
  let t = (planeA + planeB * ro.x - ro.z) / denom;
  let hit = ro + rd * t;
  let sdWing = sdBasicDart(hit.xy);

  let nocturne = clamp(u.rig.stripA.w, 0.0, 1.0);
  let softness = mix(SHADOW_SOFTNESS, SHADOW_SOFTNESS * 0.78, nocturne);
  let worldHitDist = max(max(t, 0.0) * scale, 7.0);
  let penumbra = clamp(worldHitDist / softness, 4.5, MAX_PENUMBRA);
  let wingOcc = 0.5 * (1.0 - rigErf(sdWing * scale * (0.70710678 / penumbra)));

  // Real projected 3D vertical keel fin triangle (nose, tail bottom, tail top)
  // onto z = 0: guarantees the shadow stays seamlessly anchored to the nose &
  // keel from every 360° lamp direction with zero floating gap at rest!
  let nose3 = u.planePos.xyz + toWorld(vec3f((DART_NOSE.x - 3.0) * scale, 0.0, 0.0));
  let tailBot3 = u.planePos.xyz + toWorld(vec3f(DART_TAIL.x * scale, 0.0, 0.0));
  let tailTop3 = u.planePos.xyz + toWorld(vec3f(DART_TAIL.x * scale, 0.0, 52.0 * scale));
  let pNose = projectOntoDesk(nose3, sLamp);
  let pTailBot = projectOntoDesk(tailBot3, sLamp);
  let pTailTop = projectOntoDesk(tailTop3, sLamp);
  let sdKeel = sdTri2D(in.worldXY, pNose, pTailBot, pTailTop);
  let lift = max(u.planePos.z, 0.0);
  let keelPenumbra = clamp((lift + 14.0 * scale) / softness, 3.8, MAX_PENUMBRA);
  let keelOcc = 0.5 * (1.0 - rigErf(sdKeel * (0.70710678 / keelPenumbra)));

  // Soft grounded contact occlusion along the keel and whichever wingtip rests near z = 0.
  let keelDist = segDist(in.worldXY, tailBot3.xy, nose3.xy);
  let contactFade = exp(-lift / 6.5);
  let keelContact = exp(-(keelDist * keelDist) / (28.0 * scale * scale)) * 0.56 * contactFade;

  let upTip3 = u.planePos.xyz + toWorld(vec3f(DART_TIP_BACK.x * scale, -DART_TIP_BACK.y * scale, 56.0 * scale));
  let loTip3 = u.planePos.xyz + toWorld(vec3f(DART_TIP_BACK.x * scale, DART_TIP_BACK.y * scale, 56.0 * scale));
  let upTouch = exp(-max(upTip3.z, 0.0) / 14.0);
  let loTouch = exp(-max(loTip3.z, 0.0) / 14.0);
  let upDist = length(in.worldXY - upTip3.xy);
  let loDist = length(in.worldXY - loTip3.xy);
  let wingContact = max(
    exp(-(upDist * upDist) / (190.0 * scale * scale)) * 0.30 * upTouch,
    exp(-(loDist * loDist) / (190.0 * scale * scale)) * 0.30 * loTouch,
  ) * contactFade;
  let contactOcc = max(keelContact, wingContact);

  let falloff = lampFalloff(deskWorld);
  let altitudeFade = 1.0 / (1.0 + lift * 0.0085);
  let dayStrength = (0.105 + 0.175 * falloff) * 0.96;
  let nightStrength = clamp(0.32 + 0.44 * falloff, 0.0, 0.82);
  let strength = mix(dayStrength, nightStrength, nocturne) * altitudeFade;

  var borderFade = 1.0;
  if (u.params.z > 0.5) {
    let edgeX = min(in.worldXY.x - u.viewport.x, u.viewport.x + u.viewport.z - in.worldXY.x);
    let edgeY = min(in.worldXY.y - u.viewport.y, u.viewport.y + u.viewport.w - in.worldXY.y);
    borderFade = smoothstep(0.0, 56.0, min(edgeX, edgeY));
  }

  let bodyOcc = max(wingOcc, keelOcc * 0.94);
  let shadow = max(bodyOcc * strength, contactOcc * strength * 1.12)
    * borderFade
    * u.params.y
    * u.planePos.w;
  let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
  let alpha = min(shadow * SHADOW_DEPTH, 1.0);
  return vec4f(shadowTint * alpha, alpha);
}

// ---------------------------------------------------------------------------
// Pass 2: Hardware 4x MSAA 3D Rigid-Origami Triangle Mesh
// ---------------------------------------------------------------------------
struct MeshVertexIn {
  @location(0) localPos: vec3f,
  @location(1) localNormal: vec3f,
  @location(2) uv: vec2f,
  // x: faceSide (0 front, 1 back), y: panel AO, z: outer edge weight, w: unused
  @location(3) panelInfo: vec4f,
}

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

// Evaluates the 8-tile Cycles local-frame PRT irradiance for a unit light
// direction `lLocal` in the plane's own 3D frame (works at rest, side-lean,
// hover levitation, and 360° banking flight!). Returns (directIrr, skyAo).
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

// Applies baked Blender UV paper camber & soft crease-bevel slopes + fine
// anti-aliased paper pulp tooth in the panel's exact sheet tangent frame.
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
  var tV = (-dPdx * dUVdy.x + dPdy * dUVdx.x) * invDet;
  // Gram-Schmidt orthogonalize onto the face plane with safe fallback.
  tU = tU - faceNormal * dot(tU, faceNormal);
  let lenU = length(tU);
  let up = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(faceNormal.z) > 0.92);
  tU = select(normalize(cross(up, faceNormal)), tU / lenU, lenU > 1e-5);
  tV = tV - faceNormal * dot(tV, faceNormal);
  let lenV = length(tV);
  tV = select(cross(faceNormal, tU), tV / lenV, lenV > 1e-5);

  // Fine pressed-paper pulp micro-relief.
  let sheetPx = uv * vec2f(204.0, 264.0);
  let res1 = smoothstep(1.0, 2.4, 2.4 / max(footprint, 0.1));
  let res2 = smoothstep(1.0, 2.4, 5.5 / max(footprint, 0.1));
  var pulp = vec2f(0.0);
  if (res1 > 0.001) {
    let n1 = noised(sheetPx / 2.4 + vec2f(4.1, 13.7));
    pulp += (n1.yz / 2.4) * (0.042 * res1);
  }
  if (res2 > 0.001) {
    let n2 = noised(sheetPx / 5.5 + vec2f(29.3, 6.2));
    pulp += (n2.yz / 5.5) * (0.028 * res2);
  }

  let slope = bakedSlope * (0.62 * foldWeight) + pulp;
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
  // World-space front-facing check (immune to NDC Y-flip winding inversion).
  let isFront = dot(in.worldNormal, v) >= 0.0;
  let faceNormal = normalize(select(-in.worldNormal, in.worldNormal, isFront));

  // Double-sided sheet lookup: front-facing reads the panel's outward sheet side,
  // back-facing (underside of banking wing / opposite keel side) reads the other!
  let outwardLayer = select(0, 1, in.panelInfo.x > 0.5);
  let layer = select(1 - outwardLayer, outwardLayer, isFront);
  let foldWeight = clamp(u.params.w, 0.0, 1.0);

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

  let texels = f32(textureDimensions(sheetTex).x) / 204.0;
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

  // Blend Cycles baked crease/V-flap AO smoothly with panel AO (fades out on unfold).
  let cyclesAo = mix(1.0, mix(0.86, 1.0, bakedAo), foldWeight);
  let ao = clamp(in.panelInfo.y * cyclesAo, 0.80, 1.0);

  if (rigIsDebugPass(u.rig)) {
    let dbg = rigDebugColor(u.rig, baseAlbedo, ao * (1.0 - rShadow.y), cardZ);
    return vec4f(dbg * alpha, alpha);
  }

  let l = normalize(lamp - in.worldPos);
  let lLocal = normalize(toLocal(l));
  let falloff = lampFalloff(in.worldPos);
  let prt = evalPlanePrt(in.uv, layer, lLocal);
  // Cycles directional self-shadow + multi-bounce ratio relative to flat clay.
  let prtNorm = clamp(prt.x / PRT_CLAY_ALBEDO, 0.0, 1.25);
  let prtSky = clamp(prt.y / PRT_CLAY_ALBEDO, 0.72, 1.06);
  // Thin single-layer rear wing lets a hint of warm desk light glow through.
  let translucency = (1.0 - clamp(opticalDensity, 0.3, 1.0)) * 0.14;

  // Day Desk Lamp shading: authentic matte uncoated paper — warm, soft,
  // restrained dynamic range that never clips to stark white under the lamp
  // and never turns muddy grey when shaded, with delicate Cycles V-flap AO.
  var lampLit = baseAlbedo;
  if (nocturne < 0.999) {
    let flatLight = normalize(lamp - vec3f(in.worldPos.xy, 0.0));
    let ndl = max(dot(n, l), 0.0);
    // Broad Oren-Nayar-like diffuse wrap typical of fibrous matte paper.
    let wrap = max((dot(n, l) + 0.55) / 1.55, 0.0);
    let analytic = mix(ndl, wrap, 0.48 + translucency);
    let litResponse = mix(analytic, mix(analytic, prtNorm, 0.28), foldWeight);
    let delta = (litResponse - flatLight.z) * rShadow.x;
    // Soft paper tonal range: shaded side stays warm off-white (~0.91),
    // lit side tops out gently (~1.015) so cream stock & blue grid never wash out!
    let tone = clamp(0.975 + delta * (0.19 + 0.13 * falloff), 0.91, 1.015);
    let skyBounce = mix(1.0, 0.955 + 0.055 * prtSky, foldWeight);
    let shaded = tone * ao * skyBounce * (1.0 - rShadow.y);
    let halfway = normalize(l + v);
    let nh = max(dot(n, halfway), 0.0);
    // Uncoated paper has almost zero specular sheen — just a whisper of fibre scatter.
    let sheen = pow(nh, 12.0) * 0.009 * falloff * rShadow.x;
    let warmPaper = mix(
      vec3f(0.975, 0.98, 0.992),
      vec3f(1.006, 1.0, 0.99),
      clamp(litResponse + 0.25, 0.0, 1.0),
    );
    lampLit = clamp(baseAlbedo * shaded * warmPaper + LAMP_COLOR * sheen, vec3f(0.0), vec3f(0.985));
  }

  // Nocturne 2-light dark-studio Linear-HDR + AgX path with Cycles PRT occlusion.
  var lit = lampLit;
  if (nocturne > 0.001) {
    let nocturneGlow = max(u.rig.stripB.w, 0.0);
    let glowGain = 0.76 + 0.24 * clamp(nocturneGlow, 0.0, 2.0);
    let albedoLin = rigSrgbToLinear(baseAlbedo * vec3f(1.015, 1.0, 0.97));

    // Evaluate Cycles PRT along the horizon strip's local direction for real
    // keel-to-wing & V-flap nocturnal self-shadowing!
    let stripDir2D = rigStripDir2D(in.worldPos.xy, u.rig);
    let stripDirLocal = normalize(toLocal(normalize(vec3f(stripDir2D, 0.28))));
    let prtStrip = evalPlanePrt(in.uv, layer, stripDirLocal);
    let prtVis = mix(1.0, clamp(prtStrip.x / (PRT_CLAY_ALBEDO * 0.65), 0.32, 1.18), foldWeight);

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
    let fresnelEdge = pow(1.0 - ndv, 3.0) * 0.14 * glowGain * rShadow.x * prtVis;

    let hdr = albedoLin * ao * (
      studio.ambient * (0.64 * mix(1.0, prtSky, foldWeight * 0.5)) * (1.0 - rShadow.y)
      + studio.directDiffuse * (1.08 * glowGain)
    )
      + studio.specular * 0.44
      + rigStripTint(u.rig) * fresnelEdge * albedoLin;

    let nocturneLit = rigToneMapLinearToSrgb(hdr);
    lit = mix(lampLit, nocturneLit, nocturne);
  }

  let color = mix(baseAlbedo, lit, u.planePos.w);
  return vec4f(color * alpha, alpha);
}
