import type { MossCloudSample } from "./moss-cloud-timer";
import type {
  AsciiTargets,
  BlurPipelines,
  BlurTargets,
  CloudTargets,
  SceneTarget,
  SharedMossGpu,
  VolumePipelines,
} from "./moss-renderer-gpu-types";
import { WAKE_GRID_H, WAKE_GRID_W } from "./moss-shaders";

type CloudPresentation =
  | { ascii: AsciiTargets; volume?: never }
  | { ascii?: never; volume: VolumePipelines };

interface CloudPassOptions {
  cloudBindGroup: GPUBindGroup;
  presentation: CloudPresentation;
  sample: MossCloudSample;
  shared: SharedMossGpu;
  targets: CloudTargets;
  wakeBindGroup: GPUBindGroup;
}

export const renderCloudPass = ({
  cloudBindGroup,
  presentation,
  sample,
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
  const colorAttachments: GPURenderPassColorAttachment[] = [
    { loadOp: "clear", storeOp: "store", view: targets.cloudColView },
  ];
  if (presentation.ascii) {
    colorAttachments.push({
      loadOp: "clear",
      storeOp: "store",
      view: presentation.ascii.cloudFlowView,
    });
  }
  const cloudPass = encoder.beginRenderPass({
    colorAttachments,
    timestampWrites: sample?.writes,
  });
  cloudPass.setPipeline(
    presentation.volume?.raymarch ?? shared.cloudRaymarchPipeline
  );
  cloudPass.setBindGroup(0, cloudBindGroup);
  cloudPass.draw(3);
  cloudPass.end();
  sample?.resolve(encoder);
  device.queue.submit([encoder.finish()]);
  sample?.read();
};

interface ScenePassOptions {
  context: GPUCanvasContext;
  frost: { pipelines: BlurPipelines; targets: BlurTargets } | null;
  ipadBindGroup: GPUBindGroup;
  ipadOpacity: number;
  presentation: CloudPresentation;
  scene: SceneTarget;
  shared: SharedMossGpu;
  targets: CloudTargets;
  tiltX: number;
  tiltY: number;
}

const IPAD_3D_SLICES = 18;

export const renderScenePasses = ({
  context,
  frost,
  ipadBindGroup,
  ipadOpacity,
  presentation,
  scene,
  shared,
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
  if (presentation.ascii) {
    drawPass(
      presentation.ascii.cellView,
      shared.asciiReducePipeline,
      presentation.ascii.asciiReduceBindGroup
    );
  }
  const scenePass = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 0, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        storeOp: "store",
        view: scene.sceneView,
      },
    ],
  });
  if (presentation.volume) {
    scenePass.setPipeline(presentation.volume.present);
    scenePass.setBindGroup(0, targets.cloudPresentBindGroup);
  } else {
    scenePass.setPipeline(shared.asciiDrawPipeline);
    scenePass.setBindGroup(0, presentation.ascii.asciiDrawBindGroup);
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
  if (frost) {
    const { pipelines, targets: blur } = frost;
    drawPass(blur.halfView, pipelines.downsample, blur.down1BindGroup);
    drawPass(blur.quarterViewA, pipelines.downsample, blur.down2BindGroup);
    drawPass(blur.quarterViewB, pipelines.horizontal, blur.blurHBindGroup);
    drawPass(blur.quarterViewA, pipelines.vertical, blur.blurVBindGroup);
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
  pass.setBindGroup(
    0,
    frost?.targets.compositeBindGroup ?? scene.compositeBindGroup
  );
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
};
