import { MOSS_CLOUD_SEAL } from "@/lib/moss-flight";

/**
 * WGSL shaders for Moss World's Real-Time WebGPU 3D Volumetric Rolling Cloud Sea
 * (Nubis 3D Perlin-Worley raymarching in 90-deg straight-down close-up view) +
 * Crisp 5x7 ASCII Clouds (default) / Pure Volumetric Clouds (`M` toggle) +
 * Cycles-baked Space Black Apple iPad Pro + Native GPU Liquid Glass HUD:
 *
 * Startup Compute Bake (`CLOUD_NOISE_3D_WGSL`): One-time tileable 64x64x64
 *   3D Perlin-Worley cumulus shape & detail volume texture (`cloudVolTex`).
 * Compute Pass (`WAKE_COMPUTE_WGSL`): 192x128 spring-damper air-wake grid for
 *   swirling/parting upper cloud vapor on pointer glide & tap ripples.
 * Pass 1 (`CLOUD_RAYMARCH_WGSL` -> MRT `cloudColTex` + `cloudFlowTex`):
 *   True 90-deg top-down close-up volumetric raymarching with vertical wind
 *   shear, 3D internal cumulus boiling, 5-step sun self-shadowing, Beer-Lambert
 *   + Nubis powder multi-scattering, Henyey-Greenstein silver lining, and real
 *   3D height-aware iPad Pro shadow cast across rolling cloud billows.
 * Pass 2A (Default — `ASCII_REDUCE_WGSL` + `ASCII_DRAW_WGSL` -> `sceneTex`):
 *   Nearest-neighbor 5x7 crisp pixel ASCII clouds (calm azure sky stipples,
 *   turned directional vapor strokes along rolling cloud edges, and sculpted
 *   typographic cumulus peaks with energy-conserving per-cell color solve).
 * Pass 2B (Toggle via `M` — `CLOUD_PRESENT_WGSL` -> `sceneTex`):
 *   Pure luminous 3D volumetric rolling cumulus cloud sea.
 * Pass 2C (`IPAD_PRO_WGSL` -> `sceneTex`):
 *   Tack-sharp Cycles-baked Space Black Apple iPad Pro with 3D elevation
 *   parallax and 100% color-accurate sRGB Retina XDR screen.
 * Pass 3 (`DOWNSAMPLE_WGSL`, `BLUR_H_WGSL`, `BLUR_V_WGSL`): Quarter-res frosted
 *   backdrop (`frostedTex`).
 * Pass 4 (`COMPOSITE_WGSL`): Swapchain composite + Native GPU Liquid Glass HUD.
 */

export const WAKE_GRID_W = 192;
export const WAKE_GRID_H = 128;
export const CLOUD_VOL_SIZE = 128;
export const CLOUD_DETAIL_SIZE = 32;

const FRAME_STRUCT = /* wgsl */ `
struct Frame {
  viewportCam: vec4f,      // viewport.xy, cam.xy
  scaleTime: vec4f,        // scale, time, dpr, reducedMotion
  worldSun: vec4f,         // world.xy, sunDir.xy
  windDt: vec4f,           // windDir.xy, dt, exposure
  pointerNorm: vec4f,      // ptrNorm.xy, ptrActive, renderMode (0 = ascii, 1 = volumetric)
  pointerWorld: vec4f,     // ptrWorld.xy, ptrVelWorld.xy
  ripple: vec4f,           // rippleX, rippleY, rippleAge, rippleStrength
  ipadTransform: vec4f,    // ipadCenter.xy, ipadCos, ipadSin
  ipadHalf: vec4f,         // screenHalf.xy, glassHalf.xy
  ipadBody: vec4f,         // bodyHalf.xy, screenCorner, glassCorner
  ipadSprite: vec4f,       // spriteHalf.xy, parallaxX, parallaxY
  ipadTilt: vec4f,         // tiltX, tiltY, ipadScale, ipadOpacity
  transition: vec4f,       // skyProgress, cloudRush, ascentZ, unused
  glow: vec4f,             // glowColor.rgb, glowStrength
  slide: vec4f,            // fitCur.xy, fitPrev.xy
  screenFlags: vec4f,      // hasCur, hasPrev, slideMix, slideDir
  screenStyle: vec4f,      // screenBrightness, wakeW, wakeH, ipadTexReady
  asciiGrid: vec4f,        // cols, rows, glyphCount, rampCount
  lens0Rect: vec4f,        // x, y, w, h (CSS px)
  lens0Style: vec4f,       // radius, bevelWidth, refractStrength, active
  lens1Rect: vec4f,        // x, y, w, h (CSS px)
  lens1Style: vec4f,       // radius, bevelWidth, refractStrength, active
  theme: vec4f,            // night, mediaInset, mediaBottom, reserved
};
`;

/** Float offsets into the 16-byte-aligned `Frame` uniform buffer. */
export const FRAME = {
  asciiGrid: 68,
  glow: 52,
  ipadBody: 36,
  ipadHalf: 32,
  ipadSprite: 40,
  ipadTilt: 44,
  ipadTransform: 28,
  lens0Rect: 72,
  lens0Style: 76,
  lens1Rect: 80,
  lens1Style: 84,
  pointerNorm: 16,
  pointerWorld: 20,
  ripple: 24,
  scaleTime: 4,
  screenFlags: 60,
  screenStyle: 64,
  slide: 56,
  transition: 48,
  theme: 88,
  viewportCam: 0,
  windDt: 12,
  worldSun: 8,
} as const;

export const FRAME_FLOATS = 92;

const COMMON_MATH = /* wgsl */ `
const PI = 3.14159265359;
const TAU = 6.28318530718;

fn hash1(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash1(i), hash1(i + vec2f(1.0, 0.0)), u.x),
    mix(hash1(i + vec2f(0.0, 1.0)), hash1(i + vec2f(1.0, 1.0)), u.x),
    u.y
  );
}

fn fbm2(p: vec2f) -> f32 {
  let rot = mat2x2f(vec2f(0.8, 0.6), vec2f(-0.6, 0.8));
  return 0.65 * vnoise(p) + 0.35 * vnoise(rot * p * 2.03 + vec2f(17.3, 9.2));
}

fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn remap(v: f32, lo: f32, hi: f32, newLo: f32, newHi: f32) -> f32 {
  return newLo + clamp((v - lo) / max(hi - lo, 1e-5), 0.0, 1.0) * (newHi - newLo);
}

fn sdRoundBox(p: vec2f, b: vec2f, r: f32) -> f32 {
  let cr = min(r, min(b.x, b.y));
  let q = abs(p) - b + vec2f(cr);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - cr;
}

fn sdRoundBoxNormal(p: vec2f, b: vec2f, r: f32, eps: f32) -> vec2f {
  let e = vec2f(eps, 0.0);
  let gx = sdRoundBox(p + e.xy, b, r) - sdRoundBox(p - e.xy, b, r);
  let gy = sdRoundBox(p + e.yx, b, r) - sdRoundBox(p - e.yx, b, r);
  let g = vec2f(gx, gy);
  let len = length(g);
  return select(vec2f(0.0, -1.0), g / len, len > 1e-5);
}

fn toIpadLocal(world: vec2f) -> vec2f {
  let rel = world - frame.ipadTransform.xy;
  let c = frame.ipadTransform.z;
  let s = frame.ipadTransform.w;
  return vec2f(rel.x * c + rel.y * s, -rel.x * s + rel.y * c);
}

fn worldToNdc(world: vec2f) -> vec2f {
  let cam = frame.viewportCam.zw;
  let halfVp = frame.viewportCam.xy * 0.5;
  let screen = (world - cam) * frame.scaleTime.x;
  return vec2f(screen.x / halfVp.x, -screen.y / halfVp.y);
}

// High-altitude clear-day raking sun (upper-left ~29 deg elevation to carve crisp 3D cumulus relief).
fn sunDir3(t: f32) -> vec3f {
  let baseDir = frame.worldSun.zw;
  let baseAz = atan2(baseDir.y, baseDir.x);
  let az = baseAz + 0.06 * sin(t * 0.09);
  let el = 0.50 + 0.03 * sin(t * 0.07 + 1.2);
  return normalize(vec3f(cos(az) * cos(el), sin(az) * cos(el), sin(el)));
}

// Filmic AgX tonemapping tuned for bright snow-white cumulus crowns & deep alpine azure sky.
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

fn agx(c: vec3f) -> vec3f {
  let inset = mat3x3f(
    vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051),
    vec3f(0.0784335999999992, 0.878468636469772, 0.0784336),
    vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104)
  );
  var v = inset * max(c, vec3f(0.0));
  v = clamp(log2(max(v, vec3f(1e-10))), vec3f(-12.47393), vec3f(4.026069));
  v = (v + 12.47393) / 16.500999;
  v = agxContrast(v);
  v = pow(max(v, vec3f(0.0)), vec3f(1.06));
  let l = luminance(v);
  v = l + 1.12 * (v - l);
  let outset = mat3x3f(
    vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
    vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
    vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116)
  );
  return clamp(outset * v, vec3f(0.0), vec3f(1.0));
}

// Below the deck, gaps reveal the live desk. Above it, those gaps show sky.
fn skyBehindCloud(alt: f32) -> f32 {
  return smoothstep(0.32, ${MOSS_CLOUD_SEAL}, alt);
}
`;

const NOISE_3D_HELPERS = /* wgsl */ `
fn hash33(pIn: vec3f) -> vec3f {
  var p = fract(pIn * vec3f(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

fn tileMod(v: vec3f, period: f32) -> vec3f {
  return v - floor(v / period) * period;
}

// Seamless periodic 3D gradient Perlin noise.
fn perlin3D(uvw: vec3f, freq: f32) -> f32 {
  let p = uvw * freq;
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

  var acc = 0.0;
  for (var dz = 0; dz <= 1; dz++) {
    for (var dy = 0; dy <= 1; dy++) {
      for (var dx = 0; dx <= 1; dx++) {
        let o = vec3f(f32(dx), f32(dy), f32(dz));
        let cell = tileMod(i + o, freq);
        let grad = normalize(hash33(cell + vec3f(freq * 3.17)) * 2.0 - 1.0);
        let d = dot(grad, f - o);
        let wx = select(1.0 - u.x, u.x, dx == 1);
        let wy = select(1.0 - u.y, u.y, dy == 1);
        let wz = select(1.0 - u.z, u.z, dz == 1);
        acc += d * wx * wy * wz;
      }
    }
  }
  return acc * 0.5 + 0.5;
}

fn perlinFbm3D(uvw: vec3f, baseFreq: f32) -> f32 {
  var sum = 0.0;
  var amp = 0.55;
  var freq = baseFreq;
  var norm = 0.0;
  for (var i = 0; i < 4; i++) {
    sum += amp * perlin3D(uvw, freq);
    norm += amp;
    freq *= 2.0;
    amp *= 0.5;
  }
  return sum / norm;
}

// Seamless periodic 3D Inverted-Worley noise (puffy cauliflower cumulus domes).
fn worley3D(uvw: vec3f, freq: f32) -> f32 {
  let p = uvw * freq;
  let i = floor(p);
  let f = p - i;
  var minDist = 10.0;
  for (var dz = -1; dz <= 1; dz++) {
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        let o = vec3f(f32(dx), f32(dy), f32(dz));
        let cell = tileMod(i + o, freq);
        let pt = o + hash33(cell + vec3f(freq * 7.13));
        let dist = length(pt - f);
        minDist = min(minDist, dist);
      }
    }
  }
  return clamp(1.0 - minDist, 0.0, 1.0);
}
`;

/**
 * One-time startup GPU compute bake: seamless tileable 128x128x128 3D Perlin-Worley
 * base cumulus volume texture (Nubis layout, strictly band-limited well below Nyquist).
 *   R: Perlin-Worley base cumulus shape
 *   G: Worley cellular billows (freq 4)
 *   B: Worley cellular billows (freq 8)
 *   A: Worley cellular billows (freq 16)
 */
export const CLOUD_NOISE_3D_WGSL = /* wgsl */ `
@group(0) @binding(0) var outVol: texture_storage_3d<rgba8unorm, write>;

const VOL_SIZE: u32 = ${CLOUD_VOL_SIZE}u;
${NOISE_3D_HELPERS}

@compute @workgroup_size(4, 4, 4)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= VOL_SIZE || gid.y >= VOL_SIZE || gid.z >= VOL_SIZE) {
    return;
  }
  let uvw = (vec3f(gid) + vec3f(0.5)) / f32(VOL_SIZE);

  let pBase = perlinFbm3D(uvw, 4.0);
  let w0 = worley3D(uvw, 4.0);
  let w1 = worley3D(uvw, 8.0);
  let w2 = worley3D(uvw, 16.0);
  let wFbm = w0 * 0.625 + w1 * 0.25 + w2 * 0.125;

  let pw = clamp((pBase - (1.0 - wFbm) * 0.42) / (1.0 - (1.0 - wFbm) * 0.42 + 1e-4), 0.0, 1.0);
  let baseShape = clamp(mix(pw, wFbm, 0.30), 0.0, 1.0);

  textureStore(outVol, vec3i(gid), vec4f(baseShape, w0, w1, w2));
}
`;

/**
 * One-time startup GPU compute bake: seamless tileable 32x32x32 3D detail & curl
 * volume texture (zero Nyquist aliasing for cauliflower erosion + divergence-free swirl).
 *   R: 3-octave Worley cauliflower erosion FBM (freq 2/4/8)
 *   G: Fine upper-turret wispy erosion FBM (freq 4/8)
 *   B: Divergence-free horizontal curl X encoded in [0, 1]
 *   A: Divergence-free horizontal curl Y encoded in [0, 1]
 */
export const CLOUD_DETAIL_3D_WGSL = /* wgsl */ `
@group(0) @binding(0) var outVol: texture_storage_3d<rgba8unorm, write>;

const DETAIL_SIZE: u32 = ${CLOUD_DETAIL_SIZE}u;
${NOISE_3D_HELPERS}

fn curlPotential(uvw: vec3f) -> f32 {
  return perlin3D(uvw, 2.0) * 0.65 + perlin3D(uvw, 4.0) * 0.35;
}

@compute @workgroup_size(4, 4, 4)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= DETAIL_SIZE || gid.y >= DETAIL_SIZE || gid.z >= DETAIL_SIZE) {
    return;
  }
  let uvw = (vec3f(gid) + vec3f(0.5)) / f32(DETAIL_SIZE);

  let d0 = worley3D(uvw, 2.0);
  let d1 = worley3D(uvw, 4.0);
  let d2 = worley3D(uvw, 8.0);
  let detailFbm = d0 * 0.625 + d1 * 0.25 + d2 * 0.125;
  let fineFbm = d1 * 0.65 + d2 * 0.35;

  let eps = 1.0 / f32(DETAIL_SIZE);
  let dPsiDy = (curlPotential(fract(uvw + vec3f(0.0, eps, 0.0))) - curlPotential(fract(uvw - vec3f(0.0, eps, 0.0)))) / (2.0 * eps);
  let dPsiDx = (curlPotential(fract(uvw + vec3f(eps, 0.0, 0.0))) - curlPotential(fract(uvw - vec3f(eps, 0.0, 0.0)))) / (2.0 * eps);
  let curlX = clamp(dPsiDy * 0.25, -1.0, 1.0) * 0.5 + 0.5;
  let curlY = clamp(-dPsiDx * 0.25, -1.0, 1.0) * 0.5 + 0.5;

  textureStore(outVol, vec3i(gid), vec4f(detailFbm, fineFbm, curlX, curlY));
}
`;

/**
 * Compute shader: 192 x 128 soft atmospheric vapor wake field.
 * Stores vec4f(dispX, dispY, velX, velY) — moving pointer swirls & gently parts upper cloud tops!
 */
export const WAKE_COMPUTE_WGSL = /* wgsl */ `
${FRAME_STRUCT}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> wakeIn: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> wakeOut: array<vec4f>;

const GRID_W: u32 = ${WAKE_GRID_W}u;
const GRID_H: u32 = ${WAKE_GRID_H}u;

fn readCell(x: i32, y: i32) -> vec4f {
  let cx = u32(clamp(x, 0, i32(GRID_W) - 1));
  let cy = u32(clamp(y, 0, i32(GRID_H) - 1));
  return wakeIn[cy * GRID_W + cx];
}

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= GRID_W || gid.y >= GRID_H) {
    return;
  }

  let idx = gid.y * GRID_W + gid.x;
  if (frame.scaleTime.w > 0.5) {
    wakeOut[idx] = vec4f(0.0);
    return;
  }

  let ix = i32(gid.x);
  let iy = i32(gid.y);
  let cell = wakeIn[idx];
  var disp = cell.xy;
  var vel = cell.zw;

  let avgDisp = 0.25 * (
    readCell(ix - 1, iy).xy +
    readCell(ix + 1, iy).xy +
    readCell(ix, iy - 1).xy +
    readCell(ix, iy + 1).xy
  );
  let laplacian = avgDisp - disp;

  let dt = clamp(frame.windDt.z, 0.002, 0.033);
  let worldPos = ((vec2f(f32(gid.x), f32(gid.y)) + vec2f(0.5)) / vec2f(f32(GRID_W), f32(GRID_H))) * frame.worldSun.xy;

  // Soft fluid-like air recovery so parted cloud vapor swirls and gently reforms.
  let stiffness = 4.2;
  let damping = 2.6;
  let coupling = 48.0;
  var acc = -stiffness * disp - damping * vel + coupling * laplacian;

  if (frame.pointerNorm.z > 0.5) {
    let toCell = worldPos - frame.pointerWorld.xy;
    let dist = length(toCell);
    let radius = 135.0;
    if (dist < radius * 2.5) {
      let falloff = exp(-(dist * dist) / (radius * radius * 0.72));
      let ptrVel = frame.pointerWorld.zw;
      let speed = length(ptrVel);
      let radialDir = select(vec2f(0.0), toCell / dist, dist > 1.5);
      // Gentle tangential swirl + directional drag like dragging a hand through clouds!
      let swirlDir = vec2f(-radialDir.y, radialDir.x);
      let radialPart = radialDir * (120.0 + min(speed * 0.55, 360.0));
      acc += (ptrVel * 1.15 + radialPart * 0.45 + swirlDir * min(speed * 0.35, 200.0)) * falloff * 2.6;
    }
  }

  // Soft expanding updraft ring when user taps the sky/clouds.
  let rippleStrength = frame.ripple.w;
  if (rippleStrength > 0.001) {
    let age = frame.ripple.z;
    let ringRadius = 28.0 + age * 280.0;
    let toCell = worldPos - frame.ripple.xy;
    let dist = length(toCell);
    let band = 82.0 + age * 54.0;
    let delta = dist - ringRadius;
    let env = exp(-(delta * delta) / (band * band)) * exp(-age * 1.2) * rippleStrength;
    let dir = select(vec2f(1.0, 0.0), toCell / dist, dist > 1.0);
    acc += dir * env * 1200.0;
  }

  vel += acc * dt;
  disp += vel * dt;

  let mag = length(disp);
  if (mag > 95.0) {
    disp = disp * (95.0 / mag);
    vel *= 0.78;
  }
  if (mag < 0.004 && length(vel) < 0.004) {
    disp = vec2f(0.0);
    vel = vec2f(0.0);
  }

  wakeOut[idx] = vec4f(disp, vel);
}
`;

/**
 * Pass 1 (MRT at half-res ~640x400): True 90-deg straight-down close-up
 * 3D Volumetric Rolling Cumulus Cloud Sea!
 *   location(0) cloudColTex: AgX-graded alpine sky + luminous sunlit rolling cumulus clouds
 *   location(1) cloudFlowTex: (cos2theta, sin2theta, edgeWeight, cloudAlpha) for ASCII pass
 */
export const CLOUD_RAYMARCH_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${COMMON_MATH}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var cloudVol: texture_3d<f32>;
@group(0) @binding(2) var<storage, read> wakeField: array<vec4f>;
@group(0) @binding(3) var repeatSamp: sampler;
@group(0) @binding(4) var cloudDetail: texture_3d<f32>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

struct CloudMrtOut {
  @location(0) color: vec4f,
  @location(1) flow: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

fn sampleWake(world: vec2f) -> vec2f {
  let uv = clamp(world / max(frame.worldSun.xy, vec2f(1.0)), vec2f(0.0), vec2f(0.9999));
  let gw = frame.screenStyle.y;
  let gh = frame.screenStyle.z;
  let fc = uv * vec2f(gw, gh) - vec2f(0.5);
  let i0 = vec2i(floor(fc));
  let f = fract(fc);
  let maxX = i32(gw) - 1;
  let maxY = i32(gh) - 1;
  let x0 = u32(clamp(i0.x, 0, maxX));
  let x1 = u32(clamp(i0.x + 1, 0, maxX));
  let y0 = u32(clamp(i0.y, 0, maxY));
  let y1 = u32(clamp(i0.y + 1, 0, maxY));
  let stride = u32(gw);
  let w00 = wakeField[y0 * stride + x0].xy;
  let w10 = wakeField[y0 * stride + x1].xy;
  let w01 = wakeField[y1 * stride + x0].xy;
  let w11 = wakeField[y1 * stride + x1].xy;
  return mix(mix(w00, w10, f.x), mix(w01, w11, f.x), f.y);
}

// Colossal close-up cloud deck far beneath the floating iPad (z in [0, 420], iPad high above at z = 560!).
const CLOUD_Z_MIN = 0.0;
const CLOUD_Z_MAX = 420.0;
const IPAD_ALT_Z = 560.0;

// Evaluates 3D rolling cumulus density at world position p (z = altitude in [0, 420]).
// All scales advect coherently with the air mass (no stationary clearing holes or mismatched
// stencil speeds), while divergence-free 3D curl noise sculpts turbulent cauliflower crowns.
fn sampleCloudDensity(p: vec3f, t: f32, wake: vec2f, detailLevel: bool, edgeRush: f32, ascentZ: f32) -> f32 {
  let h = clamp((p.z - CLOUD_Z_MIN) / (CLOUD_Z_MAX - CLOUD_Z_MIN), 0.0, 1.0);
  if (h <= 0.001 || h >= 0.999) {
    return 0.0;
  }

  let wind = frame.windDt.xy;
  let drift = wind * (t * 24.0);
  let shearShift = wind * (h * 72.0);
  let wakePush = wake * smoothstep(0.18, 0.94, h) * 1.45;

  // Macro weather coverage advects at the exact same wind speed as cloud bodies so clouds
  // never spawn out of empty sky or dissolve against an invisible boundary.
  let covCoord = vec3f((p.xy - drift) / 3600.0, (p.z + ascentZ) * 0.00025 - t * 0.0012);
  let covSample = textureSampleLevel(cloudVol, repeatSamp, covCoord, 0.0);
  let covNorm = smoothstep(0.14, 0.62, covSample.r);
  let coverage = clamp(0.28 + 0.60 * covNorm + edgeRush - length(wake) * 0.0014 * h, 0.10, 0.96);

  // Vary cloud top altitude organically across the sky (low wispy shelves beside tall domes).
  let cloudTop = mix(0.62, 1.0, smoothstep(0.22, 0.78, covSample.g));
  let heightProfile = smoothstep(0.0, 0.13, h) * (1.0 - smoothstep(cloudTop * 0.52, cloudTop, h));
  if (heightProfile <= 0.001) {
    return 0.0;
  }

  let xy = p.xy - drift - shearShift - wakePush;
  let boilZ = (p.z + ascentZ) * 0.00145 - t * 0.0038;
  let baseCoord = vec3f(xy / 2100.0, boilZ);
  let shape = textureSampleLevel(cloudVol, repeatSamp, baseCoord, 0.0);

  // Sculpted Nubis Perlin-Worley cumulus carving.
  let baseFbm = shape.g * 0.625 + shape.b * 0.25 + shape.a * 0.125;
  var d = remap(shape.r, -(1.0 - baseFbm) * 0.45, 1.0, 0.0, 1.0);
  d = remap(d * heightProfile, 1.0 - coverage, 1.0, 0.0, 1.0);

  if (detailLevel && d > 0.003) {
    // Divergence-free 3D curl warp rides strictly with the cloud mass (no sliding-stencil drift).
    let curlSample = textureSampleLevel(cloudDetail, repeatSamp, vec3f(xy / 1280.0, boilZ * 0.9 + 0.17), 0.0);
    let curlVec = (curlSample.ba * 2.0 - 1.0) * mix(36.0, 96.0, h);
    let warpedXy = xy + curlVec;
    // Two-scale cauliflower erosion: medium billow turrets (~480 px) + crisp micro-puffs (~165 px).
    let detMed = textureSampleLevel(cloudDetail, repeatSamp, vec3f(warpedXy / 480.0, boilZ * 1.55 + 0.37), 0.0);
    let detFine = textureSampleLevel(cloudDetail, repeatSamp, vec3f(warpedXy / 165.0, boilZ * 2.6 + 0.71), 0.0);
    let detailFbm = mix(detMed.r, detMed.g, smoothstep(0.25, 0.85, h) * 0.45) * 0.64 + detFine.g * 0.36;
    // Feather cloud undersides into wisps while carving crisp cauliflower turrets on upper crowns.
    let heightErode = mix(1.0 - detailFbm, detailFbm, (1.0 - smoothstep(0.0, 0.24, h)) * 0.22);
    let erodeWeight = mix(0.30, 0.56, h);
    d = remap(d, heightErode * erodeWeight, 1.0, 0.0, 1.0);
  }

  return max(d, 0.0);
}

// Height-aware aerial shadow cast by the floating iPad onto the rolling cumulus clouds below!
fn ipadCloudShadow(p: vec3f, sun3: vec3f) -> f32 {
  let dz = IPAD_ALT_Z - p.z;
  if (dz <= 0.0) {
    return 1.0;
  }
  let tHit = dz / max(sun3.z, 0.25);
  let hitWorld = p.xy + sun3.xy * (tHit * 0.36);
  let local = toIpadLocal(hitWorld);
  // Taller cloud crowns closer to the iPad catch a crisper shadow; deeper troughs catch a softer penumbra.
  let soft = 28.0 + dz * 0.14;
  let dBody = sdRoundBox(local, frame.ipadBody.xy * 0.84, frame.ipadBody.w * 0.84);
  return smoothstep(-soft * 0.35, soft, dBody);
}

// Dual-lobe Henyey-Greenstein phase function for crisp backlit silver-lining & forward scatter.
fn hgPhase(cosTheta: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.05), 1.5));
}

// Interleaved Gradient Noise (Jimenez 2014): blue-noise-like spatial distribution without per-frame white-noise flicker.
fn ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

// 3-octave Frostbite/Wrenninge multi-scattering approximation tuned for crisp sunlit cumulus relief.
fn multiScatterSun(tau: f32, cosTheta: f32) -> f32 {
  var acc = 0.0;
  var a = 1.0;
  var b = 1.0;
  var c = 1.0;
  for (var oct = 0; oct < 3; oct++) {
    let phaseOct = mix(hgPhase(cosTheta, 0.62 * c), hgPhase(cosTheta, -0.25 * c), 0.30);
    acc += a * phaseOct * exp(-tau * b);
    a *= 0.44;
    b *= 0.44;
    c *= 0.50;
  }
  return acc * 5.2;
}

fn marchClouds(in: VOut, ascii: bool) -> CloudMrtOut {
  let frag = in.pos.xy;
  let cam = frame.viewportCam.zw;
  let alt = clamp(frame.transition.x, 0.0, 1.0);
  if (alt <= 0.0) {
    return CloudMrtOut(vec4f(0.0), vec4f(0.0));
  }
  let pierceMist = clamp(frame.transition.y, 0.0, 1.0);
  let ascentZ = frame.transition.z;

  // True exponential high-altitude vertical perspective (constant perceived zoom velocity!):
  //   alt = 1.00 (high cruising sky): worldSpan = 1.00 (1.0x vast cloud sea)
  //   alt = 0.70 (approaching cloud tops): worldSpan ~ 0.36 (2.8x closer before touching clouds!)
  //   alt = 0.54 (piercing cloud deck): worldSpan ~ 0.21 (4.8x towering billows)
  //   alt = 0.34 (emerging below cloud base): worldSpan ~ 0.11 (9.4x cloud undersides flying overhead)
  let worldSpan = exp(-3.4 * (1.0 - alt));
  let worldBase = cam + (frag - frame.viewportCam.xy * 0.5) / max(frame.scaleTime.x, 1e-4);
  let world = cam + (worldBase - cam) * worldSpan;
  let t = frame.scaleTime.y;
  let sun3 = sunDir3(t);
  let night = frame.theme.x;

  // Close-up aerial lens perspective + strong dynamic wide-angle FOV rush during high-speed climb/dive!
  let flightSpeed = sin(clamp(alt, 0.0, 1.0) * PI);
  let fovStrength = 0.00046 + flightSpeed * 0.00050 + pierceMist * 0.00060;
  let viewOff = (world - cam) * fovStrength;
  let rayDir = normalize(vec3f(viewOff.x, viewOff.y, -1.0));
  // Anchor ray so it passes through world at upper cloud altitude (z = 270).
  let rayOrigin = vec3f(world.x - rayDir.x * (CLOUD_Z_MAX - 270.0), world.y - rayDir.y * (CLOUD_Z_MAX - 270.0), CLOUD_Z_MAX);

  // --- Vibrant Clear-Day High-Altitude Cobalt & Cerulean Sky ---
  let skyUv = (world - frame.windDt.xy * t * 6.0) / 3400.0;
  let skySweep = fbm2(skyUv * 2.2 + vec2f(1.4, 3.8));
  let radial = clamp(length((world - cam) / 1200.0), 0.0, 1.0);
  let deepAzure = mix(vec3f(0.032, 0.175, 0.62), vec3f(0.0008, 0.0016, 0.007), night);
  let brightCerulean = mix(vec3f(0.095, 0.38, 0.92), vec3f(0.003, 0.007, 0.024), night);
  let paleHaze = mix(vec3f(0.24, 0.56, 1.05), vec3f(0.014, 0.026, 0.065), night);
  var skyCol = mix(brightCerulean, deepAzure, clamp(radial * 0.55 + (1.0 - skySweep) * 0.42, 0.0, 1.0));
  let distantVeil = textureSampleLevel(cloudVol, repeatSamp, vec3f((world - frame.windDt.xy * t * 9.0) / 2600.0, 0.18), 0.0).g;
  skyCol = mix(skyCol, paleHaze, smoothstep(0.56, 0.90, distantVeil) * 0.18);

  let flightEnv = smoothstep(0.08, 0.20, alt) * (1.0 - smoothstep(0.78, 0.95, alt));
  let strataPhase = clamp((alt - 0.16) / 0.66, 0.0, 1.0);
  let strataWave = sin(strataPhase * PI * 3.0);
  let strataSurge = strataWave * strataWave * flightEnv;
  let edgeRush = strataSurge * 0.36 + pierceMist * 0.34;

  let jitter = ign(frag);
  let slabDist = (CLOUD_Z_MAX - CLOUD_Z_MIN) / max(-rayDir.z, 0.5);
  let coarseStep = slabDist / 22.0;
  let fineStep = coarseStep * 0.38;

  let wake = sampleWake(world);
  let cosTheta = dot(-rayDir, sun3);

  // Sunlit snow-white crowns paired with crisp cerulean-cobalt 3D cloud shadows (high volumetric relief!).
  let sunLightCol = mix(vec3f(2.68, 2.60, 2.48), vec3f(0.085, 0.125, 0.24), night);
  let skyAmbientTop = mix(vec3f(0.24, 0.48, 0.92), vec3f(0.012, 0.024, 0.065), night);
  let skyAmbientBot = mix(vec3f(0.045, 0.15, 0.44), vec3f(0.002, 0.004, 0.016), night);
  let ipadShadowActive = frame.ipadTilt.w;

  var transmittance = 1.0;
  var scattered = vec3f(0.0);
  var weightedZ = 0.0;
  var weightSum = 0.0;

  // Coarse-to-fine empty-space skipping: fast steps in clear sky, crisp dense steps inside clouds.
  let sDists = array<f32, 6>(12.0, 28.0, 58.0, 104.0, 172.0, 272.0);
  let sWeights = array<f32, 6>(0.44, 0.54, 0.72, 0.92, 1.12, 1.32);

  // Looking down from the cloud base sees only its lowest slice. As the
  // camera climbs, both the column below it and the drop concentration grow.
  let column = smoothstep(0.0, ${MOSS_CLOUD_SEAL}, alt);
  var water = 1.0;
  var wispDepth = 0.0;
  if (alt < ${MOSS_CLOUD_SEAL}) {
    // Break the underside into streaks with clear air between them. The
    // camera passes the wisps before it can see the broad cumulus above.
    let baseXY = (worldBase - cam) * (0.25 + 0.35 * alt) + cam - frame.windDt.xy * t * 9.0;
    let wisp = textureSampleLevel(cloudDetail, repeatSamp, vec3f(baseXY / vec2f(850.0, 360.0), 0.23 + alt * 0.6), 0.0).r;
    let filaments = smoothstep(0.32, 0.65, wisp);
    let underside = mix(0.025, 1.0, filaments);
    let core = smoothstep(0.40, ${MOSS_CLOUD_SEAL}, alt);
    water = (mix(0.002, 0.052, column * column) + 0.948 * core * core) * mix(underside, 1.0, core);
    wispDepth = filaments * smoothstep(0.0, 0.28, alt) * (1.0 - column) * 0.70;
  }
  let rayStart = (1.0 - column) * slabDist;
  var dist = rayStart + jitter * coarseStep;
  var inCloud = false;
  var zeroRun = 0;

  for (var i = 0; i < 48; i++) {
    if (dist >= slabDist || transmittance < 0.012) {
      break;
    }
    let p = rayOrigin + rayDir * dist;

    if (!inCloud) {
      let coarseD = sampleCloudDensity(p, t, wake, false, edgeRush, ascentZ);
      if (coarseD > 0.002) {
        inCloud = true;
        zeroRun = 0;
        dist = max(rayStart, dist - coarseStep * 0.7);
        continue;
      }
      dist += coarseStep;
      continue;
    }

    let density = sampleCloudDensity(p, t, wake, true, edgeRush, ascentZ);
    if (density > 0.0025) {
      zeroRun = 0;
      let h = clamp((p.z - CLOUD_Z_MIN) / (CLOUD_Z_MAX - CLOUD_Z_MIN), 0.0, 1.0);

      // 6-step directional sun self-shadow march; nearest step samples fine cauliflower detail for crisp micro-shadows.
      var shadowOptical = 0.0;
      for (var j = 0; j < 6; j++) {
        let sp = p + sun3 * sDists[j];
        if (sp.z > CLOUD_Z_MAX) {
          break;
        }
        shadowOptical += sampleCloudDensity(sp, t, wake, j == 0, edgeRush, ascentZ) * sWeights[j];
      }

      shadowOptical *= water;
      let msSun = multiScatterSun(shadowOptical * 2.65, cosTheta);
      // Upward sky hemisphere occlusion: high exposed crowns catch bright sky, deep troughs turn cool cobalt.
      let skyOccl = sampleCloudDensity(p + vec3f(0.0, 0.0, 46.0), t, wake, false, edgeRush, ascentZ);
      let skyVis = exp(-skyOccl * water * 2.6) * (0.34 + 0.66 * exp(-shadowOptical * 0.75));

      let ipadShad = mix(1.0, ipadCloudShadow(p, sun3), ipadShadowActive);
      let direct = sunLightCol * msSun * mix(0.52, 1.0, ipadShad);
      let ambient = mix(skyAmbientBot, skyAmbientTop, pow(h, 0.80)) * skyVis * mix(0.74, 1.0, ipadShad);
      let stepLight = mix(direct + ambient, paleHaze * 0.55, (1.0 - h) * 0.12);

      // Denser liquid-water extinction gives crisp, sculptural cumulus edges instead of soft smoke.
      let sigmaT = density * 0.23 * water;
      let stepTrans = exp(-sigmaT * fineStep);
      let integ = (1.0 - stepTrans) / max(sigmaT, 1e-4);
      let prevTrans = transmittance;
      scattered += prevTrans * stepLight * sigmaT * integ;
      transmittance *= stepTrans;

      let contrib = prevTrans - transmittance;
      if (ascii) {
        weightedZ += p.z * contrib;
        weightSum += contrib;
      }
    } else {
      zeroRun += 1;
      if (zeroRun >= 3) {
        inCloud = false;
      }
    }
    dist += fineStep;
  }

  let wispLight = mix(vec3f(1.25, 1.32, 1.42), vec3f(0.045, 0.075, 0.15), night);
  if (wispDepth > 0.0) {
    let wispTrans = exp(-wispDepth);
    scattered += transmittance * (1.0 - wispTrans) * wispLight;
    transmittance *= wispTrans;
  }
  let skyIpadShad = mix(1.0, ipadCloudShadow(vec3f(world, 80.0), sun3), ipadShadowActive);
  let cloudAlpha = 1.0 - transmittance;
  // Below the cloud deck (over the live shrinking/expanding whole desk), composite pure sunlit
  // cloud radiance with soft white wispy fringes (zero dark outline or blue sky halo).
  let skyBlend = skyBehindCloud(alt);
  let pureCloudLin = mix(
    wispLight,
    scattered / max(cloudAlpha, 0.12),
    smoothstep(0.02, 0.35, cloudAlpha)
  );
  let skyCompositedLin = scattered + transmittance * skyCol * mix(0.84, 1.0, skyIpadShad);
  var finalLin = mix(pureCloudLin, skyCompositedLin, skyBlend);
  // Preserve full 3D cumulus tonal depth while keeping sunlit peaks dazzling snow-white!
  let graded = clamp(agx(finalLin * frame.windDt.w) * 1.03, vec3f(0.0), vec3f(1.0));

  // Restrained sunlit pierce highlight (never washes sculpted clouds into a flat white frame!).
  let mistCol = mix(
    mix(vec3f(0.88, 0.95, 1.0), vec3f(1.0, 1.0, 1.0), 0.55 + 0.45 * cloudAlpha),
    vec3f(0.17, 0.23, 0.36),
    night
  );
  var finalRgb = mix(graded, mistCol, pierceMist * (0.12 + 0.14 * cloudAlpha));
  var combinedCloudAlpha = cloudAlpha;

  // High-speed foreground parallax cloud layer active ONLY during flight (zero cost at rest!):
  // whips past the lens at faster parallax than the deeper volumetric deck so you feel real
  // multi-layer 3D depth as you streak through stacked cloud strata!
  if (flightEnv > 0.002) {
    let fgSpan = exp(-4.8 * (1.0 - alt));
    let fgWorld = cam + (worldBase - cam) * fgSpan;
    let fgZ = alt * 3.4 + 0.29;
    let fgBase = textureSampleLevel(cloudVol, repeatSamp, vec3f((fgWorld - frame.windDt.xy * t * 30.0) / 1450.0, fgZ), 0.0);
    let fgDet = textureSampleLevel(cloudDetail, repeatSamp, vec3f(fgWorld / 420.0, fgZ * 1.9 + 0.51), 0.0);
    let fgRaw = fgBase.r * 0.72 + fgDet.r * 0.28;
    let radLen = length((in.uv - vec2f(0.5)) * vec2f(1.6, 1.2));
    // Stronger foreground cloud billows whipping past the periphery, plus wispy puffs crossing center.
    let fgBias = 0.06 * smoothstep(0.35, 1.15, radLen) + 0.08 * strataSurge;
    let fgAlpha = smoothstep(0.46 - fgBias, 0.78 - fgBias * 0.5, fgRaw) * flightEnv * water * 0.78;
    // Directional sunlit crown vs soft cool-cerulean underside on the foreground rushing wisps.
    let fgLight = smoothstep(0.35, 0.85, fgDet.g * 0.65 + (0.5 - (in.uv.x + in.uv.y - 1.0) * 0.35) * 0.35);
    let fgCol = mix(
      mix(vec3f(0.76, 0.86, 0.98), vec3f(0.99, 0.995, 1.0), fgLight),
      mix(vec3f(0.09, 0.14, 0.25), vec3f(0.28, 0.36, 0.51), fgLight),
      night
    );
    finalRgb = mix(finalRgb, fgCol, fgAlpha);
    combinedCloudAlpha = max(combinedCloudAlpha, fgAlpha);
  }

  let outAlpha = mix(combinedCloudAlpha, 1.0, skyBlend);

  var out: CloudMrtOut;
  out.color = vec4f(finalRgb, outAlpha);
  if (ascii) {
    // Compute the local contour tangent for the glyphs only.
    let peakZ = select(240.0, weightedZ / max(weightSum, 1e-4), weightSum > 1e-4);
    let gEps = 28.0;
    let dX = sampleCloudDensity(vec3f(world.x + gEps, world.y, peakZ), t, wake, false, edgeRush, ascentZ) -
             sampleCloudDensity(vec3f(world.x - gEps, world.y, peakZ), t, wake, false, edgeRush, ascentZ);
    let dY = sampleCloudDensity(vec3f(world.x, world.y + gEps, peakZ), t, wake, false, edgeRush, ascentZ) -
             sampleCloudDensity(vec3f(world.x, world.y - gEps, peakZ), t, wake, false, edgeRush, ascentZ);
    let gradLen = length(vec2f(dX, dY));
    let tang = select(frame.windDt.xy, vec2f(-dY, dX) / gradLen, gradLen > 1e-4);
    let flowDir = normalize(mix(tang, frame.windDt.xy, 0.22));
    let doubled = vec2f(flowDir.x * flowDir.x - flowDir.y * flowDir.y, 2.0 * flowDir.x * flowDir.y);
    let edgeWeight = clamp(gradLen * 4.8, 0.0, 1.0) * smoothstep(0.06, 0.45, cloudAlpha) * (1.0 - smoothstep(0.72, 0.98, cloudAlpha));
    out.flow = vec4f(doubled, edgeWeight, combinedCloudAlpha);
  }
  return out;
}

@fragment
fn fs_main(in: VOut) -> CloudMrtOut {
  return marchClouds(in, true);
}

@fragment
fn fs_volume(in: VOut) -> @location(0) vec4f {
  return marchClouds(in, false).color;
}
`;

/**
 * Pass 2A-1: 5x7 CSS-cell reduction pass over the live 3D volumetric cloud sea.
 */
export const ASCII_REDUCE_WGSL = /* wgsl */ `
${FRAME_STRUCT}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var cloudColTex: texture_2d<f32>;
@group(0) @binding(2) var cloudFlowTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VOut;
  o.pos = vec4f(xy, 0.0, 1.0);
  return o;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let cell = floor(in.pos.xy);
  let dpr = max(frame.scaleTime.z, 1.0);
  let viewportCss = max(frame.viewportCam.xy / dpr, vec2f(1.0));
  let cellPx = vec2f(5.0, 7.0);

  // Sample 3x4 sub-taps across each 5x7 CSS cell (cleanly captures volumetric gradients & cloud contours).
  var sumCol = vec3f(0.0);
  var maxCol = vec3f(0.0);
  var dirAcc = vec2f(0.0);
  var edgeAcc = 0.0;
  var alphaAcc = 0.0;

  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 3; x++) {
      let sub = vec2f((f32(x) + 0.5) * (5.0 / 3.0), (f32(y) + 0.5) * (7.0 / 4.0));
      let uv = clamp((cell * cellPx + sub) / viewportCss, vec2f(0.0005), vec2f(0.9995));
      let c = textureSampleLevel(cloudColTex, linSamp, uv, 0.0);
      let fl = textureSampleLevel(cloudFlowTex, linSamp, uv, 0.0);
      sumCol += c.rgb;
      maxCol = max(maxCol, c.rgb);
      dirAcc += fl.xy * fl.z;
      edgeAcc += fl.z;
      alphaAcc += fl.w;
    }
  }

  // Pure cell mean preserves sunlit cloud-top micro-relief instead of clipping peaks into flat plateaus.
  let meanCol = sumCol / 12.0;
  let avgEdge = edgeAcc / 12.0;
  let avgAlpha = alphaAcc / 12.0;
  let coh = select(0.0, length(dirAcc) / max(edgeAcc, 1e-4), edgeAcc > 1e-3);
  var theta = select(0.0, 0.5 * atan2(dirAcc.y, dirAcc.x), edgeAcc > 1e-3);
  if (theta < 0.0) {
    theta += 3.14159265359;
  }
  let binRaw = floor(theta / (3.14159265359 / 8.0) + 0.5);
  let bin = binRaw - floor(binRaw / 8.0) * 8.0;
  // Pack cloud presence & contour coherence cleanly:
  //   if edgeConf > 0.36 -> curling directional stroke; else density ramp weighted by cloudAlpha!
  let edgeConf = clamp(coh * smoothstep(0.10, 0.44, avgEdge), 0.0, 1.0);
  // Keep the contour direction and the actual cloud coverage in one f16.
  let packed = select(-avgAlpha - 0.01, bin + 0.5 * avgAlpha, edgeConf > 0.35);

  return vec4f(meanCol, packed);
}
`;

/**
 * Pass 2A-2: Razor-sharp Nearest-Neighbor 5x7 Ordered-Dithered ASCII Rolling Clouds!
 * - Pure open alpine-azure sky: calm minimalist stipples (. :) with zero harsh banding
 * - Rolling cumulus edges: turned directional vapor strokes curling around each billow
 * - Monumental sunlit cloud domes: smooth Bayer-dithered typographic density (.:-+=o*#@)
 * Energy-conserving per-cell ink/glow keeps the 3D volumetric cloud lighting intact!
 */
export const ASCII_DRAW_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${COMMON_MATH}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var cellTex: texture_2d<f32>;
@group(0) @binding(2) var atlasTex: texture_2d<f32>;
@group(0) @binding(3) var<storage, read> covers: array<f32>;
@group(0) @binding(4) var nearSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VOut;
  o.pos = vec4f(xy, 0.0, 1.0);
  return o;
}

// 4x4 Bayer ordered dither in [-0.5, 0.5] to eliminate harsh ASCII staircase contour bands!
fn bayer4x4(cell: vec2f) -> f32 {
  let m = array<f32, 16>(
    0.0, 8.0, 2.0, 10.0,
    12.0, 4.0, 14.0, 6.0,
    3.0, 11.0, 1.0, 9.0,
    15.0, 7.0, 13.0, 5.0
  );
  let ix = u32(cell.x) & 3u;
  let iy = u32(cell.y) & 3u;
  return (m[iy * 4u + ix] + 0.5) / 16.0 - 0.5;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let dpr = max(frame.scaleTime.z, 1.0);
  let fcCss = in.pos.xy / dpr;
  let viewportCss = max(frame.viewportCam.xy / dpr, vec2f(1.0));
  let cellSize = vec2f(5.0, 7.0);
  let cell = floor(fcCss / cellSize);
  let local = fract(fcCss / cellSize);
  let grid = max(frame.asciiGrid.xy, vec2f(1.0));

  let cellUv = (cell + vec2f(0.5)) / grid;
  let invGrid = 1.0 / grid;
  let texel = textureSampleLevel(cellTex, nearSamp, cellUv, 0.0);
  let c = clamp(texel.rgb, vec3f(0.0), vec3f(1.0));
  let l = luminance(c);
  // 4-neighbor unsharp local contrast reveals internal cumulus ridges, puffs, and crevices as varied ASCII glyphs!
  let lN = luminance(clamp(textureSampleLevel(cellTex, nearSamp, clamp(cellUv + vec2f(0.0, -invGrid.y), vec2f(0.0), vec2f(1.0)), 0.0).rgb, vec3f(0.0), vec3f(1.0)));
  let lS = luminance(clamp(textureSampleLevel(cellTex, nearSamp, clamp(cellUv + vec2f(0.0, invGrid.y), vec2f(0.0), vec2f(1.0)), 0.0).rgb, vec3f(0.0), vec3f(1.0)));
  let lW = luminance(clamp(textureSampleLevel(cellTex, nearSamp, clamp(cellUv + vec2f(-invGrid.x, 0.0), vec2f(0.0), vec2f(1.0)), 0.0).rgb, vec3f(0.0), vec3f(1.0)));
  let lE = luminance(clamp(textureSampleLevel(cellTex, nearSamp, clamp(cellUv + vec2f(invGrid.x, 0.0), vec2f(0.0), vec2f(1.0)), 0.0).rgb, vec3f(0.0), vec3f(1.0)));
  let localContrast = l - 0.25 * (lN + lS + lW + lE);
  let dither = bayer4x4(cell);

  let glyphCount = frame.asciiGrid.z;
  let rampCount = frame.asciiGrid.w;
  // Wide 3D tonal distribution + unsharp local relief: only highest sunlit cauliflower crowns hit @,
  // sunlit slopes flow through # * o =, and shaded cerulean cloud pockets read vividly as + - :!
  let night = frame.theme.x;
  let vBase = smoothstep(mix(0.14, 0.055, night), mix(0.96, 0.44, night), l);
  let v = clamp(vBase + localContrast * mix(2.1, 4.0, night), 0.0, 1.0);

  var idx = 1.0;
  if (texel.a >= 0.0 && v > 0.12 && v < 0.86) {
    // Rolling billow edge: curling directional stroke turned smoothly with cloud contour!
    let bin = floor(texel.a);
    let wCont = clamp(v * 3.6 + dither * 0.85, 0.0, 3.0);
    let weight = floor(wCont + 0.5);
    idx = rampCount + weight * 8.0 + bin;
  } else {
    let cloudAlpha = clamp(-texel.a - 0.01, 0.0, 1.0);
    // Open sky stays calm cobalt (. :), while 3D cumulus billows span the full typographic depth ramp!
    let skyLevel = 0.08 + 0.18 * smoothstep(0.14, 0.65, l) + localContrast * 0.8;
    let cloudLevel = 0.16 + 0.84 * pow(v, 1.28);
    let skyToCloud = mix(skyLevel, cloudLevel, smoothstep(0.05, 0.36, cloudAlpha));
    let rawIdx = skyToCloud * (rampCount - 1.0) + dither * 0.95;
    idx = clamp(floor(rawIdx + 0.5), 1.0, rampCount - 1.0);
  }

  let atlasUv = vec2f((idx + local.x) / max(glyphCount, 1.0), local.y);
  let m = textureSampleLevel(atlasTex, nearSamp, atlasUv, 0.0).r;
  let f = max(covers[u32(idx + 0.5)], 0.02);

  // Sculpted daylight ASCII color solve: snow-white sunlit crowns + crisp saturated cerulean-blue 3D shadows (zero grey!).
  let cloudPresence = select(clamp(-texel.a - 0.01, 0.0, 1.0), 0.78, texel.a >= 0.0);
  let isCloud = smoothstep(0.08, 0.45, cloudPresence);
  let sunLit = smoothstep(0.56, 0.94, l);

  let skyInk = mix(c * vec3f(1.24, 1.30, 1.38), vec3f(0.76, 0.90, 1.0), 0.34);
  let cloudInk = mix(
    mix(c * vec3f(1.06, 1.14, 1.24), vec3f(0.84, 0.92, 1.0), 0.38),
    vec3f(1.0, 1.0, 1.0),
    sunLit
  );
  let moonInk = mix(c * vec3f(1.18, 1.22, 1.30), vec3f(0.48, 0.58, 0.75), v * 0.26);
  let ink = clamp(mix(mix(skyInk, cloudInk, isCloud), moonInk, night), vec3f(0.0), vec3f(1.0));

  let skyBg = c * vec3f(0.88, 0.94, 1.02);
  let cloudBg = mix(
    c * vec3f(0.78, 0.86, 0.98),
    mix(c * vec3f(0.84, 0.91, 1.0), vec3f(0.84, 0.91, 0.99), 0.28),
    sunLit
  );
  let bg = clamp(mix(mix(skyBg, cloudBg, isCloud), c * vec3f(0.72, 0.78, 0.90), night), vec3f(0.0), vec3f(1.0));
  var col = select(bg, ink, m > 0.5);
  col = mix(col, ink, m * (1.0 - f) * 0.06);

  let vg = (fcCss / viewportCss - vec2f(0.5)) * vec2f(1.12, 0.88);
  col *= 1.0 - 0.04 * pow(clamp(dot(vg, vg) * 2.2, 0.0, 1.0), 1.6);

  // Premultiplied spatial cloud-deck aperture matching the volumetric pass.
  let alt = clamp(frame.transition.x, 0.0, 1.0);
  var outAlpha = 1.0;
  if (alt < 0.999) {
    let cloudMask = select(-texel.a - 0.01, 2.0 * fract(texel.a), texel.a >= 0.0);
    outAlpha = mix(clamp(cloudMask, 0.0, 1.0), 1.0, skyBehindCloud(alt));
  }
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)) * outAlpha, outAlpha);
}
`;

/**
 * Pass 2B (Toggle via `M`): Pure 3D Volumetric Rolling Cumulus Cloud Sea presentation.
 */
export const CLOUD_PRESENT_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${COMMON_MATH}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var cloudColTex: texture_2d<f32>;
@group(0) @binding(2) var linSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(cloudColTex, 0));
  let h = 0.24 / max(dims, vec2f(1.0));
  var c = textureSampleLevel(cloudColTex, linSamp, in.uv, 0.0) * 0.84;
  c += textureSampleLevel(cloudColTex, linSamp, clamp(in.uv + vec2f(-h.x, -h.y), vec2f(0.001), vec2f(0.999)), 0.0) * 0.04;
  c += textureSampleLevel(cloudColTex, linSamp, clamp(in.uv + vec2f(h.x, -h.y), vec2f(0.001), vec2f(0.999)), 0.0) * 0.04;
  c += textureSampleLevel(cloudColTex, linSamp, clamp(in.uv + vec2f(-h.x, h.y), vec2f(0.001), vec2f(0.999)), 0.0) * 0.04;
  c += textureSampleLevel(cloudColTex, linSamp, clamp(in.uv + vec2f(h.x, h.y), vec2f(0.001), vec2f(0.999)), 0.0) * 0.04;

  let v = (in.uv - vec2f(0.5)) * vec2f(1.12, 0.88);
  var rgb = c.rgb * (1.0 - 0.04 * pow(clamp(dot(v, v) * 2.2, 0.0, 1.0), 1.6));
  rgb += (hash1(in.pos.xy) - 0.5) / 255.0;
  let alpha = clamp(c.a, 0.0, 1.0);
  return vec4f(clamp(rgb, vec3f(0.0), vec3f(1.0)) * alpha, alpha);
}
`;

/**
 * Pass 2C: True 3D Perspective Mouse-Tilting Space Black Apple iPad Pro!
 * Drawn as 10 instanced slices (instances 0..8 extrude the real 6.5mm Space Black
 * CNC anodized aluminum side wall + protruding volume & power buttons in 3D;
 * instance 9 renders the Cycles-baked front face + color-accurate sRGB Retina XDR
 * screen + tilt-reactive AR sky reflection).
 */
export const IPAD_PRO_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${COMMON_MATH}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var ipadTex: texture_2d<f32>;
@group(0) @binding(2) var curTex: texture_2d<f32>;
@group(0) @binding(3) var prevTex: texture_2d<f32>;
@group(0) @binding(4) var anisoSamp: sampler;
@group(0) @binding(5) var linSamp: sampler;
@group(0) @binding(6) var cloudTex: texture_2d<f32>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,
  @location(1) layerInfo: vec2f, // x: layerFrac [0..1], y: isFront (0 or 1)
};

const IPAD_SLICES: u32 = 18u;
const IPAD_THICKNESS_PX: f32 = 24.0; // tactile 3D machined Space Black aluminum slab depth

@vertex
fn vs_main(
  @builtin(vertex_index) i: u32,
  @builtin(instance_index) iid: u32
) -> VOut {
  let corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0)
  );
  let spriteHalf = frame.ipadSprite.xy;
  let local = corners[i] * spriteHalf;
  let ipadScale = max(frame.ipadTilt.z, 0.01);
  let isFront = select(0.0, 1.0, iid == IPAD_SLICES - 1u);
  let layerFrac = f32(iid) / f32(IPAD_SLICES - 1u);
  let zLocal = (layerFrac - 1.0) * IPAD_THICKNESS_PX;

  // Apply resting in-plane rotation, then smooth 3D pitch/yaw tilt toward cursor!
  let c = frame.ipadTransform.z;
  let s = frame.ipadTransform.w;
  let rx = (local.x * c - local.y * s) * ipadScale;
  let ry = (local.x * s + local.y * c) * ipadScale;
  let rz = zLocal * ipadScale;

  let tiltX = frame.ipadTilt.x;
  let tiltY = frame.ipadTilt.y;
  let cx = cos(tiltX);
  let sx = sin(tiltX);
  let y1 = ry * cx - rz * sx;
  let z1 = ry * sx + rz * cx;

  let cy = cos(tiltY);
  let sy = sin(tiltY);
  let x2 = rx * cy + z1 * sy;
  let z2 = -rx * sy + z1 * cy;

  // True homogeneous 3D camera perspective projection (real clip-space w -> hardware
  // perspective-correct interpolation of local, eliminating diagonal rubber/affine warp!).
  let wClip = max(1320.0 - z2, 320.0) / 1320.0;
  let parallaxWorld = frame.ipadSprite.zw;
  let transitionOffset = vec2f(0.0, frame.transition.w);
  let world = frame.ipadTransform.xy + parallaxWorld + transitionOffset + vec2f(x2, y1) / wClip;
  let ndc = worldToNdc(world);

  var o: VOut;
  o.pos = vec4f(ndc * wClip, 0.0, wClip);
  o.local = local;
  o.layerInfo = vec2f(layerFrac, isFront);
  return o;
}

const OBSIDIAN = vec3f(0.0157, 0.0196, 0.0275); // #040507

// The screenshot covers the screen's top media box (MOSS_MEDIA_BOX, in
// frame.theme.yz as world px: its inset and its foot), cropped to it; the rest
// of the screen is a dim, blurred wallpaper of the same picture under the DOM
// title and blurb. The picture's four corners take the screen's own radius
// (frame.ipadBody.z), so its top ones sit exactly in the screen's corners.
// Changing slides pages the pictures sideways as one strip,
// SLIDE_GAP apart, as the iOS Photos app does; the wallpaper stays put.
const SLIDE_GAP: f32 = 20.0;

// The picture at screen uv (already shifted for paging): rgb, and how much of
// the pixel it covers.
fn sampleScreenMedia(
  tex: texture_2d<f32>,
  uv: vec2f,
  fit: vec2f,
  hasTex: f32,
  screenHalf: vec2f
) -> vec4f {
  let screenSize = screenHalf * 2.0;
  let inset = frame.theme.y / screenSize;
  let mediaUv = vec4f(inset, 1.0 - inset.x, frame.theme.z / screenSize.y);
  let boxSize = mediaUv.zw - mediaUv.xy;
  let boxUv = (uv - mediaUv.xy) / boxSize;
  let texUv = (boxUv - vec2f(0.5)) * fit + vec2f(0.5);
  let sharp = textureSample(tex, anisoSamp, clamp(texUv, vec2f(0.001), vec2f(0.999))).rgb;
  let screenPx = screenHalf * 2.0;
  let boxCenterPx = ((mediaUv.xy + mediaUv.zw) * 0.5 - vec2f(0.5)) * screenPx;
  let imageHalfPx = min(boxSize * screenHalf / fit, boxSize * screenHalf);
  let dImage = sdRoundBox((uv - vec2f(0.5)) * screenPx - boxCenterPx, imageHalfPx, frame.ipadBody.z);
  let inside = 1.0 - smoothstep(-0.6, 0.6, dImage);
  return vec4f(sharp, inside * hasTex);
}

// The media box itself, standing still while the pictures page through it:
// a window with the same rounded corners, so a picture cut by the box's side
// mid-swipe keeps round corners there too.
fn mediaWindow(uv: vec2f, screenHalf: vec2f) -> f32 {
  let screenPx = screenHalf * 2.0;
  let top = frame.theme.y;
  let foot = frame.theme.z;
  let center = vec2f(0.0, (top + foot) * 0.5 - screenHalf.y);
  let boxHalf = vec2f(screenHalf.x - top, (foot - top) * 0.5);
  let d = sdRoundBox((uv - vec2f(0.5)) * screenPx - center, boxHalf, frame.ipadBody.z);
  return 1.0 - smoothstep(-0.6, 0.6, d);
}

// The dim, blurred wallpaper of a picture behind everything on the screen.
fn screenWallpaper(tex: texture_2d<f32>, uv: vec2f, hasTex: f32) -> vec3f {
  let echo = textureSampleLevel(tex, linSamp, clamp(uv, vec2f(0.02), vec2f(0.98)), 7.0).rgb;
  return mix(OBSIDIAN, mix(OBSIDIAN, echo, 0.16), hasTex);
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let ipadOpacity = clamp(frame.ipadTilt.w, 0.0, 1.0);
  let local = in.local;
  let spriteHalf = frame.ipadSprite.xy;
  let spriteUv = local / (spriteHalf * 2.0) + vec2f(0.5);

  let screenHalf = frame.ipadHalf.xy;
  let screenCorner = frame.ipadBody.z;
  let glassHalf = frame.ipadHalf.zw;
  let glassCorner = frame.ipadBody.w;

  let uv = local / (screenHalf * 2.0) + vec2f(0.5);
  let slideMix = clamp(frame.screenFlags.z, 0.0, 1.0);
  let slideDir = frame.screenFlags.w;
  // One page: a picture's width plus the gap. Next (slideDir 1) comes in
  // from the right and pushes the old one out to the left.
  let page = 1.0 + SLIDE_GAP / max(screenHalf.x * 2.0, 1.0);
  let curUv = uv - vec2f(slideDir * page * (1.0 - slideMix), 0.0);
  let prevUv = uv + vec2f(slideDir * page * slideMix, 0.0);

  // Sample textures in uniform control flow for anisotropic mipmapping.
  let bakedIpad = textureSample(ipadTex, anisoSamp, clamp(spriteUv, vec2f(0.0005), vec2f(0.9995)));
  let curMedia = sampleScreenMedia(curTex, curUv, frame.slide.xy, frame.screenFlags.x, screenHalf);
  let prevMedia = sampleScreenMedia(prevTex, prevUv, frame.slide.zw, frame.screenFlags.y, screenHalf);
  let wallpaper = mix(
    screenWallpaper(prevTex, uv, frame.screenFlags.y),
    screenWallpaper(curTex, uv, frame.screenFlags.x),
    slideMix
  );
  // Sample live sky & rolling clouds right behind and around the iPad for real environmental fusion!
  let screenUv = clamp(in.pos.xy / max(frame.viewportCam.xy, vec2f(1.0)), vec2f(0.002), vec2f(0.998));
  let envCloud = textureSampleLevel(cloudTex, linSamp, screenUv, 0.0).rgb;
  let reflUv = clamp(vec2f(1.0 - screenUv.x, screenUv.y) * 0.85 + vec2f(0.075, 0.05), vec2f(0.002), vec2f(0.998));
  let envRefl = textureSampleLevel(cloudTex, linSamp, reflUv, 0.0).rgb;

  if (ipadOpacity < 0.002) {
    discard;
  }

  let aa = max(0.65 / max(frame.scaleTime.x, 0.5), 0.30);
  let dBody = sdRoundBox(local, frame.ipadBody.xy, glassCorner + 1.0);
  let dGlass = sdRoundBox(local, glassHalf, glassCorner);
  let dScreen = sdRoundBox(local, screenHalf, screenCorner);

  let fallbackAlpha = 1.0 - smoothstep(-aa, aa, dBody);
  let chassisAlpha = mix(fallbackAlpha, bakedIpad.a, frame.screenStyle.w);
  if (chassisAlpha < 0.003) {
    discard;
  }

  let layerFrac = in.layerInfo.x;
  let isFront = in.layerInfo.y;

  // --- Extruded 3D Space Black anodized CNC aluminum side wall (instances 0..16) ---
  // Hollow out the interior (only extrude the outer perimeter rim) to avoid ~90% overdraw
  // and prevent interior medial-axis bleed-through while fading in/out during Ascent/Descent.
  if (isFront < 0.5) {
    if (dBody < -8.0) {
      discard;
    }
    let sideFade = smoothstep(0.55, 1.0, ipadOpacity);
    if (sideFade < 0.003) {
      discard;
    }
    let nRim = sdRoundBoxNormal(local, frame.ipadBody.xy, glassCorner + 1.0, 1.2);
    let sun2 = normalize(frame.worldSun.zw);
    let c = frame.ipadTransform.z;
    let s = frame.ipadTransform.w;
    let sunLocal = vec2f(sun2.x * c + sun2.y * s, -sun2.x * s + sun2.y * c);
    let keySpec = pow(max(0.0, dot(nRim, sunLocal)), 2.0);
    let skyBounce = 0.5 + 0.5 * dot(nRim, normalize(vec2f(-0.35, -0.94)));
    // Subtle anodized brushed-metal band across the thickness + crisp top/bottom CNC chamfers!
    let depthShade = mix(0.60, 1.15, layerFrac);
    let topChamfer = smoothstep(0.82, 1.0, layerFrac) * 0.22;
    let botChamfer = (1.0 - smoothstep(0.0, 0.16, layerFrac)) * 0.10;
    var sideCol = vec3f(0.145, 0.160, 0.185) * depthShade * (0.72 + 0.45 * skyBounce);
    sideCol += vec3f(0.46, 0.52, 0.62) * keySpec * (0.40 + 0.60 * layerFrac);
    sideCol += vec3f(0.20, 0.34, 0.56) * (1.0 - layerFrac) * 0.28;
    sideCol += vec3f(0.80, 0.88, 0.98) * (topChamfer + botChamfer);
    sideCol *= mix(vec3f(1.0), vec3f(0.35, 0.43, 0.62), frame.theme.x);
    let a = chassisAlpha * sideFade;
    return vec4f(clamp(sideCol, vec3f(0.0), vec3f(1.0)) * a, a);
  }

  // --- Front face: Cycles-baked Space Black chassis fused physically into the live sky & clouds! ---
  let fallbackChassis = mix(vec3f(0.14, 0.15, 0.17), OBSIDIAN, 1.0 - smoothstep(-aa, aa, dGlass));
  var chassisCol = mix(fallbackChassis, bakedIpad.rgb, frame.screenStyle.w);
  chassisCol *= mix(vec3f(1.0), vec3f(0.38, 0.46, 0.65), frame.theme.x);

  // 1. Real-time sky & sunlit-cloud ambient bounce + optical light-wrap kissing the Space Black aluminum chamfer!
  let rimBand = smoothstep(-9.0, 0.0, dBody);
  let outerHalation = smoothstep(-4.0, 0.5, dBody);
  let envLuma = luminance(envCloud);
  let skyTint = mix(
    mix(vec3f(0.32, 0.58, 0.96), vec3f(0.96, 0.98, 1.0), smoothstep(0.45, 0.92, envLuma)),
    envCloud,
    frame.theme.x
  );
  chassisCol += envCloud * rimBand * 0.16 + skyTint * outerHalation * (0.08 + 0.18 * envLuma);

  let inScreen = 1.0 - smoothstep(-aa, aa, dScreen);
  let mediaMask = mediaWindow(uv, screenHalf);
  let paged = mix(
    mix(wallpaper, prevMedia.rgb, prevMedia.a * mediaMask),
    curMedia.rgb,
    curMedia.a * mediaMask
  );
  var screenColor = paged * frame.screenStyle.x;

  var surface = mix(chassisCol, screenColor, inScreen);

  // 2. Live drifting sky & rolling clouds reflected softly across the laminated cover glass!
  let inGlass = 1.0 - smoothstep(-aa, aa, dGlass);
  let normLocal = local / max(glassHalf, vec2f(1.0));
  let fresnelCorner = clamp(0.35 + 0.65 * pow(length(normLocal) * 0.72, 1.6), 0.0, 1.0);
  let diagSweep = smoothstep(0.02, 0.94, 0.52 - dot(normLocal, vec2f(0.54, 0.84)) * 0.48);
  // Subtle reflection over the active screen (never washes out content), crisper over the obsidian bezel!
  let reflStrength = mix(0.095, 0.026, inScreen);
  surface += envRefl * (0.45 + 0.55 * diagSweep) * fresnelCorner * reflStrength * inGlass;

  // 3. Delicate high-altitude atmospheric vapor kiss along the outer chassis edge (keeps screen crisp!).
  let cornerDist = smoothstep(-28.0, 2.0, dBody);
  let wisp = fbm2((local + vec2f(-frame.scaleTime.y * 18.0, -frame.scaleTime.y * 8.0)) / 180.0);
  let mistKiss = cornerDist * (1.0 - inScreen * 0.92) * smoothstep(0.48, 0.85, wisp) * smoothstep(0.42, 0.90, envLuma) * 0.16;
  surface = mix(surface, mix(envCloud, vec3f(1.0), 0.35), mistKiss);

  let a = chassisAlpha * ipadOpacity;
  return vec4f(clamp(surface, vec3f(0.0), vec3f(1.0)) * a, a);
}
`;

export const MIPMAP_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  return textureSampleLevel(src, samp, in.uv, 0.0);
}
`;

export const DOWNSAMPLE_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src, 0));
  let h = 0.5 / max(dims, vec2f(1.0));
  let c0 = textureSampleLevel(src, samp, in.uv + vec2f(-h.x, -h.y), 0.0);
  let c1 = textureSampleLevel(src, samp, in.uv + vec2f(h.x, -h.y), 0.0);
  let c2 = textureSampleLevel(src, samp, in.uv + vec2f(-h.x, h.y), 0.0);
  let c3 = textureSampleLevel(src, samp, in.uv + vec2f(h.x, h.y), 0.0);
  return (c0 + c1 + c2 + c3) * 0.25;
}
`;

const makeBlurWgsl = (axisExpr: string) => /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

// 17-tap Gaussian (sigma ~ 4.2 at 1/4 res) in 9 bilinear hardware taps.
@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src, 0));
  let stepUv = ${axisExpr} / max(dims, vec2f(1.0));
  var acc = textureSampleLevel(src, samp, in.uv, 0.0) * 0.09920;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 1.47876, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 1.47876, 0.0)
  ) * 0.18499;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 3.45056, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 3.45056, 0.0)
  ) * 0.13989;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 5.42270, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 5.42270, 0.0)
  ) * 0.08459;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 7.39538, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 7.39538, 0.0)
  ) * 0.04092;
  return acc;
}
`;

export const BLUR_H_WGSL = makeBlurWgsl("vec2f(1.0, 0.0)");
export const BLUR_V_WGSL = makeBlurWgsl("vec2f(0.0, 1.0)");

export const COMPOSITE_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${COMMON_MATH}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var sceneTex: texture_2d<f32>;
@group(0) @binding(2) var frostedTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VOut;
  o.pos = vec4f(xy, 0.0, 1.0);
  return o;
}

fn sampleChromatic(tex: texture_2d<f32>, uv: vec2f, disp: vec2f) -> vec3f {
  let uvR = clamp(uv + disp, vec2f(0.001), vec2f(0.999));
  let uvG = clamp(uv, vec2f(0.001), vec2f(0.999));
  let uvB = clamp(uv - disp, vec2f(0.001), vec2f(0.999));
  let r = textureSampleLevel(tex, linSamp, uvR, 0.0).r;
  let g = textureSampleLevel(tex, linSamp, uvG, 0.0).g;
  let b = textureSampleLevel(tex, linSamp, uvB, 0.0).b;
  return vec3f(r, g, b);
}

// How much of the frost blur the glass lenses mix in at their middle.
const LENS_BLUR: f32 = 0.75;

fn applyGlassLens(
  baseColor: vec3f,
  fragCss: vec2f,
  uv: vec2f,
  viewportCss: vec2f,
  rect: vec4f,
  style: vec4f,
  isClearButton: bool
) -> vec3f {
  if (style.w < 0.5 || rect.z <= 1.0 || rect.w <= 1.0) {
    return baseColor;
  }

  let halfSize = rect.zw * 0.5;
  let center = rect.xy + halfSize;
  let p = fragCss - center;
  let radius = min(style.x, min(halfSize.x, halfSize.y));
  let d = sdRoundBox(p, halfSize, radius);

  if (d > 64.0) {
    return baseColor;
  }

  var color = baseColor;

  // Airy, clean daylight drop shadow (no muddy black halo around the glass!).
  let dShadow = sdRoundBox(p - vec2f(0.0, 10.0), max(halfSize - vec2f(2.0), vec2f(1.0)), max(radius - 2.0, 1.0));
  let outerMask = smoothstep(-1.0, 1.5, d);
  let softShadow = 0.13 * exp(-max(dShadow, 0.0) / 22.0) * outerMask;
  let contactShadow = 0.07 * exp(-max(d, 0.0) / 4.0) * smoothstep(-0.5, 1.0, d);
  color *= 1.0 - clamp(softShadow + contactShadow, 0.0, 0.20);

  if (d > 1.2) {
    return color;
  }

  let inset = max(0.0, -d);
  let bevelWidth = max(style.y, 2.0);
  let refractStrength = style.z;
  let grad = sdRoundBoxNormal(p, halfSize, radius, 0.75);

  // True Glisse / Liquid Glass quarter-circle meniscus optics (matching liquid-glass/engine.ts):
  // flat distortion-free interior (x = 1 -> pull = 0), smooth convex refraction right at the bezel!
  let x = clamp(inset / bevelWidth, 0.0, 1.0);
  let meniscus = 1.0 - sqrt(max((2.0 - x) * x, 0.0));
  let bevelPull = -grad * (meniscus * refractStrength);
  let refractedUv = clamp(uv + bevelPull / viewportCss, vec2f(0.001), vec2f(0.999));

  // Crisp optical RGB chromatic dispersion strictly along the curved bezel meniscus.
  let disp = -grad * (meniscus * refractStrength * 0.14) / viewportCss;
  let sharpRgb = sampleChromatic(sceneTex, refractedUv, disp);

  // Both lenses (the dock and Close) soften what they bend: most of the
  // frost blur in the middle, less toward the refracting rim (small Close is
  // nearly all rim, so the rim keeps some too). Until the frost targets
  // exist, frostedTex is the sharp scene.
  let clearEdge = clamp(pow(meniscus, 0.85), 0.0, 1.0);
  let frostedRgb = sampleChromatic(frostedTex, refractedUv, disp * 0.35);
  var glassCol = mix(sharpRgb, frostedRgb, LENS_BLUR * (1.0 - 0.3 * clearEdge));

  // Subtle daylight vibrancy lift (clean, luminous glass never looks grey or muddy).
  let luma = dot(glassCol, vec3f(0.2126, 0.7152, 0.0722));
  glassCol = clamp(vec3f(luma) + (glassCol - vec3f(luma)) * 1.18, vec3f(0.0), vec3f(1.0));

  // Hover / press luminosity boost encoded cleanly in style.w (> 1.0 = interactive glow, like About GlassButton!).
  let hoverGlow = clamp(style.w - 1.0, 0.0, 1.0);

  // Clean luminous white crystal veil (thins out at the curved meniscus rim so refracted sky shines through).
  let verticalFrac = clamp(p.y / max(halfSize.y, 1.0) * 0.5 + 0.5, 0.0, 1.0);
  let baseVeil = select(mix(0.24, 0.16, verticalFrac), mix(0.30, 0.20, verticalFrac) + hoverGlow * 0.16, isClearButton);
  let veilAlpha = baseVeil * (1.0 - 0.62 * meniscus);
  let whiteCrystal = mix(vec3f(0.985, 0.992, 1.0), vec3f(0.025, 0.04, 0.075), frame.theme.x);
  glassCol = mix(glassCol, whiteCrystal, clamp(veilAlpha, 0.0, 0.78));

  // Crisp directional Fresnel specular rim + upper glass sheen (pure white & cool alpine highlight, ZERO black outline!).
  let lightDir = normalize(vec2f(-0.70, -0.71));
  let ndotl = dot(grad, lightDir);
  let upperSpec = pow(max(0.0, ndotl), 1.6);
  let lowerBounce = pow(max(0.0, -ndotl), 2.0);
  let rimBand = smoothstep(2.0, 0.7, inset) * smoothstep(0.0, 0.45, inset);
  let rimStrength = 0.28 + 0.64 * upperSpec + 0.26 * lowerBounce + hoverGlow * 0.28;
  let innerGlow = exp(-inset / 12.0) * (upperSpec * 0.14 + hoverGlow * 0.16);
  glassCol = mix(glassCol, vec3f(1.0), clamp(rimBand * rimStrength + innerGlow, 0.0, 0.96));

  // Hairline translucent optical definition (barely-there 6% cool edge instead of dirty 22% black).
  let hairline = smoothstep(0.9, 0.0, inset) * 0.06;
  glassCol *= 1.0 - hairline;

  let lensMask = 1.0 - smoothstep(-0.65, 0.65, d);
  return mix(color, clamp(glassCol, vec3f(0.0), vec3f(1.0)), lensMask);
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let viewport = frame.viewportCam.xy;
  let dpr = max(frame.scaleTime.z, 1.0);
  let uv = in.pos.xy / viewport;
  let viewportCss = viewport / dpr;
  let fragCss = in.pos.xy / dpr;

  let sceneSample = textureSampleLevel(sceneTex, linSamp, uv, 0.0);
  let alpha = clamp(sceneSample.a, 0.0, 1.0);
  var color = select(vec3f(0.0), sceneSample.rgb / max(alpha, 1e-4), alpha > 1e-4);
  if (alpha > 0.98) {
    color = applyGlassLens(color, fragCss, uv, viewportCss, frame.lens0Rect, frame.lens0Style, true);
    color = applyGlassLens(color, fragCss, uv, viewportCss, frame.lens1Rect, frame.lens1Style, true);
  }

  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)) * alpha, alpha);
}
`;
