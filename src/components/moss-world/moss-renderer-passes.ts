import type { RenderTargets, SharedMossGpu } from "./moss-renderer-gpu-types";
import { WAKE_GRID_H, WAKE_GRID_W } from "./moss-shaders";

interface CloudPassOptions {
  cloudBindGroup: GPUBindGroup;
  shared: SharedMossGpu;
  targets: RenderTargets;
  wakeBindGroup: GPUBindGroup;
}

export const renderCloudPass = ({
  cloudBindGroup,
  shared,
  targets,
  wakeBindGroup,
}: CloudPassOptions) => {
  const { device } = shared;
  const encoder = device.createCommandEncoder();
  const computePass = encoder.beginComputePass();
  computePass.setPipeline(shared.wakePipeline);
  computePass.setBindGroup(0, wakeBindGroup);
  computePass.dispatchWorkgroups(
    Math.ceil(WAKE_GRID_W / 8),
    Math.ceil(WAKE_GRID_H / 8)
  );
  computePass.end();
  const cloudPass = encoder.beginRenderPass({
    colorAttachments: [
      { loadOp: "clear", storeOp: "store", view: targets.cloudColView },
      { loadOp: "clear", storeOp: "store", view: targets.cloudFlowView },
    ],
  });
  cloudPass.setPipeline(shared.cloudRaymarchPipeline);
  cloudPass.setBindGroup(0, cloudBindGroup);
  cloudPass.draw(3);
  cloudPass.end();
  device.queue.submit([encoder.finish()]);
};

interface ScenePassOptions {
  context: GPUCanvasContext;
  ipadBindGroup: GPUBindGroup;
  ipadOpacity: number;
  isVolumetricMode: boolean;
  lens0Active: boolean;
  shared: SharedMossGpu;
  skyProgress: number;
  targets: RenderTargets;
  tiltX: number;
  tiltY: number;
}

const IPAD_3D_SLICES = 18;

export const renderScenePasses = ({
  context,
  ipadBindGroup,
  ipadOpacity,
  isVolumetricMode,
  lens0Active,
  shared,
  skyProgress,
  targets,
  tiltX,
  tiltY,
}: ScenePassOptions) => {
  const { device } = shared;
  const encoder = device.createCommandEncoder();
  const drawPass = (
    view: GPUTextureView,
    pipeline: GPURenderPipeline,
    bindGroup: GPUBindGroup
  ) => {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ loadOp: "clear", storeOp: "store", view }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
  };
  if (!isVolumetricMode) {
    drawPass(
      targets.cellView,
      shared.asciiReducePipeline,
      targets.asciiReduceBindGroup
    );
  }
  const scenePass = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 0, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        storeOp: "store",
        view: targets.sceneView,
      },
    ],
  });
  if (isVolumetricMode) {
    scenePass.setPipeline(shared.cloudPresentPipeline);
    scenePass.setBindGroup(0, targets.cloudPresentBindGroup);
  } else {
    scenePass.setPipeline(shared.asciiDrawPipeline);
    scenePass.setBindGroup(0, targets.asciiDrawBindGroup);
  }
  scenePass.draw(3);
  if (ipadOpacity > 0.002) {
    scenePass.setPipeline(shared.ipadProPipeline);
    scenePass.setBindGroup(0, ipadBindGroup);
    if (Math.abs(tiltX) > 0.002 || Math.abs(tiltY) > 0.002) {
      scenePass.draw(6, IPAD_3D_SLICES);
    } else {
      scenePass.draw(6, 1, 0, IPAD_3D_SLICES - 1);
    }
  }
  scenePass.end();
  if (lens0Active && skyProgress > 0.96) {
    drawPass(
      targets.halfView,
      shared.downsamplePipeline,
      targets.down1BindGroup
    );
    drawPass(
      targets.quarterViewA,
      shared.downsamplePipeline,
      targets.down2BindGroup
    );
    drawPass(
      targets.quarterViewB,
      shared.blurHPipeline,
      targets.blurHBindGroup
    );
    drawPass(
      targets.quarterViewA,
      shared.blurVPipeline,
      targets.blurVBindGroup
    );
  }
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 0, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        storeOp: "store",
        view: context.getCurrentTexture().createView(),
      },
    ],
  });
  pass.setPipeline(shared.compositePipeline);
  pass.setBindGroup(0, targets.compositeBindGroup);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
};
