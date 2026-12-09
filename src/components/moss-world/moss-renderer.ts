import mossPedestalUrl from "@/assets/moss-world/moss-pedestal.bin?url";
import rockAlbedoRoughUrl from "@/assets/moss-world/rock-albedo-rough.webp?no-inline";
import rockGiScreenUrl from "@/assets/moss-world/rock-gi-screen.webp?no-inline";
import rockGiSkyUrl from "@/assets/moss-world/rock-gi-sky.webp?no-inline";
import rockGiSunUrl from "@/assets/moss-world/rock-gi-sun.webp?no-inline";
import rockNormalUrl from "@/assets/moss-world/rock-normal.webp?no-inline";
import { compileShader, getGpu } from "@/components/lighting/gpu";
import {
  CANOPY_BACKDROP_WGSL,
  DEWDROP_WGSL,
  IPAD_BODY_WGSL,
  IPAD_SCREEN_WGSL,
  MIPMAP_BLIT_WGSL,
  MIPMAP_NORMAL_WGSL,
  MOSS_SHOOT_WGSL,
  POST_DOF_AGX_WGSL,
  ROCK_WGSL,
  SPORE_MOTE_WGSL,
  SPOROPHYTE_WGSL,
} from "./moss-shaders";

export interface MossSlideSource {
  glowColor: readonly [number, number, number];
  image?: ImageBitmap | HTMLImageElement | null;
  video?: HTMLVideoElement | null;
}

export interface MossRenderFrameState {
  /** Subtle normalized pointer [-1, 1] for gentle macro camera parallax. */
  pointerX: number;
  pointerY: number;
  /** Slide crossfade [0..1] on the active station when flipping between 2 slides (1 = fully current, 0 = previous). */
  slideMix?: number;
  /** Continuous station position in [0, 8], e.g. 0.0 = station 0, 1.35 = gliding between 1 and 2. */
  stationProgress: number;
  /** Elapsed seconds for subtle breeze & canopy shimmer. */
  timeSeconds: number;
}

export interface MossScreenHit {
  stationIndex: number;
  u: number;
  v: number;
}

export interface MossRenderer {
  readonly canvas: HTMLCanvasElement;
  captureFrameBitmap: (
    state: MossRenderFrameState
  ) => Promise<ImageBitmap | null>;
  destroy: () => void;
  hitTestScreen: (
    xNorm: number,
    yNorm: number,
    state: MossRenderFrameState
  ) => MossScreenHit | null;
  render: (state: MossRenderFrameState) => void;
  resize: (widthCss: number, heightCss: number, dpr: number) => void;
  setStationMedia: (
    stationIndex: number,
    current: MossSlideSource,
    previous?: MossSlideSource | null
  ) => void;
}

// ---------------------------------------------------------------------------
// Pre-combined WebGPU spec usage & stage bitmasks (TypeScript DOM lib omits
// the GPUBufferUsage / GPUTextureUsage / GPUShaderStage namespaces).
// ---------------------------------------------------------------------------
/** GPUBufferUsage.INDEX | COPY_DST */
const BUF_INDEX_COPY = 0x18;
/** GPUBufferUsage.VERTEX | COPY_DST */
const BUF_VERTEX_COPY = 0x28;
/** GPUBufferUsage.UNIFORM | COPY_DST */
const BUF_UNIFORM_COPY = 0x48;
/** GPUBufferUsage.STORAGE | COPY_DST */
const BUF_STORAGE_COPY = 0x88;

/** GPUTextureUsage.COPY_DST | TEXTURE_BINDING */
const TEX_SAMPLE_COPY = 0x06;
/** GPUTextureUsage.RENDER_ATTACHMENT */
const TEX_RENDER_ONLY = 0x10;
/** GPUTextureUsage.TEXTURE_BINDING | RENDER_ATTACHMENT */
const TEX_TARGET_SAMPLE = 0x14;
/** GPUTextureUsage.COPY_DST | TEXTURE_BINDING | RENDER_ATTACHMENT */
const TEX_MIP_RENDER = 0x16;

/** GPUShaderStage.VERTEX */
const STAGE_VERTEX = 0x1;
/** GPUShaderStage.FRAGMENT */
const STAGE_FRAGMENT = 0x2;
/** GPUShaderStage.VERTEX | FRAGMENT */
const STAGE_VF = 0x3;

// ---------------------------------------------------------------------------
// Exact asset & scene constants from `src/assets/moss-world/manifest.json`.
// ---------------------------------------------------------------------------
const BINARY_BYTE_LENGTH = 3_550_528;

const ROCK_VERT_OFFSET = 0;
const ROCK_VERT_BYTES = 664_800;
const ROCK_VERT_STRIDE = 32;

const ROCK_IDX_OFFSET = 664_800;
const ROCK_IDX_BYTES = 176_784;
const ROCK_IDX_COUNT = 88_392;

const IPAD_VERT_OFFSET = 841_584;
const IPAD_VERT_BYTES = 456_696;
const IPAD_VERT_STRIDE = 36;

const IPAD_IDX_OFFSET = 1_298_288;
const IPAD_IDX_BYTES = 92_226;
const IPAD_IDX_PADDED_BYTES = 92_228;
const IPAD_IDX_COUNT = 46_113;
const IPAD_SCREEN_IDX_OFFSET = 0;
const IPAD_SCREEN_IDX_COUNT = 558;
const IPAD_BODY_IDX_OFFSET = 558;
const IPAD_BODY_IDX_COUNT = IPAD_IDX_COUNT - IPAD_SCREEN_IDX_COUNT;

const MOSS_SPAWN_OFFSET = 1_390_528;
const MOSS_SPAWN_BYTES = 2_160_000;
const MOSS_SPAWN_COUNT = 45_000;
const MOSS_SPAWN_FLOATS = 12;

const HERO_SHOOTS_PER_CLUSTER = 6;
const NEIGHBOR_SHOOTS_PER_CLUSTER = 2;
const MOSS_SHOOT_VERTS = 9;
const SPOROPHYTE_VERTS = 18;
const SPORE_MOTE_COUNT = 180;

const SCREEN_CENTER: Vec3 = [0, 0.135, 0.02];
const SCREEN_NORMAL: Vec3 = [-0.061_591, 0.469_472, 0.880_797];
const SCREEN_RIGHT: Vec3 = [0.997_564, 0, 0.069_756];
const SCREEN_UP: Vec3 = [0.032_749, 0.882_948, -0.468_328];
const SCREEN_HALF_W = 0.130_48;
const SCREEN_HALF_H = 0.098_648;
const SCREEN_ASPECT = SCREEN_HALF_W / SCREEN_HALF_H;

const SUN_DIRECTION: Vec3 = [-0.580_232, 0.720_288, -0.380_152];
const SUN_STRENGTH = 4.8;

const HERO_CAM_POS: Vec3 = [-0.042, 0.345, 0.935];
const HERO_CAM_TARGET: Vec3 = [0.068, 0.125, 0.01];
const FOV_Y_RAD = (21.9542 * Math.PI) / 180;
const NEAR_PLANE = 0.05;
const FAR_PLANE = 16.0;
const DOF_DEADBAND_M = 0.052;
const DOF_APERTURE_SCALE = 2.65;

const STATION_COUNT = 9;
const MAX_VISIBLE_STATIONS = 3;
const MAX_RENDER_DPR = 2;
const FRAME_UNIFORM_FLOATS = 64;
const STATION_UNIFORM_FLOATS = 24;

type Vec3 = readonly [number, number, number];
type MutVec3 = [number, number, number];

interface StationTransform {
  cosYaw: number;
  goboPhase: number;
  heroPos: Vec3;
  heroTarget: Vec3;
  index: number;
  mossWarmth: number;
  origin: Vec3;
  screenCenter: Vec3;
  screenNormal: Vec3;
  screenRight: Vec3;
  screenUp: Vec3;
  sinYaw: number;
  sunTint: Vec3;
  wetnessBoost: number;
  yaw: number;
}

interface SlideTextureSlot {
  aspect: number;
  hasContent: boolean;
  height: number;
  lastVideoTime: number;
  source: MossSlideSource | null;
  texture: GPUTexture | null;
  width: number;
}

interface StationMediaState {
  bindGroup: GPUBindGroup | null;
  bindGroupDirty: boolean;
  current: SlideTextureSlot;
  previous: SlideTextureSlot;
}

interface EvaluatedCamera {
  aspect: number;
  focalDist: number;
  forward: Vec3;
  invViewProj: Float32Array;
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  viewProj: Float32Array;
}

// ---------------------------------------------------------------------------
// Pure 3D math helpers (right-handed Y-up, WebGPU clip Z in [0, 1]).
// ---------------------------------------------------------------------------
const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const rotateY = (v: Vec3, cosYaw: number, sinYaw: number): Vec3 => [
  v[0] * cosYaw + v[2] * sinYaw,
  v[1],
  -v[0] * sinYaw + v[2] * cosYaw,
];

const add3 = (a: Vec3, b: Vec3): Vec3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];

const sub3 = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];

const dot3 = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const normalize3 = (v: Vec3): Vec3 => {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
};

const catmullRomChannel = (
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number => {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
};

const catmullRom3 = (
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  t: number
): MutVec3 => [
  catmullRomChannel(p0[0], p1[0], p2[0], p3[0], t),
  catmullRomChannel(p0[1], p1[1], p2[1], p3[1], t),
  catmullRomChannel(p0[2], p1[2], p2[2], p3[2], t),
];

const writeLookAt = (
  out: Float32Array,
  eye: Vec3,
  right: Vec3,
  up: Vec3,
  forward: Vec3
): void => {
  // Column-major view matrix transforming world -> right-handed view (-Z forward).
  out[0] = right[0];
  out[1] = up[0];
  out[2] = -forward[0];
  out[3] = 0;

  out[4] = right[1];
  out[5] = up[1];
  out[6] = -forward[1];
  out[7] = 0;

  out[8] = right[2];
  out[9] = up[2];
  out[10] = -forward[2];
  out[11] = 0;

  out[12] = -dot3(right, eye);
  out[13] = -dot3(up, eye);
  out[14] = dot3(forward, eye);
  out[15] = 1;
};

const writePerspectiveWebGpu = (
  out: Float32Array,
  fovYRad: number,
  aspect: number,
  near: number,
  far: number
): void => {
  const f = 1 / Math.tan(fovYRad * 0.5);
  const invRange = 1 / (near - far);
  out.fill(0);
  out[0] = f / Math.max(aspect, 0.1);
  out[5] = f;
  out[10] = far * invRange;
  out[11] = -1;
  out[14] = near * far * invRange;
};

const multiplyMat4 = (
  out: Float32Array,
  a: Float32Array,
  b: Float32Array
): void => {
  for (let col = 0; col < 4; col += 1) {
    const b0 = b[col * 4] ?? 0;
    const b1 = b[col * 4 + 1] ?? 0;
    const b2 = b[col * 4 + 2] ?? 0;
    const b3 = b[col * 4 + 3] ?? 0;
    out[col * 4] =
      (a[0] ?? 0) * b0 +
      (a[4] ?? 0) * b1 +
      (a[8] ?? 0) * b2 +
      (a[12] ?? 0) * b3;
    out[col * 4 + 1] =
      (a[1] ?? 0) * b0 +
      (a[5] ?? 0) * b1 +
      (a[9] ?? 0) * b2 +
      (a[13] ?? 0) * b3;
    out[col * 4 + 2] =
      (a[2] ?? 0) * b0 +
      (a[6] ?? 0) * b1 +
      (a[10] ?? 0) * b2 +
      (a[14] ?? 0) * b3;
    out[col * 4 + 3] =
      (a[3] ?? 0) * b0 +
      (a[7] ?? 0) * b1 +
      (a[11] ?? 0) * b2 +
      (a[15] ?? 0) * b3;
  }
};

const invertMat4 = (out: Float32Array, m: Float32Array): boolean => {
  const a00 = m[0] ?? 0;
  const a01 = m[1] ?? 0;
  const a02 = m[2] ?? 0;
  const a03 = m[3] ?? 0;
  const a10 = m[4] ?? 0;
  const a11 = m[5] ?? 0;
  const a12 = m[6] ?? 0;
  const a13 = m[7] ?? 0;
  const a20 = m[8] ?? 0;
  const a21 = m[9] ?? 0;
  const a22 = m[10] ?? 0;
  const a23 = m[11] ?? 0;
  const a30 = m[12] ?? 0;
  const a31 = m[13] ?? 0;
  const a32 = m[14] ?? 0;
  const a33 = m[15] ?? 0;

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  const det =
    b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-12) {
    return false;
  }
  const invDet = 1 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * invDet;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * invDet;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * invDet;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * invDet;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * invDet;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * invDet;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * invDet;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * invDet;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * invDet;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * invDet;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * invDet;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * invDet;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * invDet;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * invDet;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * invDet;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * invDet;
  return true;
};

const unprojectPoint = (
  invViewProj: Float32Array,
  ndcX: number,
  ndcY: number,
  ndcZ: number
): Vec3 => {
  const x =
    (invViewProj[0] ?? 0) * ndcX +
    (invViewProj[4] ?? 0) * ndcY +
    (invViewProj[8] ?? 0) * ndcZ +
    (invViewProj[12] ?? 0);
  const y =
    (invViewProj[1] ?? 0) * ndcX +
    (invViewProj[5] ?? 0) * ndcY +
    (invViewProj[9] ?? 0) * ndcZ +
    (invViewProj[13] ?? 0);
  const z =
    (invViewProj[2] ?? 0) * ndcX +
    (invViewProj[6] ?? 0) * ndcY +
    (invViewProj[10] ?? 0) * ndcZ +
    (invViewProj[14] ?? 0);
  const w =
    (invViewProj[3] ?? 0) * ndcX +
    (invViewProj[7] ?? 0) * ndcY +
    (invViewProj[11] ?? 0) * ndcZ +
    (invViewProj[15] ?? 0);
  const invW = Math.abs(w) > 1e-8 ? 1 / w : 1;
  return [x * invW, y * invW, z * invW];
};

// ---------------------------------------------------------------------------
// 9-Station Organic Woodland Trail Layout
// ---------------------------------------------------------------------------
const buildStations = (): readonly StationTransform[] => {
  const stations: StationTransform[] = [];
  for (let i = 0; i < STATION_COUNT; i += 1) {
    const x = i * 1.12;
    const y = 0.04 * Math.sin(i * 1.3);
    const z = -i * 0.44 + 0.16 * Math.sin(i * 0.9);
    const yaw = i === 0 ? 0 : 0.048 * Math.sin(i * 1.65);
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const origin: Vec3 = [x, y, z];

    const heroPos = add3(rotateY(HERO_CAM_POS, cosYaw, sinYaw), origin);
    const heroTarget = add3(rotateY(HERO_CAM_TARGET, cosYaw, sinYaw), origin);
    const screenCenter = add3(rotateY(SCREEN_CENTER, cosYaw, sinYaw), origin);
    const screenNormal = normalize3(rotateY(SCREEN_NORMAL, cosYaw, sinYaw));
    const screenRight = normalize3(rotateY(SCREEN_RIGHT, cosYaw, sinYaw));
    const screenUp = normalize3(rotateY(SCREEN_UP, cosYaw, sinYaw));

    const warmth = Math.sin(i * 2.1 + 0.35);
    const sunTint: Vec3 = [1 + warmth * 0.045, 1.0, 1 - warmth * 0.045];
    const mossWarmth = 0.14 * Math.sin(i * 1.9 + 0.5);
    const goboPhase = i * 1.37;
    const wetnessBoost = 0.8 + 0.35 * (0.5 + 0.5 * Math.cos(i * 2.3));

    stations.push({
      cosYaw,
      goboPhase,
      heroPos,
      heroTarget,
      index: i,
      mossWarmth,
      origin,
      screenCenter,
      screenNormal,
      screenRight,
      screenUp,
      sinYaw,
      sunTint,
      wetnessBoost,
      yaw,
    });
  }
  return stations;
};

const STATIONS = buildStations();

const getSplinePoint = (points: readonly Vec3[], index: number): Vec3 => {
  if (index < 0) {
    const [p0, p1] = points;
    if (p0 && p1) {
      return [2 * p0[0] - p1[0], 2 * p0[1] - p1[1], 2 * p0[2] - p1[2]];
    }
  }
  if (index >= points.length) {
    const pn = points.at(-1);
    const pn1 = points.at(-2);
    if (pn && pn1) {
      return [2 * pn[0] - pn1[0], 2 * pn[1] - pn1[1], 2 * pn[2] - pn1[2]];
    }
  }
  return points[clamp(index, 0, points.length - 1)] ?? [0, 0, 0];
};

const HERO_POSITIONS: readonly Vec3[] = STATIONS.map((s) => s.heroPos);
const HERO_TARGETS: readonly Vec3[] = STATIONS.map((s) => s.heroTarget);

// ---------------------------------------------------------------------------
// Asset fetching & GPU straight-alpha mipmap generator
// ---------------------------------------------------------------------------
const fetchArrayBuffer = async (
  url: string,
  signal?: AbortSignal
): Promise<ArrayBuffer> => {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url} (${response.status})`);
  }
  return response.arrayBuffer();
};

const fetchImageBitmap = async (
  url: string,
  signal?: AbortSignal
): Promise<ImageBitmap> => {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url} (${response.status})`);
  }
  const blob = await response.blob();
  return createImageBitmap(blob, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
};

const getMipCount = (width: number, height: number): number =>
  Math.floor(Math.log2(Math.max(1, Math.max(width, height)))) + 1;

const getSourceDimensions = (
  source: ImageBitmap | HTMLImageElement | HTMLVideoElement
): { height: number; width: number } => {
  if ("videoWidth" in source) {
    return { height: source.videoHeight, width: source.videoWidth };
  }
  if ("naturalWidth" in source) {
    return {
      height: source.naturalHeight || source.height,
      width: source.naturalWidth || source.width,
    };
  }
  return { height: source.height, width: source.width };
};

interface MipmapGenerator {
  generate: (
    texture: GPUTexture,
    width: number,
    height: number,
    isNormalMap: boolean
  ) => void;
}

const createMipmapGenerator = async (
  device: GPUDevice,
  linearSampler: GPUSampler
): Promise<MipmapGenerator> => {
  const [blitModule, normalModule] = await Promise.all([
    compileShader(device, MIPMAP_BLIT_WGSL),
    compileShader(device, MIPMAP_NORMAL_WGSL),
  ]);

  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        texture: { sampleType: "float" },
        visibility: STAGE_FRAGMENT,
      },
      {
        binding: 1,
        sampler: { type: "filtering" },
        visibility: STAGE_FRAGMENT,
      },
    ],
  });
  const pipelineLayout = device.createPipelineLayout({
    bindGroupLayouts: [bindGroupLayout],
  });

  const makePipeline = (module: GPUShaderModule) =>
    device.createRenderPipelineAsync({
      fragment: {
        entryPoint: "fs_main",
        module,
        targets: [{ format: "rgba8unorm" }],
      },
      layout: pipelineLayout,
      primitive: { topology: "triangle-list" },
      vertex: { entryPoint: "vs_main", module },
    });

  const [blitPipeline, normalPipeline] = await Promise.all([
    makePipeline(blitModule),
    makePipeline(normalModule),
  ]);

  const generate = (
    texture: GPUTexture,
    width: number,
    height: number,
    isNormalMap: boolean
  ) => {
    const mipCount = getMipCount(width, height);
    if (mipCount <= 1) {
      return;
    }
    const pipeline = isNormalMap ? normalPipeline : blitPipeline;
    const encoder = device.createCommandEncoder();
    for (let level = 1; level < mipCount; level += 1) {
      const srcView = texture.createView({
        baseMipLevel: level - 1,
        mipLevelCount: 1,
      });
      const dstView = texture.createView({
        baseMipLevel: level,
        mipLevelCount: 1,
      });
      const bindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: srcView },
          { binding: 1, resource: linearSampler },
        ],
        layout: bindGroupLayout,
      });
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            clearValue: { a: 1, b: 0, g: 0, r: 0 },
            loadOp: "clear",
            storeOp: "store",
            view: dstView,
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
  };

  return { generate };
};

const uploadMipmappedBitmap = (
  device: GPUDevice,
  mipmapGen: MipmapGenerator,
  bitmap: ImageBitmap,
  isNormalMap: boolean
): GPUTexture => {
  const { width, height } = bitmap;
  const mipLevelCount = getMipCount(width, height);
  const texture = device.createTexture({
    format: "rgba8unorm",
    mipLevelCount,
    size: [width, height],
    usage: TEX_MIP_RENDER,
  });
  device.queue.copyExternalImageToTexture(
    { source: bitmap },
    { premultipliedAlpha: false, texture },
    [width, height]
  );
  mipmapGen.generate(texture, width, height, isNormalMap);
  return texture;
};

const createEmptySlideSlot = (): SlideTextureSlot => ({
  aspect: SCREEN_ASPECT,
  hasContent: false,
  height: 0,
  lastVideoTime: -1,
  source: null,
  texture: null,
  width: 0,
});

// ---------------------------------------------------------------------------
// Public Factory: createMossRenderer
// ---------------------------------------------------------------------------
export const createMossRenderer = async (
  canvas: HTMLCanvasElement,
  signal?: AbortSignal
): Promise<MossRenderer | null> => {
  if (
    signal?.aborted ||
    typeof navigator === "undefined" ||
    !("gpu" in navigator) ||
    !navigator.gpu
  ) {
    return null;
  }

  let gpu: { device: GPUDevice; format: GPUTextureFormat };
  try {
    gpu = await getGpu();
  } catch {
    return null;
  }
  if (signal?.aborted) {
    return null;
  }

  const { device, format: canvasFormat } = gpu;
  const isSrgbCanvas = canvasFormat.endsWith("-srgb");

  const context = canvas.getContext(
    "webgpu"
  ) as unknown as GPUCanvasContext | null;
  if (!context) {
    return null;
  }

  context.configure({
    alphaMode: "opaque",
    device,
    format: canvasFormat,
  });

  // Track resources so any mid-init abort cleans up cleanly.
  const ownedBuffers: GPUBuffer[] = [];
  const ownedTextures: GPUTexture[] = [];
  const destroyOwned = () => {
    for (const buf of ownedBuffers) {
      buf.destroy();
    }
    ownedBuffers.length = 0;
    for (const tex of ownedTextures) {
      tex.destroy();
    }
    ownedTextures.length = 0;
  };

  try {
    // Load binary geometry + all 5 Cycles textures in parallel.
    const [
      binBuffer,
      albedoRoughBmp,
      normalBmp,
      giSunBmp,
      giSkyBmp,
      giScreenBmp,
    ] = await Promise.all([
      fetchArrayBuffer(mossPedestalUrl, signal),
      fetchImageBitmap(rockAlbedoRoughUrl, signal),
      fetchImageBitmap(rockNormalUrl, signal),
      fetchImageBitmap(rockGiSunUrl, signal),
      fetchImageBitmap(rockGiSkyUrl, signal),
      fetchImageBitmap(rockGiScreenUrl, signal),
    ]);

    if (signal?.aborted) {
      albedoRoughBmp.close();
      normalBmp.close();
      giSunBmp.close();
      giSkyBmp.close();
      giScreenBmp.close();
      return null;
    }

    if (binBuffer.byteLength < BINARY_BYTE_LENGTH) {
      albedoRoughBmp.close();
      normalBmp.close();
      giSunBmp.close();
      giSkyBmp.close();
      giScreenBmp.close();
      throw new Error(
        `Unexpected moss-pedestal.bin size: ${binBuffer.byteLength}`
      );
    }

    // Samplers
    const linearSampler = device.createSampler({
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
    });
    const anisoSampler = device.createSampler({
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
      magFilter: "linear",
      maxAnisotropy: 8,
      minFilter: "linear",
      mipmapFilter: "linear",
    });

    const mipmapGen = await createMipmapGenerator(device, linearSampler);
    if (signal?.aborted) {
      albedoRoughBmp.close();
      normalBmp.close();
      giSunBmp.close();
      giSkyBmp.close();
      giScreenBmp.close();
      return null;
    }

    // Upload all 5 baked textures with clean straight-alpha GPU mip chains.
    const rockAlbedoRoughTex = uploadMipmappedBitmap(
      device,
      mipmapGen,
      albedoRoughBmp,
      false
    );
    const rockNormalTex = uploadMipmappedBitmap(
      device,
      mipmapGen,
      normalBmp,
      true
    );
    const rockGiSunTex = uploadMipmappedBitmap(
      device,
      mipmapGen,
      giSunBmp,
      false
    );
    const rockGiSkyTex = uploadMipmappedBitmap(
      device,
      mipmapGen,
      giSkyBmp,
      false
    );
    const rockGiScreenTex = uploadMipmappedBitmap(
      device,
      mipmapGen,
      giScreenBmp,
      false
    );

    albedoRoughBmp.close();
    normalBmp.close();
    giSunBmp.close();
    giSkyBmp.close();
    giScreenBmp.close();

    ownedTextures.push(
      rockAlbedoRoughTex,
      rockNormalTex,
      rockGiSunTex,
      rockGiSkyTex,
      rockGiScreenTex
    );

    // 1x1 dark obsidian fallback texture for unbound slide slots.
    const fallbackSlideTex = device.createTexture({
      format: "rgba8unorm",
      mipLevelCount: 1,
      size: [1, 1],
      usage: TEX_SAMPLE_COPY,
    });
    device.queue.writeTexture(
      { texture: fallbackSlideTex },
      new Uint8Array([8, 12, 10, 255]),
      { bytesPerRow: 4 },
      [1, 1]
    );
    ownedTextures.push(fallbackSlideTex);

    // Upload geometry buffers from `moss-pedestal.bin`.
    const makeBuffer = (
      size: number,
      usage: number,
      data: Uint8Array | Uint32Array
    ) => {
      const buf = device.createBuffer({ size, usage });
      device.queue.writeBuffer(
        buf,
        0,
        data.buffer,
        data.byteOffset,
        data.byteLength
      );
      ownedBuffers.push(buf);
      return buf;
    };

    const rockVertexBuffer = makeBuffer(
      ROCK_VERT_BYTES,
      BUF_VERTEX_COPY,
      new Uint8Array(binBuffer, ROCK_VERT_OFFSET, ROCK_VERT_BYTES)
    );
    const rockIndexBuffer = makeBuffer(
      ROCK_IDX_BYTES,
      BUF_INDEX_COPY,
      new Uint8Array(binBuffer, ROCK_IDX_OFFSET, ROCK_IDX_BYTES)
    );
    const ipadVertexBuffer = makeBuffer(
      IPAD_VERT_BYTES,
      BUF_VERTEX_COPY,
      new Uint8Array(binBuffer, IPAD_VERT_OFFSET, IPAD_VERT_BYTES)
    );

    // Pad ipadIndices from 92,226 bytes to 92,228 bytes (WebGPU 4-byte multiple requirement).
    const ipadIdxPadded = new Uint8Array(IPAD_IDX_PADDED_BYTES);
    ipadIdxPadded.set(
      new Uint8Array(binBuffer, IPAD_IDX_OFFSET, IPAD_IDX_BYTES)
    );
    const ipadIndexBuffer = makeBuffer(
      IPAD_IDX_PADDED_BYTES,
      BUF_INDEX_COPY,
      ipadIdxPadded
    );

    const mossSpawnBuffer = makeBuffer(
      MOSS_SPAWN_BYTES,
      BUF_STORAGE_COPY,
      new Uint8Array(binBuffer, MOSS_SPAWN_OFFSET, MOSS_SPAWN_BYTES)
    );

    // Pre-filter sporophyte (seed > 0.962) and dewdrop (seed in [0.925, 0.962]) indices once on CPU.
    const mossFloats = new Float32Array(
      binBuffer,
      MOSS_SPAWN_OFFSET,
      MOSS_SPAWN_COUNT * MOSS_SPAWN_FLOATS
    );
    const stalkList: number[] = [];
    const dewList: number[] = [];
    for (let i = 0; i < MOSS_SPAWN_COUNT; i += 1) {
      const seed = mossFloats[i * MOSS_SPAWN_FLOATS + 11] ?? 0;
      if (seed > 0.962) {
        stalkList.push(i);
      } else if (seed >= 0.925) {
        dewList.push(i);
      }
    }
    const stalkCount = stalkList.length;
    const dewCount = dewList.length;
    const stalkIndicesArr = new Uint32Array(stalkCount > 0 ? stalkList : [0]);
    const dewIndicesArr = new Uint32Array(dewCount > 0 ? dewList : [0]);

    const stalkIndexBuffer = makeBuffer(
      stalkIndicesArr.byteLength,
      BUF_STORAGE_COPY,
      stalkIndicesArr
    );
    const dewIndexBuffer = makeBuffer(
      dewIndicesArr.byteLength,
      BUF_STORAGE_COPY,
      dewIndicesArr
    );

    // Frame uniform buffer + 3 reusable visible-station uniform buffers.
    const frameUniformBuffer = device.createBuffer({
      size: FRAME_UNIFORM_FLOATS * 4,
      usage: BUF_UNIFORM_COPY,
    });
    ownedBuffers.push(frameUniformBuffer);

    const stationUniformBuffers: GPUBuffer[] = [];
    for (let slot = 0; slot < MAX_VISIBLE_STATIONS; slot += 1) {
      const buf = device.createBuffer({
        size: STATION_UNIFORM_FLOATS * 4,
        usage: BUF_UNIFORM_COPY,
      });
      ownedBuffers.push(buf);
      stationUniformBuffers.push(buf);
    }

    // -------------------------------------------------------------------------
    // Explicit Bind Group Layouts (shared across pipelines for zero per-frame allocations)
    // -------------------------------------------------------------------------
    const stationBgl = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          buffer: { type: "uniform" },
          visibility: STAGE_VF,
        },
      ],
    });

    const frameOnlyBgl = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          buffer: { type: "uniform" },
          visibility: STAGE_VF,
        },
      ],
    });

    const rockGlobalBgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: { type: "uniform" }, visibility: STAGE_VF },
        {
          binding: 1,
          sampler: { type: "filtering" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 2,
          sampler: { type: "filtering" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 3,
          texture: { sampleType: "float" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 4,
          texture: { sampleType: "float" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 5,
          texture: { sampleType: "float" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 6,
          texture: { sampleType: "float" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 7,
          texture: { sampleType: "float" },
          visibility: STAGE_FRAGMENT,
        },
      ],
    });

    const screenGlobalBgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: { type: "uniform" }, visibility: STAGE_VF },
        {
          binding: 1,
          sampler: { type: "filtering" },
          visibility: STAGE_FRAGMENT,
        },
      ],
    });

    const screenMediaBgl = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          texture: { sampleType: "float" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 1,
          texture: { sampleType: "float" },
          visibility: STAGE_FRAGMENT,
        },
      ],
    });

    const mossGlobalBgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: { type: "uniform" }, visibility: STAGE_VF },
        {
          binding: 1,
          sampler: { type: "filtering" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 2,
          texture: { sampleType: "float" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 3,
          texture: { sampleType: "float" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 4,
          texture: { sampleType: "float" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 5,
          buffer: { type: "read-only-storage" },
          visibility: STAGE_VERTEX,
        },
      ],
    });

    const mossSubsetGlobalBgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: { type: "uniform" }, visibility: STAGE_VF },
        {
          binding: 1,
          sampler: { type: "filtering" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 2,
          texture: { sampleType: "float" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 3,
          texture: { sampleType: "float" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 4,
          texture: { sampleType: "float" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 5,
          buffer: { type: "read-only-storage" },
          visibility: STAGE_VERTEX,
        },
        {
          binding: 6,
          buffer: { type: "read-only-storage" },
          visibility: STAGE_VERTEX,
        },
      ],
    });

    const postBgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: { type: "uniform" }, visibility: STAGE_VF },
        {
          binding: 1,
          sampler: { type: "filtering" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 2,
          texture: { sampleType: "float" },
          visibility: STAGE_FRAGMENT,
        },
        {
          binding: 3,
          texture: { multisampled: true, sampleType: "depth" },
          visibility: STAGE_FRAGMENT,
        },
      ],
    });

    // Compile all 8 WGSL shader modules asynchronously in parallel.
    const [
      canopyMod,
      rockMod,
      ipadBodyMod,
      ipadScreenMod,
      mossShootMod,
      sporophyteMod,
      dewdropMod,
      sporeMoteMod,
      postMod,
    ] = await Promise.all([
      compileShader(device, CANOPY_BACKDROP_WGSL),
      compileShader(device, ROCK_WGSL),
      compileShader(device, IPAD_BODY_WGSL),
      compileShader(device, IPAD_SCREEN_WGSL),
      compileShader(device, MOSS_SHOOT_WGSL),
      compileShader(device, SPOROPHYTE_WGSL),
      compileShader(device, DEWDROP_WGSL),
      compileShader(device, SPORE_MOTE_WGSL),
      compileShader(device, POST_DOF_AGX_WGSL),
    ]);

    if (signal?.aborted) {
      destroyOwned();
      return null;
    }

    const straightAlphaBlend: GPUBlendState = {
      alpha: {
        dstFactor: "one-minus-src-alpha",
        operation: "add",
        srcFactor: "one",
      },
      color: {
        dstFactor: "one-minus-src-alpha",
        operation: "add",
        srcFactor: "src-alpha",
      },
    };

    const additiveAlphaBlend: GPUBlendState = {
      alpha: {
        dstFactor: "one",
        operation: "add",
        srcFactor: "zero",
      },
      color: {
        dstFactor: "one",
        operation: "add",
        srcFactor: "src-alpha",
      },
    };

    const rockVertexLayout: GPUVertexBufferLayout = {
      arrayStride: ROCK_VERT_STRIDE,
      attributes: [
        { format: "float32x3", offset: 0, shaderLocation: 0 },
        { format: "float32x3", offset: 12, shaderLocation: 1 },
        { format: "float32x2", offset: 24, shaderLocation: 2 },
      ],
    };

    const ipadVertexLayout: GPUVertexBufferLayout = {
      arrayStride: IPAD_VERT_STRIDE,
      attributes: [
        { format: "float32x3", offset: 0, shaderLocation: 0 },
        { format: "float32x3", offset: 12, shaderLocation: 1 },
        { format: "float32x2", offset: 24, shaderLocation: 2 },
        { format: "float32", offset: 32, shaderLocation: 3 },
      ],
    };

    // Build all 9 render pipelines asynchronously in parallel.
    const [
      canopyPipeline,
      rockPipeline,
      ipadBodyPipeline,
      ipadScreenPipeline,
      mossShootPipeline,
      sporophytePipeline,
      dewdropPipeline,
      sporeMotePipeline,
      postPipeline,
    ] = await Promise.all([
      device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "always",
          depthWriteEnabled: false,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fs_main",
          module: canopyMod,
          targets: [{ format: "rgba16float" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [frameOnlyBgl],
        }),
        multisample: { count: 4 },
        primitive: { cullMode: "none", topology: "triangle-list" },
        vertex: { entryPoint: "vs_main", module: canopyMod },
      }),
      device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: true,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fs_main",
          module: rockMod,
          targets: [{ format: "rgba16float" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [rockGlobalBgl, stationBgl],
        }),
        multisample: { count: 4 },
        primitive: { cullMode: "none", topology: "triangle-list" },
        vertex: {
          buffers: [rockVertexLayout],
          entryPoint: "vs_main",
          module: rockMod,
        },
      }),
      device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: true,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fs_main",
          module: ipadBodyMod,
          targets: [{ format: "rgba16float" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [frameOnlyBgl, stationBgl],
        }),
        multisample: { count: 4 },
        primitive: { cullMode: "none", topology: "triangle-list" },
        vertex: {
          buffers: [ipadVertexLayout],
          entryPoint: "vs_main",
          module: ipadBodyMod,
        },
      }),
      device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less-equal",
          depthWriteEnabled: true,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fs_main",
          module: ipadScreenMod,
          targets: [{ format: "rgba16float" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [screenGlobalBgl, stationBgl, screenMediaBgl],
        }),
        multisample: { count: 4 },
        primitive: { cullMode: "back", topology: "triangle-list" },
        vertex: {
          buffers: [ipadVertexLayout],
          entryPoint: "vs_main",
          module: ipadScreenMod,
        },
      }),
      device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: true,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fs_main",
          module: mossShootMod,
          targets: [{ format: "rgba16float" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [mossGlobalBgl, stationBgl],
        }),
        multisample: { alphaToCoverageEnabled: true, count: 4 },
        primitive: { cullMode: "none", topology: "triangle-strip" },
        vertex: { entryPoint: "vs_main", module: mossShootMod },
      }),
      device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: false,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fs_main",
          module: sporophyteMod,
          targets: [{ blend: straightAlphaBlend, format: "rgba16float" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [mossSubsetGlobalBgl, stationBgl],
        }),
        multisample: { count: 4 },
        primitive: { cullMode: "none", topology: "triangle-strip" },
        vertex: { entryPoint: "vs_main", module: sporophyteMod },
      }),
      device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: false,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fs_main",
          module: dewdropMod,
          targets: [{ blend: straightAlphaBlend, format: "rgba16float" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [mossSubsetGlobalBgl, stationBgl],
        }),
        multisample: { count: 4 },
        primitive: { cullMode: "none", topology: "triangle-strip" },
        vertex: { entryPoint: "vs_main", module: dewdropMod },
      }),
      device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: false,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fs_main",
          module: sporeMoteMod,
          targets: [{ blend: additiveAlphaBlend, format: "rgba16float" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [frameOnlyBgl],
        }),
        multisample: { count: 4 },
        primitive: { cullMode: "none", topology: "triangle-strip" },
        vertex: { entryPoint: "vs_main", module: sporeMoteMod },
      }),
      device.createRenderPipelineAsync({
        fragment: {
          entryPoint: "fs_main",
          module: postMod,
          targets: [{ format: canvasFormat }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [postBgl],
        }),
        primitive: { cullMode: "none", topology: "triangle-list" },
        vertex: { entryPoint: "vs_main", module: postMod },
      }),
    ]);

    if (signal?.aborted) {
      destroyOwned();
      return null;
    }

    // Create static global bind groups once.
    const frameOnlyBindGroup = device.createBindGroup({
      entries: [{ binding: 0, resource: { buffer: frameUniformBuffer } }],
      layout: frameOnlyBgl,
    });

    const rockGlobalBindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameUniformBuffer } },
        { binding: 1, resource: anisoSampler },
        { binding: 2, resource: linearSampler },
        { binding: 3, resource: rockAlbedoRoughTex.createView() },
        { binding: 4, resource: rockNormalTex.createView() },
        { binding: 5, resource: rockGiSunTex.createView() },
        { binding: 6, resource: rockGiSkyTex.createView() },
        { binding: 7, resource: rockGiScreenTex.createView() },
      ],
      layout: rockGlobalBgl,
    });

    const screenGlobalBindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameUniformBuffer } },
        { binding: 1, resource: anisoSampler },
      ],
      layout: screenGlobalBgl,
    });

    const mossGlobalBindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameUniformBuffer } },
        { binding: 1, resource: linearSampler },
        { binding: 2, resource: rockGiSunTex.createView() },
        { binding: 3, resource: rockGiSkyTex.createView() },
        { binding: 4, resource: rockGiScreenTex.createView() },
        { binding: 5, resource: { buffer: mossSpawnBuffer } },
      ],
      layout: mossGlobalBgl,
    });

    const sporophyteGlobalBindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameUniformBuffer } },
        { binding: 1, resource: linearSampler },
        { binding: 2, resource: rockGiSunTex.createView() },
        { binding: 3, resource: rockGiSkyTex.createView() },
        { binding: 4, resource: rockGiScreenTex.createView() },
        { binding: 5, resource: { buffer: mossSpawnBuffer } },
        { binding: 6, resource: { buffer: stalkIndexBuffer } },
      ],
      layout: mossSubsetGlobalBgl,
    });

    const dewdropGlobalBindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameUniformBuffer } },
        { binding: 1, resource: linearSampler },
        { binding: 2, resource: rockGiSunTex.createView() },
        { binding: 3, resource: rockGiSkyTex.createView() },
        { binding: 4, resource: rockGiScreenTex.createView() },
        { binding: 5, resource: { buffer: mossSpawnBuffer } },
        { binding: 6, resource: { buffer: dewIndexBuffer } },
      ],
      layout: mossSubsetGlobalBgl,
    });

    const stationBindGroups = stationUniformBuffers.map((buf) =>
      device.createBindGroup({
        entries: [{ binding: 0, resource: { buffer: buf } }],
        layout: stationBgl,
      })
    );

    // Per-station media texture slots (9 stations, current + previous).
    const stationMedia: StationMediaState[] = Array.from(
      { length: STATION_COUNT },
      () => ({
        bindGroup: null,
        bindGroupDirty: true,
        current: createEmptySlideSlot(),
        previous: createEmptySlideSlot(),
      })
    );

    // Size-dependent MSAA HDR + depth targets.
    let renderWidth = 0;
    let renderHeight = 0;
    let currentDpr = 1;
    let hdrMsaaTex: GPUTexture | null = null;
    let hdrMsaaView: GPUTextureView | null = null;
    let hdrResolvedTex: GPUTexture | null = null;
    let hdrResolvedView: GPUTextureView | null = null;
    let depthMsaaTex: GPUTexture | null = null;
    let depthMsaaView: GPUTextureView | null = null;
    let postBindGroup: GPUBindGroup | null = null;
    let destroyed = false;

    const destroyRenderTargets = () => {
      hdrMsaaTex?.destroy();
      hdrResolvedTex?.destroy();
      depthMsaaTex?.destroy();
      hdrMsaaTex = null;
      hdrMsaaView = null;
      hdrResolvedTex = null;
      hdrResolvedView = null;
      depthMsaaTex = null;
      depthMsaaView = null;
      postBindGroup = null;
    };

    const ensureRenderTargets = (
      widthPx: number,
      heightPx: number,
      dpr: number
    ) => {
      const maxDim = Math.max(1024, device.limits.maxTextureDimension2D);
      const clampedW = clamp(Math.round(widthPx), 1, maxDim);
      const clampedH = clamp(Math.round(heightPx), 1, maxDim);
      currentDpr = dpr;

      if (
        clampedW === renderWidth &&
        clampedH === renderHeight &&
        hdrMsaaTex &&
        hdrResolvedTex &&
        depthMsaaTex &&
        postBindGroup
      ) {
        return;
      }

      destroyRenderTargets();
      renderWidth = clampedW;
      renderHeight = clampedH;
      canvas.width = clampedW;
      canvas.height = clampedH;

      hdrMsaaTex = device.createTexture({
        format: "rgba16float",
        sampleCount: 4,
        size: [clampedW, clampedH],
        usage: TEX_RENDER_ONLY,
      });
      hdrMsaaView = hdrMsaaTex.createView();

      hdrResolvedTex = device.createTexture({
        format: "rgba16float",
        sampleCount: 1,
        size: [clampedW, clampedH],
        usage: TEX_TARGET_SAMPLE,
      });
      hdrResolvedView = hdrResolvedTex.createView();

      depthMsaaTex = device.createTexture({
        format: "depth24plus",
        sampleCount: 4,
        size: [clampedW, clampedH],
        usage: TEX_TARGET_SAMPLE,
      });
      depthMsaaView = depthMsaaTex.createView();

      postBindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameUniformBuffer } },
          { binding: 1, resource: linearSampler },
          { binding: 2, resource: hdrResolvedView },
          { binding: 3, resource: depthMsaaView },
        ],
        layout: postBgl,
      });
    };

    // Pre-allocated scratch buffers for zero per-frame garbage.
    const frameUniformData = new Float32Array(FRAME_UNIFORM_FLOATS);
    const stationUniformData = new Float32Array(STATION_UNIFORM_FLOATS);
    const viewMat = new Float32Array(16);
    const projMat = new Float32Array(16);
    const viewProjMat = new Float32Array(16);
    const invViewProjMat = new Float32Array(16);

    const evaluateCamera = (
      state: MossRenderFrameState,
      aspect: number
    ): EvaluatedCamera => {
      const s = clamp(state.stationProgress, 0, STATION_COUNT - 1);
      const seg = Math.min(Math.floor(s), STATION_COUNT - 2);
      const t = s - seg;

      const basePos = catmullRom3(
        getSplinePoint(HERO_POSITIONS, seg - 1),
        getSplinePoint(HERO_POSITIONS, seg),
        getSplinePoint(HERO_POSITIONS, seg + 1),
        getSplinePoint(HERO_POSITIONS, seg + 2),
        t
      );
      const baseTarget = catmullRom3(
        getSplinePoint(HERO_TARGETS, seg - 1),
        getSplinePoint(HERO_TARGETS, seg),
        getSplinePoint(HERO_TARGETS, seg + 1),
        getSplinePoint(HERO_TARGETS, seg + 2),
        t
      );

      // Mid-transition graceful arc lifting over mossy boulders between stations.
      const sinT = Math.sin(Math.PI * t);
      const arc = sinT * sinT;
      basePos[1] += 0.062 * arc;
      basePos[2] += 0.105 * arc;
      baseTarget[1] += 0.014 * arc;

      const baseForward = normalize3(sub3(baseTarget, basePos));
      const baseRight = normalize3(cross3(baseForward, [0, 1, 0]));
      const baseUp = normalize3(cross3(baseRight, baseForward));

      // Gentle macro mouse parallax for wet basalt & CNC chamfer specular response.
      const px = clamp(state.pointerX, -1, 1);
      const py = clamp(state.pointerY, -1, 1);
      const pos: Vec3 = [
        basePos[0] + baseRight[0] * (px * 0.022) + baseUp[0] * (-py * 0.015),
        basePos[1] + baseRight[1] * (px * 0.022) + baseUp[1] * (-py * 0.015),
        basePos[2] + baseRight[2] * (px * 0.022) + baseUp[2] * (-py * 0.015),
      ];
      const target: Vec3 = [
        baseTarget[0] + baseRight[0] * (px * 0.004) + baseUp[0] * (-py * 0.003),
        baseTarget[1] + baseRight[1] * (px * 0.004) + baseUp[1] * (-py * 0.003),
        baseTarget[2] + baseRight[2] * (px * 0.004) + baseUp[2] * (-py * 0.003),
      ];

      const forward = normalize3(sub3(target, pos));
      const right = normalize3(cross3(forward, [0, 1, 0]));
      const up = normalize3(cross3(right, forward));

      writeLookAt(viewMat, pos, right, up, forward);
      writePerspectiveWebGpu(projMat, FOV_Y_RAD, aspect, NEAR_PLANE, FAR_PLANE);
      multiplyMat4(viewProjMat, projMat, viewMat);
      invertMat4(invViewProjMat, viewProjMat);

      // Focus plane tracks the exact view-space Z depth of the active iPad screen center.
      const stA = STATIONS[seg];
      const stB = STATIONS[Math.min(seg + 1, STATION_COUNT - 1)];
      const distA = stA ? dot3(sub3(stA.screenCenter, pos), forward) : 0.94;
      const distB = stB ? dot3(sub3(stB.screenCenter, pos), forward) : distA;
      const focalBlend = smoothstep(0.15, 0.85, t);
      const focalDist = Math.max(0.2, distA + (distB - distA) * focalBlend);

      return {
        aspect,
        focalDist,
        forward,
        invViewProj: invViewProjMat,
        pos,
        right,
        up,
        viewProj: viewProjMat,
      };
    };

    const uploadMediaSource = (
      slot: SlideTextureSlot,
      media: ImageBitmap | HTMLImageElement | HTMLVideoElement
    ): boolean => {
      const { width, height } = getSourceDimensions(media);
      if (width <= 0 || height <= 0) {
        return false;
      }

      const maxDim = Math.max(1024, device.limits.maxTextureDimension2D);
      const safeW = Math.min(width, maxDim);
      const safeH = Math.min(height, maxDim);
      const mipLevelCount = getMipCount(safeW, safeH);

      let replacedTexture = false;
      if (!slot.texture || slot.width !== safeW || slot.height !== safeH) {
        slot.texture?.destroy();
        slot.texture = device.createTexture({
          format: "rgba8unorm",
          mipLevelCount,
          size: [safeW, safeH],
          usage: TEX_MIP_RENDER,
        });
        slot.width = safeW;
        slot.height = safeH;
        replacedTexture = true;
      }

      try {
        device.queue.copyExternalImageToTexture(
          { source: media },
          { premultipliedAlpha: false, texture: slot.texture },
          [safeW, safeH]
        );
        mipmapGen.generate(slot.texture, safeW, safeH, false);
        slot.aspect = width / height;
        slot.hasContent = true;
      } catch {
        // Ignore transient decode/video frame readiness errors.
      }
      return replacedTexture;
    };

    const syncSlotVideoIfReady = (
      slot: SlideTextureSlot,
      mediaState: StationMediaState
    ): void => {
      const video = slot.source?.video;
      if (!video || video.readyState < 2) {
        return;
      }
      if (
        slot.hasContent &&
        video.paused &&
        slot.lastVideoTime === video.currentTime
      ) {
        return;
      }
      slot.lastVideoTime = video.currentTime;
      if (uploadMediaSource(slot, video)) {
        mediaState.bindGroupDirty = true;
      }
    };

    const applySlideSource = (
      slot: SlideTextureSlot,
      source: MossSlideSource | null,
      mediaState: StationMediaState
    ): void => {
      slot.source = source;
      slot.lastVideoTime = -1;

      if (!source) {
        slot.hasContent = false;
        slot.aspect = SCREEN_ASPECT;
        return;
      }

      if (source.video) {
        if (source.video.readyState >= 2) {
          slot.lastVideoTime = source.video.currentTime;
          if (uploadMediaSource(slot, source.video)) {
            mediaState.bindGroupDirty = true;
          }
        } else {
          slot.hasContent = false;
        }
        return;
      }

      if (source.image) {
        if (
          "complete" in source.image &&
          (!source.image.complete || source.image.naturalWidth === 0)
        ) {
          slot.hasContent = false;
          return;
        }
        if (uploadMediaSource(slot, source.image)) {
          mediaState.bindGroupDirty = true;
        }
        return;
      }

      slot.hasContent = false;
    };

    const getScreenMediaBindGroup = (
      mediaState: StationMediaState
    ): GPUBindGroup => {
      if (!mediaState.bindGroupDirty && mediaState.bindGroup) {
        return mediaState.bindGroup;
      }
      const curTex = mediaState.current.texture ?? fallbackSlideTex;
      const prevTex = mediaState.previous.texture ?? fallbackSlideTex;
      mediaState.bindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: curTex.createView() },
          { binding: 1, resource: prevTex.createView() },
        ],
        layout: screenMediaBgl,
      });
      mediaState.bindGroupDirty = false;
      return mediaState.bindGroup;
    };

    const resize = (widthCss: number, heightCss: number, dpr: number): void => {
      if (destroyed) {
        return;
      }
      const safeDpr = clamp(dpr || 1, 1, MAX_RENDER_DPR);
      const pixelW = Math.max(1, Math.round(Math.max(1, widthCss) * safeDpr));
      const pixelH = Math.max(1, Math.round(Math.max(1, heightCss) * safeDpr));
      ensureRenderTargets(pixelW, pixelH, safeDpr);
    };

    const setStationMedia = (
      stationIndex: number,
      current: MossSlideSource,
      previous?: MossSlideSource | null
    ): void => {
      if (destroyed || stationIndex < 0 || stationIndex >= STATION_COUNT) {
        return;
      }
      const mediaState = stationMedia[stationIndex];
      if (!mediaState) {
        return;
      }
      applySlideSource(mediaState.current, current, mediaState);
      applySlideSource(mediaState.previous, previous ?? null, mediaState);
    };

    const render = (state: MossRenderFrameState): void => {
      if (destroyed) {
        return;
      }
      if (renderWidth === 0 || renderHeight === 0) {
        const fallbackW =
          canvas.clientWidth || canvas.width || window.innerWidth || 1280;
        const fallbackH =
          canvas.clientHeight || canvas.height || window.innerHeight || 720;
        resize(fallbackW, fallbackH, window.devicePixelRatio || 1);
      }
      if (!(hdrMsaaView && hdrResolvedView && depthMsaaView && postBindGroup)) {
        return;
      }

      const aspect = renderWidth / Math.max(renderHeight, 1);
      const cam = evaluateCamera(state, aspect);
      const s = clamp(state.stationProgress, 0, STATION_COUNT - 1);
      const activeIdx = Math.round(s);
      const maxBlurPx = clamp(13.5 * currentDpr, 10, 24);

      // Write FrameUniforms (256 bytes).
      frameUniformData.set(cam.viewProj, 0);
      frameUniformData.set(cam.invViewProj, 16);
      frameUniformData[32] = cam.pos[0];
      frameUniformData[33] = cam.pos[1];
      frameUniformData[34] = cam.pos[2];
      frameUniformData[35] = state.timeSeconds;

      frameUniformData[36] = cam.right[0];
      frameUniformData[37] = cam.right[1];
      frameUniformData[38] = cam.right[2];
      frameUniformData[39] = FOV_Y_RAD;

      frameUniformData[40] = cam.up[0];
      frameUniformData[41] = cam.up[1];
      frameUniformData[42] = cam.up[2];
      frameUniformData[43] = aspect;

      frameUniformData[44] = cam.forward[0];
      frameUniformData[45] = cam.forward[1];
      frameUniformData[46] = cam.forward[2];
      frameUniformData[47] = cam.focalDist;

      frameUniformData[48] = SUN_DIRECTION[0];
      frameUniformData[49] = SUN_DIRECTION[1];
      frameUniformData[50] = SUN_DIRECTION[2];
      frameUniformData[51] = SUN_STRENGTH;

      frameUniformData[52] = renderWidth;
      frameUniformData[53] = renderHeight;
      frameUniformData[54] = currentDpr;
      frameUniformData[55] = NEAR_PLANE;

      frameUniformData[56] = FAR_PLANE;
      frameUniformData[57] = maxBlurPx;
      frameUniformData[58] = DOF_DEADBAND_M;
      frameUniformData[59] = DOF_APERTURE_SCALE;

      frameUniformData[60] = clamp(state.pointerX, -1, 1);
      frameUniformData[61] = clamp(state.pointerY, -1, 1);
      frameUniformData[62] = s;
      frameUniformData[63] = isSrgbCanvas ? 1 : 0;

      device.queue.writeBuffer(frameUniformBuffer, 0, frameUniformData);

      // Determine the up to 3 nearest visible stations: [floor(s)-1 .. ceil(s)+1] capped to 3 slots.
      const firstVisible = clamp(activeIdx - 1, 0, STATION_COUNT - 1);
      const lastVisible = clamp(activeIdx + 1, 0, STATION_COUNT - 1);
      const visibleIndices: number[] = [];
      for (let i = firstVisible; i <= lastVisible; i += 1) {
        visibleIndices.push(i);
      }

      const slideMixActive = clamp(state.slideMix ?? 1, 0, 1);

      // Update per-visible-station uniforms & live video frames before encoding the pass.
      const visibleEntries: {
        distToProgress: number;
        isHeroLod: boolean;
        mediaBindGroup: GPUBindGroup;
        shootsPerCluster: number;
        slotBindGroup: GPUBindGroup;
        station: StationTransform;
      }[] = [];

      for (let slot = 0; slot < visibleIndices.length; slot += 1) {
        const stationIdx = visibleIndices[slot];
        if (stationIdx === undefined) {
          continue;
        }
        const station = STATIONS[stationIdx];
        const mediaState = stationMedia[stationIdx];
        const slotBuf = stationUniformBuffers[slot];
        const slotBg = stationBindGroups[slot];
        if (!(station && mediaState && slotBuf && slotBg)) {
          continue;
        }

        // Upload live video frames if a video is attached to this visible station.
        syncSlotVideoIfReady(mediaState.current, mediaState);
        syncSlotVideoIfReady(mediaState.previous, mediaState);

        // Retry image upload if an HTMLImageElement finished loading since setStationMedia.
        if (
          !mediaState.current.hasContent &&
          mediaState.current.source?.image
        ) {
          applySlideSource(
            mediaState.current,
            mediaState.current.source,
            mediaState
          );
        }
        if (
          !mediaState.previous.hasContent &&
          mediaState.previous.source?.image
        ) {
          applySlideSource(
            mediaState.previous,
            mediaState.previous.source,
            mediaState
          );
        }

        const distToProgress = Math.abs(stationIdx - s);
        const isHeroLod = distToProgress < 0.78;
        const shootsPerCluster = isHeroLod
          ? HERO_SHOOTS_PER_CLUSTER
          : NEIGHBOR_SHOOTS_PER_CLUSTER;
        const bladeWidthBoost = isHeroLod ? 1.0 : 1.55;

        const stationSlideMix = stationIdx === activeIdx ? slideMixActive : 1.0;
        const curGlow = mediaState.current.source?.glowColor ?? [
          0.18, 0.34, 0.24,
        ];
        const prevGlow = mediaState.previous.source?.glowColor ?? curGlow;
        const glowR =
          prevGlow[0] + (curGlow[0] - prevGlow[0]) * stationSlideMix;
        const glowG =
          prevGlow[1] + (curGlow[1] - prevGlow[1]) * stationSlideMix;
        const glowB =
          prevGlow[2] + (curGlow[2] - prevGlow[2]) * stationSlideMix;

        const flags =
          (mediaState.current.hasContent ? 1 : 0) +
          (mediaState.previous.hasContent ? 2 : 0);

        stationUniformData[0] = station.origin[0];
        stationUniformData[1] = station.origin[1];
        stationUniformData[2] = station.origin[2];
        stationUniformData[3] = station.yaw;

        stationUniformData[4] = station.cosYaw;
        stationUniformData[5] = station.sinYaw;
        stationUniformData[6] = station.index;
        stationUniformData[7] = station.mossWarmth;

        stationUniformData[8] = glowR;
        stationUniformData[9] = glowG;
        stationUniformData[10] = glowB;
        stationUniformData[11] = 1.0;

        stationUniformData[12] = mediaState.current.aspect;
        stationUniformData[13] = mediaState.previous.aspect;
        stationUniformData[14] = stationSlideMix;
        stationUniformData[15] = flags;

        stationUniformData[16] = shootsPerCluster;
        stationUniformData[17] = bladeWidthBoost;
        stationUniformData[18] = station.goboPhase;
        stationUniformData[19] = distToProgress;

        stationUniformData[20] = station.sunTint[0];
        stationUniformData[21] = station.sunTint[1];
        stationUniformData[22] = station.sunTint[2];
        stationUniformData[23] = station.wetnessBoost;

        device.queue.writeBuffer(slotBuf, 0, stationUniformData);

        visibleEntries.push({
          distToProgress,
          isHeroLod,
          mediaBindGroup: getScreenMediaBindGroup(mediaState),
          shootsPerCluster,
          slotBindGroup: slotBg,
          station,
        });
      }

      const swapchainView = context.getCurrentTexture().createView();
      const encoder = device.createCommandEncoder();

      // -----------------------------------------------------------------------
      // Passes 1, 2 & 3: Single 4x MSAA rgba16float + depth24plus Render Pass
      // -----------------------------------------------------------------------
      const scenePass = encoder.beginRenderPass({
        colorAttachments: [
          {
            clearValue: { a: 1, b: 0.013, g: 0.02, r: 0.008 },
            loadOp: "clear",
            resolveTarget: hdrResolvedView,
            storeOp: "discard",
            view: hdrMsaaView,
          },
        ],
        depthStencilAttachment: {
          depthClearValue: 1.0,
          depthLoadOp: "clear",
          depthStoreOp: "store",
          view: depthMsaaView,
        },
      });

      // Pass 1: Forest Canopy Bokeh Backdrop & Crepuscular Sunbeams.
      scenePass.setPipeline(canopyPipeline);
      scenePass.setBindGroup(0, frameOnlyBindGroup);
      scenePass.draw(3);

      // Pass 2A: Wet Fractured Basalt Rock Pedestals.
      scenePass.setPipeline(rockPipeline);
      scenePass.setBindGroup(0, rockGlobalBindGroup);
      scenePass.setVertexBuffer(0, rockVertexBuffer);
      scenePass.setIndexBuffer(rockIndexBuffer, "uint16");
      for (const entry of visibleEntries) {
        scenePass.setBindGroup(1, entry.slotBindGroup);
        scenePass.drawIndexed(ROCK_IDX_COUNT);
      }

      // Pass 2B: 12.9" Silver iPad Pro Body (bezel, aluminum, chamfer, antenna, hardware).
      scenePass.setPipeline(ipadBodyPipeline);
      scenePass.setBindGroup(0, frameOnlyBindGroup);
      scenePass.setVertexBuffer(0, ipadVertexBuffer);
      scenePass.setIndexBuffer(ipadIndexBuffer, "uint16");
      for (const entry of visibleEntries) {
        scenePass.setBindGroup(1, entry.slotBindGroup);
        scenePass.drawIndexed(IPAD_BODY_IDX_COUNT, 1, IPAD_BODY_IDX_OFFSET);
      }

      // Pass 2C: Aspect-Preserving Retina Tandem-OLED iPad Displays.
      scenePass.setPipeline(ipadScreenPipeline);
      scenePass.setBindGroup(0, screenGlobalBindGroup);
      scenePass.setVertexBuffer(0, ipadVertexBuffer);
      scenePass.setIndexBuffer(ipadIndexBuffer, "uint16");
      for (const entry of visibleEntries) {
        scenePass.setBindGroup(1, entry.slotBindGroup);
        scenePass.setBindGroup(2, entry.mediaBindGroup);
        scenePass.drawIndexed(IPAD_SCREEN_IDX_COUNT, 1, IPAD_SCREEN_IDX_OFFSET);
      }

      // Pass 3A: 270,000 Botanical 3D Cushion Moss Shoots (alpha-to-coverage MSAA).
      scenePass.setPipeline(mossShootPipeline);
      scenePass.setBindGroup(0, mossGlobalBindGroup);
      for (const entry of visibleEntries) {
        scenePass.setBindGroup(1, entry.slotBindGroup);
        scenePass.draw(
          MOSS_SHOOT_VERTS,
          MOSS_SPAWN_COUNT * entry.shootsPerCluster
        );
      }

      // Pass 3B: Slender Reddish-Amber Sporophytes & Nodding Spore Capsules.
      if (stalkCount > 0) {
        scenePass.setPipeline(sporophytePipeline);
        scenePass.setBindGroup(0, sporophyteGlobalBindGroup);
        for (const entry of visibleEntries) {
          if (!entry.isHeroLod) {
            continue;
          }
          scenePass.setBindGroup(1, entry.slotBindGroup);
          scenePass.draw(SPOROPHYTE_VERTS, stalkCount);
        }
      }

      // Pass 3C: Sparkling Refractive Water Dewdrops (IOR = 1.333).
      if (dewCount > 0) {
        scenePass.setPipeline(dewdropPipeline);
        scenePass.setBindGroup(0, dewdropGlobalBindGroup);
        for (const entry of visibleEntries) {
          if (!entry.isHeroLod) {
            continue;
          }
          scenePass.setBindGroup(1, entry.slotBindGroup);
          scenePass.draw(4, dewCount);
        }
      }

      // Pass 3D: 180 Drifting Sunlit Forest Spores & Pollen Motes.
      scenePass.setPipeline(sporeMotePipeline);
      scenePass.setBindGroup(0, frameOnlyBindGroup);
      scenePass.draw(4, SPORE_MOTE_COUNT);

      scenePass.end();

      // -----------------------------------------------------------------------
      // Pass 4: Physical Lens CoC Bokeh DOF + Vignette + AgX Punchy + Dither
      // -----------------------------------------------------------------------
      const postPass = encoder.beginRenderPass({
        colorAttachments: [
          {
            clearValue: { a: 1, b: 0, g: 0, r: 0 },
            loadOp: "clear",
            storeOp: "store",
            view: swapchainView,
          },
        ],
      });
      postPass.setPipeline(postPipeline);
      postPass.setBindGroup(0, postBindGroup);
      postPass.draw(3);
      postPass.end();

      device.queue.submit([encoder.finish()]);
    };

    const hitTestScreen = (
      xNorm: number,
      yNorm: number,
      state: MossRenderFrameState
    ): MossScreenHit | null => {
      if (destroyed) {
        return null;
      }
      const w = renderWidth || canvas.clientWidth || canvas.width || 1;
      const h = renderHeight || canvas.clientHeight || canvas.height || 1;
      const aspect = w / Math.max(h, 1);
      const cam = evaluateCamera(state, aspect);

      const ndcX = xNorm * 2 - 1;
      const ndcY = 1 - yNorm * 2;
      const pNear = unprojectPoint(cam.invViewProj, ndcX, ndcY, 0);
      const pFar = unprojectPoint(cam.invViewProj, ndcX, ndcY, 1);
      const rayDir = normalize3(sub3(pFar, pNear));

      const s = clamp(state.stationProgress, 0, STATION_COUNT - 1);
      const centerIdx = Math.round(s);
      const candidates = [centerIdx, centerIdx - 1, centerIdx + 1];

      let bestHit: MossScreenHit | null = null;
      let bestDist = Number.POSITIVE_INFINITY;

      for (const idx of candidates) {
        const station = STATIONS[idx];
        if (!station) {
          continue;
        }
        const denom = dot3(rayDir, station.screenNormal);
        if (denom >= -1e-5) {
          continue;
        }
        const t =
          dot3(sub3(station.screenCenter, pNear), station.screenNormal) / denom;
        if (t <= 0 || t >= bestDist) {
          continue;
        }
        const hitP: Vec3 = [
          pNear[0] + rayDir[0] * t,
          pNear[1] + rayDir[1] * t,
          pNear[2] + rayDir[2] * t,
        ];
        const rel = sub3(hitP, station.screenCenter);
        const localX = dot3(rel, station.screenRight);
        const localY = dot3(rel, station.screenUp);

        if (
          Math.abs(localX) <= SCREEN_HALF_W &&
          Math.abs(localY) <= SCREEN_HALF_H
        ) {
          bestDist = t;
          bestHit = {
            stationIndex: station.index,
            u: localX / (2 * SCREEN_HALF_W) + 0.5,
            v: 0.5 - localY / (2 * SCREEN_HALF_H),
          };
        }
      }

      return bestHit;
    };

    const captureFrameBitmap = async (
      state: MossRenderFrameState
    ): Promise<ImageBitmap | null> => {
      if (destroyed) {
        return null;
      }
      try {
        render(state);
        return await createImageBitmap(canvas);
      } catch {
        return null;
      }
    };

    const destroy = (): void => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      destroyRenderTargets();
      for (const media of stationMedia) {
        media.current.texture?.destroy();
        media.previous.texture?.destroy();
        media.current.texture = null;
        media.previous.texture = null;
        media.bindGroup = null;
      }
      destroyOwned();
      try {
        context.unconfigure();
      } catch {
        // Canvas may already be detached.
      }
    };

    // Initialize targets to current canvas dimensions if already laid out.
    if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
      resize(
        canvas.clientWidth,
        canvas.clientHeight,
        window.devicePixelRatio || 1
      );
    }

    return {
      canvas,
      captureFrameBitmap,
      destroy,
      hitTestScreen,
      render,
      resize,
      setStationMedia,
    };
  } catch {
    destroyOwned();
    return null;
  }
};
