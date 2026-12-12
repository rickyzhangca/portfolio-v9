import { compileShader } from "@/components/lighting/gpu";
import type { createMossLayouts } from "./moss-renderer-layouts";
import {
  ASCII_DRAW_WGSL,
  ASCII_REDUCE_WGSL,
  BLUR_H_WGSL,
  BLUR_V_WGSL,
  CLOUD_DETAIL_3D_WGSL,
  CLOUD_NOISE_3D_WGSL,
  CLOUD_PRESENT_WGSL,
  CLOUD_RAYMARCH_WGSL,
  COMPOSITE_WGSL,
  DOWNSAMPLE_WGSL,
  IPAD_PRO_WGSL,
  MIPMAP_WGSL,
  WAKE_COMPUTE_WGSL,
} from "./moss-shaders";

export const compileMossShaders = (device: GPUDevice) =>
  Promise.all([
    compileShader(device, CLOUD_NOISE_3D_WGSL),
    compileShader(device, CLOUD_DETAIL_3D_WGSL),
    compileShader(device, WAKE_COMPUTE_WGSL),
    compileShader(device, CLOUD_RAYMARCH_WGSL),
    compileShader(device, ASCII_REDUCE_WGSL),
    compileShader(device, ASCII_DRAW_WGSL),
    compileShader(device, CLOUD_PRESENT_WGSL),
    compileShader(device, IPAD_PRO_WGSL),
    compileShader(device, MIPMAP_WGSL),
    compileShader(device, DOWNSAMPLE_WGSL),
    compileShader(device, BLUR_H_WGSL),
    compileShader(device, BLUR_V_WGSL),
    compileShader(device, COMPOSITE_WGSL),
  ]);

export const createMossPipelines = async (
  device: GPUDevice,
  format: GPUTextureFormat,
  layouts: ReturnType<typeof createMossLayouts>,
  modules: Awaited<ReturnType<typeof compileMossShaders>>
) => {
  const [
    cloudNoiseModule,
    cloudDetailModule,
    wakeModule,
    cloudRaymarchModule,
    asciiReduceModule,
    asciiDrawModule,
    cloudPresentModule,
    ipadProModule,
    mipModule,
    downModule,
    blurHModule,
    blurVModule,
    compositeModule,
  ] = modules;
  const layout = (group: GPUBindGroupLayout) =>
    device.createPipelineLayout({ bindGroupLayouts: [group] });
  const render = (
    module: GPUShaderModule,
    pipelineLayout: GPUPipelineLayout,
    targets: GPUColorTargetState[]
  ) =>
    device.createRenderPipelineAsync({
      fragment: { entryPoint: "fs_main", module, targets },
      layout: pipelineLayout,
      primitive: { topology: "triangle-list" },
      vertex: { entryPoint: "vs_main", module },
    });
  const [
    cloudNoisePipeline,
    cloudDetailPipeline,
    wakePipeline,
    cloudRaymarchPipeline,
    asciiReducePipeline,
    asciiDrawPipeline,
    cloudPresentPipeline,
    ipadProPipeline,
    mipPipeline,
    downsamplePipeline,
    blurHPipeline,
    blurVPipeline,
    compositePipeline,
  ] = await Promise.all([
    device.createComputePipelineAsync({
      compute: { entryPoint: "cs_main", module: cloudNoiseModule },
      layout: layouts.cloudNoisePipelineLayout,
    }),
    device.createComputePipelineAsync({
      compute: { entryPoint: "cs_main", module: cloudDetailModule },
      layout: layouts.cloudNoisePipelineLayout,
    }),
    device.createComputePipelineAsync({
      compute: { entryPoint: "cs_main", module: wakeModule },
      layout: layout(layouts.wakeComputeLayout),
    }),
    render(cloudRaymarchModule, layout(layouts.cloudRaymarchLayout), [
      { format: "rgba16float" },
      { format: "rgba16float" },
    ]),
    render(asciiReduceModule, layouts.twoTexFramePipelineLayout, [
      { format: "rgba16float" },
    ]),
    render(asciiDrawModule, layout(layouts.asciiDrawLayout), [
      { format: "rgba8unorm" },
    ]),
    render(cloudPresentModule, layouts.oneTexFramePipelineLayout, [
      { format: "rgba8unorm" },
    ]),
    render(ipadProModule, layout(layouts.ipadProLayout), [
      {
        blend: {
          alpha: { dstFactor: "one-minus-src-alpha", srcFactor: "one" },
          color: { dstFactor: "one-minus-src-alpha", srcFactor: "one" },
        },
        format: "rgba8unorm",
      },
    ]),
    render(mipModule, layout(layouts.singleTexLayout), [
      { format: "rgba8unorm" },
    ]),
    render(downModule, layout(layouts.singleTexLayout), [
      { format: "rgba8unorm" },
    ]),
    render(blurHModule, layout(layouts.singleTexLayout), [
      { format: "rgba8unorm" },
    ]),
    render(blurVModule, layout(layouts.singleTexLayout), [
      { format: "rgba8unorm" },
    ]),
    render(compositeModule, layouts.twoTexFramePipelineLayout, [{ format }]),
  ]);
  return {
    asciiDrawPipeline,
    asciiReducePipeline,
    blurHPipeline,
    blurVPipeline,
    cloudDetailPipeline,
    cloudNoisePipeline,
    cloudPresentPipeline,
    cloudRaymarchPipeline,
    compositePipeline,
    downsamplePipeline,
    ipadProPipeline,
    mipPipeline,
    wakePipeline,
  };
};
