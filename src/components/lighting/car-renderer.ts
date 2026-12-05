import type { CarGlow } from "./car-glow";
import shaderSource from "./car-shader.wgsl?raw";
import {
  type LocalShadowProxy,
  packReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createMipmappedTextureArray,
  createQuadPipeline,
  drawQuad,
  TEXTURE_USAGE,
  UNIFORM_USAGE,
} from "./gpu";
import {
  type LocalStudioRig,
  packStudioRig,
  STUDIO_RIG_FLOATS,
} from "./lighting-rig";
import { buildLitShaderCode } from "./receiver-shadows";

const GLOBALS_HEADER_FLOATS = 32;
const GLOBALS_CASTERS_OFFSET = GLOBALS_HEADER_FLOATS + STUDIO_RIG_FLOATS;
const GLOBALS_FLOATS = GLOBALS_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;
/** 6 directional ring lights + zenith + hemispherical ambient sky. */
const PRT_TILES = 8;

/** The car's photo and the maps the lamp reads, all the same size. */
export interface CarMaps {
  normal: string;
  photo: string;
  prt: string;
  surface: string;
}

export interface CarFrame {
  /** Whether the car draws its wide z = 0 body shadow itself. */
  drawBodyShadow: boolean;
  /** The car's own lights, in canvas local px. */
  glow: CarGlow["lights"];
  /** Canvas size in local px. */
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  pixelHeight: number;
  pixelWidth: number;
  /** The photo's rectangle in the canvas, in local px. */
  rect: readonly [x: number, y: number, width: number, height: number];
  /** World-consistent StudioRig shifted into canvas-local px. */
  rig: LocalStudioRig;
  shadows: readonly LocalShadowProxy[];
  surfaceHeight: number;
  width: number;
}

export interface CarSurface {
  destroy: () => void;
  render: (frame: CarFrame) => void;
}

const getPipeline = cachePerDevice(async (gpu) =>
  createQuadPipeline(
    gpu,
    await compileShader(gpu.device, buildLitShaderCode(shaderSource))
  )
);

// Premultiplied, so the maps' mip levels filter without dark fringes; the
// shader divides by coverage again.
const loadBitmap = async (src: string) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

// Surrounds the image with transparent texels. The car fills its photo to
// the edge, so wide shadow taps read the clamped edge of coarse mip levels
// and the shadow broke into stepped blocks.
const padBitmap = (bitmap: ImageBitmap, pad: number) => {
  const canvas = new OffscreenCanvas(
    bitmap.width + pad * 2,
    bitmap.height + pad * 2
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for texture padding");
  }
  context.drawImage(bitmap, pad, pad);
  bitmap.close();
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

const loadPrtBitmap = async (src: string) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
  });
};

// Unpacks the 8-tile grayscale Cycles PRT strip into a 2-layer RGBA buffer
// (layer 0: ring 0..3; layer 1: ring 4..5, zenith, ambient sky).
export const packPrtStrip = (
  source: Uint8ClampedArray,
  stripWidth: number,
  tileHeight: number
) => {
  const tileWidth = Math.max(1, Math.floor(stripWidth / PRT_TILES));
  const stride = stripWidth * 4;
  const layerBytes = tileWidth * tileHeight * 4;
  const packed = new Uint8Array(layerBytes * 2);
  for (let y = 0; y < tileHeight; y += 1) {
    const rowOffset = y * stride;
    const dstRow = y * tileWidth * 4;
    for (let x = 0; x < tileWidth; x += 1) {
      const dst = dstRow + x * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        packed[dst + channel] =
          source[rowOffset + (channel * tileWidth + x) * 4] ?? 0;
        packed[layerBytes + dst + channel] =
          source[rowOffset + ((channel + 4) * tileWidth + x) * 4] ?? 0;
      }
    }
  }
  return { packed, tileWidth };
};

const createPrtTexture = (device: GPUDevice, strip: ImageBitmap) => {
  const stripWidth = strip.width;
  const tileHeight = Math.max(1, strip.height);
  const canvas = new OffscreenCanvas(stripWidth, tileHeight);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for PRT unpacking");
  }
  context.drawImage(strip, 0, 0);
  const source = context.getImageData(0, 0, stripWidth, tileHeight).data;
  strip.close();

  const { packed, tileWidth } = packPrtStrip(source, stripWidth, tileHeight);
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [tileWidth, tileHeight, 2],
    usage: TEXTURE_USAGE,
  });
  device.queue.writeTexture(
    { texture },
    packed,
    { bytesPerRow: tileWidth * 4, rowsPerImage: tileHeight },
    [tileWidth, tileHeight, 2]
  );
  return texture;
};

/**
 * Prepares the canvas that draws the car and its shadow. The context is
 * configured only once nothing can cancel the attachment.
 */
export const attachCar = async (
  canvas: HTMLCanvasElement,
  maps: CarMaps,
  signal: AbortSignal
): Promise<CarSurface> => {
  const [{ gpu, value: pipeline }, images, prtStrip] = await Promise.all([
    getPipeline(),
    Promise.all([maps.photo, maps.normal, maps.surface].map(loadBitmap)),
    loadPrtBitmap(maps.prt),
  ]);
  const [photo] = images;
  if (!photo) {
    prtStrip.close();
    throw new Error("No car photo");
  }
  const imageWidth = photo.width;
  const pad = Math.ceil(Math.max(photo.width, photo.height) * 0.15) + 8;
  const bitmaps = await Promise.all(
    images.map((image) => padBitmap(image, pad))
  );
  if (signal.aborted) {
    prtStrip.close();
    for (const bitmap of bitmaps) {
      bitmap.close();
    }
    signal.throwIfAborted();
  }
  const texture = await createMipmappedTextureArray(gpu.device, bitmaps);
  if (signal.aborted) {
    prtStrip.close();
    texture.destroy();
    signal.throwIfAborted();
  }
  const prtTexture = createPrtTexture(gpu.device, prtStrip);
  if (signal.aborted) {
    texture.destroy();
    prtTexture.destroy();
    signal.throwIfAborted();
  }

  const buffer = gpu.device.createBuffer({
    size: GLOBALS_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const sampler = gpu.device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
  });
  const prtSampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
  });
  const bindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 1, resource: sampler },
      { binding: 2, resource: texture.createView({ dimension: "2d-array" }) },
      {
        binding: 3,
        resource: prtTexture.createView({ dimension: "2d-array" }),
      },
      { binding: 4, resource: prtSampler },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });
  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(GLOBALS_FLOATS);

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
      texture.destroy();
      prtTexture.destroy();
    },
    render: (frame) => {
      // The shader sees the whole padded texture as the photo's rect.
      const [x, y, width, height] = frame.rect;
      const padPx = (pad * width) / imageWidth;
      data.set([
        frame.width,
        frame.height,
        frame.intensity,
        frame.surfaceHeight,
        frame.light.x,
        frame.light.y,
        frame.light.z,
        frame.drawBodyShadow ? 1 : 0,
        x - padPx,
        y - padPx,
        width + padPx * 2,
        height + padPx * 2,
        x,
        y,
        width,
        height,
      ]);
      for (const [index, light] of frame.glow.entries()) {
        data.set(
          [
            light.x,
            light.y,
            light.z,
            light.intensity,
            light.color[0],
            light.color[1],
            light.color[2],
            0,
          ],
          16 + index * 8
        );
      }
      packStudioRig(frame.rig, data, GLOBALS_HEADER_FLOATS);
      packReceiverProxies(frame.shadows, data, GLOBALS_CASTERS_OFFSET, x, y);
      gpu.device.queue.writeBuffer(buffer, 0, data);
      drawQuad(gpu, canvas, context, pipeline, bindGroup, {
        height: frame.pixelHeight,
        width: frame.pixelWidth,
      });
    },
  };
};
