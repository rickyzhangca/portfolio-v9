// Raw WebGPU WGSL shaders for the Moss World 4-pass HDR rendering engine.
// Matches `src/assets/moss-world/manifest.json` buffer layouts and
// `src/components/lighting/studio-rig-wgsl.ts` AgX Punchy filmic curve.

/** Blit shader for generating straight-alpha (non-premultiplied) mipmaps on GPU. */
export const MIPMAP_BLIT_WGSL = /* wgsl */ `
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var srcSampler: sampler;

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  var p = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0),
  );
  let xy = p[vid];
  var out: VsOut;
  out.pos = vec4f(xy, 0.0, 1.0);
  out.uv = vec2f(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  return textureSampleLevel(srcTex, srcSampler, in.uv, 0.0);
}
`;

/** Normal-map mipmap generator that re-normalizes world normals after box filtering. */
export const MIPMAP_NORMAL_WGSL = /* wgsl */ `
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var srcSampler: sampler;

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  var p = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0),
  );
  let xy = p[vid];
  var out: VsOut;
  out.pos = vec4f(xy, 0.0, 1.0);
  out.uv = vec2f(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let s = textureSampleLevel(srcTex, srcSampler, in.uv, 0.0);
  let n = normalize(s.rgb * 2.0 - vec3f(1.0) + vec3f(0.0, 1e-5, 0.0));
  return vec4f(n * 0.5 + vec3f(0.5), s.a);
}
`;

const COMMON_WGSL = /* wgsl */ `
const PI: f32 = 3.14159265;
const TWO_PI: f32 = 6.28318531;
const SCREEN_ASPECT: f32 = 1.3226827;
const SUN_COLOR: vec3f = vec3f(1.0, 0.93, 0.78);

// AgX Punchy matrices (exact mirror of studio-rig-wgsl.ts).
const AGX_INSET = mat3x3f(
  vec3f(0.84247906, 0.04232824, 0.04237565),
  vec3f(0.07843360, 0.87846864, 0.07843360),
  vec3f(0.07922375, 0.07916613, 0.87914297),
);
const AGX_OUTSET = mat3x3f(
  vec3f(1.19687901, -0.05289685, -0.05297164),
  vec3f(-0.09802088, 1.15190313, -0.09804345),
  vec3f(-0.09902974, -0.09896118, 1.15107367),
);

struct FrameUniforms {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  // xyz: camera world position, w: elapsed time in seconds
  cameraPos: vec4f,
  // xyz: camera right, w: fovY radians
  cameraRight: vec4f,
  // xyz: camera up, w: aspect ratio
  cameraUp: vec4f,
  // xyz: camera forward, w: focal distance (meters, view-space Z)
  cameraForward: vec4f,
  // xyz: unit sun direction, w: sun strength (4.8)
  sunDir: vec4f,
  // x: widthPx, y: heightPx, z: dpr, w: nearPlane
  viewport: vec4f,
  // x: farPlane, y: maxBlurPx, z: dofDeadbandM, w: apertureScale
  dofParams: vec4f,
  // x: pointerX, y: pointerY, z: stationProgress, w: outputIsSrgb (0 or 1)
  extra: vec4f,
}

struct StationUniforms {
  // xyz: world origin, w: yaw radians
  originYaw: vec4f,
  // x: cos(yaw), y: sin(yaw), z: stationIndex, w: mossWarmthShift
  cosSinSeed: vec4f,
  // rgb: blended linear screen glow, w: glowIntensity
  screenGlow: vec4f,
  // x: curAspect, y: prevAspect, z: slideMix, w: packed flags (bit0 cur, bit1 prev)
  screenMeta: vec4f,
  // x: shootsPerCluster, y: bladeWidthBoost, z: sunGoboPhase, w: distToActive
  lodParams: vec4f,
  // rgb: subtle station sun tint variation, w: wetnessBoost
  tintParams: vec4f,
}

// Packed 48-byte moss spawn record matching moss-pedestal.bin exactly
// (avoids WGSL 16-byte vec3f alignment padding).
struct MossSpawn {
  // px, py, pz, nx
  a: vec4f,
  // ny, nz, u, v
  b: vec4f,
  // height, dome, sun, seed
  c: vec4f,
}

fn sq(x: f32) -> f32 {
  return x * x;
}

fn pow5(x: f32) -> f32 {
  let x2 = x * x;
  return x2 * x2 * x;
}

fn srgbToLinearChannel(c: f32) -> f32 {
  let x = max(c, 0.0);
  return select(pow((x + 0.055) / 1.055, 2.4), x / 12.92, x <= 0.04045);
}

fn srgbToLinear(c: vec3f) -> vec3f {
  return vec3f(
    srgbToLinearChannel(c.x),
    srgbToLinearChannel(c.y),
    srgbToLinearChannel(c.z),
  );
}

fn linearToSrgbChannel(c: f32) -> f32 {
  let x = clamp(c, 0.0, 1.0);
  return select(1.055 * pow(x, 1.0 / 2.4) - 0.055, x * 12.92, x <= 0.0031308);
}

fn linearToSrgb(c: vec3f) -> vec3f {
  return vec3f(
    linearToSrgbChannel(c.x),
    linearToSrgbChannel(c.y),
    linearToSrgbChannel(c.z),
  );
}

fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2
    - 40.14 * x4 * x
    + 31.96 * x4
    - 6.868 * x2 * x
    + 0.4298 * x2
    + 0.1191 * x
    - 0.00232;
}

fn agxTonemapLinear(hdr: vec3f) -> vec3f {
  let clamped = max(hdr, vec3f(0.0));
  let peak = max(clamped.x, max(clamped.y, clamped.z));
  if (peak <= 1e-8) {
    return vec3f(0.0);
  }
  let exposed = clamped * 1.35;
  var v = max(AGX_INSET * exposed, vec3f(1e-10));
  v = clamp(log2(v), vec3f(-12.47393), vec3f(4.026069));
  v = (v - vec3f(-12.47393)) / (4.026069 - (-12.47393));
  v = clamp(agxContrast(v), vec3f(0.0), vec3f(1.0));
  v = srgbToLinear(v);
  v = max(AGX_OUTSET * v, vec3f(0.0));
  let luma = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  v = max(vec3f(luma) + (v - vec3f(luma)) * 1.14, vec3f(0.0));
  let powered = select(
    pow(max(v, vec3f(1e-12)), vec3f(1.08)),
    vec3f(0.0),
    v <= vec3f(0.0),
  );
  return clamp(powered, vec3f(0.0), vec3f(1.0));
}

fn rotateY(v: vec3f, c: f32, s: f32) -> vec3f {
  return vec3f(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

fn hash13(p3: vec3f) -> f32 {
  var p = fract(p3 * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

fn hash21(p: f32) -> vec2f {
  var p3 = fract(vec3f(p) * vec3f(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Smooth 3D value noise returning (value, d/dx, d/dy, d/dz).
fn noise3Grad(x: vec3f) -> vec4f {
  let i = floor(x);
  let f = fract(x);
  let u = f * f * (3.0 - 2.0 * f);
  let du = 6.0 * f * (1.0 - f);

  let a = hash13(i + vec3f(0.0, 0.0, 0.0));
  let b = hash13(i + vec3f(1.0, 0.0, 0.0));
  let c = hash13(i + vec3f(0.0, 1.0, 0.0));
  let d = hash13(i + vec3f(1.0, 1.0, 0.0));
  let e = hash13(i + vec3f(0.0, 0.0, 1.0));
  let f1 = hash13(i + vec3f(1.0, 0.0, 1.0));
  let g = hash13(i + vec3f(0.0, 1.0, 1.0));
  let h = hash13(i + vec3f(1.0, 1.0, 1.0));

  let k0 = a;
  let k1 = b - a;
  let k2 = c - a;
  let k3 = e - a;
  let k4 = a - b - c + d;
  let k5 = a - c - e + g;
  let k6 = a - b - e + f1;
  let k7 = -a + b + c - d + e - f1 - g + h;

  let val = k0 + k1 * u.x + k2 * u.y + k3 * u.z
    + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x
    + k7 * u.x * u.y * u.z;
  let grad = du * vec3f(
    k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
    k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
    k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y,
  );
  return vec4f(val, grad);
}

fn fresnelSchlick(cosTheta: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow5(clamp(1.0 - cosTheta, 0.0, 1.0));
}

fn evalGgxSpecular(
  n: vec3f,
  v: vec3f,
  l: vec3f,
  roughness: f32,
  f0: vec3f,
) -> vec3f {
  let ndl = max(dot(n, l), 0.0);
  let ndv = max(dot(n, v), 0.001);
  if (ndl <= 0.0) {
    return vec3f(0.0);
  }
  let h = normalize(l + v);
  let ndh = max(dot(n, h), 0.0);
  let vdh = max(dot(v, h), 0.0);
  let r = clamp(roughness, 0.035, 1.0);
  let a = r * r;
  let a2 = a * a;
  let denom = ndh * ndh * (a2 - 1.0) + 1.0;
  let d = a2 / max(PI * denom * denom, 1e-5);
  let ggxV = ndl * (ndv * (1.0 - a) + a);
  let ggxL = ndv * (ndl * (1.0 - a) + a);
  let vis = 0.5 / max(ggxV + ggxL, 1e-4);
  let f = fresnelSchlick(vdh, f0);
  return d * vis * f * ndl;
}

// Analytical temperate rainforest canopy reflection map shared by glass, metal, and wet basalt.
fn sampleForestEnv(dir: vec3f, roughness: f32, time: f32, sunDir: vec3f) -> vec3f {
  let d = normalize(dir);
  let up = clamp(d.y, -1.0, 1.0);
  let sharp = 1.0 - clamp(roughness, 0.0, 1.0);

  // Mossy woodland ground bounce vs emerald canopy vs sky openings.
  let ground = vec3f(0.018, 0.048, 0.022);
  let midCanopy = vec3f(0.026, 0.072, 0.038);
  let skyOpen = vec3f(0.24, 0.42, 0.36);

  var col = mix(ground, midCanopy, smoothstep(-0.35, 0.08, up));
  col = mix(col, skyOpen, smoothstep(0.08, 0.85, up) * 0.72);

  // Swaying overhead leaf canopy dappled openings.
  let sway = vec3f(sin(time * 0.65) * 0.06, 0.0, cos(time * 0.52) * 0.05);
  let canopyP = d * (4.2 + sharp * 3.8) + sway;
  let n1 = noise3Grad(canopyP).x;
  let n2 = noise3Grad(canopyP * 2.15 + vec3f(4.7, 1.3, 8.2)).x;
  let gaps = smoothstep(0.42 - roughness * 0.18, 0.82, n1 * 0.65 + n2 * 0.35);
  let upperMask = smoothstep(0.02, 0.52, up);
  let gapLight = mix(vec3f(0.18, 0.40, 0.28), vec3f(0.68, 0.82, 0.42), smoothstep(0.2, 0.9, dot(d, sunDir) * 0.5 + 0.5));
  col += gapLight * gaps * upperMask * (0.45 + 0.75 * sharp);

  // Soft sunlit canopy glow lobe around the sun vector.
  let sunDot = max(dot(d, sunDir), 0.0);
  let lobeExp = mix(4.0, 46.0, sharp * sharp);
  let sunLobe = pow(sunDot, lobeExp) * mix(0.28, 1.65, sharp);
  let wideGlow = pow(sunDot, 3.0) * 0.22;
  col += SUN_COLOR * (sunLobe + wideGlow) * (0.35 + 0.65 * gaps);

  return col;
}
`;

/** Pass 1: Layered temperate rainforest canopy bokeh backdrop & volumetric sunbeams. */
export const CANOPY_BACKDROP_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) ndc: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  var p = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0),
  );
  let xy = p[vid];
  var out: VsOut;
  out.pos = vec4f(xy, 0.99999, 1.0);
  out.ndc = xy;
  out.uv = vec2f(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let time = frame.cameraPos.w;
  let aspect = frame.cameraUp.w;
  let sunDir = normalize(frame.sunDir.xyz);

  // Reconstruct world ray direction from clip NDC.
  let pFar = frame.invViewProj * vec4f(in.ndc, 1.0, 1.0);
  let rd = normalize(pFar.xyz / pFar.w - frame.cameraPos.xyz);

  // Parallax coordinates anchored softly to camera rotation + slight walk drift.
  let az = atan2(rd.x, -rd.z) + frame.cameraPos.x * 0.032;
  let el = asin(clamp(rd.y, -1.0, 1.0)) + frame.cameraPos.y * 0.025;

  // Deep temperate rainforest woodland gradient.
  let floorCol = vec3f(0.008, 0.020, 0.013);
  let midCol = vec3f(0.019, 0.048, 0.028);
  let canopyCol = vec3f(0.048, 0.104, 0.056);

  var col = mix(floorCol, midCol, smoothstep(-0.28, 0.06, el));
  col = mix(col, canopyCol, smoothstep(0.02, 0.42, el));

  // Sunward misty atmospheric scattering.
  let sunAlign = max(dot(rd, sunDir), 0.0);
  let sunMist = pow(sunAlign, 2.6) * 0.24 + pow(sunAlign, 9.0) * 0.34;
  col += vec3f(0.18, 0.24, 0.10) * sunMist * smoothstep(-0.22, 0.28, el);

  // Distant blurred cedar/fir trunks giving deep woodland silhouette layering.
  let trunkWave1 = sin(az * 7.5 + 0.8) * 0.5 + 0.5;
  let trunkWave2 = sin(az * 13.2 - 1.9 + el * 0.4) * 0.5 + 0.5;
  let trunkDark = smoothstep(0.74, 0.96, trunkWave1) * 0.36
    + smoothstep(0.80, 0.98, trunkWave2) * 0.22;
  col *= 1.0 - trunkDark * smoothstep(-0.18, 0.26, el);

  // Soft mid-ground mossy woodland mist layers.
  let mistN = noise3Grad(vec3f(az * 3.6, el * 4.4, time * 0.04)).x;
  col += vec3f(0.024, 0.058, 0.032) * mistN * smoothstep(-0.16, 0.14, el) * (1.0 - smoothstep(0.14, 0.38, el));

  // 22 out-of-focus optical canopy bokeh discs in the upper forest canopy.
  let screenP = vec2f((in.uv.x - 0.5) * aspect, 0.5 - in.uv.y);
  let camDrift = vec2f(-frame.cameraPos.x * 0.042 - frame.extra.x * 0.014, -frame.cameraPos.y * 0.028 + frame.extra.y * 0.010);

  for (var i: i32 = 0; i < 22; i += 1) {
    let fi = f32(i);
    let h = hash21(fi * 17.31 + 3.7);
    let h2 = hash21(fi * 31.17 + 11.4);

    // Distribute across upper canopy, avoiding the lower-left foreground rock.
    let bx = (h.x - 0.5) * 1.95 * max(aspect, 1.15)
      + sin(time * (0.14 + h2.x * 0.12) + fi * 1.7) * 0.018;
    let by = mix(-0.08, 0.54, pow(h.y, 0.78))
      + cos(time * (0.11 + h2.y * 0.10) + fi * 2.1) * 0.012;
    let depthParallax = mix(0.45, 1.15, h2.x);
    let center = vec2f(bx, by) + camDrift * depthParallax;
    let radius = mix(0.042, 0.165, h2.y * h2.y);

    let dist = length(screenP - center);
    if (dist < radius * 1.35) {
      let rn = dist / radius;
      let disc = 1.0 - smoothstep(0.76, 1.12, rn);
      // Subtle spherical aberration bright bokeh rim.
      let ring = smoothstep(0.55, 0.88, rn) * (1.0 - smoothstep(0.88, 1.08, rn));
      let bokehProfile = disc * 0.74 + ring * 0.42;

      // Color blend from golden-chartreuse sunlit gaps to emerald/teal sky peeks.
      let warmth = clamp(0.65 - (center.x / max(aspect, 1.0)) * 0.55 + (h2.x - 0.5) * 0.45, 0.0, 1.0);
      let emeraldPeek = vec3f(0.11, 0.34, 0.24);
      let skyPeek = vec3f(0.24, 0.48, 0.46);
      let goldenPeek = vec3f(0.74, 0.86, 0.32);
      var discCol = mix(emeraldPeek, skyPeek, h2.y * 0.55);
      discCol = mix(discCol, goldenPeek, warmth * 0.78);

      let shimmer = 0.84 + 0.16 * sin(time * (0.45 + h.x * 0.4) + fi * 2.3);
      let intensity = mix(0.12, 0.58, pow(h.y, 1.2)) * shimmer;
      col += discCol * bokehProfile * intensity;
    }
  }

  // Diagonal volumetric crepuscular sunbeams aligned with sunLight.direction.
  let rayAxis = normalize(vec2f(0.62, -0.78));
  let rayPerp = vec2f(-rayAxis.y, rayAxis.x);
  let pRay = screenP + camDrift * 0.65;
  let across = dot(pRay, rayPerp);
  let along = dot(pRay, rayAxis);

  let beam1 = exp(-sq((across + 0.32) * 4.2));
  let beam2 = exp(-sq((across - 0.04) * 5.6)) * 0.78;
  let beam3 = exp(-sq((across - 0.44) * 4.8)) * 0.55;
  let breath = 0.86 + 0.14 * sin(time * 0.32 + across * 4.0);
  let shaftFade = smoothstep(-0.85, 0.55, -along) * smoothstep(-0.35, 0.38, screenP.y + 0.15);
  let shafts = (beam1 + beam2 + beam3) * breath * shaftFade;
  col += vec3f(0.17, 0.22, 0.095) * shafts * 0.42;

  return vec4f(col, 1.0);
}
`;

/** Pass 2A: Cycles-relit wet fractured basalt rock with 3D procedural micro-detail & clearcoat. */
export const ROCK_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var anisoSampler: sampler;
@group(0) @binding(2) var linearSampler: sampler;
@group(0) @binding(3) var rockAlbedoRoughTex: texture_2d<f32>;
@group(0) @binding(4) var rockNormalTex: texture_2d<f32>;
@group(0) @binding(5) var rockGiSunTex: texture_2d<f32>;
@group(0) @binding(6) var rockGiSkyTex: texture_2d<f32>;
@group(0) @binding(7) var rockGiScreenTex: texture_2d<f32>;

@group(1) @binding(0) var<uniform> station: StationUniforms;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) norm: vec3f,
  @location(2) uv: vec2f,
}

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) localPos: vec3f,
  @location(2) uv: vec2f,
  @location(3) geoNorm: vec3f,
}

@vertex
fn vs_main(in: VsIn) -> VsOut {
  let c = station.cosSinSeed.x;
  let s = station.cosSinSeed.y;
  let worldPos = rotateY(in.pos, c, s) + station.originYaw.xyz;
  let worldNorm = normalize(rotateY(in.norm, c, s));

  var out: VsOut;
  out.clipPos = frame.viewProj * vec4f(worldPos, 1.0);
  out.worldPos = worldPos;
  out.localPos = in.pos;
  out.uv = in.uv;
  out.geoNorm = worldNorm;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let time = frame.cameraPos.w;
  let c = station.cosSinSeed.x;
  let s = station.cosSinSeed.y;

  let albedoRough = textureSample(rockAlbedoRoughTex, anisoSampler, in.uv);
  let bakedNormSample = textureSample(rockNormalTex, anisoSampler, in.uv).rgb;
  let giSunRaw = textureSample(rockGiSunTex, linearSampler, in.uv).rgb;
  let giSkyRaw = textureSample(rockGiSkyTex, linearSampler, in.uv).rgb;
  let giScreenRaw = textureSample(rockGiScreenTex, linearSampler, in.uv).rgb;

  let giSun = giSunRaw * giSunRaw * 3.5;
  let giSky = giSkyRaw * giSkyRaw * 1.5;
  let giScreen = giScreenRaw * giScreenRaw * 1.5;

  let bakedNormLocal = normalize(bakedNormSample * 2.0 - vec3f(1.0) + vec3f(0.0, 1e-5, 0.0));
  var n = normalize(rotateY(bakedNormLocal, c, s));

  // High-frequency 3D crystalline basalt micro-cracks & mineral grain (zero UV seams).
  let pSeed = in.localPos + vec3f(station.cosSinSeed.z * 3.7, 0.0, station.cosSinSeed.z * 2.1);
  let grainCoarse = noise3Grad(pSeed * 145.0);
  let grainFine = noise3Grad(pSeed * 480.0);
  let crackNoise = abs(grainCoarse.x - 0.5) * 2.0;
  let microCrack = 1.0 - smoothstep(0.0, 0.14, crackNoise);

  // Project procedural gradient onto surface tangent plane so normal stays clean.
  let rawPerturb = grainCoarse.yzw * 0.11 + grainFine.yzw * 0.075;
  let tangentPerturb = rawPerturb - n * dot(rawPerturb, n);
  n = normalize(n + tangentPerturb);

  let v = normalize(frame.cameraPos.xyz - in.worldPos);
  let sunDir = normalize(frame.sunDir.xyz);
  let ndv = max(dot(n, v), 0.001);

  // Wetness water-film distribution: damp in lower ledges, micro-cracks, and rainwater patches.
  let wetPatch = noise3Grad(pSeed * 8.5 + vec3f(1.4, 0.0, 2.7)).x;
  let ledgeWet = smoothstep(0.18, -0.04, in.localPos.y) * 0.55 + smoothstep(0.58, 0.94, n.y) * 0.35;
  let wetness = clamp(
    (smoothstep(0.32, 0.74, wetPatch) * 0.55 + ledgeWet * 0.55 + microCrack * 0.32)
      * (0.85 + station.tintParams.w * 0.3),
    0.18,
    0.96,
  );

  // Physical porosity darkening on wet basalt + micro-crack cavity shadowing.
  var albedo = srgbToLinear(albedoRough.rgb);
  albedo *= mix(0.86, 1.09, grainFine.x) * (1.0 - microCrack * 0.34);
  albedo *= mix(1.0, 0.56, wetness);

  let baseRough = clamp(albedoRough.a, 0.14, 0.96);
  let stoneRough = clamp(mix(baseRough, baseRough * 0.62, wetness) + (grainFine.x - 0.5) * 0.08, 0.10, 0.95);

  // Subtle dappled canopy sun-gobo breathing.
  let gobo = 0.93 + 0.07 * sin(time * 0.85 + in.localPos.x * 5.2 + in.localPos.z * 4.1 + station.lodParams.z);
  let sunGI = giSun * station.tintParams.rgb * gobo;
  let screenBounce = station.screenGlow.rgb * station.screenGlow.w * giScreen * 1.35;

  // Cycles-baked GI diffuse lighting.
  var color = albedo * (sunGI + giSky * 1.04 + screenBounce);

  // Sun visibility estimated from baked sun GI so crevices never get false direct specular.
  let sunLuma = dot(giSun, vec3f(0.2126, 0.7152, 0.0722));
  let sunVis = smoothstep(0.025, 0.38, sunLuma);
  let skyAo = clamp(dot(giSky, vec3f(0.28, 0.58, 0.14)) * 1.35, 0.10, 1.0);

  // Base basalt GGX sun specular + mineral mica crystalline glints.
  let sunRad = SUN_COLOR * frame.sunDir.w * station.tintParams.rgb * gobo * sunVis;
  let stoneSpec = evalGgxSpecular(n, v, sunDir, stoneRough, vec3f(0.04));

  // Thin wet water-film Clearcoat (F0 = 0.02, glossy 0.06 roughness on wet rock).
  let coatRough = mix(0.26, 0.06, wetness);
  let coatN = normalize(mix(n, normalize(rotateY(bakedNormLocal, c, s)), wetness * 0.35));
  let coatSpec = evalGgxSpecular(coatN, v, sunDir, coatRough, vec3f(0.022)) * wetness;

  // Crystalline mineral mica sparkle on sunlit wet facets.
  let micaCell = hash13(floor(pSeed * 680.0));
  let micaSparkle = smoothstep(0.972, 0.999, micaCell)
    * pow(max(dot(n, normalize(sunDir + v)), 0.0), 42.0)
    * sunVis * (0.4 + 0.6 * wetness) * 2.2;

  color += (stoneSpec * 0.85 + coatSpec * 1.35 + vec3f(micaSparkle)) * sunRad;

  // Forest canopy IBL reflection on wet basalt & clearcoat film.
  let refl = reflect(-v, coatN);
  let envCol = sampleForestEnv(refl, mix(stoneRough, coatRough, wetness * 0.75), time, sunDir);
  let fresnelWet = fresnelSchlick(ndv, vec3f(mix(0.032, 0.024, wetness)));
  color += envCol * fresnelWet * skyAo * mix(0.45, 1.30, wetness);

  // Glowing iPad screen specular sheen on adjacent wet stone ledges.
  let screenLuma = dot(giScreen, vec3f(0.333));
  color += station.screenGlow.rgb * station.screenGlow.w * screenLuma * fresnelWet * wetness * 1.6;

  // Seamlessly fade the outer skirt boundary into dark mossy woodland floor mist.
  let skirtDist = length(in.localPos.xz);
  let skirtFade = smoothstep(0.88, 1.19, skirtDist);
  let forestFloorMist = vec3f(0.008, 0.020, 0.013);
  color = mix(color, forestFloorMist, skirtFade);

  return vec4f(color, 1.0);
}
`;

/** Pass 2B: Official 12.9" Silver iPad Pro chassis, obsidian bezel, chamfer, antenna & hardware. */
export const IPAD_BODY_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(1) @binding(0) var<uniform> station: StationUniforms;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) norm: vec3f,
  @location(2) uv: vec2f,
  @location(3) matId: f32,
}

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) localPos: vec3f,
  @location(2) worldNorm: vec3f,
  @location(3) matId: f32,
}

@vertex
fn vs_main(in: VsIn) -> VsOut {
  let c = station.cosSinSeed.x;
  let s = station.cosSinSeed.y;
  let worldPos = rotateY(in.pos, c, s) + station.originYaw.xyz;
  let worldNorm = normalize(rotateY(in.norm, c, s));

  var out: VsOut;
  out.clipPos = frame.viewProj * vec4f(worldPos, 1.0);
  out.worldPos = worldPos;
  out.localPos = in.pos;
  out.worldNorm = worldNorm;
  out.matId = in.matId;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let time = frame.cameraPos.w;
  let sunDir = normalize(frame.sunDir.xyz);
  let v = normalize(frame.cameraPos.xyz - in.worldPos);
  var n = normalize(in.worldNorm);
  let mat = i32(round(in.matId));

  // Fine bead-blasted micro-anodized grain on CNC aluminum.
  let grain = noise3Grad(in.localPos * 950.0);

  var baseColor = vec3f(0.855, 0.865, 0.88);
  var metallic = 0.96;
  var roughness = 0.22;

  if (mat == 1) {
    // Piano-black obsidian cover glass bezel.
    baseColor = vec3f(0.0022, 0.0025, 0.0032);
    metallic = 0.0;
    roughness = 0.032;
  } else if (mat == 2) {
    // Bead-blasted Silver anodized CNC aluminum.
    baseColor = vec3f(0.865, 0.875, 0.892);
    metallic = 0.96;
    roughness = clamp(0.215 + (grain.x - 0.5) * 0.036, 0.16, 0.29);
    let p = grain.yzw * 0.016;
    n = normalize(n + (p - n * dot(p, n)));
  } else if (mat == 3) {
    // Diamond-cut mirror chamfer & polished Apple logo.
    baseColor = vec3f(0.89, 0.90, 0.92);
    metallic = 1.0;
    roughness = 0.045;
  } else if (mat == 4) {
    // Matte silver-grey antenna band.
    baseColor = vec3f(0.74, 0.75, 0.77);
    metallic = 0.06;
    roughness = 0.42;
  } else {
    // Dark graphite USB-C / speaker hardware.
    baseColor = vec3f(0.032, 0.035, 0.042);
    metallic = 0.35;
    roughness = 0.36;
  }

  let ndv = max(dot(n, v), 0.001);
  let ndl = max(dot(n, sunDir), 0.0);

  // Subtle ambient occlusion near the lower edge nestled into the cushion moss.
  let mossNestAo = smoothstep(0.035, 0.095, in.localPos.y) * 0.52 + 0.48;

  let f0 = mix(vec3f(0.042), baseColor, metallic);
  let kd = (1.0 - metallic) * baseColor;

  let sunRad = SUN_COLOR * frame.sunDir.w * station.tintParams.rgb * 0.72;
  let directDiff = (kd / PI) * ndl * sunRad * mossNestAo;
  let directSpec = evalGgxSpecular(n, v, sunDir, roughness, f0) * sunRad * mossNestAo;

  // Forest canopy diffuse fill + vibrant moss green ground bounce on lower aluminum bevels.
  let skyFill = mix(vec3f(0.025, 0.075, 0.030), vec3f(0.14, 0.24, 0.20), n.y * 0.5 + 0.5);
  let envDiff = kd * skyFill * mossNestAo;

  let refl = reflect(-v, n);
  let envCol = sampleForestEnv(refl, roughness, time, sunDir);
  let fresnel = fresnelSchlick(ndv, f0);
  // Energy-conserving roughness attenuation on metallic IBL.
  let envAtten = mix(1.0, 0.62, roughness);
  let envSpec = envCol * fresnel * envAtten * mix(0.70, 1.15, mossNestAo);

  // Subtle green moss bounce reflected on downward-facing aluminum edges.
  let mossBounce = vec3f(0.042, 0.145, 0.038) * smoothstep(0.15, -0.75, n.y) * metallic * 0.65;

  let col = directDiff + directSpec + envDiff + envSpec + mossBounce;
  return vec4f(col, 1.0);
}
`;

/** Pass 2C: Aspect-preserving Retina Tandem-OLED iPad display with iPadOS frame & AR glass. */
export const IPAD_SCREEN_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var anisoSampler: sampler;

@group(1) @binding(0) var<uniform> station: StationUniforms;

@group(2) @binding(0) var curSlideTex: texture_2d<f32>;
@group(2) @binding(1) var prevSlideTex: texture_2d<f32>;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) norm: vec3f,
  @location(2) uv: vec2f,
  @location(3) matId: f32,
}

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNorm: vec3f,
  @location(2) uv: vec2f,
}

@vertex
fn vs_main(in: VsIn) -> VsOut {
  let c = station.cosSinSeed.x;
  let s = station.cosSinSeed.y;
  let worldPos = rotateY(in.pos, c, s) + station.originYaw.xyz;
  let worldNorm = normalize(rotateY(in.norm, c, s));

  var out: VsOut;
  out.clipPos = frame.viewProj * vec4f(worldPos, 1.0);
  out.worldPos = worldPos;
  out.worldNorm = worldNorm;
  out.uv = in.uv;
  return out;
}

fn roundedBoxSdf(p: vec2f, halfSize: vec2f, radius: f32) -> f32 {
  let q = abs(p) - (halfSize - vec2f(radius));
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

// Fits a slide texture into the iPadOS inner content viewport with exact aspect ratio.
fn evalSlideLayer(
  tex: texture_2d<f32>,
  texAspect: f32,
  screenUv: vec2f,
  hasTex: f32,
  glowFallback: vec3f,
) -> vec3f {
  // Minimal iPadOS obsidian margins: top 3.2%, bottom 3.0% (Home Indicator), sides 1.4%.
  let padMin = vec2f(0.014, 0.032);
  let padMax = vec2f(0.986, 0.970);
  let innerSize = padMax - padMin;
  let innerAspect = SCREEN_ASPECT * (innerSize.x / innerSize.y);
  let safeAspect = max(texAspect, 0.1);

  // Compute exact aspect-preserving fitted rectangle inside [0, 1] inner coordinates.
  var fitSize = vec2f(1.0, 1.0);
  if (safeAspect > innerAspect) {
    fitSize.y = innerAspect / safeAspect;
  } else {
    fitSize.x = safeAspect / innerAspect;
  }

  let innerUv = (screenUv - padMin) / innerSize;
  let centered = innerUv - vec2f(0.5);
  let contentUv = centered / fitSize + vec2f(0.5);
  let clampedUv = clamp(contentUv, vec2f(0.001), vec2f(0.999));

  // Unconditional anisotropic texture sample preserves uniform control flow.
  let sharpSrgb = textureSample(tex, anisoSampler, clampedUv).rgb;
  let sharpLin = srgbToLinear(sharpSrgb);

  // Soft mip-blurred ambient echo for letterbox/pillarbox margins.
  let echoUv = clamp(screenUv, vec2f(0.02), vec2f(0.98));
  let e0 = srgbToLinear(textureSampleLevel(tex, anisoSampler, clamp(echoUv + vec2f(-0.07, -0.05), vec2f(0.01), vec2f(0.99)), 3.0).rgb);
  let e1 = srgbToLinear(textureSampleLevel(tex, anisoSampler, clamp(echoUv + vec2f(0.07, -0.05), vec2f(0.01), vec2f(0.99)), 3.0).rgb);
  let e2 = srgbToLinear(textureSampleLevel(tex, anisoSampler, clamp(echoUv + vec2f(-0.07, 0.05), vec2f(0.01), vec2f(0.99)), 3.0).rgb);
  let e3 = srgbToLinear(textureSampleLevel(tex, anisoSampler, clamp(echoUv + vec2f(0.07, 0.05), vec2f(0.01), vec2f(0.99)), 3.0).rgb);
  let ambientEcho = (e0 + e1 + e2 + e3) * 0.25;

  // Aspect-corrected rounded corner mask (~6px equivalent radius).
  let pMetric = vec2f(centered.x * innerAspect, centered.y);
  let halfMetric = vec2f(fitSize.x * 0.5 * innerAspect, fitSize.y * 0.5);
  let sdf = roundedBoxSdf(pMetric, halfMetric, 0.016);
  let contentMask = 1.0 - smoothstep(-0.0025, 0.0025, sdf);

  // Subtle dark obsidian backdrop with soft ambient screenshot echo.
  let obsidianBase = vec3f(0.0028, 0.0032, 0.0040) + ambientEcho * 0.042;
  let texComposite = mix(obsidianBase, sharpLin, contentMask);

  // Fallback softly glowing emerald-slate OLED state before media finishes decoding.
  let fallbackGrad = mix(vec3f(0.006, 0.012, 0.010), glowFallback * 0.22, smoothstep(1.0, 0.0, length(screenUv - vec2f(0.5))));
  return mix(fallbackGrad, texComposite, hasTex);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let time = frame.cameraPos.w;
  let sunDir = normalize(frame.sunDir.xyz);
  let n = normalize(in.worldNorm);
  let v = normalize(frame.cameraPos.xyz - in.worldPos);
  let ndv = max(dot(n, v), 0.001);

  let flags = u32(round(station.screenMeta.w));
  let hasCur = select(0.0, 1.0, (flags & 1u) != 0u);
  let hasPrev = select(0.0, 1.0, (flags & 2u) != 0u);
  let slideMix = smoothstep(0.0, 1.0, clamp(station.screenMeta.z, 0.0, 1.0));

  let curCol = evalSlideLayer(
    curSlideTex,
    station.screenMeta.x,
    in.uv,
    hasCur,
    station.screenGlow.rgb,
  );
  let prevCol = evalSlideLayer(
    prevSlideTex,
    station.screenMeta.y,
    in.uv,
    hasPrev,
    station.screenGlow.rgb,
  );

  var oled = select(curCol, mix(prevCol, curCol, slideMix), hasPrev > 0.5 && slideMix < 0.999);

  // Delicate translucent iPadOS Home Indicator pill at the bottom edge (width 22%, height 0.45%).
  let pillP = vec2f((in.uv.x - 0.5) * SCREEN_ASPECT, in.uv.y - 0.985);
  let pillHalf = vec2f(0.11 * SCREEN_ASPECT, 0.00225);
  let pillSdf = roundedBoxSdf(pillP, pillHalf, 0.00225);
  let pillMask = 1.0 - smoothstep(-0.0012, 0.0012, pillSdf);
  oled = mix(oled, vec3f(0.85, 0.87, 0.90), pillMask * 0.32);

  // Slight OLED edge vignette & Tandem-OLED luminance calibration for AgX Punchy.
  let edgeDist = max(abs(in.uv.x - 0.5) * 2.0, abs(in.uv.y - 0.5) * 2.0);
  let edgeMask = 1.0 - smoothstep(0.985, 1.0, edgeDist) * 0.25;
  let emitted = oled * (1.16 * edgeMask);

  // 2.5D Anti-Reflective (AR) purple-cyan coated cover glass reflecting overhead forest canopy.
  let f0Ar = vec3f(0.015, 0.013, 0.022);
  let fresnel = fresnelSchlick(ndv, f0Ar);
  let refl = reflect(-v, n);
  let canopyRefl = sampleForestEnv(refl, 0.045, time, sunDir);
  let sunGlint = evalGgxSpecular(n, v, sunDir, 0.038, f0Ar) * SUN_COLOR * frame.sunDir.w * 0.55;

  let finalCol = emitted + canopyRefl * fresnel * 0.72 + sunGlint;
  return vec4f(finalCol, 1.0);
}
`;

/** Pass 3A: 270,000 Botanical 3D Cushion Moss Shoots with whorled phyllids, SSS & screen bounce. */
export const MOSS_SHOOT_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var rockGiSunTex: texture_2d<f32>;
@group(0) @binding(3) var rockGiSkyTex: texture_2d<f32>;
@group(0) @binding(4) var rockGiScreenTex: texture_2d<f32>;
@group(0) @binding(5) var<storage, read> mossSpawns: array<MossSpawn>;

@group(1) @binding(0) var<uniform> station: StationUniforms;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) bladeNormal: vec3f,
  @location(2) bladeSide: vec3f,
  // x: t along shoot [0..1], y: u across blade [-1..1], z: seed, w: energyAlpha
  @location(3) bladeMeta: vec4f,
  @location(4) giSun: vec3f,
  @location(5) giSky: vec3f,
  @location(6) giScreen: vec3f,
  // x: dome, y: spawnSun, z: speciesShift, w: unused
  @location(7) mossProps: vec4f,
}

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VsOut {
  let shootsPerCluster = max(u32(station.lodParams.x), 1u);
  let spawnIdx = iid / shootsPerCluster;
  let subIdx = iid % shootsPerCluster;
  let spawn = mossSpawns[spawnIdx];

  let localBase = spawn.a.xyz;
  let localNorm = normalize(vec3f(spawn.a.w, spawn.b.xy));
  let uv = spawn.b.zw;
  let baseHeight = spawn.c.x;
  let dome = spawn.c.y;
  let spawnSun = spawn.c.z;
  let seed = spawn.c.w;

  // Deterministic per-shoot variation within the cushion cluster.
  let subF = f32(subIdx);
  let shootHash = hash21(seed * 731.7 + subF * 19.37 + station.cosSinSeed.z * 7.1);

  // Tangent basis on the rock surface for golden-angle Phyllotaxis cluster spread.
  let refAxis = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(localNorm.y) > 0.9);
  let tangU = normalize(cross(refAxis, localNorm));
  let tangV = cross(localNorm, tangU);

  let phi = subF * 2.3999632 + seed * TWO_PI;
  let clusterR = sqrt((subF + 0.45) / f32(shootsPerCluster)) * 0.0072;
  let jitterLocal = (tangU * cos(phi) + tangV * sin(phi)) * clusterR;

  let c = station.cosSinSeed.x;
  let s = station.cosSinSeed.y;
  let worldBase = rotateY(localBase + jitterLocal, c, s) + station.originYaw.xyz;
  let worldNorm = normalize(rotateY(localNorm, c, s));

  // Height feathers cleanly at colony fringes (dome < 0.38).
  let fringeScale = mix(0.28, 1.0, smoothstep(0.04, 0.42, dome));
  let shootH = baseHeight * mix(0.76, 1.28, shootHash.x) * fringeScale;

  // 9-vertex triangle-strip: 4 paired height tiers + 1 pointed apex (vid = 8).
  var t: f32 = 1.0;
  var sideSign: f32 = 0.0;
  if (vid < 8u) {
    let tier = vid / 2u;
    var tierT = array<f32, 4>(0.0, 0.30, 0.62, 0.85);
    t = tierT[tier];
    sideSign = select(1.0, -1.0, (vid & 1u) == 0u);
  }

  // Organic splay + upward gravitropism bend + gentle forest breeze sway.
  let splayAngle = phi + (shootHash.y - 0.5) * 1.15;
  let worldTangU = rotateY(tangU, c, s);
  let worldTangV = rotateY(tangV, c, s);
  let splayDir = normalize(worldTangU * cos(splayAngle) + worldTangV * sin(splayAngle));

  let startDir = normalize(worldNorm + splayDir * (0.28 + 0.24 * shootHash.y));
  let growDir = normalize(mix(startDir, vec3f(0.0, 1.0, 0.0), 0.32 + 0.36 * t));

  let time = frame.cameraPos.w;
  let breezePhase = time * 1.35 + worldBase.x * 9.0 + worldBase.z * 7.0 + seed * 4.5;
  let breeze = vec3f(sin(breezePhase), 0.0, cos(breezePhase * 0.83) * 0.65) * (0.0017 * t * t);

  let spinePos = worldBase + growDir * (shootH * t) + breeze;

  // Ribbon orientation: tilted between shoot radial plane and camera billboard so silhouettes stay lush from every angle.
  let toCam = normalize(frame.cameraPos.xyz - spinePos);
  let camSide = normalize(cross(growDir, toCam) + vec3f(1e-5, 0.0, 0.0));
  let naturalSide = normalize(cross(growDir, splayDir) + vec3f(0.0, 0.0, 1e-5));
  let sideAxis = normalize(mix(naturalSide, camSide, 0.58));

  // Tapered botanical blade half-width with sub-pixel minimum clamp + energy conservation.
  let baseHalfW = (0.00175 + 0.00085 * shootHash.y) * station.lodParams.y * mix(0.65, 1.0, fringeScale);
  let profileW = baseHalfW * (1.0 - pow(t, 1.45) * 0.78);

  let distCam = length(frame.cameraPos.xyz - spinePos);
  let pixelWorldSize = (2.0 * distCam * tan(frame.cameraRight.w * 0.5)) / max(frame.viewport.y, 1.0);
  let minHalfW = pixelWorldSize * 0.65;
  let clampedHalfW = max(profileW, minHalfW * select(0.0, 1.0, vid < 8u));
  let energyAlpha = select(1.0, clamp(profileW / max(clampedHalfW, 1e-6), 0.32, 1.0), vid < 8u);

  let finalPos = spinePos + sideAxis * (sideSign * clampedHalfW);
  let bladeNorm = normalize(mix(worldNorm, normalize(cross(sideAxis, growDir)), 0.55));

  // Decode Cycles GI once per shoot vertex (zero fragment texture fetches!).
  let sunRaw = textureSampleLevel(rockGiSunTex, linearSampler, uv, 0.0).rgb;
  let skyRaw = textureSampleLevel(rockGiSkyTex, linearSampler, uv, 0.0).rgb;
  let scrRaw = textureSampleLevel(rockGiScreenTex, linearSampler, uv, 0.0).rgb;

  var out: VsOut;
  out.clipPos = frame.viewProj * vec4f(finalPos, 1.0);
  out.worldPos = finalPos;
  out.bladeNormal = bladeNorm;
  out.bladeSide = sideAxis;
  out.bladeMeta = vec4f(t, sideSign, seed, energyAlpha);
  out.giSun = sunRaw * sunRaw * 3.5;
  out.giSky = skyRaw * skyRaw * 1.5;
  out.giScreen = scrRaw * scrRaw * 1.5;
  out.mossProps = vec4f(dome, spawnSun, shootHash.x + station.cosSinSeed.w, 0.0);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let t = clamp(in.bladeMeta.x, 0.0, 1.0);
  let u = clamp(in.bladeMeta.y, -1.0, 1.0);
  let seed = in.bladeMeta.z;
  let energyAlpha = clamp(in.bladeMeta.w, 0.0, 1.0);
  let dome = clamp(in.mossProps.x, 0.0, 1.0);
  let spawnSun = clamp(in.mossProps.y, 0.0, 1.0);
  let speciesShift = clamp(in.mossProps.z, 0.0, 1.0);

  // Botanical whorled phyllid serration along the shoot stem (4-5 leafy nodes tapering to a razor tip).
  let leafWave = fract(t * 4.5 + seed * 1.37);
  let phyllidNotch = 0.52 + 0.48 * sin(leafWave * PI) * smoothstep(0.0, 0.24, leafWave);
  let tipTaper = 1.0 - pow(clamp(t, 0.0, 1.0), 1.65);
  let stemSolid = smoothstep(0.24, 0.0, t) * 0.48;
  let halfEnvelope = max(tipTaper * phyllidNotch, stemSolid);

  let coverage = smoothstep(halfEnvelope, halfEnvelope - 0.22, abs(u)) * energyAlpha;
  if (coverage < 0.06) {
    discard;
  }

  let sunDir = normalize(frame.sunDir.xyz);
  let v = normalize(frame.cameraPos.xyz - in.worldPos);

  // 3D arched phyllid normal with central midrib ridge.
  let n = normalize(in.bladeNormal + in.bladeSide * (u * 0.62) + vec3f(0.0, 0.18 * t, 0.0));
  let ndl = max(dot(n, sunDir), 0.0);
  let ndv = max(dot(n, v), 0.001);

  // Inner/outer velvet cushion color palette: cool blue-spruce moss to warm olive-emerald.
  let peatBase = vec3f(0.007, 0.020, 0.008);
  let coolMoss = vec3f(0.032, 0.168, 0.036);
  let warmMoss = vec3f(0.078, 0.218, 0.024);
  let tipChlorophyll = vec3f(0.115, 0.285, 0.036);

  var leafCol = mix(coolMoss, warmMoss, speciesShift);
  leafCol = mix(leafCol, tipChlorophyll, smoothstep(0.45, 0.96, t) * 0.55);

  // Deep cushion self-occlusion at base (t = 0) opening into sunlit velvet at tips (t = 1).
  let cushionAo = mix(0.20, 1.0, pow(t, 0.68)) * mix(0.75, 1.06, dome);
  let albedo = mix(peatBase, leafCol, smoothstep(0.02, 0.52, t));

  let time = frame.cameraPos.w;
  let gobo = 0.93 + 0.07 * sin(time * 0.85 + in.worldPos.x * 5.0 + station.lodParams.z);
  let sunGI = in.giSun * station.tintParams.rgb * gobo;
  let screenBounce = station.screenGlow.rgb * station.screenGlow.w * in.giScreen * 1.48;

  // Diffuse irradiance weighted by cushion AO & phyllid orientation.
  let wrapNdl = max(dot(n, sunDir) * 0.65 + 0.35, 0.0);
  var color = albedo * (sunGI * (0.45 + 0.72 * wrapNdl) + in.giSky * 1.12 + screenBounce) * cushionAo;

  // Translucent jade-chartreuse subsurface scattering (SSS) on sunlit tips!
  let sunPower = dot(sunGI, vec3f(0.2126, 0.7152, 0.0722)) * 0.7 + spawnSun * 0.45;
  let backScatter = pow(max(dot(-v, sunDir), 0.0), 2.4) * 0.65 + 0.38;
  let thinEdge = 0.58 + 0.42 * abs(u);
  let sss = vec3f(0.36, 0.78, 0.085) * sunPower * pow(t, 1.55) * backScatter * thinEdge * 0.58;
  color += sss * station.tintParams.rgb;

  // Crisp wet leaf midrib specular sheen.
  let sunVis = smoothstep(0.03, 0.36, dot(in.giSun, vec3f(0.2126, 0.7152, 0.0722)));
  let midribMask = 1.0 - smoothstep(0.0, 0.45, abs(u));
  let spec = evalGgxSpecular(n, v, sunDir, 0.25, vec3f(0.036))
    * SUN_COLOR * frame.sunDir.w * sunVis * (0.55 + 0.65 * midribMask) * pow(t, 0.8);
  color += spec * 0.48;

  // Soft emerald canopy rim graze on velvet tips.
  let rim = pow5(1.0 - ndv) * pow(t, 1.3);
  color += vec3f(0.055, 0.145, 0.065) * rim * (0.35 + dot(in.giSky, vec3f(0.4)) * 0.8);
  // Subtle direct sun catch on phyllid crown tips.
  color += vec3f(0.18, 0.32, 0.05) * ndl * sunVis * pow(t, 2.2) * 0.22;

  return vec4f(color, coverage);
}
`;

/** Pass 3B: Slender reddish-amber sporophyte stalks + nodding sunlit spore capsules. */
export const SPOROPHYTE_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var rockGiSunTex: texture_2d<f32>;
@group(0) @binding(3) var rockGiSkyTex: texture_2d<f32>;
@group(0) @binding(4) var rockGiScreenTex: texture_2d<f32>;
@group(0) @binding(5) var<storage, read> mossSpawns: array<MossSpawn>;
@group(0) @binding(6) var<storage, read> stalkIndices: array<u32>;

@group(1) @binding(0) var<uniform> station: StationUniforms;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) stalkNormal: vec3f,
  // x: t [0..1], y: u [-1..1], z: isCapsule [0..1], w: energyAlpha
  @location(2) stalkInfo: vec4f,
  @location(3) giSun: vec3f,
  @location(4) giSky: vec3f,
  @location(5) giScreen: vec3f,
}

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VsOut {
  let spawnIdx = stalkIndices[iid];
  let spawn = mossSpawns[spawnIdx];

  let localBase = spawn.a.xyz;
  let localNorm = normalize(vec3f(spawn.a.w, spawn.b.xy));
  let uv = spawn.b.zw;
  let baseHeight = spawn.c.x;
  let seed = spawn.c.w;

  let c = station.cosSinSeed.x;
  let s = station.cosSinSeed.y;
  let worldBase = rotateY(localBase, c, s) + station.originYaw.xyz;
  let worldNorm = normalize(rotateY(localNorm, c, s));

  let h = hash21(seed * 913.1 + f32(iid) * 0.37);
  let stalkH = baseHeight * 2.15 + mix(0.008, 0.017, h.x);

  // 18-vertex triangle-strip: 9 tiers from base (0) to nodding capsule tip (8).
  let tier = vid / 2u;
  let sideSign = select(1.0, -1.0, (vid & 1u) == 0u);
  var tierT = array<f32, 9>(0.0, 0.22, 0.45, 0.66, 0.80, 0.84, 0.90, 0.96, 1.0);
  let t = tierT[tier];

  // Stalk rises gracefully then arches over at the capsule apex.
  let time = frame.cameraPos.w;
  let swayPhase = time * 1.45 + worldBase.x * 8.5 + worldBase.z * 6.5 + seed * 6.28;
  let sway = vec3f(sin(swayPhase), 0.0, cos(swayPhase * 0.82)) * (0.0032 * t * t);

  let archDir = normalize(vec3f(cos(h.y * TWO_PI) * 0.45 - 0.35, 0.0, sin(h.y * TWO_PI) * 0.45 - 0.2));
  let rise = normalize(mix(worldNorm, vec3f(0.0, 1.0, 0.0), 0.65));
  let droop = sq(max(t - 0.58, 0.0) / 0.42);
  let spinePos = worldBase
    + rise * (stalkH * t - droop * 0.0042)
    + archDir * (pow(t, 1.75) * 0.0075 + droop * 0.0038)
    + sway;

  let tangent = normalize(rise + archDir * (0.45 * t) - vec3f(0.0, droop * 0.65, 0.0));
  let toCam = normalize(frame.cameraPos.xyz - spinePos);
  let sideAxis = normalize(cross(tangent, toCam) + vec3f(1e-5, 0.0, 0.0));

  // Hairline 0.36 mm stalk expanding into a pear-shaped nodding spore capsule at t >= 0.84.
  var capsuleProfile = array<f32, 9>(0.00022, 0.00020, 0.00019, 0.00018, 0.00020, 0.00058, 0.00108, 0.00086, 0.00012);
  let desiredHalfW = capsuleProfile[tier] * mix(0.85, 1.2, h.x);

  // Akella silk-fibre rule: never thinner than 1 pixel; draw 1px wide and proportionally fainter.
  let distCam = length(frame.cameraPos.xyz - spinePos);
  let pixelWorldSize = (2.0 * distCam * tan(frame.cameraRight.w * 0.5)) / max(frame.viewport.y, 1.0);
  let minHalfW = pixelWorldSize * 0.55;
  let actualHalfW = max(desiredHalfW, minHalfW);
  let energyAlpha = clamp(desiredHalfW / max(actualHalfW, 1e-6), 0.16, 1.0);

  let finalPos = spinePos + sideAxis * (sideSign * actualHalfW);
  let isCapsule = smoothstep(0.81, 0.86, t);
  let cylNorm = normalize(toCam * 0.75 + sideAxis * (sideSign * 0.66));

  let sunRaw = textureSampleLevel(rockGiSunTex, linearSampler, uv, 0.0).rgb;
  let skyRaw = textureSampleLevel(rockGiSkyTex, linearSampler, uv, 0.0).rgb;
  let scrRaw = textureSampleLevel(rockGiScreenTex, linearSampler, uv, 0.0).rgb;

  var out: VsOut;
  out.clipPos = frame.viewProj * vec4f(finalPos, 1.0);
  out.worldPos = finalPos;
  out.stalkNormal = cylNorm;
  out.stalkInfo = vec4f(t, sideSign, isCapsule, energyAlpha);
  out.giSun = sunRaw * sunRaw * 3.5;
  out.giSky = skyRaw * skyRaw * 1.5;
  out.giScreen = scrRaw * scrRaw * 1.5;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let t = clamp(in.stalkInfo.x, 0.0, 1.0);
  let u = clamp(in.stalkInfo.y, -1.0, 1.0);
  let isCapsule = clamp(in.stalkInfo.z, 0.0, 1.0);
  let energyAlpha = clamp(in.stalkInfo.w, 0.0, 1.0);

  let edgeFade = 1.0 - smoothstep(0.62, 1.0, abs(u));
  let alpha = edgeFade * energyAlpha * smoothstep(0.0, 0.08, t);
  if (alpha < 0.02) {
    discard;
  }

  let sunDir = normalize(frame.sunDir.xyz);
  let v = normalize(frame.cameraPos.xyz - in.worldPos);
  let n = normalize(in.stalkNormal);
  let ndv = clamp(dot(n, v), 0.01, 1.0);

  // Reddish-amber translucent seta stalk topped by a golden-olive spore capsule.
  let setaCol = vec3f(0.32, 0.11, 0.035);
  let capsuleCol = vec3f(0.34, 0.44, 0.075);
  let albedo = mix(setaCol, capsuleCol, isCapsule);

  let sunLuma = dot(in.giSun, vec3f(0.2126, 0.7152, 0.0722));
  let screenBounce = station.screenGlow.rgb * station.screenGlow.w * in.giScreen * 1.1;

  var col = albedo * (in.giSun * 0.95 + in.giSky * 1.15 + screenBounce + vec3f(0.06, 0.10, 0.04));

  // Translucent sunlit rim glow on the nodding capsule.
  let rim = pow(1.0 - ndv, 2.2);
  let backSun = pow(max(dot(-v, sunDir), 0.0), 2.0) * 0.7 + 0.3;
  col += mix(vec3f(0.65, 0.28, 0.08), vec3f(0.85, 0.92, 0.22), isCapsule)
    * (0.35 + sunLuma * 0.95) * (rim * 0.85 + isCapsule * 0.45) * backSun;

  return vec4f(col, alpha);
}
`;

/** Pass 3C: Refractive water dewdrops (IOR = 1.333) with emerald caustics & HDR sun pearls. */
export const DEWDROP_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var rockGiSunTex: texture_2d<f32>;
@group(0) @binding(3) var rockGiSkyTex: texture_2d<f32>;
@group(0) @binding(4) var rockGiScreenTex: texture_2d<f32>;
@group(0) @binding(5) var<storage, read> mossSpawns: array<MossSpawn>;
@group(0) @binding(6) var<storage, read> dewIndices: array<u32>;

@group(1) @binding(0) var<uniform> station: StationUniforms;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) localQuad: vec2f,
  @location(1) worldPos: vec3f,
  @location(2) giSun: vec3f,
  @location(3) giSky: vec3f,
  @location(4) giScreen: vec3f,
  @location(5) dropMeta: vec2f,
}

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VsOut {
  let spawnIdx = dewIndices[iid];
  let spawn = mossSpawns[spawnIdx];

  let localBase = spawn.a.xyz;
  let localNorm = normalize(vec3f(spawn.a.w, spawn.b.xy));
  let uv = spawn.b.zw;
  let baseHeight = spawn.c.x;
  let dome = spawn.c.y;
  let seed = spawn.c.w;

  let c = station.cosSinSeed.x;
  let s = station.cosSinSeed.y;
  let worldBase = rotateY(localBase, c, s) + station.originYaw.xyz;
  let worldNorm = normalize(rotateY(localNorm, c, s));

  let h = hash21(seed * 641.3 + f32(iid) * 1.13);
  let fringeScale = mix(0.35, 1.0, smoothstep(0.05, 0.40, dome));
  let tipH = baseHeight * mix(0.85, 1.18, h.x) * fringeScale;

  let time = frame.cameraPos.w;
  let breezePhase = time * 1.35 + worldBase.x * 9.0 + worldBase.z * 7.0 + seed * 4.5;
  let breeze = vec3f(sin(breezePhase), 0.0, cos(breezePhase * 0.83) * 0.65) * 0.0017;

  let growDir = normalize(mix(worldNorm, vec3f(0.0, 1.0, 0.0), 0.55));
  let center = worldBase + growDir * tipH + breeze;

  let radius = mix(0.00055, 0.00128, h.y * h.y) * mix(0.7, 1.15, fringeScale);

  // Ensure tiny distant drops stay at least 1.2 pixels wide so HDR pearls survive rasterization.
  let distCam = length(frame.cameraPos.xyz - center);
  let pixelWorldSize = (2.0 * distCam * tan(frame.cameraRight.w * 0.5)) / max(frame.viewport.y, 1.0);
  let actualRadius = max(radius, pixelWorldSize * 0.85);

  var corners = array<vec2f, 4>(
    vec2f(-1.0, -1.0),
    vec2f(1.0, -1.0),
    vec2f(-1.0, 1.0),
    vec2f(1.0, 1.0),
  );
  let q = corners[vid];
  let worldPos = center
    + frame.cameraRight.xyz * (q.x * actualRadius)
    + frame.cameraUp.xyz * (q.y * actualRadius);

  let sunRaw = textureSampleLevel(rockGiSunTex, linearSampler, uv, 0.0).rgb;
  let skyRaw = textureSampleLevel(rockGiSkyTex, linearSampler, uv, 0.0).rgb;
  let scrRaw = textureSampleLevel(rockGiScreenTex, linearSampler, uv, 0.0).rgb;

  var out: VsOut;
  out.clipPos = frame.viewProj * vec4f(worldPos, 1.0);
  out.localQuad = q;
  out.worldPos = worldPos;
  out.giSun = sunRaw * sunRaw * 3.5;
  out.giSky = skyRaw * skyRaw * 1.5;
  out.giScreen = scrRaw * scrRaw * 1.5;
  out.dropMeta = vec2f(clamp(radius / max(actualRadius, 1e-6), 0.25, 1.0), spawn.c.z);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let r2 = dot(in.localQuad, in.localQuad);
  if (r2 >= 1.0) {
    discard;
  }
  let r = sqrt(r2);
  let edgeAlpha = (1.0 - smoothstep(0.84, 1.0, r)) * in.dropMeta.x;

  let zSphere = sqrt(max(1.0 - r2, 0.0));
  let v = normalize(frame.cameraPos.xyz - in.worldPos);
  let sunDir = normalize(frame.sunDir.xyz);

  // World-space analytical sphere normal for the refractive water droplet.
  let n = normalize(
    frame.cameraRight.xyz * in.localQuad.x
    + frame.cameraUp.xyz * in.localQuad.y
    + v * zSphere,
  );
  let ndv = max(zSphere, 0.001);

  // Water IOR = 1.333 -> F0 = 0.0204.
  let fresnel = 0.0204 + 0.9796 * pow5(1.0 - ndv);

  // Sun visibility from baked GI + spawn sun factor.
  let sunVis = clamp(dot(in.giSun, vec3f(0.28, 0.58, 0.14)) * 0.85 + in.dropMeta.y * 0.45, 0.05, 1.4);

  // Magnified inverted emerald moss caustic focused on the lower-opposite lobe from the sun.
  let sunInCam = vec2f(dot(sunDir, frame.cameraRight.xyz), dot(sunDir, frame.cameraUp.xyz));
  let causticCenter = -normalize(sunInCam + vec2f(0.0, 0.35)) * 0.42;
  let caustic = exp(-dot(in.localQuad - causticCenter, in.localQuad - causticCenter) * 4.8);
  let causticCol = vec3f(0.20, 0.72, 0.14) * caustic * (0.45 + sunVis * 1.25);

  // Dark internal refractive meniscus rim contrasting against the glowing core.
  let darkRim = smoothstep(0.58, 0.94, r);
  var col = mix(vec3f(0.015, 0.048, 0.022), vec3f(0.003, 0.009, 0.005), darkRim) + causticCol;

  // Crisp forest canopy & sky reflection on upper droplet curvature.
  let refl = reflect(-v, n);
  let envRefl = sampleForestEnv(refl, 0.04, frame.cameraPos.w, sunDir);
  col += envRefl * (fresnel * 1.85 + 0.08);

  // Pinpoint HDR sun specular highlight (> 5.5 HDR!) blooming into jewel-like bokeh pearls!
  let halfVec = normalize(sunDir + v);
  let ndh = max(dot(n, halfVec), 0.0);
  let pinpointSun = pow(ndh, 96.0) * 6.2 + pow(ndh, 18.0) * 0.65;
  col += SUN_COLOR * pinpointSun * sunVis * station.tintParams.rgb;

  // Screen bounce sparkle on dewdrops near the iPad bezel.
  col += station.screenGlow.rgb * station.screenGlow.w * in.giScreen * (0.45 + fresnel * 1.6);

  let alpha = clamp(edgeAlpha * (0.46 + fresnel * 0.54 + caustic * 0.35 + min(pinpointSun * 0.25, 0.5)), 0.0, 1.0);
  return vec4f(col, alpha);
}
`;

/** Pass 3D: 180 Drifting Sunlit Forest Spores & Pollen Motes in 3D space. */
export const SPORE_MOTE_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) localQuad: vec2f,
  @location(1) moteCol: vec3f,
  @location(2) alpha: f32,
}

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VsOut {
  let fi = f32(iid);
  let h1 = hash21(fi * 13.71 + 1.9);
  let h2 = hash21(fi * 29.43 + 7.3);
  let time = frame.cameraPos.w;

  // Anchor mote field smoothly around the camera's active focus region.
  let anchor = frame.cameraPos.xyz + frame.cameraForward.xyz * frame.cameraForward.w;

  let span = vec3f(2.4, 0.72, 1.6);
  let baseOffset = vec3f(
    (h1.x - 0.5) * span.x,
    mix(-0.04, 0.56, h1.y),
    (h2.x - 0.5) * span.z,
  );
  let drift = vec3f(
    sin(time * (0.22 + h2.y * 0.18) + fi * 1.9) * 0.085,
    cos(time * (0.19 + h1.x * 0.16) + fi * 2.7) * 0.042 + fract(time * 0.012 + h2.x) * 0.06,
    sin(time * (0.17 + h1.y * 0.14) + fi * 1.3) * 0.065,
  );

  // Wrap gently around anchor so gliding along the forest path flies through motes.
  let rawWorld = baseOffset + drift;
  let wrapped = vec3f(
    anchor.x + (fract((rawWorld.x - anchor.x) / span.x + 0.5) - 0.5) * span.x,
    anchor.y + baseOffset.y - 0.10 + drift.y,
    anchor.z + (fract((rawWorld.z - anchor.z) / span.z + 0.5) - 0.5) * span.z,
  );

  let distCam = length(frame.cameraPos.xyz - wrapped);
  let radius = mix(0.0012, 0.0036, h2.y * h2.y);

  var corners = array<vec2f, 4>(
    vec2f(-1.0, -1.0),
    vec2f(1.0, -1.0),
    vec2f(-1.0, 1.0),
    vec2f(1.0, 1.0),
  );
  let q = corners[vid];
  let worldPos = wrapped
    + frame.cameraRight.xyz * (q.x * radius)
    + frame.cameraUp.xyz * (q.y * radius);

  // Fade motes too close to the lens or far away; pulse softly as they cross sunbeams.
  let nearFade = smoothstep(0.18, 0.42, distCam);
  let pulse = 0.52 + 0.48 * sin(time * (0.75 + h1.x * 0.9) + fi * 3.1);
  let sunCatch = smoothstep(-0.6, 0.7, sin(wrapped.x * 2.3 + wrapped.y * 3.1 + 0.8));

  let moteCol = mix(vec3f(0.32, 0.62, 0.28), vec3f(1.55, 1.48, 0.72), sunCatch * 0.82);

  var out: VsOut;
  out.clipPos = frame.viewProj * vec4f(worldPos, 1.0);
  out.localQuad = q;
  out.moteCol = moteCol;
  out.alpha = nearFade * pulse * mix(0.18, 0.52, sunCatch);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let r2 = dot(in.localQuad, in.localQuad);
  if (r2 >= 1.0) {
    discard;
  }
  let soft = exp(-r2 * 3.4) * (1.0 - smoothstep(0.72, 1.0, sqrt(r2)));
  return vec4f(in.moteCol, soft * in.alpha);
}
`;

/** Pass 4: Physical Lens CoC Bokeh Depth of Field + Vignette + AgX Punchy Tone Map + Dither. */
export const POST_DOF_AGX_WGSL = /* wgsl */ `
${COMMON_WGSL}

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var hdrTex: texture_2d<f32>;
@group(0) @binding(3) var depthMsaaTex: texture_depth_multisampled_2d;

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  var p = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0),
  );
  let xy = p[vid];
  var out: VsOut;
  out.pos = vec4f(xy, 0.0, 1.0);
  out.uv = vec2f(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
  return out;
}

fn linearizeDepth(zNdc: f32, nearP: f32, farP: f32) -> f32 {
  return (nearP * farP) / max(farP - zNdc * (farP - nearP), 1e-4);
}

fn computeSignedCoc(depthM: f32, focalDist: f32, deadband: f32, apertureScale: f32, maxBlurPx: f32) -> f32 {
  let diff = depthM - focalDist;
  let absDiff = abs(diff);
  if (absDiff <= deadband) {
    return 0.0;
  }
  let excess = (absDiff - deadband) * sign(diff);
  let normCoc = clamp((excess / max(depthM, 0.08)) * apertureScale, -1.0, 1.0);
  return normCoc * maxBlurPx;
}

fn loadMinDepthPx(coord: vec2i, maxCoord: vec2i, nearP: f32, farP: f32) -> f32 {
  let c = clamp(coord, vec2i(0), maxCoord);
  let z0 = textureLoad(depthMsaaTex, c, 0);
  let z2 = textureLoad(depthMsaaTex, c, 2);
  return linearizeDepth(min(z0, z2), nearP, farP);
}

fn loadSingleDepthPx(coord: vec2i, maxCoord: vec2i, nearP: f32, farP: f32) -> f32 {
  let c = clamp(coord, vec2i(0), maxCoord);
  return linearizeDepth(textureLoad(depthMsaaTex, c, 0), nearP, farP);
}

// Interleaved gradient noise for banding-free 8-bit dither.
fn ignDither(pixel: vec2f) -> f32 {
  let n = fract(52.9829189 * fract(dot(pixel, vec2f(0.06711056, 0.00583715))));
  return (n - 0.5) / 255.0;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let dims = vec2f(frame.viewport.x, frame.viewport.y);
  let invDims = 1.0 / max(dims, vec2f(1.0));
  let maxCoord = vec2i(i32(dims.x) - 1, i32(dims.y) - 1);
  let centerPx = vec2i(clamp(in.uv * dims, vec2f(0.0), dims - vec2f(1.0)));

  let nearP = frame.viewport.w;
  let farP = frame.dofParams.x;
  let maxBlurPx = frame.dofParams.y;
  let deadband = frame.dofParams.z;
  let apertureScale = frame.dofParams.w;
  let focalDist = frame.cameraForward.w;

  let centerCol = textureSampleLevel(hdrTex, linearSampler, in.uv, 0.0).rgb;
  let centerDepth = loadMinDepthPx(centerPx, maxCoord, nearP, farP);
  let centerCoc = computeSignedCoc(centerDepth, focalDist, deadband, apertureScale, maxBlurPx);
  let absCenterCoc = abs(centerCoc);

  // 32-tap Golden-Angle Spiral Bokeh gather with strict foreground/background depth separation.
  // Sharp iPad edges (absCenterCoc == 0) NEVER pull background blur, while closer foreground
  // moss shoots can still softly feather over them.
  let gatherRadius = max(absCenterCoc, maxBlurPx * 0.58);
  let angleOffset = fract(52.9829189 * fract(dot(in.pos.xy, vec2f(0.06711056, 0.00583715)))) * TWO_PI;

  var accumCol = centerCol;
  var accumWeight = 1.0;

  var fgCol = vec3f(0.0);
  var fgWeight = 0.0;

  let goldenAngle = 2.39996323;
  for (var i: i32 = 0; i < 32; i += 1) {
    let fi = f32(i);
    let rFrac = sqrt((fi + 0.5) / 32.0);
    let tapRadiusPx = rFrac * gatherRadius;
    let theta = fi * goldenAngle + angleOffset;
    let offsetPx = vec2f(cos(theta), sin(theta)) * tapRadiusPx;
    let tapUv = clamp(in.uv + offsetPx * invDims, vec2f(0.0005), vec2f(0.9995));
    let tapPx = vec2i(tapUv * dims);

    let tapDepth = loadSingleDepthPx(tapPx, maxCoord, nearP, farP);
    let tapCoc = computeSignedCoc(tapDepth, focalDist, deadband, apertureScale, maxBlurPx);
    let tapAbsCoc = abs(tapCoc);

    // Foreground out-of-focus moss/drops overlapping behind objects.
    let isForeground = tapDepth < (centerDepth - 0.032) && tapCoc < -0.5;
    if (isForeground) {
      let fgMask = smoothstep(tapRadiusPx - 1.2, tapRadiusPx + 1.2, tapAbsCoc);
      if (fgMask > 0.001) {
        let tapRgb = textureSampleLevel(hdrTex, linearSampler, tapUv, 0.0).rgb;
        let luma = dot(tapRgb, vec3f(0.2126, 0.7152, 0.0722));
        let bokehBoost = 1.0 + smoothstep(1.1, 4.5, luma) * 1.45;
        let w = fgMask * bokehBoost;
        fgCol += tapRgb * w;
        fgWeight += w;
      }
    } else if (absCenterCoc > 0.35 && tapRadiusPx <= absCenterCoc + 0.8) {
      // Background / same-plane gather: reject sharp foreground taps so iPad bezels stay halo-free.
      let sameOrBg = smoothstep(centerDepth - 0.04, centerDepth + 0.015, tapDepth);
      let cocOverlap = smoothstep(tapRadiusPx - 1.5, tapRadiusPx + 1.5, max(tapAbsCoc, absCenterCoc * 0.72));
      let bgMask = sameOrBg * cocOverlap;
      if (bgMask > 0.001) {
        let tapRgb = textureSampleLevel(hdrTex, linearSampler, tapUv, 0.0).rgb;
        let luma = dot(tapRgb, vec3f(0.2126, 0.7152, 0.0722));
        let bokehBoost = 1.0 + smoothstep(1.1, 4.5, luma) * 1.55;
        let w = bgMask * bokehBoost;
        accumCol += tapRgb * w;
        accumWeight += w;
      }
    }
  }

  var color = accumCol / accumWeight;
  if (fgWeight > 0.001) {
    let fgBlend = clamp(fgWeight / (fgWeight + 6.5), 0.0, 0.92);
    color = mix(color, fgCol / fgWeight, fgBlend);
  }

  // Natural 58mm f/2.0 optical vignette.
  let vigDist = length((in.uv - vec2f(0.5)) * vec2f(1.38, 1.28));
  let vignette = 1.0 - smoothstep(0.42, 1.22, vigDist) * 0.24;
  color *= vignette;

  // Exact AgX Punchy filmic tone map + sRGB transfer (unless canvas is -srgb) + 1/255 dither.
  let tonemappedLin = agxTonemapLinear(color);
  var outRgb = select(linearToSrgb(tonemappedLin), tonemappedLin, frame.extra.w > 0.5);
  outRgb = clamp(outRgb + vec3f(ignDither(in.pos.xy)), vec3f(0.0), vec3f(1.0));

  return vec4f(outRgb, 1.0);
}
`;
