import type { SharedMossGpu } from "./moss-renderer-gpu-types";

export const MOSS_TARGET_USAGE = 0x14;

export const bindMossTextures = (
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer,
  first: GPUTextureView,
  second: GPUTextureView
) =>
  shared.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer: frameBuffer } },
      { binding: 1, resource: first },
      { binding: 2, resource: second },
      { binding: 3, resource: shared.linSampler },
    ],
    layout: shared.twoTexFrameLayout,
  });

export const createSceneTarget = (
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer,
  width: number,
  height: number
) => {
  const sceneTex = shared.device.createTexture({
    format: "rgba8unorm",
    label: "Moss scene",
    size: [width, height],
    usage: MOSS_TARGET_USAGE,
  });
  const sceneView = sceneTex.createView();
  return {
    compositeBindGroup: bindMossTextures(
      shared,
      frameBuffer,
      sceneView,
      sceneView
    ),
    sceneTex,
    sceneView,
  };
};

interface CloudDimensions {
  cellCols: number;
  cellRows: number;
  cloudHeight: number;
  cloudWidth: number;
}

const createAsciiTargets = (
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer,
  { cellCols, cellRows, cloudHeight, cloudWidth }: CloudDimensions,
  cloudColView: GPUTextureView
) => {
  const { device } = shared;
  const cloudFlowTex = device.createTexture({
    format: "rgba16float",
    label: "Moss ASCII flow",
    size: [cloudWidth, cloudHeight],
    usage: MOSS_TARGET_USAGE,
  });
  const cellTex = device.createTexture({
    format: "rgba16float",
    label: "Moss ASCII cells",
    size: [cellCols, cellRows],
    usage: MOSS_TARGET_USAGE,
  });
  const cloudFlowView = cloudFlowTex.createView();
  const cellView = cellTex.createView();
  return {
    asciiDrawBindGroup: device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: cellView },
        { binding: 2, resource: shared.atlasView },
        { binding: 3, resource: { buffer: shared.coversBuffer } },
        { binding: 4, resource: shared.nearSampler },
      ],
      layout: shared.asciiDrawLayout,
    }),
    asciiReduceBindGroup: bindMossTextures(
      shared,
      frameBuffer,
      cloudColView,
      cloudFlowView
    ),
    cellView,
    cloudFlowView,
    destroy: () => {
      cellTex.destroy();
      cloudFlowTex.destroy();
    },
  };
};

export const createCloudTargets = (
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer,
  dimensions: CloudDimensions
) => {
  const { device } = shared;
  const cloudColTex = device.createTexture({
    format: "rgba16float",
    label: "Moss cloud color",
    size: [dimensions.cloudWidth, dimensions.cloudHeight],
    usage: MOSS_TARGET_USAGE,
  });
  const cloudColView = cloudColTex.createView();
  let ascii: ReturnType<typeof createAsciiTargets> | null = null;
  return {
    ...dimensions,
    ensureAscii() {
      ascii ??= createAsciiTargets(
        shared,
        frameBuffer,
        dimensions,
        cloudColView
      );
      return ascii;
    },
    discardAscii() {
      ascii?.destroy();
      ascii = null;
    },
    cloudColView,
    cloudPresentBindGroup: device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: cloudColView },
        { binding: 2, resource: shared.linSampler },
      ],
      layout: shared.oneTexFrameLayout,
    }),
    destroy: () => {
      ascii?.destroy();
      cloudColTex.destroy();
    },
  };
};
