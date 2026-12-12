import { cachePerDevice, compileShader } from "./gpu";
import shaderSource from "./macbook-shader.wgsl?raw";
import { buildLitShaderCode } from "./receiver-shadows";

export const getMacbookPipelines = cachePerDevice(async (gpu) => {
  const module = await compileShader(
    gpu.device,
    buildLitShaderCode(shaderSource)
  );
  const blend: GPUBlendComponent = {
    dstFactor: "one-minus-src-alpha",
    srcFactor: "one",
  };
  // Async, like createQuadPipeline: a sync compile stalls compositing.
  const [pipeline, bakePipeline] = await Promise.all([
    gpu.device.createRenderPipelineAsync({
      fragment: {
        entryPoint: "fs",
        module,
        targets: [
          { blend: { alpha: blend, color: blend }, format: gpu.format },
        ],
      },
      layout: "auto",
      primitive: { topology: "triangle-strip" },
      vertex: { entryPoint: "vs", module },
    }),
    gpu.device.createRenderPipelineAsync({
      fragment: {
        entryPoint: "fsBake",
        module,
        targets: [{ format: "rgba8unorm" }],
      },
      layout: "auto",
      primitive: { topology: "triangle-strip" },
      vertex: { entryPoint: "vsBake", module },
    }),
  ]);
  return {
    bakePipeline,
    pipeline,
    sampler: gpu.device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
    }),
  };
});
