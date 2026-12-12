import {
  createPrtTexture,
  loadBitmap,
  loadPrtBitmap,
  padBitmap,
} from "./car-renderer-textures";
import type { CarMaps, CarSurface } from "./car-renderer-types";
import shaderSource from "./car-shader.wgsl?raw";
import { packReceiverProxies, RECEIVER_PROXIES_FLOATS } from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createMipmappedTextureArray,
  createQuadPipeline,
  drawQuad,
  UNIFORM_USAGE,
} from "./gpu";
import { packStudioRig, STUDIO_RIG_FLOATS } from "./lighting-rig";
import { buildLitShaderCode } from "./receiver-shadows";

const GLOBALS_HEADER_FLOATS = 32;

const GLOBALS_CASTERS_OFFSET = GLOBALS_HEADER_FLOATS + STUDIO_RIG_FLOATS;

const GLOBALS_FLOATS = GLOBALS_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;

const getPipeline = cachePerDevice(async (gpu) =>
  createQuadPipeline(
    gpu,
    await compileShader(gpu.device, buildLitShaderCode(shaderSource))
  )
);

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
export type { CarMaps, CarFrame, CarSurface } from "./car-renderer-types";
export { packPrtStrip } from "./car-renderer-textures";
