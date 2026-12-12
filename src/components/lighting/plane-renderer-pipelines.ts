import type { Gpu } from "./gpu";
import { VERTEX_STRIDE } from "./plane-renderer-uniforms";

export const MSAA_SAMPLES = 4;
/** GPUShaderStage.VERTEX (0x1) + FRAGMENT (0x2). */
const STAGE_VERTEX_FRAGMENT = 0x3;
const STAGE_FRAGMENT = 0x2;

export const createPlanePipelines = async (
  gpu: Gpu,
  module: GPUShaderModule
) => {
  const group0Layout = gpu.device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        buffer: { type: "uniform" },
        visibility: STAGE_VERTEX_FRAGMENT,
      },
      {
        binding: 1,
        texture: { sampleType: "float", viewDimension: "2d-array" },
        visibility: STAGE_FRAGMENT,
      },
      {
        binding: 2,
        sampler: { type: "filtering" },
        visibility: STAGE_FRAGMENT,
      },
      {
        binding: 3,
        texture: { sampleType: "float", viewDimension: "2d-array" },
        visibility: STAGE_FRAGMENT,
      },
      {
        binding: 4,
        texture: { sampleType: "float", viewDimension: "2d-array" },
        visibility: STAGE_FRAGMENT,
      },
    ],
  });

  const group1Layout = gpu.device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        texture: { sampleType: "float", viewDimension: "2d" },
        visibility: STAGE_FRAGMENT,
      },
    ],
  });

  const shadowAtlasLayout = gpu.device.createPipelineLayout({
    bindGroupLayouts: [group0Layout],
  });
  const mainPipelineLayout = gpu.device.createPipelineLayout({
    bindGroupLayouts: [group0Layout, group1Layout],
  });
  const shadowFilterPipelines = await Promise.all(
    ["fsShadowFilterX", "fsShadowFilterY"].map((entryPoint) =>
      gpu.device.createRenderPipelineAsync({
        fragment: {
          entryPoint,
          module,
          targets: [{ format: "r16float" }],
        },
        layout: mainPipelineLayout,
        primitive: { topology: "triangle-strip" },
        vertex: { entryPoint: "vsShadow", module },
      })
    )
  );

  const vertexBufferLayout: GPUVertexBufferLayout = {
    arrayStride: VERTEX_STRIDE,
    attributes: [
      { format: "float32x3", offset: 0, shaderLocation: 0 },
      { format: "float32x3", offset: 12, shaderLocation: 1 },
      { format: "float32x2", offset: 24, shaderLocation: 2 },
      { format: "float32x4", offset: 32, shaderLocation: 3 },
    ],
  };

  const premultipliedBlend: GPUBlendState = {
    alpha: {
      dstFactor: "one-minus-src-alpha",
      operation: "add",
      srcFactor: "one",
    },
    color: {
      dstFactor: "one-minus-src-alpha",
      operation: "add",
      srcFactor: "one",
    },
  };

  const [shadowAtlasPipeline, shadowPipeline, meshPipeline] = await Promise.all(
    [
      gpu.device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: true,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fsShadowAtlas",
          module,
          targets: [{ format: "r8unorm" }],
        },
        layout: shadowAtlasLayout,
        primitive: { cullMode: "none", topology: "triangle-list" },
        vertex: {
          buffers: [vertexBufferLayout],
          entryPoint: "vsShadowAtlas",
          module,
        },
      }),
      gpu.device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "always",
          depthWriteEnabled: false,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fsShadow",
          module,
          targets: [{ blend: premultipliedBlend, format: gpu.format }],
        },
        layout: mainPipelineLayout,
        multisample: { count: MSAA_SAMPLES },
        primitive: { topology: "triangle-strip" },
        vertex: { entryPoint: "vsShadow", module },
      }),
      gpu.device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: true,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fsMesh",
          module,
          targets: [{ blend: premultipliedBlend, format: gpu.format }],
        },
        layout: mainPipelineLayout,
        multisample: { count: MSAA_SAMPLES },
        primitive: { cullMode: "none", topology: "triangle-list" },
        vertex: {
          buffers: [vertexBufferLayout],
          entryPoint: "vsMesh",
          module,
        },
      }),
    ]
  );

  return {
    group0Layout,
    group1Layout,
    meshPipeline,
    shadowAtlasPipeline,
    shadowFilterPipelines,
    shadowPipeline,
  };
};
