import ipadProMeta from "@/assets/moss-world/ipad-pro.json";
import ipadProUrl from "@/assets/moss-world/ipad-pro.webp?url";
import { compileShader, getGpu } from "@/components/lighting/gpu";
import {
  ASCII_CELL_H,
  ASCII_CELL_W,
  buildAsciiGlyphAtlas,
} from "@/lib/ascii-meadow";
import {
  getMossCameraScale,
  hitTestMossIpadScreen,
  MOSS_FLOOR,
  type MossCamera,
  type MossIpadScreenHit,
  viewportToWorld,
} from "@/lib/moss-floor";
import {
  ASCII_DRAW_WGSL,
  ASCII_REDUCE_WGSL,
  BLUR_H_WGSL,
  BLUR_V_WGSL,
  CLOUD_DETAIL_3D_WGSL,
  CLOUD_DETAIL_SIZE,
  CLOUD_NOISE_3D_WGSL,
  CLOUD_PRESENT_WGSL,
  CLOUD_RAYMARCH_WGSL,
  CLOUD_VOL_SIZE,
  COMPOSITE_WGSL,
  DOWNSAMPLE_WGSL,
  FRAME,
  FRAME_FLOATS,
  IPAD_PRO_WGSL,
  MIPMAP_WGSL,
  WAKE_COMPUTE_WGSL,
  WAKE_GRID_H,
  WAKE_GRID_W,
} from "./moss-shaders";

export type MossRenderMode = "ascii" | "flow";

export interface MossSlideSource {
  glowColor: readonly [number, number, number];
  image?: ImageBitmap | HTMLImageElement | null;
  video?: HTMLVideoElement | null;
}

export interface MossGlassLens {
  /** Optional curved bevel width in CSS px (defaults to 26 for card, 14 for button). */
  bevelWidth?: number;
  /** Corner radius in CSS px. */
  cornerRadius: number;
  /** Optional interactive hover/press luminosity boost [0..1] for crystal buttons. */
  glow?: number;
  /** Height in CSS px. */
  height: number;
  /** Optional optical refraction pull in CSS px (defaults to 30 for card, 18 for button). */
  refractStrength?: number;
  /** Width in CSS px. */
  width: number;
  /** Left edge in viewport CSS px. */
  x: number;
  /** Top edge in viewport CSS px. */
  y: number;
}

export interface MossMeadowRipple {
  /** Seconds elapsed since the meadow tap ripple started. */
  ageSeconds: number;
  /** Ripple strength [0..1]; 0 when inactive. */
  strength: number;
  /** World px origin of the breeze ring. */
  x: number;
  y: number;
}

export interface MossTransitionState {
  /** Vertical altitude sweep through the cloud layer during takeoff/landing. */
  ascentZ: number;
  /** Cloud-edge gathering surge [0..1] while piercing the cloud deck. */
  cloudRush: number;
  /** Vertical pitch angle (radians) aligned with ascent/descent camera travel. */
  ipadExtraPitch: number;
  /** Horizontal world-px sweep offset during departure so the iPad clears past the upper-right. */
  ipadOffsetX?: number;
  /** Vertical world-px glide offset along the ascent/descent camera axis. */
  ipadOffsetY?: number;
  /** Opacity [0..1] of the floating 3D iPad Pro. */
  ipadOpacity: number;
  /** Scale multiplier of the floating 3D iPad Pro during arrival/departure. */
  ipadScale: number;
  /** Height above cloud base [0..1]; zero throughout the clear-air leg. */
  skyProgress: number;
}

export interface MossRenderFrameState {
  camera: MossCamera;
  /** Frame delta time in seconds for air-wake integration. */
  dtSeconds?: number;
  /** Up to 2 live screen-space glass lenses (0: HUD card, 1: Back button). */
  glassLenses?: readonly [MossGlassLens | null, MossGlassLens | null];
  night?: boolean;
  /** True when pointer is actively swirling clouds (not dragging / over screen / over HUD). */
  pointerActive?: boolean;
  /** Smoothed pointer velocity in world px/sec for parting cloud vapor. */
  pointerVelWorldX?: number;
  pointerVelWorldY?: number;
  /** Current pointer world coordinates in world px. */
  pointerWorldX?: number;
  pointerWorldY?: number;
  /** Normalized pointer [-1, 1]; drives 3D iPad mouse-tilt, parallax & AR glass reflection. */
  pointerX: number;
  pointerY: number;
  /** "ascii" (default crisp 5x7 rolling ASCII clouds) or "flow" (pure 3D volumetric clouds). */
  renderMode?: MossRenderMode;
  /** Optional active sky tap ripple. */
  ripple?: MossMeadowRipple | null;
  /** Directional slide glide sign (-1, 0, or +1) during project/slide transitions. */
  slideDir?: number;
  /** Slide/project crossfade [0..1] (1 = current). */
  slideMix?: number;
  /** Elapsed seconds, for rolling 3D cloud advection and convective boiling. */
  timeSeconds: number;
  /** Optional Ascent/Descent cloud transition state (defaults to settled open sky). */
  transition?: MossTransitionState;
}

export interface MossRendererOptions {
  /** Called if an asynchronous resource finishes preparing. */
  onAssetReady?: () => void;
  /** Static light and frozen strands when prefers-reduced-motion is enabled. */
  reducedMotion?: boolean;
}

export interface MossRenderer {
  /** True while the meadow animates: the frame loop should keep running. */
  readonly animated: boolean;
  readonly canvas: HTMLCanvasElement;
  captureFrameBitmap: (
    state: MossRenderFrameState
  ) => Promise<ImageBitmap | null>;
  destroy: () => void;
  hitTestScreen: (
    xNorm: number,
    yNorm: number,
    state: MossRenderFrameState
  ) => MossIpadScreenHit | null;
  render: (state: MossRenderFrameState) => void;
  resize: (widthCss: number, heightCss: number, dpr: number) => void;
  setActiveMedia: (
    current: MossSlideSource,
    previous?: MossSlideSource | null
  ) => void;
}

// GPUTextureUsage / GPUBufferUsage / GPUShaderStage constants (DOM lib omits namespaces).
/** COPY_DST | TEXTURE_BINDING | RENDER_ATTACHMENT */
const TEX_MIP_RENDER = 0x16;
/** TEXTURE_BINDING | RENDER_ATTACHMENT */
const TEX_RENDER_TARGET = 0x14;
/** TEXTURE_BINDING | STORAGE_BINDING (3D cloud volume texture) */
const TEX_STORAGE_SAMPLE = 0x0c;
/** COPY_DST | TEXTURE_BINDING */
const TEX_SAMPLE_COPY = 0x06;
/** UNIFORM | COPY_DST */
const BUF_UNIFORM_COPY = 0x48;
/** STORAGE | COPY_DST */
const BUF_STORAGE_COPY = 0x88;
const STAGE_FRAGMENT = 0x2;
const STAGE_VF = 0x3;
const STAGE_COMPUTE = 0x4;

const EXPOSURE = 1.24;
const SCREEN_BRIGHTNESS = 0.96;
const SCREEN_GLOW = 0.22;
const MAX_RENDER_DPR = 2;
/** Cloud raymarch renders at crisp ~0.85x CSS resolution with coarse-to-fine empty-space skipping. */
const CLOUD_RENDER_SCALE = 0.85;
const MAX_CLOUD_TEX_W = 1280;

/** Number of 3D perspective slices extruding the machined Space Black aluminum iPad body. */
const IPAD_3D_SLICES = 18;
const WIND_ANGLE_RAD = (24 * Math.PI) / 180;
const WIND_DIR_X = Math.cos(WIND_ANGLE_RAD);
const WIND_DIR_Y = Math.sin(WIND_ANGLE_RAD);

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const getMipCount = (width: number, height: number): number =>
  Math.floor(Math.log2(Math.max(1, width, height))) + 1;

const sourceSize = (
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

const decodeSrgb = async (url: string, signal?: AbortSignal) => {
  const response = await fetch(url, signal ? { signal } : undefined);
  const blob = await response.blob();
  return createImageBitmap(blob, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
};

interface SlideSlot {
  height: number;
  key: unknown;
  lastVideoTime: number;
  texture: GPUTexture | null;
  width: number;
}

const emptySlot = (): SlideSlot => ({
  height: 0,
  key: null,
  lastVideoTime: -1,
  texture: null,
  width: 0,
});

interface RenderTargets {
  asciiDrawBindGroup: GPUBindGroup;
  asciiReduceBindGroup: GPUBindGroup;
  blurHBindGroup: GPUBindGroup;
  blurVBindGroup: GPUBindGroup;
  cellCols: number;
  cellRows: number;
  cellTex: GPUTexture;
  cellView: GPUTextureView;
  cloudColTex: GPUTexture;
  cloudColView: GPUTextureView;
  cloudFlowTex: GPUTexture;
  cloudFlowView: GPUTextureView;
  cloudHeight: number;
  cloudPresentBindGroup: GPUBindGroup;
  cloudWidth: number;
  compositeBindGroup: GPUBindGroup;
  down1BindGroup: GPUBindGroup;
  down2BindGroup: GPUBindGroup;
  halfTex: GPUTexture;
  halfView: GPUTextureView;
  height: number;
  quarterTexA: GPUTexture;
  quarterTexB: GPUTexture;
  quarterViewA: GPUTextureView;
  quarterViewB: GPUTextureView;
  sceneTex: GPUTexture;
  sceneView: GPUTextureView;
  width: number;
}

interface SharedMossGpu {
  anisoSampler: GPUSampler;
  asciiDrawLayout: GPUBindGroupLayout;
  asciiDrawPipeline: GPURenderPipeline;
  asciiReducePipeline: GPURenderPipeline;
  atlas: ReturnType<typeof buildAsciiGlyphAtlas>;
  atlasView: GPUTextureView;
  blankDark: GPUTexture;
  blurHPipeline: GPURenderPipeline;
  blurVPipeline: GPURenderPipeline;
  cloudDetailView: GPUTextureView;
  cloudPresentPipeline: GPURenderPipeline;
  cloudRaymarchLayout: GPUBindGroupLayout;
  cloudRaymarchPipeline: GPURenderPipeline;
  cloudVolView: GPUTextureView;
  compositePipeline: GPURenderPipeline;
  coversBuffer: GPUBuffer;
  device: GPUDevice;
  downsamplePipeline: GPURenderPipeline;
  format: GPUTextureFormat;
  generateMips: (texture: GPUTexture, levels: number) => void;
  ipadChassisTex: GPUTexture;
  ipadProLayout: GPUBindGroupLayout;
  ipadProPipeline: GPURenderPipeline;
  ipadTexReady: number;
  linSampler: GPUSampler;
  nearSampler: GPUSampler;
  oneTexFrameLayout: GPUBindGroupLayout;
  repeatSampler: GPUSampler;
  singleTexLayout: GPUBindGroupLayout;
  twoTexFrameLayout: GPUBindGroupLayout;
  wakeComputeLayout: GPUBindGroupLayout;
  wakePipeline: GPUComputePipeline;
}

let sharedMossGpuPromise: Promise<SharedMossGpu | null> | null = null;

const getSharedMossGpu = (): Promise<SharedMossGpu | null> => {
  if (sharedMossGpuPromise) {
    return sharedMossGpuPromise;
  }
  if (typeof navigator === "undefined" || !navigator.gpu) {
    return Promise.resolve(null);
  }
  sharedMossGpuPromise = (async () => {
    try {
      const { device, format } = await getGpu();
      const [
        cloudNoiseModule,
        cloudDetailModule,
        wakeModule,
        cloudRaymarchModule,
        asciiReduceModule,
        asciiDrawModule,
        cloudPresentModule,
        ipadProModule,
        mipModule,
        downModule,
        blurHModule,
        blurVModule,
        compositeModule,
      ] = await Promise.all([
        compileShader(device, CLOUD_NOISE_3D_WGSL),
        compileShader(device, CLOUD_DETAIL_3D_WGSL),
        compileShader(device, WAKE_COMPUTE_WGSL),
        compileShader(device, CLOUD_RAYMARCH_WGSL),
        compileShader(device, ASCII_REDUCE_WGSL),
        compileShader(device, ASCII_DRAW_WGSL),
        compileShader(device, CLOUD_PRESENT_WGSL),
        compileShader(device, IPAD_PRO_WGSL),
        compileShader(device, MIPMAP_WGSL),
        compileShader(device, DOWNSAMPLE_WGSL),
        compileShader(device, BLUR_H_WGSL),
        compileShader(device, BLUR_V_WGSL),
        compileShader(device, COMPOSITE_WGSL),
      ]);

      const anisoSampler = device.createSampler({
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
        magFilter: "linear",
        maxAnisotropy: 16,
        minFilter: "linear",
        mipmapFilter: "linear",
      });
      const linSampler = device.createSampler({
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
        magFilter: "linear",
        minFilter: "linear",
        mipmapFilter: "linear",
      });
      const repeatSampler = device.createSampler({
        addressModeU: "repeat",
        addressModeV: "repeat",
        addressModeW: "repeat",
        magFilter: "linear",
        minFilter: "linear",
      });
      const nearSampler = device.createSampler({
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
        magFilter: "nearest",
        minFilter: "nearest",
        mipmapFilter: "nearest",
      });

      const blankDark = device.createTexture({
        format: "rgba8unorm",
        size: [1, 1],
        usage: TEX_SAMPLE_COPY,
      });
      device.queue.writeTexture(
        { texture: blankDark },
        new Uint8Array([4, 5, 7, 255]),
        { bytesPerRow: 4 },
        [1, 1]
      );

      const atlas = buildAsciiGlyphAtlas();
      const atlasTex = device.createTexture({
        format: "rgba8unorm",
        size: [atlas.width, atlas.height],
        usage: TEX_SAMPLE_COPY,
      });
      device.queue.writeTexture(
        { texture: atlasTex },
        atlas.rgba.buffer,
        { bytesPerRow: atlas.width * 4 },
        [atlas.width, atlas.height]
      );
      const atlasView = atlasTex.createView();

      const coversBuffer = device.createBuffer({
        size: atlas.covers.byteLength,
        usage: BUF_STORAGE_COPY,
      });
      device.queue.writeBuffer(
        coversBuffer,
        0,
        atlas.covers.buffer,
        atlas.covers.byteOffset,
        atlas.covers.byteLength
      );

      const cloudVolTex = device.createTexture({
        dimension: "3d",
        format: "rgba8unorm",
        size: [CLOUD_VOL_SIZE, CLOUD_VOL_SIZE, CLOUD_VOL_SIZE],
        usage: TEX_STORAGE_SAMPLE,
      });
      const cloudVolView = cloudVolTex.createView({ dimension: "3d" });

      const cloudDetailTex = device.createTexture({
        dimension: "3d",
        format: "rgba8unorm",
        size: [CLOUD_DETAIL_SIZE, CLOUD_DETAIL_SIZE, CLOUD_DETAIL_SIZE],
        usage: TEX_STORAGE_SAMPLE,
      });
      const cloudDetailView = cloudDetailTex.createView({ dimension: "3d" });

      const cloudNoiseLayout = device.createBindGroupLayout({
        entries: [
          {
            binding: 0,
            storageTexture: {
              access: "write-only",
              format: "rgba8unorm",
              viewDimension: "3d",
            },
            visibility: STAGE_COMPUTE,
          },
        ],
      });
      const wakeComputeLayout = device.createBindGroupLayout({
        entries: [
          {
            binding: 0,
            buffer: { type: "uniform" },
            visibility: STAGE_COMPUTE,
          },
          {
            binding: 1,
            buffer: { type: "read-only-storage" },
            visibility: STAGE_COMPUTE,
          },
          {
            binding: 2,
            buffer: { type: "storage" },
            visibility: STAGE_COMPUTE,
          },
        ],
      });
      const cloudRaymarchLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, buffer: {}, visibility: STAGE_VF },
          {
            binding: 1,
            texture: { viewDimension: "3d" },
            visibility: STAGE_FRAGMENT,
          },
          {
            binding: 2,
            buffer: { type: "read-only-storage" },
            visibility: STAGE_FRAGMENT,
          },
          { binding: 3, sampler: {}, visibility: STAGE_FRAGMENT },
          {
            binding: 4,
            texture: { viewDimension: "3d" },
            visibility: STAGE_FRAGMENT,
          },
        ],
      });
      const oneTexFrameLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, buffer: {}, visibility: STAGE_VF },
          { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
          { binding: 2, sampler: {}, visibility: STAGE_FRAGMENT },
        ],
      });
      const twoTexFrameLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, buffer: {}, visibility: STAGE_VF },
          { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
          { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
          { binding: 3, sampler: {}, visibility: STAGE_FRAGMENT },
        ],
      });
      const asciiDrawLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, buffer: {}, visibility: STAGE_VF },
          { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
          { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
          {
            binding: 3,
            buffer: { type: "read-only-storage" },
            visibility: STAGE_FRAGMENT,
          },
          { binding: 4, sampler: {}, visibility: STAGE_FRAGMENT },
        ],
      });
      const ipadProLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, buffer: {}, visibility: STAGE_VF },
          { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
          { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
          { binding: 3, texture: {}, visibility: STAGE_FRAGMENT },
          { binding: 4, sampler: {}, visibility: STAGE_FRAGMENT },
          { binding: 5, sampler: {}, visibility: STAGE_FRAGMENT },
          { binding: 6, texture: {}, visibility: STAGE_FRAGMENT },
        ],
      });
      const singleTexLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, texture: {}, visibility: STAGE_FRAGMENT },
          { binding: 1, sampler: {}, visibility: STAGE_FRAGMENT },
        ],
      });

      const twoTexFramePipelineLayout = device.createPipelineLayout({
        bindGroupLayouts: [twoTexFrameLayout],
      });
      const oneTexFramePipelineLayout = device.createPipelineLayout({
        bindGroupLayouts: [oneTexFrameLayout],
      });

      const cloudNoisePipelineLayout = device.createPipelineLayout({
        bindGroupLayouts: [cloudNoiseLayout],
      });

      const [
        cloudNoisePipeline,
        cloudDetailPipeline,
        wakePipeline,
        cloudRaymarchPipeline,
        asciiReducePipeline,
        asciiDrawPipeline,
        cloudPresentPipeline,
        ipadProPipeline,
        mipPipeline,
        downsamplePipeline,
        blurHPipeline,
        blurVPipeline,
        compositePipeline,
      ] = await Promise.all([
        device.createComputePipelineAsync({
          compute: { entryPoint: "cs_main", module: cloudNoiseModule },
          layout: cloudNoisePipelineLayout,
        }),
        device.createComputePipelineAsync({
          compute: { entryPoint: "cs_main", module: cloudDetailModule },
          layout: cloudNoisePipelineLayout,
        }),
        device.createComputePipelineAsync({
          compute: { entryPoint: "cs_main", module: wakeModule },
          layout: device.createPipelineLayout({
            bindGroupLayouts: [wakeComputeLayout],
          }),
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: cloudRaymarchModule,
            targets: [{ format: "rgba16float" }, { format: "rgba16float" }],
          },
          layout: device.createPipelineLayout({
            bindGroupLayouts: [cloudRaymarchLayout],
          }),
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: cloudRaymarchModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: asciiReduceModule,
            targets: [{ format: "rgba16float" }],
          },
          layout: twoTexFramePipelineLayout,
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: asciiReduceModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: asciiDrawModule,
            targets: [{ format: "rgba8unorm" }],
          },
          layout: device.createPipelineLayout({
            bindGroupLayouts: [asciiDrawLayout],
          }),
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: asciiDrawModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: cloudPresentModule,
            targets: [{ format: "rgba8unorm" }],
          },
          layout: oneTexFramePipelineLayout,
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: cloudPresentModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: ipadProModule,
            targets: [
              {
                blend: {
                  alpha: { dstFactor: "one-minus-src-alpha", srcFactor: "one" },
                  color: { dstFactor: "one-minus-src-alpha", srcFactor: "one" },
                },
                format: "rgba8unorm",
              },
            ],
          },
          layout: device.createPipelineLayout({
            bindGroupLayouts: [ipadProLayout],
          }),
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: ipadProModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: mipModule,
            targets: [{ format: "rgba8unorm" }],
          },
          layout: device.createPipelineLayout({
            bindGroupLayouts: [singleTexLayout],
          }),
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: mipModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: downModule,
            targets: [{ format: "rgba8unorm" }],
          },
          layout: device.createPipelineLayout({
            bindGroupLayouts: [singleTexLayout],
          }),
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: downModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: blurHModule,
            targets: [{ format: "rgba8unorm" }],
          },
          layout: device.createPipelineLayout({
            bindGroupLayouts: [singleTexLayout],
          }),
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: blurHModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: blurVModule,
            targets: [{ format: "rgba8unorm" }],
          },
          layout: device.createPipelineLayout({
            bindGroupLayouts: [singleTexLayout],
          }),
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: blurVModule },
        }),
        device.createRenderPipelineAsync({
          fragment: {
            entryPoint: "fs_main",
            module: compositeModule,
            targets: [{ format }],
          },
          layout: twoTexFramePipelineLayout,
          primitive: { topology: "triangle-list" },
          vertex: { entryPoint: "vs_main", module: compositeModule },
        }),
      ]);

      // Bake the seamless 128^3 base shape + 32^3 detail/curl 3D cloud volumes ONCE per session.
      {
        const noiseBindGroup = device.createBindGroup({
          entries: [{ binding: 0, resource: cloudVolView }],
          layout: cloudNoiseLayout,
        });
        const detailBindGroup = device.createBindGroup({
          entries: [{ binding: 0, resource: cloudDetailView }],
          layout: cloudNoiseLayout,
        });
        const enc = device.createCommandEncoder();
        const pass = enc.beginComputePass();
        pass.setPipeline(cloudNoisePipeline);
        pass.setBindGroup(0, noiseBindGroup);
        const shapeGroups = Math.ceil(CLOUD_VOL_SIZE / 4);
        pass.dispatchWorkgroups(shapeGroups, shapeGroups, shapeGroups);

        pass.setPipeline(cloudDetailPipeline);
        pass.setBindGroup(0, detailBindGroup);
        const detailGroups = Math.ceil(CLOUD_DETAIL_SIZE / 4);
        pass.dispatchWorkgroups(detailGroups, detailGroups, detailGroups);
        pass.end();
        device.queue.submit([enc.finish()]);
      }

      const generateMips = (texture: GPUTexture, levels: number) => {
        if (levels <= 1) {
          return;
        }
        const encoder = device.createCommandEncoder();
        for (let level = 1; level < levels; level += 1) {
          const view = (mip: number) =>
            texture.createView({
              baseMipLevel: mip,
              dimension: "2d",
              mipLevelCount: 1,
            });
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              { loadOp: "clear", storeOp: "store", view: view(level) },
            ],
          });
          pass.setPipeline(mipPipeline);
          pass.setBindGroup(
            0,
            device.createBindGroup({
              entries: [
                { binding: 0, resource: view(level - 1) },
                { binding: 1, resource: linSampler },
              ],
              layout: singleTexLayout,
            })
          );
          pass.draw(3);
          pass.end();
        }
        device.queue.submit([encoder.finish()]);
      };

      let ipadChassisTex: GPUTexture = blankDark;
      let ipadTexReady = 0;
      try {
        const bitmap = await decodeSrgb(ipadProUrl);
        const levels = getMipCount(bitmap.width, bitmap.height);
        const texture = device.createTexture({
          format: "rgba8unorm",
          mipLevelCount: levels,
          size: [bitmap.width, bitmap.height],
          usage: TEX_MIP_RENDER,
        });
        device.queue.copyExternalImageToTexture(
          { source: bitmap },
          { premultipliedAlpha: false, texture },
          [bitmap.width, bitmap.height]
        );
        generateMips(texture, levels);
        bitmap.close();
        ipadChassisTex = texture;
        ipadTexReady = 1;
      } catch {
        // Falls back cleanly to procedural Space Black silhouette.
      }

      device.lost.then(() => {
        sharedMossGpuPromise = null;
      });

      return {
        anisoSampler,
        asciiDrawLayout,
        asciiDrawPipeline,
        asciiReducePipeline,
        atlas,
        atlasView,
        blankDark,
        blurHPipeline,
        blurVPipeline,
        cloudDetailView,
        cloudPresentPipeline,
        cloudRaymarchLayout,
        cloudRaymarchPipeline,
        cloudVolView,
        compositePipeline,
        coversBuffer,
        device,
        downsamplePipeline,
        format,
        generateMips,
        ipadChassisTex,
        ipadProLayout,
        ipadProPipeline,
        ipadTexReady,
        linSampler,
        nearSampler,
        oneTexFrameLayout,
        repeatSampler,
        singleTexLayout,
        twoTexFrameLayout,
        wakeComputeLayout,
        wakePipeline,
      };
    } catch {
      sharedMossGpuPromise = null;
      return null;
    }
  })();
  return sharedMossGpuPromise;
};

/**
 * Pre-compiles WebGPU pipelines, bakes the 3D cumulus cloud volume, and uploads
 * the Cycles-baked iPad Pro texture on hover so clicking a keycap starts Ascent
 * on the very next vsync with zero delay.
 */
export const warmMossRenderer = (): void => {
  getSharedMossGpu().catch(() => undefined);
};

export const createMossRenderer = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  options: MossRendererOptions = {}
): Promise<MossRenderer | null> => {
  if (typeof navigator === "undefined" || !navigator.gpu) {
    return null;
  }
  const floor = MOSS_FLOOR;
  const owned: { destroy: () => void }[] = [];
  let destroyed = false;
  const own = <T extends { destroy: () => void }>(resource: T): T => {
    owned.push(resource);
    return resource;
  };

  try {
    const shared = await getSharedMossGpu();
    if (!shared || signal.aborted) {
      return null;
    }
    const {
      anisoSampler,
      asciiDrawLayout,
      asciiDrawPipeline,
      asciiReducePipeline,
      atlas,
      atlasView,
      blankDark,
      blurHPipeline,
      blurVPipeline,
      cloudDetailView,
      cloudPresentPipeline,
      cloudRaymarchLayout,
      cloudRaymarchPipeline,
      cloudVolView,
      compositePipeline,
      coversBuffer,
      device,
      downsamplePipeline,
      format,
      generateMips,
      ipadChassisTex,
      ipadProLayout,
      ipadProPipeline,
      ipadTexReady,
      linSampler,
      nearSampler,
      oneTexFrameLayout,
      repeatSampler,
      singleTexLayout,
      twoTexFrameLayout,
      wakeComputeLayout,
      wakePipeline,
    } = shared;

    const context = canvas.getContext(
      "webgpu"
    ) as unknown as GPUCanvasContext | null;
    if (!context) {
      return null;
    }
    context.configure({ alphaMode: "premultiplied", device, format });

    // --- Per-instance air-wake & uniform buffers -------------------------
    const wakeByteLength = WAKE_GRID_W * WAKE_GRID_H * 4 * 4;
    const wakeBufA = own(
      device.createBuffer({ size: wakeByteLength, usage: BUF_STORAGE_COPY })
    );
    const wakeBufB = own(
      device.createBuffer({ size: wakeByteLength, usage: BUF_STORAGE_COPY })
    );
    const frameBuffer = own(
      device.createBuffer({ size: FRAME_FLOATS * 4, usage: BUF_UNIFORM_COPY })
    );
    const frameData = new Float32Array(FRAME_FLOATS);

    // --- Ping-pong compute & raymarch bind groups ------------------------
    const wakeComputeBindGroups: [GPUBindGroup, GPUBindGroup] = [
      device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          { binding: 1, resource: { buffer: wakeBufA } },
          { binding: 2, resource: { buffer: wakeBufB } },
        ],
        layout: wakeComputeLayout,
      }),
      device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          { binding: 1, resource: { buffer: wakeBufB } },
          { binding: 2, resource: { buffer: wakeBufA } },
        ],
        layout: wakeComputeLayout,
      }),
    ];

    const cloudRaymarchBindGroups: [GPUBindGroup, GPUBindGroup] = [
      device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          { binding: 1, resource: cloudVolView },
          { binding: 2, resource: { buffer: wakeBufB } },
          { binding: 3, resource: repeatSampler },
          { binding: 4, resource: cloudDetailView },
        ],
        layout: cloudRaymarchLayout,
      }),
      device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          { binding: 1, resource: cloudVolView },
          { binding: 2, resource: { buffer: wakeBufA } },
          { binding: 3, resource: repeatSampler },
          { binding: 4, resource: cloudDetailView },
        ],
        layout: cloudRaymarchLayout,
      }),
    ];

    let wakeParity: 0 | 1 = 0;

    const curSlot = emptySlot();
    const prevSlot = emptySlot();
    let curSource: MossSlideSource | null = null;
    let prevSource: MossSlideSource | null = null;
    let screenDirty = true;
    let ipadBindGroup: GPUBindGroup;

    // --- Offscreen render targets ----------------------------------------
    let targets: RenderTargets | null = null;

    const rebuildIpadBindGroup = () => {
      ipadBindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          { binding: 1, resource: ipadChassisTex.createView() },
          { binding: 2, resource: (curSlot.texture ?? blankDark).createView() },
          {
            binding: 3,
            resource: (
              prevSlot.texture ??
              curSlot.texture ??
              blankDark
            ).createView(),
          },
          { binding: 4, resource: anisoSampler },
          { binding: 5, resource: linSampler },
          {
            binding: 6,
            resource: targets?.cloudColView ?? blankDark.createView(),
          },
        ],
        layout: ipadProLayout,
      });
      screenDirty = false;
    };
    rebuildIpadBindGroup();

    const destroyTargets = () => {
      if (!targets) {
        return;
      }
      targets.cloudColTex.destroy();
      targets.cloudFlowTex.destroy();
      targets.cellTex.destroy();
      targets.sceneTex.destroy();
      targets.halfTex.destroy();
      targets.quarterTexA.destroy();
      targets.quarterTexB.destroy();
      targets = null;
    };

    const ensureRenderTargets = (
      width: number,
      height: number,
      widthCss: number,
      heightCss: number
    ): RenderTargets => {
      const targetCloudW = Math.min(
        MAX_CLOUD_TEX_W,
        Math.max(240, Math.round(widthCss * CLOUD_RENDER_SCALE))
      );
      const targetCloudH = Math.max(
        160,
        Math.round((targetCloudW * heightCss) / Math.max(1, widthCss))
      );
      const cellCols = Math.max(1, Math.ceil(widthCss / ASCII_CELL_W));
      const cellRows = Math.max(1, Math.ceil(heightCss / ASCII_CELL_H));

      if (
        targets &&
        targets.width === width &&
        targets.height === height &&
        targets.cloudWidth === targetCloudW &&
        targets.cloudHeight === targetCloudH &&
        targets.cellCols === cellCols &&
        targets.cellRows === cellRows
      ) {
        return targets;
      }
      destroyTargets();

      const halfW = Math.max(1, Math.ceil(width / 2));
      const halfH = Math.max(1, Math.ceil(height / 2));
      const qW = Math.max(1, Math.ceil(width / 4));
      const qH = Math.max(1, Math.ceil(height / 4));

      const cloudColTex = device.createTexture({
        format: "rgba16float",
        size: [targetCloudW, targetCloudH],
        usage: TEX_RENDER_TARGET,
      });
      const cloudFlowTex = device.createTexture({
        format: "rgba16float",
        size: [targetCloudW, targetCloudH],
        usage: TEX_RENDER_TARGET,
      });
      const cellTex = device.createTexture({
        format: "rgba16float",
        size: [cellCols, cellRows],
        usage: TEX_RENDER_TARGET,
      });
      const sceneTex = device.createTexture({
        format: "rgba8unorm",
        size: [width, height],
        usage: TEX_RENDER_TARGET,
      });
      const halfTex = device.createTexture({
        format: "rgba8unorm",
        size: [halfW, halfH],
        usage: TEX_RENDER_TARGET,
      });
      const quarterTexA = device.createTexture({
        format: "rgba8unorm",
        size: [qW, qH],
        usage: TEX_RENDER_TARGET,
      });
      const quarterTexB = device.createTexture({
        format: "rgba8unorm",
        size: [qW, qH],
        usage: TEX_RENDER_TARGET,
      });

      const cloudColView = cloudColTex.createView();
      const cloudFlowView = cloudFlowTex.createView();
      const cellView = cellTex.createView();
      const sceneView = sceneTex.createView();
      const halfView = halfTex.createView();
      const quarterViewA = quarterTexA.createView();
      const quarterViewB = quarterTexB.createView();

      targets = {
        asciiDrawBindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: { buffer: frameBuffer } },
            { binding: 1, resource: cellView },
            { binding: 2, resource: atlasView },
            { binding: 3, resource: { buffer: coversBuffer } },
            { binding: 4, resource: nearSampler },
          ],
          layout: asciiDrawLayout,
        }),
        asciiReduceBindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: { buffer: frameBuffer } },
            { binding: 1, resource: cloudColView },
            { binding: 2, resource: cloudFlowView },
            { binding: 3, resource: linSampler },
          ],
          layout: twoTexFrameLayout,
        }),
        blurHBindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: quarterViewA },
            { binding: 1, resource: linSampler },
          ],
          layout: singleTexLayout,
        }),
        blurVBindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: quarterViewB },
            { binding: 1, resource: linSampler },
          ],
          layout: singleTexLayout,
        }),
        cellCols,
        cellRows,
        cellTex,
        cellView,
        cloudColTex,
        cloudColView,
        cloudFlowTex,
        cloudFlowView,
        cloudHeight: targetCloudH,
        cloudPresentBindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: { buffer: frameBuffer } },
            { binding: 1, resource: cloudColView },
            { binding: 2, resource: linSampler },
          ],
          layout: oneTexFrameLayout,
        }),
        cloudWidth: targetCloudW,
        compositeBindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: { buffer: frameBuffer } },
            { binding: 1, resource: sceneView },
            { binding: 2, resource: quarterViewA },
            { binding: 3, resource: linSampler },
          ],
          layout: twoTexFrameLayout,
        }),
        down1BindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: sceneView },
            { binding: 1, resource: linSampler },
          ],
          layout: singleTexLayout,
        }),
        down2BindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: halfView },
            { binding: 1, resource: linSampler },
          ],
          layout: singleTexLayout,
        }),
        halfTex,
        halfView,
        height,
        quarterTexA,
        quarterTexB,
        quarterViewA,
        quarterViewB,
        sceneTex,
        sceneView,
        width,
      };
      // Re-bind live `cloudColView` into `ipadBindGroup` whenever render targets recreate!
      screenDirty = true;
      return targets;
    };

    // --- Active slide media sync -----------------------------------------
    const syncSlot = (
      slot: SlideSlot,
      source: MossSlideSource | null
    ): boolean => {
      const video = source?.video ?? null;
      const playable =
        video && video.readyState >= 2 && video.videoWidth > 0 ? video : null;
      const element = playable ?? source?.image ?? null;
      if (!element) {
        if (slot.texture) {
          slot.texture.destroy();
          slot.texture = null;
          slot.key = null;
          slot.width = 0;
          slot.height = 0;
          return true;
        }
        return false;
      }
      const { height, width } = sourceSize(element);
      if (width === 0 || height === 0) {
        return false;
      }
      const isVideo = element === playable;
      const sameElement = slot.key === element;
      if (
        sameElement &&
        (!isVideo || (playable && playable.currentTime === slot.lastVideoTime))
      ) {
        return false;
      }
      let recreated = false;
      if (!(slot.texture && slot.width === width && slot.height === height)) {
        slot.texture?.destroy();
        slot.texture = device.createTexture({
          format: "rgba8unorm",
          mipLevelCount: isVideo ? 1 : getMipCount(width, height),
          size: [width, height],
          usage: TEX_MIP_RENDER,
        });
        slot.width = width;
        slot.height = height;
        recreated = true;
      }
      try {
        device.queue.copyExternalImageToTexture(
          { source: element },
          { texture: slot.texture },
          [width, height]
        );
      } catch {
        return recreated;
      }
      if (!isVideo) {
        generateMips(slot.texture, slot.texture.mipLevelCount);
      }
      slot.key = element;
      slot.lastVideoTime = playable ? playable.currentTime : -1;
      return recreated || !sameElement;
    };

    // --- Viewport & static geometry constants ----------------------------
    let cssWidth = Math.max(1, canvas.clientWidth || window.innerWidth);
    let cssHeight = Math.max(1, canvas.clientHeight || window.innerHeight);
    let dpr = 1;

    const resize = (widthCss: number, heightCss: number, nextDpr: number) => {
      cssWidth = Math.max(1, widthCss);
      cssHeight = Math.max(1, heightCss);
      dpr = clamp(nextDpr, 1, MAX_RENDER_DPR);
      const width = Math.max(1, Math.round(cssWidth * dpr));
      const height = Math.max(1, Math.round(cssHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ensureRenderTargets(canvas.width, canvas.height, cssWidth, cssHeight);
    };

    const { ipad, sun } = floor;
    const ipadRad = (ipad.rotationDeg * Math.PI) / 180;
    const ipadCos = Math.cos(ipadRad);
    const ipadSin = Math.sin(ipadRad);
    const [screenHalfW, screenHalfH] = ipad.screenHalf;
    const [glassHalfW, glassHalfH] = ipad.glassHalf;
    const [bodyHalfW, bodyHalfH] = ipad.bodyHalf;
    const spriteHalfW = ipadProMeta.spriteHalf[0] ?? bodyHalfW + 16;
    const spriteHalfH = ipadProMeta.spriteHalf[1] ?? bodyHalfH + 16;

    const fitContain = (slot: SlideSlot): [number, number] => {
      if (!(slot.width && slot.height)) {
        return [1, 1];
      }
      const screenAspect = screenHalfW / screenHalfH;
      const aspect = slot.width / slot.height;
      return aspect > screenAspect
        ? [1, aspect / screenAspect]
        : [screenAspect / aspect, 1];
    };

    const writeLens = (
      f: Float32Array,
      rectOffset: number,
      styleOffset: number,
      lens: MossGlassLens | null | undefined,
      defaultBevel: number,
      defaultRefract: number
    ) => {
      if (!lens || lens.width <= 1 || lens.height <= 1) {
        f[rectOffset] = 0;
        f[rectOffset + 1] = 0;
        f[rectOffset + 2] = 0;
        f[rectOffset + 3] = 0;
        f[styleOffset] = 0;
        f[styleOffset + 1] = 0;
        f[styleOffset + 2] = 0;
        f[styleOffset + 3] = 0;
        return false;
      }
      f[rectOffset] = lens.x;
      f[rectOffset + 1] = lens.y;
      f[rectOffset + 2] = lens.width;
      f[rectOffset + 3] = lens.height;
      f[styleOffset] = lens.cornerRadius;
      f[styleOffset + 1] = lens.bevelWidth ?? defaultBevel;
      f[styleOffset + 2] = lens.refractStrength ?? defaultRefract;
      f[styleOffset + 3] = 1 + clamp(lens.glow ?? 0, 0, 1);
      return true;
    };

    const render = (state: MossRenderFrameState) => {
      if (destroyed) {
        return;
      }
      const rt = ensureRenderTargets(
        Math.max(1, canvas.width),
        Math.max(1, canvas.height),
        cssWidth,
        cssHeight
      );

      if (syncSlot(curSlot, curSource)) {
        screenDirty = true;
      }
      if (syncSlot(prevSlot, prevSource)) {
        screenDirty = true;
      }
      if (screenDirty) {
        rebuildIpadBindGroup();
      }

      const cameraScale = getMossCameraScale(
        state.camera,
        cssWidth,
        cssHeight,
        floor
      );
      const cloudBackingScale =
        cameraScale * (rt.cloudWidth / Math.max(1, cssWidth));
      const sceneBackingScale = cameraScale * dpr;
      const glowColor = curSource?.glowColor ?? [0.42, 0.72, 1.0];
      const fitCur = fitContain(curSlot);
      const fitPrev = fitContain(prevSlot.texture ? prevSlot : curSlot);
      const reduced = Boolean(options.reducedMotion);
      const isVolumetricMode = state.renderMode === "flow";

      const tr = state.transition;
      const skyProgress = tr ? tr.skyProgress : 1;
      const cloudRush = tr ? tr.cloudRush : 0;
      const ascentZ = tr ? tr.ascentZ : 0;
      const ipadScale = tr ? tr.ipadScale : 1;
      const ipadOpacity = tr ? tr.ipadOpacity : 1;
      const ipadExtraPitch = tr ? tr.ipadExtraPitch : 0;
      const ipadOffsetX = tr?.ipadOffsetX ?? 0;
      const ipadOffsetY = tr?.ipadOffsetY ?? 0;

      // Keep the iPad calm & level at rest (zero mouse tilt/parallax); use 3D vertical
      // pitch & upper-right departure sweep exclusively during Ascent/Descent.
      const tiltX = reduced ? 0 : ipadExtraPitch;
      const tiltY = 0;
      const parallaxX = reduced ? 0 : ipadOffsetX;
      const parallaxY = 0;

      const f = frameData;
      // Pass 1 runs in `cloudWidth x cloudHeight` space; Passes 2-4 run in full Retina space.
      f[FRAME.viewportCam] = rt.cloudWidth;
      f[FRAME.viewportCam + 1] = rt.cloudHeight;
      f[FRAME.viewportCam + 2] = state.camera.centerX;
      f[FRAME.viewportCam + 3] = state.camera.centerY;
      f[FRAME.scaleTime] = cloudBackingScale;
      f[FRAME.scaleTime + 1] = reduced ? 0 : state.timeSeconds;
      f[FRAME.scaleTime + 2] = dpr;
      f[FRAME.scaleTime + 3] = reduced ? 1 : 0;
      f[FRAME.worldSun] = floor.world.width;
      f[FRAME.worldSun + 1] = floor.world.height;
      f[FRAME.worldSun + 2] = sun.screenDir[0];
      f[FRAME.worldSun + 3] = sun.screenDir[1];
      f[FRAME.windDt] = WIND_DIR_X;
      f[FRAME.windDt + 1] = WIND_DIR_Y;
      f[FRAME.windDt + 2] = clamp(state.dtSeconds ?? 1 / 60, 0.002, 0.033);
      f[FRAME.windDt + 3] = EXPOSURE;
      f[FRAME.pointerNorm] = reduced ? 0 : state.pointerX;
      f[FRAME.pointerNorm + 1] = reduced ? 0 : state.pointerY;
      f[FRAME.pointerNorm + 2] = !reduced && state.pointerActive ? 1 : 0;
      f[FRAME.pointerNorm + 3] = isVolumetricMode ? 1 : 0;
      f[FRAME.pointerWorld] = state.pointerWorldX ?? -10_000;
      f[FRAME.pointerWorld + 1] = state.pointerWorldY ?? -10_000;
      f[FRAME.pointerWorld + 2] = state.pointerVelWorldX ?? 0;
      f[FRAME.pointerWorld + 3] = state.pointerVelWorldY ?? 0;
      const ripple = !reduced && state.ripple ? state.ripple : null;
      f[FRAME.ripple] = ripple ? ripple.x : 0;
      f[FRAME.ripple + 1] = ripple ? ripple.y : 0;
      f[FRAME.ripple + 2] = ripple ? ripple.ageSeconds : 10;
      f[FRAME.ripple + 3] = ripple ? ripple.strength : 0;
      f[FRAME.ipadTransform] = ipad.x;
      f[FRAME.ipadTransform + 1] = ipad.y;
      f[FRAME.ipadTransform + 2] = ipadCos;
      f[FRAME.ipadTransform + 3] = ipadSin;
      f[FRAME.ipadHalf] = screenHalfW;
      f[FRAME.ipadHalf + 1] = screenHalfH;
      f[FRAME.ipadHalf + 2] = glassHalfW;
      f[FRAME.ipadHalf + 3] = glassHalfH;
      f[FRAME.ipadBody] = bodyHalfW;
      f[FRAME.ipadBody + 1] = bodyHalfH;
      f[FRAME.ipadBody + 2] = ipad.screenCornerPx;
      f[FRAME.ipadBody + 3] = ipad.glassCornerPx;
      f[FRAME.ipadSprite] = spriteHalfW;
      f[FRAME.ipadSprite + 1] = spriteHalfH;
      f[FRAME.ipadSprite + 2] = parallaxX;
      f[FRAME.ipadSprite + 3] = parallaxY;
      f[FRAME.ipadTilt] = tiltX;
      f[FRAME.ipadTilt + 1] = tiltY;
      f[FRAME.ipadTilt + 2] = ipadScale;
      f[FRAME.ipadTilt + 3] = ipadOpacity;
      f[FRAME.transition] = skyProgress;
      f[FRAME.transition + 1] = cloudRush;
      f[FRAME.transition + 2] = ascentZ;
      f[FRAME.transition + 3] = reduced ? 0 : ipadOffsetY;
      f[FRAME.glow] = glowColor[0];
      f[FRAME.glow + 1] = glowColor[1];
      f[FRAME.glow + 2] = glowColor[2];
      f[FRAME.glow + 3] = curSlot.texture ? SCREEN_GLOW : 0.06;
      f[FRAME.slide] = fitCur[0];
      f[FRAME.slide + 1] = fitCur[1];
      f[FRAME.slide + 2] = fitPrev[0];
      f[FRAME.slide + 3] = fitPrev[1];
      f[FRAME.screenFlags] = curSlot.texture ? 1 : 0;
      f[FRAME.screenFlags + 1] = prevSlot.texture || curSlot.texture ? 1 : 0;
      f[FRAME.screenFlags + 2] = state.slideMix ?? 1;
      f[FRAME.screenFlags + 3] = state.slideDir ?? 0;
      f[FRAME.screenStyle] = SCREEN_BRIGHTNESS;
      f[FRAME.screenStyle + 1] = WAKE_GRID_W;
      f[FRAME.screenStyle + 2] = WAKE_GRID_H;
      f[FRAME.screenStyle + 3] = ipadTexReady;
      f[FRAME.asciiGrid] = rt.cellCols;
      f[FRAME.asciiGrid + 1] = rt.cellRows;
      f[FRAME.asciiGrid + 2] = atlas.glyphCount;
      f[FRAME.asciiGrid + 3] = atlas.rampCount;
      f[FRAME.theme] = state.night ? 1 : 0;

      const lens0Active = writeLens(
        f,
        FRAME.lens0Rect,
        FRAME.lens0Style,
        state.glassLenses?.[0],
        26,
        30
      );
      writeLens(
        f,
        FRAME.lens1Rect,
        FRAME.lens1Style,
        state.glassLenses?.[1],
        14,
        18
      );

      // Submit Pass 0 (Air Wake Compute) + Pass 1 (3D Volumetric Rolling Clouds MRT)
      device.queue.writeBuffer(frameBuffer, 0, f);
      const parity = wakeParity;
      wakeParity = parity === 0 ? 1 : 0;

      {
        const enc1 = device.createCommandEncoder();
        const computePass = enc1.beginComputePass();
        computePass.setPipeline(wakePipeline);
        computePass.setBindGroup(0, wakeComputeBindGroups[parity]);
        computePass.dispatchWorkgroups(
          Math.ceil(WAKE_GRID_W / 8),
          Math.ceil(WAKE_GRID_H / 8)
        );
        computePass.end();

        const cloudPass = enc1.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.cloudColView },
            { loadOp: "clear", storeOp: "store", view: rt.cloudFlowView },
          ],
        });
        cloudPass.setPipeline(cloudRaymarchPipeline);
        cloudPass.setBindGroup(0, cloudRaymarchBindGroups[parity]);
        cloudPass.draw(3);
        cloudPass.end();

        device.queue.submit([enc1.finish()]);
      }

      // Update viewport & scale to full Retina backing space for Passes 2-4!
      f[FRAME.viewportCam] = canvas.width;
      f[FRAME.viewportCam + 1] = canvas.height;
      f[FRAME.scaleTime] = sceneBackingScale;
      device.queue.writeBuffer(frameBuffer, 0, f, 0, 8);

      const enc2 = device.createCommandEncoder();

      if (!isVolumetricMode) {
        const reducePass = enc2.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.cellView },
          ],
        });
        reducePass.setPipeline(asciiReducePipeline);
        reducePass.setBindGroup(0, rt.asciiReduceBindGroup);
        reducePass.draw(3);
        reducePass.end();
      }

      // Pass 2: Razor-sharp 5x7 ASCII Clouds (or Pure 3D Volumetric Clouds) + 10-slice 3D iPad Pro -> `sceneTex`.
      {
        const scenePass = enc2.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 0, b: 0, g: 0, r: 0 },
              loadOp: "clear",
              storeOp: "store",
              view: rt.sceneView,
            },
          ],
        });
        if (isVolumetricMode) {
          scenePass.setPipeline(cloudPresentPipeline);
          scenePass.setBindGroup(0, rt.cloudPresentBindGroup);
          scenePass.draw(3);
        } else {
          scenePass.setPipeline(asciiDrawPipeline);
          scenePass.setBindGroup(0, rt.asciiDrawBindGroup);
          scenePass.draw(3);
        }

        if (ipadOpacity > 0.002) {
          scenePass.setPipeline(ipadProPipeline);
          scenePass.setBindGroup(0, ipadBindGroup);
          if (Math.abs(tiltX) > 0.002 || Math.abs(tiltY) > 0.002) {
            scenePass.draw(6, IPAD_3D_SLICES);
          } else {
            // Flat at rest: draw only the front face (instance 17), skipping 17 hidden back slices.
            scenePass.draw(6, 1, 0, IPAD_3D_SLICES - 1);
          }
        }
        scenePass.end();
      }

      // Pass 3: Quarter-res separable Gaussian frosted backdrop (only needed when frosted lens0 is active;
      // the clear bottom-center Close lens1 samples sharp `sceneTex` directly with zero blur passes!).
      if (lens0Active && skyProgress > 0.96) {
        const down1 = enc2.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.halfView },
          ],
        });
        down1.setPipeline(downsamplePipeline);
        down1.setBindGroup(0, rt.down1BindGroup);
        down1.draw(3);
        down1.end();

        const down2 = enc2.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.quarterViewA },
          ],
        });
        down2.setPipeline(downsamplePipeline);
        down2.setBindGroup(0, rt.down2BindGroup);
        down2.draw(3);
        down2.end();

        const blurH = enc2.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.quarterViewB },
          ],
        });
        blurH.setPipeline(blurHPipeline);
        blurH.setBindGroup(0, rt.blurHBindGroup);
        blurH.draw(3);
        blurH.end();

        const blurV = enc2.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.quarterViewA },
          ],
        });
        blurV.setPipeline(blurVPipeline);
        blurV.setBindGroup(0, rt.blurVBindGroup);
        blurV.draw(3);
        blurV.end();
      }

      // Pass 4: Swapchain composite + Native GPU Liquid Glass lenses (premultiplied alpha!).
      {
        const pass = enc2.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 0, b: 0, g: 0, r: 0 },
              loadOp: "clear",
              storeOp: "store",
              view: context.getCurrentTexture().createView(),
            },
          ],
        });
        pass.setPipeline(compositePipeline);
        pass.setBindGroup(0, rt.compositeBindGroup);
        pass.draw(3);
        pass.end();
      }

      device.queue.submit([enc2.finish()]);
    };

    const setActiveMedia = (
      current: MossSlideSource,
      previous?: MossSlideSource | null
    ) => {
      curSource = current;
      prevSource = previous ?? null;
      screenDirty = true;
    };

    const hitTestScreen = (
      xNorm: number,
      yNorm: number,
      state: MossRenderFrameState
    ): MossIpadScreenHit | null => {
      const world = viewportToWorld(
        xNorm * cssWidth,
        yNorm * cssHeight,
        state.camera,
        cssWidth,
        cssHeight,
        floor
      );
      return hitTestMossIpadScreen(world.x, world.y, floor);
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

    const destroy = () => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      destroyTargets();
      curSlot.texture?.destroy();
      prevSlot.texture?.destroy();
      for (const resource of owned) {
        resource.destroy();
      }
      try {
        context.unconfigure();
      } catch {
        // Canvas may already be detached.
      }
    };

    resize(cssWidth, cssHeight, window.devicePixelRatio || 1);
    options.onAssetReady?.();

    return {
      animated: !options.reducedMotion,
      canvas,
      captureFrameBitmap,
      destroy,
      hitTestScreen,
      render,
      resize,
      setActiveMedia,
    };
  } catch {
    destroyed = true;
    for (const resource of owned) {
      resource.destroy();
    }
    return null;
  }
};
