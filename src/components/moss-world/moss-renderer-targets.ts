import type { RenderTargets, SharedMossGpu } from "./moss-renderer-gpu-types";

const TEX_RENDER_TARGET = 0x14;

interface TargetDimensions {
  cellCols: number;
  cellRows: number;
  cloudHeight: number;
  cloudWidth: number;
  height: number;
  width: number;
}

export const destroyRenderTargets = (targets: RenderTargets) => {
  targets.cloudColTex.destroy();
  targets.cloudFlowTex.destroy();
  targets.cellTex.destroy();
  targets.sceneTex.destroy();
  targets.halfTex.destroy();
  targets.quarterTexA.destroy();
  targets.quarterTexB.destroy();
};

export const createRenderTargets = (
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer,
  dimensions: TargetDimensions
): RenderTargets => {
  const { device } = shared;
  const { cellCols, cellRows, cloudHeight, cloudWidth, height, width } =
    dimensions;
  const texture = (w: number, h: number, format: GPUTextureFormat) =>
    device.createTexture({
      format,
      size: [w, h],
      usage: TEX_RENDER_TARGET,
    });
  const cloudColTex = texture(cloudWidth, cloudHeight, "rgba16float");
  const cloudFlowTex = texture(cloudWidth, cloudHeight, "rgba16float");
  const cellTex = texture(cellCols, cellRows, "rgba16float");
  const sceneTex = texture(width, height, "rgba8unorm");
  const halfTex = texture(
    Math.max(1, Math.ceil(width / 2)),
    Math.max(1, Math.ceil(height / 2)),
    "rgba8unorm"
  );
  const quarterTexA = texture(
    Math.max(1, Math.ceil(width / 4)),
    Math.max(1, Math.ceil(height / 4)),
    "rgba8unorm"
  );
  const quarterTexB = texture(
    Math.max(1, Math.ceil(width / 4)),
    Math.max(1, Math.ceil(height / 4)),
    "rgba8unorm"
  );
  const cloudColView = cloudColTex.createView();
  const cloudFlowView = cloudFlowTex.createView();
  const cellView = cellTex.createView();
  const sceneView = sceneTex.createView();
  const halfView = halfTex.createView();
  const quarterViewA = quarterTexA.createView();
  const quarterViewB = quarterTexB.createView();
  const single = (view: GPUTextureView) =>
    device.createBindGroup({
      entries: [
        { binding: 0, resource: view },
        { binding: 1, resource: shared.linSampler },
      ],
      layout: shared.singleTexLayout,
    });
  const twoFrame = (first: GPUTextureView, second: GPUTextureView) =>
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: first },
        { binding: 2, resource: second },
        { binding: 3, resource: shared.linSampler },
      ],
      layout: shared.twoTexFrameLayout,
    });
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
    asciiReduceBindGroup: twoFrame(cloudColView, cloudFlowView),
    blurHBindGroup: single(quarterViewA),
    blurVBindGroup: single(quarterViewB),
    cellCols,
    cellRows,
    cellTex,
    cellView,
    cloudColTex,
    cloudColView,
    cloudFlowTex,
    cloudFlowView,
    cloudHeight,
    cloudPresentBindGroup: device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: cloudColView },
        { binding: 2, resource: shared.linSampler },
      ],
      layout: shared.oneTexFrameLayout,
    }),
    cloudWidth,
    compositeBindGroup: twoFrame(sceneView, quarterViewA),
    down1BindGroup: single(sceneView),
    down2BindGroup: single(halfView),
    halfTex,
    halfView,
    height,
    quarterTexA,
    quarterTexB,
    quarterViewA,
    quarterViewB,
    sceneTex,
    sceneView,
    width,
  };
};
