import streetmapCreaseMapsUrl from "@/assets/folders/streetmap-crease-maps.webp?no-inline";
import {
  type LocalShadowProxy,
  packReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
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
import shaderSource from "./map-shader.wgsl?raw";
import { buildLitShaderCode } from "./receiver-shadows";

const MAP_HEADER_FLOATS = 12;
const MAP_CASTERS_OFFSET = MAP_HEADER_FLOATS + STUDIO_RIG_FLOATS;
const MAP_FLOATS = MAP_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;

export interface MapFrame {
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  /** Canvas overhang past the map cover on each side, in local px. */
  margin: number;
  pixelHeight: number;
  pixelWidth: number;
  radius: number;
  /** Height of the map cover's top face above z = 0, in local px. */
  receiverZ: number;
  /** World-consistent StudioRig in surface-local px. */
  rig: LocalStudioRig;
  shadows: readonly LocalShadowProxy[];
  width: number;
}

export interface MapSurface {
  destroy: () => void;
  render: (frame: MapFrame) => void;
}

// Decode packed RGBA Cycles data map with premultiplyAlpha: "none" and
// colorSpaceConversion: "none" so the alpha data channel (valley AO / ridge
// thinning) never premultiplies or corrupts RGB normals and tent lift.
const loadCreaseTexture = async (device: GPUDevice) => {
  const response = await fetch(streetmapCreaseMapsUrl);
  if (!response.ok) {
    throw new Error(`Could not load ${streetmapCreaseMapsUrl}`);
  }
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  try {
    const texture = device.createTexture({
      format: "rgba8unorm",
      size: [bitmap.width, bitmap.height],
      usage: TEXTURE_USAGE,
    });
    device.queue.copyExternalImageToTexture(
      { source: bitmap },
      { premultipliedAlpha: false, texture },
      [bitmap.width, bitmap.height]
    );
    return texture;
  } finally {
    bitmap.close();
  }
};

const getResources = cachePerDevice(async (gpu) => {
  const [module, creaseTexture] = await Promise.all([
    compileShader(gpu.device, buildLitShaderCode(shaderSource)),
    loadCreaseTexture(gpu.device),
  ]);
  const pipeline = await createQuadPipeline(gpu, module);
  const sampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
  });
  return {
    creaseView: creaseTexture.createView(),
    pipeline,
    sampler,
  };
});

/**
 * Prepares the canvas that lights the folded Tiny Toronto street map cover
 * from its Cycles-baked accordion crease and tent-lift maps.
 */
export const attachMap = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal
): Promise<MapSurface> => {
  const {
    gpu,
    value: { creaseView, pipeline, sampler },
  } = await getResources();
  signal.throwIfAborted();

  const buffer = gpu.device.createBuffer({
    size: MAP_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const bindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 1, resource: creaseView },
      { binding: 2, resource: sampler },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });
  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(MAP_FLOATS);

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
    },
    render: (frame) => {
      data.set([
        frame.width,
        frame.height,
        frame.intensity,
        frame.margin,
        frame.light.x,
        frame.light.y,
        frame.light.z,
        frame.receiverZ,
        frame.radius,
        0,
        0,
        0,
      ]);
      packStudioRig(frame.rig, data, MAP_HEADER_FLOATS);
      packReceiverProxies(frame.shadows, data, MAP_CASTERS_OFFSET);
      gpu.device.queue.writeBuffer(buffer, 0, data);
      drawQuad(gpu, canvas, context, pipeline, bindGroup, {
        height: frame.pixelHeight,
        width: frame.pixelWidth,
      });
    },
  };
};
