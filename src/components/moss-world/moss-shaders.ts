/**
 * WGSL for Moss World's top-down forest floor.
 *
 * The floor is two Cycles bakes per tile (`tools/blender/moss-floor-bake.py`):
 * the shade (sky only) in RGB and the sun's share in alpha. The floor pass adds
 * the sun back through a live canopy: sunflecks, the pinhole images of the sun
 * that slip through leaf gaps, soft-edged, stretched along the sun's azimuth and
 * drifting as the leaves sway. The screen pass lays each iPad's slide under the
 * baked frond mask, so moss in front of the glass stays in front.
 */

const FRAME_STRUCT = /* wgsl */ `
struct Frame {
  viewport: vec2f,
  cam: vec2f,
  scale: f32,
  time: f32,
  texelsPerPx: f32,
  lod: f32,
  tileH: f32,
  texW: f32,
  texH: f32,
  worldW: f32,
  worldH: f32,
  maxSky: f32,
  maxRatio: f32,
  previewReady: f32,
  slots: vec3f,
  exposure: f32,
  sunDir: vec2f,
  elong: f32,
  pointerX: f32,
  sunTint: vec3f,
  pointerY: f32,
  ambientTint: vec3f,
  sunGain: f32,
  st0: vec4f,
  st1: vec4f,
  screenHalf: vec2f,
  glow0: f32,
  glow1: f32,
  glowColor0: vec4f,
  glowColor1: vec4f,
  misc: vec4f,
};
`;

/** Float offsets into the frame uniform (kept in step with `Frame`). */
export const FRAME = {
  ambientTint: 28,
  cam: 2,
  elong: 22,
  exposure: 19,
  glow0: 42,
  glow1: 43,
  glowColor0: 44,
  glowColor1: 48,
  lod: 7,
  maxRatio: 14,
  maxSky: 13,
  misc: 52,
  pointerX: 23,
  pointerY: 27,
  previewReady: 15,
  scale: 4,
  screenHalf: 40,
  slots: 16,
  st0: 32,
  st1: 36,
  sunDir: 20,
  sunGain: 31,
  sunTint: 24,
  texelsPerPx: 6,
  texH: 10,
  texW: 9,
  tileH: 8,
  time: 5,
  viewport: 0,
  worldH: 12,
  worldW: 11,
} as const;
export const FRAME_FLOATS = 56;

const NOISE = /* wgsl */ `
fn hash3(p: vec2f) -> vec3f {
  let q = vec3f(
    dot(p, vec2f(127.1, 311.7)),
    dot(p, vec2f(269.5, 183.3)),
    dot(p, vec2f(419.2, 371.9))
  );
  return fract(sin(q) * 43758.5453);
}

fn hash1(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash1(i);
  let b = hash1(i + vec2f(1.0, 0.0));
  let c = hash1(i + vec2f(0.0, 1.0));
  let d = hash1(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

export const FLOOR_WGSL = /* wgsl */ `
${FRAME_STRUCT}
${NOISE}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var floorTex: texture_2d_array<f32>;
@group(0) @binding(2) var previewTex: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;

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

// One layer of sunflecks: soft sun images on a jittered grid, each gap
// opening and closing with the canopy and drifting a little as leaves sway.
fn flecks(p: vec2f, cell: f32, t: f32, seed: f32, density: f32, sway: f32) -> f32 {
  let g = p / cell;
  let id = floor(g);
  let f = g - id;
  var acc = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let o = vec2f(f32(i), f32(j));
      let h = hash3(id + o + vec2f(seed, seed * 1.7));
      let drift = vec2f(
        sin(t * (0.6 + 0.5 * h.x) + h.y * 6.2831),
        cos(t * (0.5 + 0.4 * h.y) + h.x * 6.2831)
      ) * sway;
      let c = o + 0.12 + 0.76 * h.xy + drift;
      let breathe = 0.16 * sin(t * (0.23 + 0.3 * h.z) + h.x * 37.0);
      let open = smoothstep(1.0 - density, 1.0 - density + 0.22, h.z + breathe);
      let r = 0.26 + 0.14 * fract(h.z * 7.13);
      let d = length(f - c);
      acc += open * (1.0 - smoothstep(r * 0.38, r, d));
    }
  }
  return acc;
}

fn canopy(world: vec2f, t: f32) -> f32 {
  let sd = frame.sunDir;
  let perp = vec2f(-sd.y, sd.x);
  let ptr = vec2f(frame.pointerX, frame.pointerY) * 10.0;
  let w = world + ptr;
  // Pinhole images of the sun are ellipses stretched along its azimuth.
  let q = vec2f(dot(w, sd) / frame.elong, dot(w, perp));
  let gust = 0.6 + 0.4 * sin(t * 0.17) * sin(t * 0.071 + 1.3);
  let clearing = smoothstep(0.25, 0.85, vnoise(world / 1150.0 + vec2f(t * 0.004, 0.0)));
  let dens = mix(0.34, 0.62, clearing);
  let a = flecks(q, 210.0, t, 3.1, dens, 0.05 * gust);
  let b = flecks(q + vec2f(71.0, 13.0), 128.0, t * 1.15, 7.7, dens * 0.9, 0.07 * gust);
  let c = flecks(q - vec2f(29.0, 53.0), 78.0, t * 1.3, 1.9, dens * 0.75, 0.09 * gust);
  let sum = a * 1.0 + b * 0.8 + c * 0.6;
  // Light leaking through thin leaves keeps the shade from going dead.
  return 0.05 + 0.95 * (1.0 - exp(-1.35 * sum));
}

fn motes(world: vec2f, t: f32, parallax: f32, cell: f32, seed: f32) -> f32 {
  // Spores hang above the moss, so they slide a little faster than it.
  var p = (world - frame.cam) * parallax + frame.cam;
  p += vec2f(t * 3.2, -t * 2.1) * (0.6 + parallax);
  let g = p / cell;
  let id = floor(g);
  let f = g - id;
  let h = hash3(id + vec2f(seed, seed * 0.37));
  if (h.z < 0.55) {
    return 0.0;
  }
  let c = 0.25 + 0.5 * h.xy + 0.1 * vec2f(sin(t * 0.43 + h.x * 21.0), cos(t * 0.37 + h.y * 17.0));
  let d = length((f - c) * cell);
  let size = 0.7 + 1.2 * fract(h.z * 13.1);
  let twinkle = 0.55 + 0.45 * sin(t * (1.3 + h.y) + h.x * 31.0);
  return exp(-d * d / (size * size)) * twinkle;
}

fn sampleFloor(world: vec2f) -> vec4f {
  let tileCount = frame.worldH / frame.tileH;
  let t = clamp(floor(world.y / frame.tileH), 0.0, tileCount - 1.0);
  let slot = t - 3.0 * floor(t / 3.0);
  var resident = 0.0;
  if (slot < 0.5) { resident = select(0.0, 1.0, abs(frame.slots.x - t) < 0.5); }
  else if (slot < 1.5) { resident = select(0.0, 1.0, abs(frame.slots.y - t) < 0.5); }
  else { resident = select(0.0, 1.0, abs(frame.slots.z - t) < 0.5); }
  let uv = vec2f(
    world.x * frame.texelsPerPx / frame.texW,
    (world.y - t * frame.tileH) * frame.texelsPerPx / frame.texH
  );
  let tile = textureSampleLevel(floorTex, samp, uv, i32(slot), frame.lod);
  let preview = textureSampleLevel(previewTex, samp, world / vec2f(frame.worldW, frame.worldH), 0.0);
  // The preview stores shade plus half the sun in RGB, no ratio.
  let fallback = vec4f(preview.rgb, sqrt(0.5 / frame.maxRatio) * frame.previewReady);
  return mix(fallback, tile, resident);
}

fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn screenGlow(world: vec2f, st: vec4f, strength: f32) -> f32 {
  let d = world - st.xy;
  let local = vec2f(d.x * st.z + d.y * st.w, -d.x * st.w + d.y * st.z);
  let q = abs(local) - frame.screenHalf;
  let outside = length(max(q, vec2f(0.0)));
  // Light pooling around the glass, nothing under it (the slide covers that).
  return strength * exp(-outside / 85.0) * step(0.0001, outside);
}

// AgX (Troy Sobotka), fitted by Benjamin Wrensch, with Blender's "Punchy" look.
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
  var v = inset * c;
  v = clamp(log2(max(v, vec3f(1e-10))), vec3f(-12.47393), vec3f(4.026069));
  v = (v + 12.47393) / 16.500999;
  v = agxContrast(v);
  // A milder Punchy (Blender's is power 1.35, saturation 1.4): moss is
  // already saturated, and the full look turned it neon.
  v = pow(max(v, vec3f(0.0)), vec3f(1.2));
  let l = luminance(v);
  v = l + 1.12 * (v - l);
  let outset = mat3x3f(
    vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
    vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
    vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116)
  );
  return clamp(outset * v, vec3f(0.0), vec3f(1.0));
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let frag = in.pos.xy;
  let world = frame.cam + (frag - frame.viewport * 0.5) / frame.scale;
  let t = frame.time;

  let s = sampleFloor(clamp(world, vec2f(0.5), vec2f(frame.worldW, frame.worldH) - 0.5));
  let sky = s.rgb * s.rgb * frame.maxSky;
  let ratio = s.a * s.a * frame.maxRatio;
  var sunRgb = sky * frame.sunTint;
  sunRgb *= ratio * luminance(sky) / max(luminance(sunRgb), 1e-5);

  let light = canopy(world, t);
  var color = sky * frame.ambientTint + sunRgb * light * frame.sunGain;

  // Each lit screen warms the moss around it.
  let g = screenGlow(world, frame.st0, frame.glow0) * frame.glowColor0.rgb
        + screenGlow(world, frame.st1, frame.glow1) * frame.glowColor1.rgb;
  color += sky * g * 2.6;

  // A faint veil where shafts cross the air above the floor.
  let veil = smoothstep(0.25, 1.0, light) * frame.misc.y;
  color += frame.sunTint * veil * 0.012;

  // Spores and dust drifting through the light.
  let m = motes(world, t, 1.18, 64.0, 11.0) + 0.7 * motes(world, t * 0.8, 1.32, 92.0, 27.0);
  color += vec3f(1.0, 0.93, 0.74) * m * (0.04 + 1.6 * light * light) * frame.misc.y;

  // Outside the strip: deep humus.
  let edge = min(min(world.x, frame.worldW - world.x), min(world.y, frame.worldH - world.y));
  color *= smoothstep(-40.0, 40.0, edge);

  var out = agx(color * frame.exposure);

  // Soft lens falloff toward the corners.
  let n = (frag / frame.viewport) * 2.0 - 1.0;
  out *= mix(1.0, 0.72, smoothstep(0.55, 1.45, length(n * vec2f(0.9, 1.0))));

  // Dither against banding in the deep greens.
  out += (hash1(frag + fract(t) * 91.0) - 0.5) / 255.0;
  return vec4f(out, 1.0);
}
`;

export const SCREEN_WGSL = /* wgsl */ `
${FRAME_STRUCT}

struct Station {
  center: vec2f,
  cosR: f32,
  sinR: f32,
  half: vec2f,
  slideMix: f32,
  brightness: f32,
  maskRect: vec4f,
  maskUv: vec2f,
  maskLayer: f32,
  reflectKeep: f32,
  fitCur: vec2f,
  fitPrev: vec2f,
};

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var maskTex: texture_2d_array<f32>;
@group(0) @binding(2) var samp: sampler;
@group(1) @binding(0) var<uniform> station: Station;
@group(1) @binding(1) var curTex: texture_2d<f32>;
@group(1) @binding(2) var prevTex: texture_2d<f32>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0)
  );
  let local = corners[i] * (station.half + 3.0);
  let world = station.center + vec2f(
    local.x * station.cosR - local.y * station.sinR,
    local.x * station.sinR + local.y * station.cosR
  );
  let px = (world - frame.cam) * frame.scale / (frame.viewport * 0.5);
  var o: VOut;
  o.pos = vec4f(px.x, -px.y, 0.0, 1.0);
  o.world = world;
  return o;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let d = in.world - station.center;
  let local = vec2f(d.x * station.cosR + d.y * station.sinR, -d.x * station.sinR + d.y * station.cosR);
  let uv = local / station.half * 0.5 + 0.5;
  let cur = textureSample(curTex, samp, (uv - 0.5) * station.fitCur + 0.5).rgb;
  let prev = textureSample(prevTex, samp, (uv - 0.5) * station.fitPrev + 0.5).rgb;
  let muv = (in.world - station.maskRect.xy) / station.maskRect.zw * station.maskUv;
  let coverage = textureSampleLevel(maskTex, samp, muv, i32(station.maskLayer), 0.0).r;
  // Anti-aliased edge of the active area (the mask already carries the glass).
  let aa = 1.0 / frame.scale;
  let q = abs(local) - station.half;
  let inside = 1.0 - smoothstep(-aa, aa, max(q.x, q.y));
  let m = coverage * inside;
  let content = mix(prev, cur, station.slideMix) * station.brightness;
  // Premultiplied: the slide glows, the glass keeps a little of its reflection.
  return vec4f(content * m, m * (1.0 - station.reflectKeep));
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
