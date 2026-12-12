import type { FolderFrame } from "./folder-renderer-types";

export const encodeBakePass = (
  encoder: GPUCommandEncoder,
  bakePipeline: GPURenderPipeline,
  bakeBindGroup: GPUBindGroup,
  bakedView: GPUTextureView
) => {
  const bakePass = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 0, b: 0, g: 127 / 255, r: 127 / 255 },
        loadOp: "clear",
        storeOp: "store",
        view: bakedView,
      },
    ],
  });
  bakePass.setPipeline(bakePipeline);
  bakePass.setBindGroup(0, bakeBindGroup);
  bakePass.draw(4);
  bakePass.end();
};

export const encodeInnerPasses = (
  encoder: GPUCommandEncoder,
  {
    blurHBindGroup,
    blurHPipeline,
    blurVBindGroup,
    blurVPipeline,
    compositeInnerBindGroup,
    compositeInnerPipeline,
    innerBlurView,
    innerRawView,
    innerTempView,
  }: {
    blurHBindGroup: GPUBindGroup;
    blurHPipeline: GPURenderPipeline;
    blurVBindGroup: GPUBindGroup;
    blurVPipeline: GPURenderPipeline;
    compositeInnerBindGroup: GPUBindGroup;
    compositeInnerPipeline: GPURenderPipeline;
    innerBlurView: GPUTextureView;
    innerRawView: GPUTextureView;
    innerTempView: GPUTextureView;
  }
) => {
  const pass1 = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 1, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        storeOp: "store",
        view: innerRawView,
      },
    ],
  });
  pass1.setPipeline(compositeInnerPipeline);
  pass1.setBindGroup(0, compositeInnerBindGroup);
  pass1.draw(4);
  pass1.end();

  const pass2 = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 1, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        storeOp: "store",
        view: innerTempView,
      },
    ],
  });
  pass2.setPipeline(blurHPipeline);
  pass2.setBindGroup(0, blurHBindGroup);
  pass2.draw(4);
  pass2.end();

  const pass3 = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 1, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        storeOp: "store",
        view: innerBlurView,
      },
    ],
  });
  pass3.setPipeline(blurVPipeline);
  pass3.setBindGroup(0, blurVBindGroup);
  pass3.draw(4);
  pass3.end();
};

export const encodeMainPass = (
  encoder: GPUCommandEncoder,
  context: GPUCanvasContext,
  pipeline: GPURenderPipeline,
  bindGroup: GPUBindGroup
) => {
  const mainPass = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 0, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        storeOp: "store",
        view: context.getCurrentTexture().createView(),
      },
    ],
  });
  mainPass.setPipeline(pipeline);
  mainPass.setBindGroup(0, bindGroup);
  mainPass.draw(4);
  mainPass.end();
};

export const createBakeTracker = () => {
  let baked = false;
  let bakedHeight = Number.NaN;
  let bakedSeedX = Number.NaN;
  let bakedSeedY = Number.NaN;
  let bakedWidth = Number.NaN;

  return {
    isStale: (frame: FolderFrame) =>
      !baked ||
      bakedSeedX !== frame.seed.x ||
      bakedSeedY !== frame.seed.y ||
      bakedWidth !== frame.width ||
      bakedHeight !== frame.height,
    record: (frame: FolderFrame) => {
      baked = true;
      bakedSeedX = frame.seed.x;
      bakedSeedY = frame.seed.y;
      bakedWidth = frame.width;
      bakedHeight = frame.height;
    },
  };
};
