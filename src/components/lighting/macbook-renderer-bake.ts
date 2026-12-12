import type { LitQuad } from "./macbook-renderer-types";

/** GPUTextureUsage.TEXTURE_BINDING | RENDER_ATTACHMENT */
const BAKE_TEXTURE_USAGE = 0x14;
const MAX_LID_BAKE_SIZE = 1536;

interface LidTarget {
  bakeBindGroup: GPUBindGroup | null;
  bindGroup: GPUBindGroup;
  buffer: GPUBuffer;
}

interface BakedLid {
  height: number;
  quadHeight: number;
  quadWidth: number;
  quadX: number;
  quadY: number;
  texture: GPUTexture;
  width: number;
}

export const createLidBaker = (
  device: GPUDevice,
  bakePipeline: GPURenderPipeline,
  bakeGlobalsBindGroup: GPUBindGroup,
  makeQuadBindGroup: (
    buffer: GPUBuffer,
    texture: GPUTexture,
    bakedView: GPUTextureView
  ) => GPUBindGroup
) => {
  let bakedLid: BakedLid | null = null;
  return {
    destroy: () => bakedLid?.texture.destroy(),
    bake: (
      encoder: GPUCommandEncoder,
      lidQuad: LitQuad,
      lidTexture: GPUTexture,
      lidTarget: LidTarget
    ) => {
      if (!lidTarget.bakeBindGroup) {
        return;
      }
      const bakeWidth = Math.max(
        1,
        Math.min(MAX_LID_BAKE_SIZE, Math.round(lidQuad.width * 2))
      );
      const bakeHeight = Math.max(
        1,
        Math.min(MAX_LID_BAKE_SIZE, Math.round(lidQuad.height * 2))
      );
      const needsBake =
        !bakedLid ||
        bakedLid.width !== bakeWidth ||
        bakedLid.height !== bakeHeight ||
        Math.abs(bakedLid.quadWidth - lidQuad.width) > 0.5 ||
        Math.abs(bakedLid.quadHeight - lidQuad.height) > 0.5 ||
        Math.abs(bakedLid.quadX - lidQuad.x) > 0.5 ||
        Math.abs(bakedLid.quadY - lidQuad.y) > 0.5;
      if (needsBake) {
        bakedLid?.texture.destroy();
        const bakedTexture = device.createTexture({
          format: "rgba8unorm",
          size: [bakeWidth, bakeHeight],
          usage: BAKE_TEXTURE_USAGE,
        });
        const bakedView = bakedTexture.createView();
        lidTarget.bindGroup = makeQuadBindGroup(
          lidTarget.buffer,
          lidTexture,
          bakedView
        );
        const bakePass = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 0.5, b: 0, g: 127 / 255, r: 127 / 255 },
              loadOp: "clear",
              storeOp: "store",
              view: bakedView,
            },
          ],
        });
        bakePass.setPipeline(bakePipeline);
        bakePass.setBindGroup(0, bakeGlobalsBindGroup);
        bakePass.setBindGroup(1, lidTarget.bakeBindGroup);
        bakePass.draw(4);
        bakePass.end();
        bakedLid = {
          height: bakeHeight,
          quadHeight: lidQuad.height,
          quadWidth: lidQuad.width,
          quadX: lidQuad.x,
          quadY: lidQuad.y,
          texture: bakedTexture,
          width: bakeWidth,
        };
      }
    },
  };
};
