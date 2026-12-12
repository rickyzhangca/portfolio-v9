import type { LitImage, MacbookFrame } from "./macbook-renderer-types";

export const drawMacbookQuads = (
  encoder: GPUCommandEncoder,
  view: GPUTextureView,
  pipeline: GPURenderPipeline,
  globalsBindGroup: GPUBindGroup,
  frame: MacbookFrame,
  images: LitImage[],
  textures: { texture: GPUTexture }[],
  quads: { bindGroup: GPUBindGroup }[]
) => {
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 0, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        storeOp: "store",
        view,
      },
    ],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, globalsBindGroup);
  for (const [index, quad] of frame.quads.entries()) {
    const image = images[index];
    const texture = textures[index];
    const target = quads[index];
    if (!(quad && image && texture && target)) {
      continue;
    }
    pass.setBindGroup(1, target.bindGroup);
    pass.draw(4);
  }
  pass.end();
};
