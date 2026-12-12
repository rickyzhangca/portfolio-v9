import { getGpu } from "@/components/lighting/gpu";
import {
  createMipGenerator,
  createMossAssets,
  decodeIpadTexture,
  loadIpadTexture,
} from "./moss-renderer-gpu-assets";
import type { SharedMossGpu } from "./moss-renderer-gpu-types";
import { createMossLayouts } from "./moss-renderer-layouts";
import {
  createMossBlurPipelines,
  createMossPipelines,
  createMossVolumePipelines,
} from "./moss-renderer-pipelines";
import { CLOUD_DETAIL_SIZE, CLOUD_VOL_SIZE } from "./moss-shaders";

let sharedMossGpuPromise: Promise<SharedMossGpu | null> | null = null;

const submitNoise = async (
  device: GPUDevice,
  layouts: ReturnType<typeof createMossLayouts>,
  assets: ReturnType<typeof createMossAssets>,
  noise: ReturnType<typeof createMossPipelines>["noise"]
) => {
  const [shape, detail] = await noise;
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  const dispatch = (
    pipeline: GPUComputePipeline,
    view: GPUTextureView,
    size: number
  ) => {
    const groups = Math.ceil(size / 4);
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        entries: [{ binding: 0, resource: view }],
        layout: layouts.cloudNoiseLayout,
      })
    );
    pass.dispatchWorkgroups(groups, groups, groups);
  };
  dispatch(shape, assets.cloudVolView, CLOUD_VOL_SIZE);
  dispatch(detail, assets.cloudDetailView, CLOUD_DETAIL_SIZE);
  pass.end();
  device.queue.submit([encoder.finish()]);
};

export const getSharedMossGpu = (): Promise<SharedMossGpu | null> => {
  if (sharedMossGpuPromise) {
    return sharedMossGpuPromise;
  }
  if (typeof navigator === "undefined" || !navigator.gpu) {
    return Promise.resolve(null);
  }
  sharedMossGpuPromise = (async () => {
    try {
      const { device, format } = await getGpu();
      const assets = createMossAssets(device);
      const layouts = createMossLayouts(device);
      const bitmap = decodeIpadTexture();
      const pipelines = createMossPipelines(device, format, layouts);
      const mips = pipelines.mip.then((pipeline) =>
        createMipGenerator(
          device,
          pipeline,
          assets.linSampler,
          layouts.singleTexLayout
        )
      );
      const [
        [
          wakePipeline,
          cloudRaymarchPipeline,
          asciiReducePipeline,
          asciiDrawPipeline,
          ipadProPipeline,
          compositePipeline,
        ],
        generateMips,
        { ipadChassisTex, ipadTexReady },
      ] = await Promise.all([
        pipelines.frames,
        mips,
        loadIpadTexture(device, assets.blankDark, bitmap, mips),
        submitNoise(device, layouts, assets, pipelines.noise),
      ]);
      let blur: ReturnType<typeof createMossBlurPipelines> | undefined;
      let volume: ReturnType<typeof createMossVolumePipelines> | undefined;
      device.lost.then(() => {
        sharedMossGpuPromise = null;
      });
      return {
        anisoSampler: assets.anisoSampler,
        asciiDrawLayout: layouts.asciiDrawLayout,
        asciiDrawPipeline,
        asciiReducePipeline,
        atlas: assets.atlas,
        atlasView: assets.atlasView,
        blankDark: assets.blankDark,
        cloudDetailView: assets.cloudDetailView,
        cloudRaymarchLayout: layouts.cloudRaymarchLayout,
        cloudRaymarchPipeline,
        cloudVolView: assets.cloudVolView,
        compositePipeline,
        coversBuffer: assets.coversBuffer,
        device,
        format,
        generateMips,
        getBlurPipelines: () => {
          blur ??= createMossBlurPipelines(device, layouts);
          return blur;
        },
        getVolumePipelines: () => {
          volume ??= createMossVolumePipelines(device, layouts);
          return volume;
        },
        ipadChassisTex,
        ipadProLayout: layouts.ipadProLayout,
        ipadProPipeline,
        ipadTexReady,
        linSampler: assets.linSampler,
        nearSampler: assets.nearSampler,
        oneTexFrameLayout: layouts.oneTexFrameLayout,
        repeatSampler: assets.repeatSampler,
        singleTexLayout: layouts.singleTexLayout,
        twoTexFrameLayout: layouts.twoTexFrameLayout,
        wakeComputeLayout: layouts.wakeComputeLayout,
        wakePipeline,
      };
    } catch (error) {
      console.warn("Moss World WebGPU preparation failed.", error);
      sharedMossGpuPromise = null;
      return null;
    }
  })();
  return sharedMossGpuPromise;
};

export const warmMossRenderer = (): void => {
  getSharedMossGpu().catch(() => undefined);
};
