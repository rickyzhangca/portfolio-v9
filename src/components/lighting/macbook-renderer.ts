import {
  configureCanvas,
  getFrameEncoder,
  TEXTURE_USAGE,
  UNIFORM_USAGE,
} from "./gpu";
import { createLidBaker } from "./macbook-renderer-bake";
import {
  createMacbookQuadBinding,
  createMacbookQuads,
} from "./macbook-renderer-bindings";
import { drawMacbookQuads } from "./macbook-renderer-draw";
import { getMacbookPipelines } from "./macbook-renderer-pipelines";
import { loadMacbookTextures } from "./macbook-renderer-textures";
import type {
  LitImage,
  MacbookFrame,
  MacbookRenderer,
} from "./macbook-renderer-types";
import {
  GLOBALS_FLOATS,
  packMacbookGlobals,
  QUAD_FLOATS,
  writeMacbookQuads,
} from "./macbook-renderer-uniforms";

export type {
  LitImage,
  LitQuad,
  MacbookFrame,
  MacbookRenderer,
} from "./macbook-renderer-types";

export const createMacbookRenderer = async (
  canvas: HTMLCanvasElement,
  images: LitImage[],
  signal: AbortSignal
): Promise<MacbookRenderer> => {
  const {
    gpu,
    value: { bakePipeline, pipeline, sampler },
  } = await getMacbookPipelines();
  if (signal.aborted) {
    signal.throwIfAborted();
  }

  const { lidNormals, logoMask, textures } = await loadMacbookTextures(
    gpu.device,
    images,
    signal
  );
  const logoMaskView = logoMask.texture.createView();
  const lidNormalsView = lidNormals.createView();

  const blankTexture = gpu.device.createTexture({
    format: "rgba8unorm",
    size: [1, 1],
    usage: TEXTURE_USAGE,
  });
  const globalsBuffer = gpu.device.createBuffer({
    size: GLOBALS_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const globalsBindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer: globalsBuffer } },
      { binding: 1, resource: sampler },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });
  // The bake reads nothing from group 0 (its grain is procedural), so the
  // auto layout's group 0 is empty: binding the sampler there was invalid
  // and voided the whole frame's shared command buffer on every bake.
  const bakeGlobalsBindGroup = gpu.device.createBindGroup({
    entries: [],
    layout: bakePipeline.getBindGroupLayout(0),
  });

  const makeQuadBindGroup = createMacbookQuadBinding(
    gpu.device,
    pipeline,
    logoMaskView,
    lidNormalsView
  );

  const quads = createMacbookQuads(
    gpu.device,
    bakePipeline,
    images,
    textures,
    blankTexture.createView(),
    makeQuadBindGroup
  );

  // A canvas has one WebGPU context. Configure it only once nothing can
  // cancel this renderer, so an abandoned one (StrictMode remounts, a quick
  // lamp toggle) cannot unconfigure the context its successor uses.
  let context: GPUCanvasContext;
  try {
    context = configureCanvas(canvas, gpu);
  } catch (error) {
    globalsBuffer.destroy();
    blankTexture.destroy();
    logoMask.texture.destroy();
    lidNormals.destroy();
    for (const { texture } of textures) {
      texture.destroy();
    }
    for (const { buffer } of quads) {
      buffer.destroy();
    }
    throw error;
  }

  const globals = new Float32Array(GLOBALS_FLOATS);
  const quadData = new Float32Array(QUAD_FLOATS);
  const startTime = performance.now();
  const lidIndex = images.findIndex((image) => image.kind === "lid");
  const lidBaker = createLidBaker(
    gpu.device,
    bakePipeline,
    bakeGlobalsBindGroup,
    makeQuadBindGroup
  );

  const render = (frame: MacbookFrame) => {
    if (
      canvas.width !== frame.pixelWidth ||
      canvas.height !== frame.pixelHeight
    ) {
      canvas.width = frame.pixelWidth;
      canvas.height = frame.pixelHeight;
    }
    packMacbookGlobals(frame, startTime, globals);
    gpu.device.queue.writeBuffer(globalsBuffer, 0, globals);
    writeMacbookQuads(
      gpu.device,
      frame,
      images,
      textures,
      quads,
      lidIndex,
      quadData
    );

    const view = context.getCurrentTexture().createView();
    const sharedEncoder = getFrameEncoder(gpu.device);
    const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();

    if (lidIndex !== -1) {
      const lidQuad = frame.quads[lidIndex];
      const lidTexture = textures[lidIndex];
      const lidTarget = quads[lidIndex];
      if (lidQuad && lidTexture && lidTarget?.bakeBindGroup) {
        lidBaker.bake(encoder, lidQuad, lidTexture.texture, lidTarget);
      }
    }

    drawMacbookQuads(
      encoder,
      view,
      pipeline,
      globalsBindGroup,
      frame,
      images,
      textures,
      quads
    );
    if (!sharedEncoder) {
      gpu.device.queue.submit([encoder.finish()]);
    }
  };

  return {
    destroy: () => {
      context.unconfigure();
      globalsBuffer.destroy();
      blankTexture.destroy();
      logoMask.texture.destroy();
      lidNormals.destroy();
      lidBaker.destroy();
      for (const { texture } of textures) {
        texture.destroy();
      }
      for (const { buffer } of quads) {
        buffer.destroy();
      }
    },
    lost: gpu.device.lost,
    render,
    sizes: textures.map(({ height, width }) => ({ height, width })),
  };
};
