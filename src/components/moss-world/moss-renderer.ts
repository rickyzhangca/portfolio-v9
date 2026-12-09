import { compileShader, getGpu } from "@/components/lighting/gpu";
import {
  getMossCameraScale,
  hitTestMossIpadScreen,
  MOSS_FLOOR,
  type MossCamera,
  type MossIpadScreenHit,
  viewportToWorld,
} from "@/lib/moss-floor";
import {
  BLUR_H_WGSL,
  BLUR_V_WGSL,
  COMPOSITE_WGSL,
  DOWNSAMPLE_WGSL,
  FLOOR_WGSL,
  FRAME,
  FRAME_FLOATS,
  MIPMAP_WGSL,
  SCREEN_WGSL,
} from "./moss-shaders";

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

export interface MossRenderFrameState {
  camera: MossCamera;
  /** Up to 2 live screen-space glass lenses (0: HUD card, 1: Back button). */
  glassLenses?: readonly [MossGlassLens | null, MossGlassLens | null];
  /** Normalized pointer [-1, 1]; nudges canopy sway & AR glass parallax. */
  pointerX: number;
  pointerY: number;
  /** Directional slide glide sign (-1, 0, or +1) during project/slide transitions. */
  slideDir?: number;
  /** Slide/project crossfade [0..1] (1 = current). */
  slideMix?: number;
  /** Elapsed seconds, for the swaying canopy and spores. */
  timeSeconds: number;
}

export interface MossRendererOptions {
  /** Called when preview, 6K floor maps, or iPad mask land so a settled view redraws. */
  onAssetReady?: () => void;
  /** Static light (no swaying canopy or drifting spores). */
  reducedMotion?: boolean;
}

export interface MossRenderer {
  /** True while the canopy animates: the frame loop should keep running. */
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

// GPUTextureUsage / GPUBufferUsage / GPUShaderStage values (the DOM lib omits namespaces).
/** COPY_DST | TEXTURE_BINDING | RENDER_ATTACHMENT */
const TEX_MIP_RENDER = 0x16;
/** TEXTURE_BINDING | RENDER_ATTACHMENT */
const TEX_RENDER_TARGET = 0x14;
/** COPY_DST | TEXTURE_BINDING */
const TEX_SAMPLE_COPY = 0x06;
/** UNIFORM | COPY_DST */
const BUF_UNIFORM_COPY = 0x48;
const STAGE_FRAGMENT = 0x2;
const STAGE_VF = 0x3;

const EXPOSURE = 1.24;
const SCREEN_BRIGHTNESS = 0.96;
const SCREEN_GLOW = 0.18;
const MAX_RENDER_DPR = 2;

const ASSET_URLS = import.meta.glob<string>("../../assets/moss-world/*.webp", {
  eager: true,
  import: "default",
  query: "?url",
});

const assetUrl = (file: string): string | null => {
  for (const [key, url] of Object.entries(ASSET_URLS)) {
    if (key.endsWith(`/${file}`)) {
      return url;
    }
  }
  return null;
};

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

const decodeRaw = async (url: string, signal: AbortSignal) => {
  const response = await fetch(url, { signal });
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
  blurHBindGroup: GPUBindGroup;
  blurVBindGroup: GPUBindGroup;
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
    const { device, format } = await getGpu();
    if (signal.aborted) {
      return null;
    }
    const context = canvas.getContext(
      "webgpu"
    ) as unknown as GPUCanvasContext | null;
    if (!context) {
      return null;
    }
    context.configure({ alphaMode: "opaque", device, format });

    const [
      floorModule,
      screenModule,
      mipModule,
      downModule,
      blurHModule,
      blurVModule,
      compositeModule,
    ] = await Promise.all([
      compileShader(device, FLOOR_WGSL),
      compileShader(device, SCREEN_WGSL),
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

    // --- Placeholder 1x1 textures until assets stream in -----------------
    const makeSolidTex = (rgba: [number, number, number, number]) => {
      const tex = own(
        device.createTexture({
          format: "rgba8unorm",
          size: [1, 1],
          usage: TEX_SAMPLE_COPY,
        })
      );
      device.queue.writeTexture(
        { texture: tex },
        new Uint8Array(rgba),
        { bytesPerRow: 4 },
        [1, 1]
      );
      return tex;
    };

    const blankDark = makeSolidTex([4, 5, 7, 255]);
    const blankMask = own(
      device.createTexture({
        format: "r8unorm",
        size: [1, 1],
        usage: TEX_SAMPLE_COPY,
      })
    );
    device.queue.writeTexture(
      { texture: blankMask },
      new Uint8Array([255]),
      { bytesPerRow: 1 },
      [1, 1]
    );

    let shadeTex: GPUTexture = blankDark;
    let sunTex: GPUTexture = blankDark;
    let previewTex: GPUTexture = blankDark;
    let maskTex: GPUTexture = blankMask;
    let previewReady = 0;
    let texturesReady = 0;
    let maskReady = 0;

    // --- Uniform buffer & layouts ----------------------------------------
    const frameBuffer = own(
      device.createBuffer({ size: FRAME_FLOATS * 4, usage: BUF_UNIFORM_COPY })
    );
    const frameData = new Float32Array(FRAME_FLOATS);

    const floorLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: {}, visibility: STAGE_VF },
        { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 3, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 4, sampler: {}, visibility: STAGE_FRAGMENT },
        { binding: 5, sampler: {}, visibility: STAGE_FRAGMENT },
      ],
    });

    const screenLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: {}, visibility: STAGE_VF },
        { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 3, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 4, sampler: {}, visibility: STAGE_FRAGMENT },
        { binding: 5, sampler: {}, visibility: STAGE_FRAGMENT },
      ],
    });

    const singleTexLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 1, sampler: {}, visibility: STAGE_FRAGMENT },
      ],
    });

    const compositeLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: {}, visibility: STAGE_VF },
        { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 3, sampler: {}, visibility: STAGE_FRAGMENT },
      ],
    });

    // --- Render pipelines ------------------------------------------------
    const [
      floorPipeline,
      screenPipeline,
      mipPipeline,
      downsamplePipeline,
      blurHPipeline,
      blurVPipeline,
      compositePipeline,
    ] = await Promise.all([
      device.createRenderPipelineAsync({
        fragment: {
          entryPoint: "fs_main",
          module: floorModule,
          targets: [{ format: "rgba8unorm" }],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [floorLayout],
        }),
        primitive: { topology: "triangle-list" },
        vertex: { entryPoint: "vs_main", module: floorModule },
      }),
      device.createRenderPipelineAsync({
        fragment: {
          entryPoint: "fs_main",
          module: screenModule,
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
          bindGroupLayouts: [screenLayout],
        }),
        primitive: { topology: "triangle-list" },
        vertex: { entryPoint: "vs_main", module: screenModule },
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
        layout: device.createPipelineLayout({
          bindGroupLayouts: [compositeLayout],
        }),
        primitive: { topology: "triangle-list" },
        vertex: { entryPoint: "vs_main", module: compositeModule },
      }),
    ]);

    if (signal.aborted) {
      for (const resource of owned) {
        resource.destroy();
      }
      return null;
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

    const uploadMipmappedBitmap = (bitmap: ImageBitmap): GPUTexture => {
      const levels = getMipCount(bitmap.width, bitmap.height);
      const texture = own(
        device.createTexture({
          format: "rgba8unorm",
          mipLevelCount: levels,
          size: [bitmap.width, bitmap.height],
          usage: TEX_MIP_RENDER,
        })
      );
      device.queue.copyExternalImageToTexture(
        { source: bitmap },
        { premultipliedAlpha: false, texture },
        [bitmap.width, bitmap.height]
      );
      generateMips(texture, levels);
      return texture;
    };

    // --- Dynamic bind groups ---------------------------------------------
    let floorBindGroup: GPUBindGroup;
    const rebuildFloorBindGroup = () => {
      floorBindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          { binding: 1, resource: shadeTex.createView() },
          { binding: 2, resource: sunTex.createView() },
          { binding: 3, resource: previewTex.createView() },
          { binding: 4, resource: anisoSampler },
          { binding: 5, resource: linSampler },
        ],
        layout: floorLayout,
      });
    };
    rebuildFloorBindGroup();

    const curSlot = emptySlot();
    const prevSlot = emptySlot();
    let curSource: MossSlideSource | null = null;
    let prevSource: MossSlideSource | null = null;
    let screenDirty = true;
    let screenBindGroup: GPUBindGroup;

    const rebuildScreenBindGroup = () => {
      screenBindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          { binding: 1, resource: (curSlot.texture ?? blankDark).createView() },
          {
            binding: 2,
            resource: (
              prevSlot.texture ??
              curSlot.texture ??
              blankDark
            ).createView(),
          },
          { binding: 3, resource: maskTex.createView() },
          { binding: 4, resource: anisoSampler },
          { binding: 5, resource: linSampler },
        ],
        layout: screenLayout,
      });
      screenDirty = false;
    };
    rebuildScreenBindGroup();

    // --- Offscreen render targets for Pass 1 -> Pass 2 -> Pass 3 ---------
    let targets: RenderTargets | null = null;

    const destroyTargets = () => {
      if (!targets) {
        return;
      }
      targets.sceneTex.destroy();
      targets.halfTex.destroy();
      targets.quarterTexA.destroy();
      targets.quarterTexB.destroy();
      targets = null;
    };

    const ensureRenderTargets = (
      width: number,
      height: number
    ): RenderTargets => {
      if (targets && targets.width === width && targets.height === height) {
        return targets;
      }
      destroyTargets();
      const halfW = Math.max(1, Math.ceil(width / 2));
      const halfH = Math.max(1, Math.ceil(height / 2));
      const qW = Math.max(1, Math.ceil(width / 4));
      const qH = Math.max(1, Math.ceil(height / 4));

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

      const sceneView = sceneTex.createView();
      const halfView = halfTex.createView();
      const quarterViewA = quarterTexA.createView();
      const quarterViewB = quarterTexB.createView();

      targets = {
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
        compositeBindGroup: device.createBindGroup({
          entries: [
            { binding: 0, resource: { buffer: frameBuffer } },
            { binding: 1, resource: sceneView },
            { binding: 2, resource: quarterViewA },
            { binding: 3, resource: linSampler },
          ],
          layout: compositeLayout,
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
      return targets;
    };

    // --- One-time background asset streaming (zero runtime hitch!) -------
    const notify = () => {
      if (!destroyed) {
        options.onAssetReady?.();
      }
    };

    // 1. Decode preview + iPad mask before returning so Frame 0 already renders lush moss + masked glass.
    const previewUrl =
      assetUrl(floor.textures.preview) ?? assetUrl("floor-preview.webp");
    const maskUrl = floor.ipad.mask ? assetUrl(floor.ipad.mask.file) : null;
    await Promise.all([
      previewUrl
        ? decodeRaw(previewUrl, signal)
            .then((bitmap) => {
              if (destroyed || signal.aborted) {
                bitmap.close();
                return;
              }
              const texture = own(
                device.createTexture({
                  format: "rgba8unorm",
                  size: [bitmap.width, bitmap.height],
                  usage: TEX_MIP_RENDER,
                })
              );
              device.queue.copyExternalImageToTexture(
                { source: bitmap },
                { premultipliedAlpha: false, texture },
                [bitmap.width, bitmap.height]
              );
              bitmap.close();
              previewTex = texture;
              previewReady = 1;
            })
            .catch(() => undefined)
        : Promise.resolve(),
      maskUrl
        ? decodeRaw(maskUrl, signal)
            .then((bitmap) => {
              if (destroyed || signal.aborted) {
                bitmap.close();
                return;
              }
              const texture = own(
                device.createTexture({
                  format: "r8unorm",
                  size: [bitmap.width, bitmap.height],
                  usage: TEX_MIP_RENDER,
                })
              );
              device.queue.copyExternalImageToTexture(
                { source: bitmap },
                { premultipliedAlpha: false, texture },
                [bitmap.width, bitmap.height]
              );
              bitmap.close();
              maskTex = texture;
              maskReady = 1;
              screenDirty = true;
            })
            .catch(() => undefined)
        : Promise.resolve(),
    ]);
    rebuildFloorBindGroup();
    rebuildScreenBindGroup();

    // 2. Full 6K dual-RGB shade + sun textures, uploaded across 2 frames so no single frame spikes.
    const shadeUrl = assetUrl(floor.textures.shade);
    const sunUrl = assetUrl(floor.textures.sun);
    if (shadeUrl && sunUrl) {
      Promise.all([decodeRaw(shadeUrl, signal), decodeRaw(sunUrl, signal)])
        .then(async ([shadeBitmap, sunBitmap]) => {
          if (destroyed) {
            shadeBitmap.close();
            sunBitmap.close();
            return;
          }
          shadeTex = uploadMipmappedBitmap(shadeBitmap);
          shadeBitmap.close();
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
          });
          if (destroyed) {
            sunBitmap.close();
            return;
          }
          sunTex = uploadMipmappedBitmap(sunBitmap);
          sunBitmap.close();
          texturesReady = 1;
          rebuildFloorBindGroup();
          notify();
        })
        .catch(() => undefined);
    }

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
      ensureRenderTargets(canvas.width, canvas.height);
    };

    const { ipad, sun } = floor;
    const ipadRad = (ipad.rotationDeg * Math.PI) / 180;
    const ipadCos = Math.cos(ipadRad);
    const ipadSin = Math.sin(ipadRad);
    const elong =
      1 / Math.max(0.2, Math.sin((sun.elevationDeg * Math.PI) / 180));
    const [screenHalfW, screenHalfH] = ipad.screenHalf;
    const [glassHalfW, glassHalfH] = ipad.glassHalf;
    const maskRect = ipad.mask?.rect ?? [
      ipad.x - glassHalfW,
      ipad.y - glassHalfH,
      ipad.x + glassHalfW,
      ipad.y + glassHalfH,
    ];
    const maskRectW = Math.max(1, maskRect[2] - maskRect[0]);
    const maskRectH = Math.max(1, maskRect[3] - maskRect[1]);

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
      f[styleOffset + 3] = 1;
      return true;
    };

    const render = (state: MossRenderFrameState) => {
      if (destroyed) {
        return;
      }
      const rt = ensureRenderTargets(
        Math.max(1, canvas.width),
        Math.max(1, canvas.height)
      );

      if (syncSlot(curSlot, curSource)) {
        screenDirty = true;
      }
      if (syncSlot(prevSlot, prevSource)) {
        screenDirty = true;
      }
      if (screenDirty) {
        rebuildScreenBindGroup();
      }

      const cameraScale = getMossCameraScale(
        state.camera,
        cssWidth,
        cssHeight,
        floor
      );
      const backingScale = cameraScale * dpr;
      const glowColor = curSource?.glowColor ?? [0.35, 0.78, 0.62];
      const fitCur = fitContain(curSlot);
      const fitPrev = fitContain(prevSlot.texture ? prevSlot : curSlot);

      const f = frameData;
      f[FRAME.viewport] = canvas.width;
      f[FRAME.viewport + 1] = canvas.height;
      f[FRAME.cam] = state.camera.centerX;
      f[FRAME.cam + 1] = state.camera.centerY;
      f[FRAME.scale] = backingScale;
      f[FRAME.time] = options.reducedMotion ? 0 : state.timeSeconds;
      f[FRAME.dpr] = dpr;
      f[FRAME.reducedMotion] = options.reducedMotion ? 1 : 0;
      f[FRAME.worldSize] = floor.world.width;
      f[FRAME.worldSize + 1] = floor.world.height;
      f[FRAME.maxShade] = floor.encoding.maxShade;
      f[FRAME.maxSun] = floor.encoding.maxSun;
      f[FRAME.sunDir] = sun.screenDir[0];
      f[FRAME.sunDir + 1] = sun.screenDir[1];
      f[FRAME.elong] = elong;
      f[FRAME.texturesReady] = texturesReady;
      f[FRAME.pointer] = options.reducedMotion ? 0 : state.pointerX;
      f[FRAME.pointer + 1] = options.reducedMotion ? 0 : state.pointerY;
      f[FRAME.exposure] = EXPOSURE;
      f[FRAME.previewReady] = previewReady;
      f[FRAME.ipadCenter] = ipad.x;
      f[FRAME.ipadCenter + 1] = ipad.y;
      f[FRAME.ipadCos] = ipadCos;
      f[FRAME.ipadSin] = ipadSin;
      f[FRAME.screenHalf] = screenHalfW;
      f[FRAME.screenHalf + 1] = screenHalfH;
      f[FRAME.glassHalf] = glassHalfW;
      f[FRAME.glassHalf + 1] = glassHalfH;
      f[FRAME.glowColor] = glowColor[0];
      f[FRAME.glowColor + 1] = glowColor[1];
      f[FRAME.glowColor + 2] = glowColor[2];
      f[FRAME.glowStrength] = curSlot.texture ? SCREEN_GLOW : 0.06;
      f[FRAME.cornerParams] = ipad.screenCornerPx;
      f[FRAME.cornerParams + 1] = ipad.glassCornerPx;
      f[FRAME.cornerParams + 2] = state.slideMix ?? 1;
      f[FRAME.cornerParams + 3] = state.slideDir ?? 0;
      f[FRAME.maskRect] = maskRect[0];
      f[FRAME.maskRect + 1] = maskRect[1];
      f[FRAME.maskRect + 2] = maskRectW;
      f[FRAME.maskRect + 3] = maskRectH;
      f[FRAME.fitCur] = fitCur[0];
      f[FRAME.fitCur + 1] = fitCur[1];
      f[FRAME.fitPrev] = fitPrev[0];
      f[FRAME.fitPrev + 1] = fitPrev[1];
      f[FRAME.screenFlags] = curSlot.texture ? 1 : 0;
      f[FRAME.screenFlags + 1] = prevSlot.texture || curSlot.texture ? 1 : 0;
      f[FRAME.screenFlags + 2] = maskReady;
      f[FRAME.screenFlags + 3] = SCREEN_BRIGHTNESS;

      const lens0Active = writeLens(
        f,
        FRAME.lens0Rect,
        FRAME.lens0Style,
        state.glassLenses?.[0],
        26,
        30
      );
      const lens1Active = writeLens(
        f,
        FRAME.lens1Rect,
        FRAME.lens1Style,
        state.glassLenses?.[1],
        14,
        18
      );

      device.queue.writeBuffer(frameBuffer, 0, f);

      const encoder = device.createCommandEncoder();

      // Pass 1: Relit 6K forest floor + laminated iPad Pro glass into `sceneTex`.
      {
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 1, b: 0.02, g: 0.03, r: 0.02 },
              loadOp: "clear",
              storeOp: "store",
              view: rt.sceneView,
            },
          ],
        });
        pass.setPipeline(floorPipeline);
        pass.setBindGroup(0, floorBindGroup);
        pass.draw(3);
        pass.setPipeline(screenPipeline);
        pass.setBindGroup(0, screenBindGroup);
        pass.draw(6);
        pass.end();
      }

      // Pass 2: Fast quarter-res frosted backdrop when any glass lens is active.
      if (lens0Active || lens1Active) {
        const down1 = encoder.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.halfView },
          ],
        });
        down1.setPipeline(downsamplePipeline);
        down1.setBindGroup(0, rt.down1BindGroup);
        down1.draw(3);
        down1.end();

        const down2 = encoder.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.quarterViewA },
          ],
        });
        down2.setPipeline(downsamplePipeline);
        down2.setBindGroup(0, rt.down2BindGroup);
        down2.draw(3);
        down2.end();

        const blurH = encoder.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.quarterViewB },
          ],
        });
        blurH.setPipeline(blurHPipeline);
        blurH.setBindGroup(0, rt.blurHBindGroup);
        blurH.draw(3);
        blurH.end();

        const blurV = encoder.beginRenderPass({
          colorAttachments: [
            { loadOp: "clear", storeOp: "store", view: rt.quarterViewA },
          ],
        });
        blurV.setPipeline(blurVPipeline);
        blurV.setBindGroup(0, rt.blurVBindGroup);
        blurV.draw(3);
        blurV.end();
      }

      // Pass 3: Final swapchain composite + native GPU Liquid Glass lenses.
      {
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 1, b: 0.02, g: 0.03, r: 0.02 },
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

      device.queue.submit([encoder.finish()]);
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
