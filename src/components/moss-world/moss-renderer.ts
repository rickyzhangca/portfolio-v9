import { compileShader, getGpu } from "@/components/lighting/gpu";
import {
  getMossCamera,
  getVisibleMossTiles,
  hitTestMossScreen,
  MOSS_FLOOR,
  type MossCamera,
  viewportToWorld,
} from "@/lib/moss-floor";
import {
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

export interface MossRenderFrameState {
  /** Normalized pointer [-1, 1]; nudges the canopy's sway. */
  pointerX: number;
  pointerY: number;
  /** Slide crossfade [0..1] on a station flipping between slides (1 = current). */
  slideMix?: number;
  /** Continuous station position, e.g. 1.35 = gliding from station 1 to 2. */
  stationProgress: number;
  /** Elapsed seconds, for the canopy and the spores. */
  timeSeconds: number;
}

export interface MossScreenHit {
  stationIndex: number;
  u: number;
  v: number;
}

export interface MossRendererOptions {
  /** Station whose tiles load first. */
  initialStation?: number;
  /** Called when a floor tile, preview or mask lands, so a settled view redraws. */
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
  ) => MossScreenHit | null;
  render: (state: MossRenderFrameState) => void;
  resize: (widthCss: number, heightCss: number, dpr: number) => void;
  setStationMedia: (
    stationIndex: number,
    current: MossSlideSource,
    previous?: MossSlideSource | null
  ) => void;
}

// GPUTextureUsage / GPUBufferUsage / GPUShaderStage values (the DOM lib omits the namespaces).
/** COPY_DST | TEXTURE_BINDING | RENDER_ATTACHMENT */
const TEX_MIP_RENDER = 0x16;
/** COPY_DST | TEXTURE_BINDING */
const TEX_SAMPLE_COPY = 0x06;
/** UNIFORM | COPY_DST */
const BUF_UNIFORM_COPY = 0x48;
const STAGE_FRAGMENT = 0x2;
const STAGE_VF = 0x3;

const SLOT_COUNT = 3;
/** World px of look-ahead when choosing which tiles to keep resident. */
const TILE_MARGIN_PX = 260;
const STATION_FLOATS = 24;
/** Exposure into AgX; the shade is a dim forest floor, sunflecks carry the light. */
const EXPOSURE = 2.35;
const SUN_GAIN = 2.6;
/** The canopy filters the sky green-gold. */
const AMBIENT_TINT = [0.9, 0.95, 0.88] as const;
const SCREEN_BRIGHTNESS = 0.94;
/** Share of the baked glass reflection left over the slide. */
const SCREEN_REFLECT_KEEP = 0.07;
const SCREEN_GLOW = 0.16;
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

const clamp = (value: number, min: number, max: number) =>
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
  // Keep the bytes as stored: alpha carries the sun ratio, not coverage.
  return createImageBitmap(blob, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
};

interface SlideSlot {
  key: unknown;
  lastVideoTime: number;
  texture: GPUTexture | null;
  height: number;
  width: number;
}

interface StationMedia {
  bindGroup: GPUBindGroup | null;
  current: SlideSlot;
  currentSource: MossSlideSource | null;
  dirty: boolean;
  previous: SlideSlot;
  previousSource: MossSlideSource | null;
  uniform: GPUBuffer;
}

const emptySlot = (): SlideSlot => ({
  height: 0,
  key: null,
  lastVideoTime: -1,
  texture: null,
  width: 0,
});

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

    const [floorModule, screenModule, mipModule] = await Promise.all([
      compileShader(device, FLOOR_WGSL),
      compileShader(device, SCREEN_WGSL),
      compileShader(device, MIPMAP_WGSL),
    ]);

    const sampler = device.createSampler({
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
    });

    // --- Textures ------------------------------------------------------
    const { texHeight, texWidth } = floor.tile;
    const floorMips = getMipCount(texWidth, texHeight);
    const floorTex = own(
      device.createTexture({
        format: "rgba8unorm",
        mipLevelCount: floorMips,
        size: [texWidth, texHeight, SLOT_COUNT],
        usage: TEX_MIP_RENDER,
      })
    );
    const slotTile = [-1, -1, -1];
    const previewTex = own(
      device.createTexture({
        format: "rgba8unorm",
        size: [1, 1],
        usage: TEX_SAMPLE_COPY,
      })
    );
    let previewView: GPUTexture = previewTex;
    let previewReady = 0;

    const maskSize = floor.stations.reduce(
      (size, station) => {
        if (!station.mask) {
          return size;
        }
        const [x0, y0, x1, y1] = station.mask.rect;
        return {
          height: Math.max(
            size.height,
            Math.ceil((y1 - y0) * floor.texelsPerPx)
          ),
          width: Math.max(size.width, Math.ceil((x1 - x0) * floor.texelsPerPx)),
        };
      },
      { height: 1, width: 1 }
    );
    const maskTex = own(
      device.createTexture({
        format: "r8unorm",
        size: [maskSize.width, maskSize.height, floor.stations.length],
        usage: TEX_MIP_RENDER,
      })
    );

    const blank = own(
      device.createTexture({
        format: "rgba8unorm",
        size: [1, 1],
        usage: TEX_SAMPLE_COPY,
      })
    );
    device.queue.writeTexture(
      { texture: blank },
      new Uint8Array([6, 8, 7, 255]),
      { bytesPerRow: 4 },
      [1, 1]
    );
    // Until its mask lands, treat the whole screen as visible glass.
    {
      const fill = new Uint8Array(maskSize.width * maskSize.height).fill(255);
      for (let layer = 0; layer < floor.stations.length; layer += 1) {
        device.queue.writeTexture(
          { origin: [0, 0, layer], texture: maskTex },
          fill,
          { bytesPerRow: maskSize.width, rowsPerImage: maskSize.height },
          [maskSize.width, maskSize.height, 1]
        );
      }
    }

    // --- Pipelines -----------------------------------------------------
    const frameBuffer = own(
      device.createBuffer({ size: FRAME_FLOATS * 4, usage: BUF_UNIFORM_COPY })
    );
    const frameData = new Float32Array(FRAME_FLOATS);

    const floorLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: {}, visibility: STAGE_VF },
        {
          binding: 1,
          texture: { viewDimension: "2d-array" },
          visibility: STAGE_FRAGMENT,
        },
        { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 3, sampler: {}, visibility: STAGE_FRAGMENT },
      ],
    });
    const screenGlobalLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: {}, visibility: STAGE_VF },
        {
          binding: 1,
          texture: { viewDimension: "2d-array" },
          visibility: STAGE_FRAGMENT,
        },
        { binding: 2, sampler: {}, visibility: STAGE_FRAGMENT },
      ],
    });
    const stationLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, buffer: {}, visibility: STAGE_VF },
        { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
      ],
    });
    const mipLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, texture: {}, visibility: STAGE_FRAGMENT },
        { binding: 1, sampler: {}, visibility: STAGE_FRAGMENT },
      ],
    });

    const [floorPipeline, screenPipeline, mipPipeline] = await Promise.all([
      device.createRenderPipelineAsync({
        fragment: {
          entryPoint: "fs_main",
          module: floorModule,
          targets: [{ format }],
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
              format,
            },
          ],
        },
        layout: device.createPipelineLayout({
          bindGroupLayouts: [screenGlobalLayout, stationLayout],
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
        layout: device.createPipelineLayout({ bindGroupLayouts: [mipLayout] }),
        primitive: { topology: "triangle-list" },
        vertex: { entryPoint: "vs_main", module: mipModule },
      }),
    ]);
    if (signal.aborted) {
      for (const resource of owned) {
        resource.destroy();
      }
      return null;
    }

    const generateMips = (texture: GPUTexture, levels: number, layer = 0) => {
      if (levels <= 1) {
        return;
      }
      const encoder = device.createCommandEncoder();
      for (let level = 1; level < levels; level += 1) {
        const view = (mip: number) =>
          texture.createView({
            arrayLayerCount: 1,
            baseArrayLayer: layer,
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
              { binding: 1, resource: sampler },
            ],
            layout: mipLayout,
          })
        );
        pass.draw(3);
        pass.end();
      }
      device.queue.submit([encoder.finish()]);
    };

    let floorBindGroup: GPUBindGroup;
    const rebuildFloorBindGroup = () => {
      floorBindGroup = device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          {
            binding: 1,
            resource: floorTex.createView({ dimension: "2d-array" }),
          },
          { binding: 2, resource: previewView.createView() },
          { binding: 3, resource: sampler },
        ],
        layout: floorLayout,
      });
    };
    rebuildFloorBindGroup();
    const screenGlobalBindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: maskTex.createView({ dimension: "2d-array" }) },
        { binding: 2, resource: sampler },
      ],
      layout: screenGlobalLayout,
    });

    // --- Asset streaming ----------------------------------------------
    const notify = () => {
      if (!destroyed) {
        options.onAssetReady?.();
      }
    };
    const pendingTiles = new Set<number>();
    const bitmapCache = new Map<number, ImageBitmap>();
    const BITMAP_CACHE = 4;
    const wantedTiles = new Set<number>();

    const remember = (tile: number, bitmap: ImageBitmap) => {
      bitmapCache.delete(tile);
      bitmapCache.set(tile, bitmap);
      while (bitmapCache.size > BITMAP_CACHE) {
        const [oldest, old] = bitmapCache.entries().next().value as [
          number,
          ImageBitmap,
        ];
        bitmapCache.delete(oldest);
        old.close();
      }
    };

    const uploadTile = (tile: number, bitmap: ImageBitmap) => {
      const slot = tile % SLOT_COUNT;
      device.queue.copyExternalImageToTexture(
        { source: bitmap },
        { origin: [0, 0, slot], premultipliedAlpha: false, texture: floorTex },
        [Math.min(bitmap.width, texWidth), Math.min(bitmap.height, texHeight)]
      );
      generateMips(floorTex, floorMips, slot);
      slotTile[slot] = tile;
    };

    const ensureTile = (tile: number) => {
      const slot = tile % SLOT_COUNT;
      if (slotTile[slot] === tile || pendingTiles.has(tile)) {
        return;
      }
      const cached = bitmapCache.get(tile);
      if (cached) {
        uploadTile(tile, cached);
        notify();
        return;
      }
      const entry = floor.tiles[tile];
      const url = entry ? assetUrl(entry.file) : null;
      if (!url) {
        return;
      }
      pendingTiles.add(tile);
      decodeRaw(url, signal)
        .then((bitmap) => {
          pendingTiles.delete(tile);
          if (destroyed) {
            bitmap.close();
            return;
          }
          remember(tile, bitmap);
          if (wantedTiles.has(tile)) {
            uploadTile(tile, bitmap);
            notify();
          }
        })
        .catch(() => {
          pendingTiles.delete(tile);
        });
    };

    const previewUrl = assetUrl("floor-preview.webp");
    if (previewUrl) {
      decodeRaw(previewUrl, signal)
        .then((bitmap) => {
          if (destroyed) {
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
          previewView = texture;
          previewReady = 1;
          rebuildFloorBindGroup();
          notify();
        })
        .catch(() => undefined);
    }

    floor.stations.forEach((station, index) => {
      const url = station.mask ? assetUrl(station.mask.file) : null;
      if (!url) {
        return;
      }
      decodeRaw(url, signal)
        .then((bitmap) => {
          if (destroyed) {
            bitmap.close();
            return;
          }
          // Masks are grey: copy into the red channel of the r8 layer.
          device.queue.copyExternalImageToTexture(
            { source: bitmap },
            {
              origin: [0, 0, index],
              premultipliedAlpha: false,
              texture: maskTex,
            },
            [
              Math.min(bitmap.width, maskSize.width),
              Math.min(bitmap.height, maskSize.height),
            ]
          );
          bitmap.close();
          notify();
        })
        .catch(() => undefined);
    });

    // --- Slides ----------------------------------------------------------
    const media: StationMedia[] = floor.stations.map(() => ({
      bindGroup: null,
      current: emptySlot(),
      currentSource: null,
      dirty: true,
      previous: emptySlot(),
      previousSource: null,
      uniform: own(
        device.createBuffer({
          size: STATION_FLOATS * 4,
          usage: BUF_UNIFORM_COPY,
        })
      ),
    }));
    const stationData = new Float32Array(STATION_FLOATS);

    const syncSlot = (slot: SlideSlot, source: MossSlideSource | null) => {
      const video = source?.video ?? null;
      const playable =
        video && video.readyState >= 2 && video.videoWidth > 0 ? video : null;
      const element = playable ?? source?.image ?? null;
      if (!element) {
        if (slot.texture) {
          slot.texture.destroy();
          slot.texture = null;
          slot.key = null;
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
      let changed = false;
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
        changed = true;
      }
      try {
        device.queue.copyExternalImageToTexture(
          { source: element },
          { texture: slot.texture },
          [width, height]
        );
      } catch {
        return changed;
      }
      if (!isVideo) {
        generateMips(slot.texture, slot.texture.mipLevelCount);
      }
      slot.key = element;
      slot.lastVideoTime = playable ? playable.currentTime : -1;
      return changed || !sameElement;
    };

    const prepareStation = (index: number, slideMix: number) => {
      const entry = media[index];
      const station = floor.stations[index];
      if (syncSlot(entry.current, entry.currentSource)) {
        entry.dirty = true;
      }
      if (syncSlot(entry.previous, entry.previousSource)) {
        entry.dirty = true;
      }
      if (entry.dirty || !entry.bindGroup) {
        entry.bindGroup = device.createBindGroup({
          entries: [
            { binding: 0, resource: { buffer: entry.uniform } },
            {
              binding: 1,
              resource: (entry.current.texture ?? blank).createView(),
            },
            {
              binding: 2,
              resource: (
                entry.previous.texture ??
                entry.current.texture ??
                blank
              ).createView(),
            },
          ],
          layout: stationLayout,
        });
        entry.dirty = false;
      }
      const angle = (station.rotationDeg * Math.PI) / 180;
      const [halfW, halfH] = station.screenHalf;
      const fit = (slot: SlideSlot): [number, number] => {
        if (!(slot.width && slot.height)) {
          return [1, 1];
        }
        const screenAspect = halfW / halfH;
        const aspect = slot.width / slot.height;
        return aspect > screenAspect
          ? [screenAspect / aspect, 1]
          : [1, aspect / screenAspect];
      };
      const rect = station.mask?.rect ?? [
        station.x - halfW,
        station.y - halfH,
        station.x + halfW,
        station.y + halfH,
      ];
      const rectW = rect[2] - rect[0];
      const rectH = rect[3] - rect[1];
      const prevSlot = entry.previous.texture ? entry.previous : entry.current;
      stationData.set(
        [
          station.x,
          station.y,
          Math.cos(angle),
          Math.sin(angle),
          halfW,
          halfH,
          slideMix,
          entry.current.texture ? SCREEN_BRIGHTNESS : 0,
          rect[0],
          rect[1],
          rectW,
          rectH,
          (rectW * floor.texelsPerPx) / maskSize.width,
          (rectH * floor.texelsPerPx) / maskSize.height,
          index,
          SCREEN_REFLECT_KEEP,
          ...fit(entry.current),
          ...fit(prevSlot),
          0,
          0,
          0,
          0,
        ],
        0
      );
      device.queue.writeBuffer(entry.uniform, 0, stationData);
    };

    // --- Frame ------------------------------------------------------------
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
    };

    const cameraFor = (state: MossRenderFrameState): MossCamera =>
      getMossCamera(state.stationProgress, cssWidth, cssHeight, floor);

    // Sun colour relative to the sky that lit the shade bake.
    const { sun } = floor;
    const sunTint = [0, 1, 2].map(
      (c) => (sun.color[c] ?? 1) / Math.max(0.05, sun.skyColor[c] ?? 1)
    );
    const elong = 1 / Math.sin((sun.elevationDeg * Math.PI) / 180);
    const initialStation = clamp(
      options.initialStation ?? 0,
      0,
      floor.stations.length - 1
    );

    // Warm up: the first station's tiles, then the rest by distance.
    {
      const camera = getMossCamera(initialStation, cssWidth, cssHeight, floor);
      for (const tile of getVisibleMossTiles(camera, cssHeight, 0, floor)) {
        wantedTiles.add(tile);
        ensureTile(tile);
      }
    }

    const render = (state: MossRenderFrameState) => {
      if (destroyed) {
        return;
      }
      const camera = cameraFor(state);
      const visible = getVisibleMossTiles(
        camera,
        cssHeight,
        TILE_MARGIN_PX,
        floor
      ).slice(0, SLOT_COUNT);
      wantedTiles.clear();
      for (const tile of visible) {
        wantedTiles.add(tile);
      }
      for (const tile of visible) {
        ensureTile(tile);
      }

      const scale = camera.scale * dpr;
      const lod = Math.max(0, Math.log2(floor.texelsPerPx / scale));
      // The two stations nearest the camera carry the glow and the screen pass.
      const nearest = floor.stations
        .map((station, index) => ({
          distance: Math.abs(station.y - camera.centerY),
          index,
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 2)
        .map((entry) => entry.index);
      const glowFor = (index: number) => {
        const entry = media[index];
        const hasContent = Boolean(entry.current.texture);
        return hasContent ? SCREEN_GLOW : 0;
      };

      const f = frameData;
      f[FRAME.viewport] = canvas.width;
      f[FRAME.viewport + 1] = canvas.height;
      f[FRAME.cam] = camera.centerX;
      f[FRAME.cam + 1] = camera.centerY;
      f[FRAME.scale] = scale;
      f[FRAME.time] = options.reducedMotion ? 0 : state.timeSeconds;
      f[FRAME.texelsPerPx] = floor.texelsPerPx;
      f[FRAME.lod] = lod;
      f[FRAME.tileH] = floor.tile.height;
      f[FRAME.texW] = texWidth;
      f[FRAME.texH] = texHeight;
      f[FRAME.worldW] = floor.world.width;
      f[FRAME.worldH] = floor.world.height;
      f[FRAME.maxSky] = floor.encoding.maxSky;
      f[FRAME.maxRatio] = floor.encoding.maxRatio;
      f[FRAME.previewReady] = previewReady;
      f[FRAME.slots] = slotTile[0];
      f[FRAME.slots + 1] = slotTile[1];
      f[FRAME.slots + 2] = slotTile[2];
      f[FRAME.exposure] = EXPOSURE;
      f[FRAME.sunDir] = sun.screenDir[0];
      f[FRAME.sunDir + 1] = sun.screenDir[1];
      f[FRAME.elong] = elong;
      f[FRAME.pointerX] = options.reducedMotion ? 0 : state.pointerX;
      f[FRAME.sunTint] = sunTint[0];
      f[FRAME.sunTint + 1] = sunTint[1];
      f[FRAME.sunTint + 2] = sunTint[2];
      f[FRAME.pointerY] = options.reducedMotion ? 0 : state.pointerY;
      f[FRAME.ambientTint] = AMBIENT_TINT[0];
      f[FRAME.ambientTint + 1] = AMBIENT_TINT[1];
      f[FRAME.ambientTint + 2] = AMBIENT_TINT[2];
      f[FRAME.sunGain] = SUN_GAIN;
      nearest.forEach((index, n) => {
        const station = floor.stations[index];
        const angle = (station.rotationDeg * Math.PI) / 180;
        const base = n === 0 ? FRAME.st0 : FRAME.st1;
        f[base] = station.x;
        f[base + 1] = station.y;
        f[base + 2] = Math.cos(angle);
        f[base + 3] = Math.sin(angle);
        const glowBase = n === 0 ? FRAME.glowColor0 : FRAME.glowColor1;
        const color = media[index].currentSource?.glowColor ?? [0, 0, 0];
        f[glowBase] = color[0];
        f[glowBase + 1] = color[1];
        f[glowBase + 2] = color[2];
        f[n === 0 ? FRAME.glow0 : FRAME.glow1] = glowFor(index);
      });
      const [halfW, halfH] = floor.stations[0].screenHalf;
      f[FRAME.screenHalf] = halfW;
      f[FRAME.screenHalf + 1] = halfH;
      f[FRAME.misc] = dpr;
      f[FRAME.misc + 1] = options.reducedMotion ? 0 : 1;
      device.queue.writeBuffer(frameBuffer, 0, f);

      // Screens on view: two at most (a pitch is taller than any viewport shows).
      const onScreen = nearest.filter((index) => {
        const station = floor.stations[index];
        const half = cssHeight / (2 * camera.scale) + station.bodyHalf[0];
        return Math.abs(station.y - camera.centerY) < half;
      });
      for (const index of onScreen) {
        prepareStation(
          index,
          index === Math.round(state.stationProgress)
            ? (state.slideMix ?? 1)
            : 1
        );
      }

      const encoder = device.createCommandEncoder();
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
      pass.setPipeline(floorPipeline);
      pass.setBindGroup(0, floorBindGroup);
      pass.draw(3);
      pass.setPipeline(screenPipeline);
      pass.setBindGroup(0, screenGlobalBindGroup);
      for (const index of onScreen) {
        const group = media[index].bindGroup;
        if (group) {
          pass.setBindGroup(1, group);
          pass.draw(6);
        }
      }
      pass.end();
      device.queue.submit([encoder.finish()]);
    };

    const setStationMedia = (
      stationIndex: number,
      current: MossSlideSource,
      previous?: MossSlideSource | null
    ) => {
      const entry = media[stationIndex];
      if (!entry) {
        return;
      }
      entry.currentSource = current;
      entry.previousSource = previous ?? null;
      entry.dirty = true;
    };

    const hitTestScreen = (
      xNorm: number,
      yNorm: number,
      state: MossRenderFrameState
    ): MossScreenHit | null => {
      const camera = cameraFor(state);
      const world = viewportToWorld(
        xNorm * cssWidth,
        yNorm * cssHeight,
        camera,
        cssWidth,
        cssHeight
      );
      return hitTestMossScreen(world.x, world.y, floor);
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
      for (const entry of media) {
        entry.current.texture?.destroy();
        entry.previous.texture?.destroy();
      }
      for (const bitmap of bitmapCache.values()) {
        bitmap.close();
      }
      bitmapCache.clear();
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
      setStationMedia,
    };
  } catch {
    destroyed = true;
    for (const resource of owned) {
      resource.destroy();
    }
    return null;
  }
};
