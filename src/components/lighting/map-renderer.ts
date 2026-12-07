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

const getResources = cachePerDevice(async (gpu) => {
  const module = await compileShader(
    gpu.device,
    buildLitShaderCode(shaderSource)
  );
  const pipeline = await createQuadPipeline(gpu, module);
  return { pipeline };
});

/**
 * Prepares the canvas that lights the folded Tiny Toronto street map's cover:
 * one flat printed panel with a rolled cut edge.
 */
export const attachMap = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal
): Promise<MapSurface> => {
  const {
    gpu,
    value: { pipeline },
  } = await getResources();
  signal.throwIfAborted();

  const buffer = gpu.device.createBuffer({
    size: MAP_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const bindGroup = gpu.device.createBindGroup({
    entries: [{ binding: 0, resource: { buffer } }],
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
