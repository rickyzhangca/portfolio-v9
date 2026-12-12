import { cachePerDevice, compileShader, createQuadPipeline } from "./gpu";
import shaderSource from "./paper-shader.wgsl?raw";
import { buildLitShaderCode } from "./receiver-shadows";

/** GPUTextureUsage.COPY_DST | TEXTURE_BINDING */
const DUMMY_TEXTURE_USAGE = 0x06;
/** Matches ZERO_OFFSET (128/255) in paper-shader.wgsl. */
const NEUTRAL_SLOPE_BYTE = 128;
export const NEUTRAL_SLOPE = NEUTRAL_SLOPE_BYTE / 255;

export const getPaperResources = cachePerDevice(async (gpu) => {
  const module = await compileShader(
    gpu.device,
    buildLitShaderCode(shaderSource)
  );
  const [pipeline, bakePipeline] = await Promise.all([
    createQuadPipeline(gpu, module),
    gpu.device.createRenderPipelineAsync({
      fragment: {
        entryPoint: "fsBake",
        module,
        targets: [{ format: "rgba8unorm" }],
      },
      layout: "auto",
      primitive: { topology: "triangle-strip" },
      vertex: { entryPoint: "vs", module },
    }),
  ]);
  const sampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
  });
  const dummyTexture = gpu.device.createTexture({
    format: "rgba8unorm",
    size: [1, 1],
    usage: DUMMY_TEXTURE_USAGE,
  });
  gpu.device.queue.writeTexture(
    { texture: dummyTexture },
    new Uint8Array([NEUTRAL_SLOPE_BYTE, NEUTRAL_SLOPE_BYTE, 0, 255]),
    { bytesPerRow: 4 },
    [1, 1]
  );
  return {
    bakePipeline,
    dummyView: dummyTexture.createView(),
    pipeline,
    sampler,
  };
});
