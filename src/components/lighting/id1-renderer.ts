import {
  ID1_BAKE_FRAME,
  ID1_COPY,
  ID1_MAIL,
  ID1_PADDLES,
  ID1_RADIUS,
  ID1_SCREEN,
  ID1_THICKNESS,
} from "@/lib/id1";
import { packReceiverProxies, RECEIVER_PROXIES_FLOATS } from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createQuadPipeline,
  drawQuad,
  UNIFORM_USAGE,
} from "./gpu";
import { loadMaps, loadPrt, loadStudio } from "./id1-renderer-textures";
import type { Id1Surface } from "./id1-renderer-types";
import shaderSource from "./id1-shader.wgsl?raw";
import { packStudioRig, STUDIO_RIG_FLOATS } from "./lighting-rig";
import { buildLitShaderCode } from "./receiver-shadows";

const ID1_HEADER_FLOATS = 40;

const ID1_CASTERS_OFFSET = ID1_HEADER_FLOATS + STUDIO_RIG_FLOATS;

const ID1_FLOATS = ID1_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;

const getResources = cachePerDevice(async (gpu) => {
  const [pipeline, maps, prt, studio] = await Promise.all([
    compileShader(gpu.device, buildLitShaderCode(shaderSource)).then((module) =>
      createQuadPipeline(gpu, module)
    ),
    loadMaps(gpu.device),
    loadPrt(gpu.device),
    loadStudio(gpu.device),
  ]);
  const sampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
  });
  return { maps, pipeline, prt, sampler, studio };
});

/** Prepares the canvas that draws ID-9 and its shadow. */
export const attachId1 = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal
): Promise<Id1Surface> => {
  const { gpu, value } = await getResources();
  signal.throwIfAborted();
  const { maps, pipeline, prt, sampler, studio } = value;

  const buffer = gpu.device.createBuffer({
    size: ID1_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const bindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 1, resource: maps.createView({ dimension: "2d-array" }) },
      { binding: 2, resource: prt.createView({ dimension: "2d-array" }) },
      { binding: 3, resource: sampler },
      { binding: 4, resource: studio.createView({ dimension: "2d-array" }) },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });
  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(ID1_FLOATS);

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
        frame.glow,
        frame.light.x,
        frame.light.y,
        frame.light.z,
        frame.margin,
        ID1_BAKE_FRAME.x,
        ID1_BAKE_FRAME.y,
        ID1_BAKE_FRAME.width,
        ID1_BAKE_FRAME.height,
        ID1_COPY.cx,
        ID1_COPY.cy,
        ID1_COPY.holeRadius,
        ID1_COPY.radius,
        ID1_MAIL.cx,
        ID1_MAIL.cy,
        ID1_MAIL.holeRadius,
        ID1_MAIL.radius,
        ID1_PADDLES.x,
        ID1_PADDLES.y,
        ID1_PADDLES.width,
        ID1_PADDLES.width + ID1_PADDLES.slit,
        frame.drops[0],
        frame.drops[1],
        frame.drops[2],
        frame.mailDip,
        ID1_SCREEN.x,
        ID1_SCREEN.y,
        ID1_SCREEN.width,
        ID1_SCREEN.height,
        ID1_THICKNESS,
        ID1_RADIUS,
        ID1_SCREEN.radius,
        frame.drawDeskShadow ? 1 : 0,
        frame.copyDip,
        ID1_COPY.proud,
        ID1_COPY.bevel,
        0,
      ]);
      packStudioRig(frame.rig, data, ID1_HEADER_FLOATS);
      packReceiverProxies(frame.shadows, data, ID1_CASTERS_OFFSET);
      gpu.device.queue.writeBuffer(buffer, 0, data);
      drawQuad(gpu, canvas, context, pipeline, bindGroup, {
        height: frame.pixelHeight,
        width: frame.pixelWidth,
      });
    },
  };
};
export type { Id1Frame, Id1Surface } from "./id1-renderer-types";
