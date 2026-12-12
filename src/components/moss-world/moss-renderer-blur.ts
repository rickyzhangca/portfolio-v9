import type { SharedMossGpu } from "./moss-renderer-gpu-types";
import { bindMossTextures, MOSS_TARGET_USAGE } from "./moss-renderer-targets";

export const createMossBlurTargets = (
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer,
  scene: GPUTexture,
  sceneView: GPUTextureView
) => {
  const { device, linSampler, singleTexLayout } = shared;
  const texture = (divisor: number, label: string) =>
    device.createTexture({
      format: "rgba8unorm",
      label,
      size: [
        Math.ceil(scene.width / divisor),
        Math.ceil(scene.height / divisor),
      ],
      usage: MOSS_TARGET_USAGE,
    });
  const half = texture(2, "Moss frost half");
  const quarterA = texture(4, "Moss frost quarter A");
  const quarterB = texture(4, "Moss frost quarter B");
  const halfView = half.createView();
  const quarterViewA = quarterA.createView();
  const quarterViewB = quarterB.createView();
  const single = (view: GPUTextureView) =>
    device.createBindGroup({
      entries: [
        { binding: 0, resource: view },
        { binding: 1, resource: linSampler },
      ],
      layout: singleTexLayout,
    });
  return {
    blurHBindGroup: single(quarterViewA),
    blurVBindGroup: single(quarterViewB),
    compositeBindGroup: bindMossTextures(
      shared,
      frameBuffer,
      sceneView,
      quarterViewA
    ),
    destroy: () => {
      half.destroy();
      quarterA.destroy();
      quarterB.destroy();
    },
    down1BindGroup: single(sceneView),
    down2BindGroup: single(halfView),
    halfView,
    quarterViewA,
    quarterViewB,
  };
};
