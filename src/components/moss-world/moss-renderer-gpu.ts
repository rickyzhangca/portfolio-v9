import { getGpu } from "@/components/lighting/gpu";
import {
  createMipGenerator,
  createMossAssets,
  loadIpadTexture,
} from "./moss-renderer-gpu-assets";
import type { SharedMossGpu } from "./moss-renderer-gpu-types";
import { createMossLayouts } from "./moss-renderer-layouts";
import {
  compileMossShaders,
  createMossPipelines,
} from "./moss-renderer-pipelines";
import { CLOUD_DETAIL_SIZE, CLOUD_VOL_SIZE } from "./moss-shaders";

let sharedMossGpuPromise: Promise<SharedMossGpu | null> | null = null;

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
      const modules = await compileMossShaders(device);
      const assets = createMossAssets(device);
      const layouts = createMossLayouts(device);
      const pipelines = await createMossPipelines(
        device,
        format,
        layouts,
        modules
      );

      const noiseBindGroup = device.createBindGroup({
        entries: [{ binding: 0, resource: assets.cloudVolView }],
        layout: layouts.cloudNoiseLayout,
      });
      const detailBindGroup = device.createBindGroup({
        entries: [{ binding: 0, resource: assets.cloudDetailView }],
        layout: layouts.cloudNoiseLayout,
      });
      const enc = device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(pipelines.cloudNoisePipeline);
      pass.setBindGroup(0, noiseBindGroup);
      const shapeGroups = Math.ceil(CLOUD_VOL_SIZE / 4);
      pass.dispatchWorkgroups(shapeGroups, shapeGroups, shapeGroups);
      pass.setPipeline(pipelines.cloudDetailPipeline);
      pass.setBindGroup(0, detailBindGroup);
      const detailGroups = Math.ceil(CLOUD_DETAIL_SIZE / 4);
      pass.dispatchWorkgroups(detailGroups, detailGroups, detailGroups);
      pass.end();
      device.queue.submit([enc.finish()]);

      const generateMips = createMipGenerator(
        device,
        pipelines.mipPipeline,
        assets.linSampler,
        layouts.singleTexLayout
      );
      const { ipadChassisTex, ipadTexReady } = await loadIpadTexture(
        device,
        assets.blankDark,
        generateMips
      );
      device.lost.then(() => {
        sharedMossGpuPromise = null;
      });
      return {
        anisoSampler: assets.anisoSampler,
        asciiDrawLayout: layouts.asciiDrawLayout,
        asciiDrawPipeline: pipelines.asciiDrawPipeline,
        asciiReducePipeline: pipelines.asciiReducePipeline,
        atlas: assets.atlas,
        atlasView: assets.atlasView,
        blankDark: assets.blankDark,
        blurHPipeline: pipelines.blurHPipeline,
        blurVPipeline: pipelines.blurVPipeline,
        cloudDetailView: assets.cloudDetailView,
        cloudPresentPipeline: pipelines.cloudPresentPipeline,
        cloudRaymarchLayout: layouts.cloudRaymarchLayout,
        cloudRaymarchPipeline: pipelines.cloudRaymarchPipeline,
        cloudVolView: assets.cloudVolView,
        compositePipeline: pipelines.compositePipeline,
        coversBuffer: assets.coversBuffer,
        device,
        downsamplePipeline: pipelines.downsamplePipeline,
        format,
        generateMips,
        ipadChassisTex,
        ipadProLayout: layouts.ipadProLayout,
        ipadProPipeline: pipelines.ipadProPipeline,
        ipadTexReady,
        linSampler: assets.linSampler,
        nearSampler: assets.nearSampler,
        oneTexFrameLayout: layouts.oneTexFrameLayout,
        repeatSampler: assets.repeatSampler,
        singleTexLayout: layouts.singleTexLayout,
        twoTexFrameLayout: layouts.twoTexFrameLayout,
        wakeComputeLayout: layouts.wakeComputeLayout,
        wakePipeline: pipelines.wakePipeline,
      };
    } catch {
      sharedMossGpuPromise = null;
      return null;
    }
  })();
  return sharedMossGpuPromise;
};

export const warmMossRenderer = (): void => {
  getSharedMossGpu().catch(() => undefined);
};
