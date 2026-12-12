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

type MossLayouts = ReturnType<typeof createMossLayouts>;
const rgba8 = { format: "rgba8unorm" } satisfies GPUColorTargetState;
const rgba16 = { format: "rgba16float" } satisfies GPUColorTargetState;

const layout = (device: GPUDevice, group: GPUBindGroupLayout) =>
  device.createPipelineLayout({ bindGroupLayouts: [group] });

const render = async (
  device: GPUDevice,
  shader: string,
  pipelineLayout: GPUPipelineLayout,
  targets: GPUColorTargetState[],
  entryPoint = "fs_main"
) => {
  const module = await compileShader(device, shader);
  return device.createRenderPipelineAsync({
    fragment: { entryPoint, module, targets },
    layout: pipelineLayout,
    primitive: { topology: "triangle-list" },
    vertex: { entryPoint: "vs_main", module },
  });
};

const compute = async (
  device: GPUDevice,
  shader: string,
  pipelineLayout: GPUPipelineLayout
) => {
  const module = await compileShader(device, shader);
  return device.createComputePipelineAsync({
    compute: { entryPoint: "cs_main", module },
    layout: pipelineLayout,
  });
};

export const createMossPipelines = (
  device: GPUDevice,
  format: GPUTextureFormat,
  layouts: MossLayouts
) => {
  const blend = { dstFactor: "one-minus-src-alpha", srcFactor: "one" } as const;
  return {
    frames: Promise.all([
      compute(
        device,
        WAKE_COMPUTE_WGSL,
        layout(device, layouts.wakeComputeLayout)
      ),
      render(
        device,
        CLOUD_RAYMARCH_WGSL,
        layout(device, layouts.cloudRaymarchLayout),
        [rgba16, rgba16]
      ),
      render(device, ASCII_REDUCE_WGSL, layouts.twoTexFramePipelineLayout, [
        rgba16,
      ]),
      render(device, ASCII_DRAW_WGSL, layout(device, layouts.asciiDrawLayout), [
        rgba8,
      ]),
      render(device, IPAD_PRO_WGSL, layout(device, layouts.ipadProLayout), [
        { blend: { alpha: blend, color: blend }, format: rgba8.format },
      ]),
      render(device, COMPOSITE_WGSL, layouts.twoTexFramePipelineLayout, [
        { format },
      ]),
    ]),
    mip: render(device, MIPMAP_WGSL, layout(device, layouts.singleTexLayout), [
      rgba8,
    ]),
    noise: Promise.all([
      compute(device, CLOUD_NOISE_3D_WGSL, layouts.cloudNoisePipelineLayout),
      compute(device, CLOUD_DETAIL_3D_WGSL, layouts.cloudNoisePipelineLayout),
    ]),
  };
};

export const createMossVolumePipelines = async (
  device: GPUDevice,
  layouts: MossLayouts
) => {
  const [raymarch, present] = await Promise.all([
    render(
      device,
      CLOUD_RAYMARCH_WGSL,
      layout(device, layouts.cloudRaymarchLayout),
      [rgba16],
      "fs_volume"
    ),
    render(device, CLOUD_PRESENT_WGSL, layouts.oneTexFramePipelineLayout, [
      rgba8,
    ]),
  ]);
  return { present, raymarch };
};

export const createMossBlurPipelines = async (
  device: GPUDevice,
  layouts: MossLayouts
) => {
  const singleTex = layout(device, layouts.singleTexLayout);
  const [downsample, horizontal, vertical] = await Promise.all([
    render(device, DOWNSAMPLE_WGSL, singleTex, [rgba8]),
    render(device, BLUR_H_WGSL, singleTex, [rgba8]),
    render(device, BLUR_V_WGSL, singleTex, [rgba8]),
  ]);
  return { downsample, horizontal, vertical };
};
