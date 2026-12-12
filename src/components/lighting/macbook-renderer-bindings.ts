import { UNIFORM_USAGE } from "./gpu";
import type { LitImage } from "./macbook-renderer-types";
import { QUAD_FLOATS } from "./macbook-renderer-uniforms";

export const createMacbookQuadBinding =
  (
    device: GPUDevice,
    pipeline: GPURenderPipeline,
    logoMaskView: GPUTextureView,
    lidNormalsView: GPUTextureView
  ) =>
  (buffer: GPUBuffer, texture: GPUTexture, bakedView: GPUTextureView) =>
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer } },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: bakedView },
        { binding: 3, resource: logoMaskView },
        { binding: 4, resource: lidNormalsView },
      ],
      layout: pipeline.getBindGroupLayout(1),
    });

export const createMacbookQuads = (
  device: GPUDevice,
  bakePipeline: GPURenderPipeline,
  images: LitImage[],
  textures: { texture: GPUTexture }[],
  blankView: GPUTextureView,
  makeQuadBindGroup: (
    buffer: GPUBuffer,
    texture: GPUTexture,
    bakedView: GPUTextureView
  ) => GPUBindGroup
) =>
  textures.map(({ texture }, index) => {
    const buffer = device.createBuffer({
      size: QUAD_FLOATS * 4,
      usage: UNIFORM_USAGE,
    });
    return {
      bakeBindGroup:
        images[index]?.kind === "lid"
          ? device.createBindGroup({
              entries: [{ binding: 0, resource: { buffer } }],
              layout: bakePipeline.getBindGroupLayout(1),
            })
          : null,
      bindGroup: makeQuadBindGroup(buffer, texture, blankView),
      buffer,
    };
  });
