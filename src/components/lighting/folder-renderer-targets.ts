import {
  BAKE_DENSITY,
  FOLDER_FLOATS,
  RENDER_TARGET_USAGE,
} from "./folder-renderer-constants";
import type { getSharedResources } from "./folder-renderer-shared";
import { createBlankTexture } from "./folder-renderer-textures";
import { UNIFORM_USAGE } from "./gpu";

export const createFolderTargets = ({
  glowTexture,
  innerCardsTexture,
  isTransmissive,
  logoTexture,
  outline,
  seam,
  shared,
  size,
}: {
  glowTexture: GPUTexture;
  innerCardsTexture: GPUTexture;
  isTransmissive: boolean;
  logoTexture: GPUTexture;
  outline: GPUTexture;
  seam: GPUTexture;
  shared: Awaited<ReturnType<typeof getSharedResources>>;
  size: { height: number; width: number };
}) => {
  const {
    gpu,
    value: {
      blurHPipeline,
      blurVPipeline,
      bakePipeline,
      compositeInnerPipeline,
      folioMaps,
      frostLightmap,
      frostMaps,
      frostPrt,
      pipeline,
      sampler,
    },
  } = shared;

  const rawW = Math.max(1, Math.round(size.width * BAKE_DENSITY));
  const rawH = Math.max(1, Math.round(size.height * BAKE_DENSITY));
  const blurW = Math.max(1, Math.round(size.width));
  const blurH = Math.max(1, Math.round(size.height));

  const bakedTexture = gpu.device.createTexture({
    format: "rgba8unorm",
    size: [rawW, rawH],
    usage: RENDER_TARGET_USAGE,
  });
  const innerRawTex = isTransmissive
    ? gpu.device.createTexture({
        format: "rgba8unorm",
        size: [rawW, rawH],
        usage: RENDER_TARGET_USAGE,
      })
    : createBlankTexture(gpu.device);
  const innerTempTex = isTransmissive
    ? gpu.device.createTexture({
        format: "rgba8unorm",
        size: [blurW, blurH],
        usage: RENDER_TARGET_USAGE,
      })
    : null;
  const innerBlurTex = isTransmissive
    ? gpu.device.createTexture({
        format: "rgba8unorm",
        size: [blurW, blurH],
        usage: RENDER_TARGET_USAGE,
      })
    : createBlankTexture(gpu.device);

  const bakedView = bakedTexture.createView();
  const innerRawView = innerRawTex.createView();
  const innerTempView = innerTempTex?.createView() ?? null;
  const innerBlurView = innerBlurTex.createView();

  const buffer = gpu.device.createBuffer({
    size: FOLDER_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });

  const bakeBindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 2, resource: sampler },
      { binding: 3, resource: logoTexture.createView() },
      { binding: 4, resource: seam.createView() },
    ],
    layout: bakePipeline.getBindGroupLayout(0),
  });

  const compositeInnerBindGroup = isTransmissive
    ? gpu.device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer } },
          { binding: 2, resource: sampler },
          {
            binding: 9,
            resource: innerCardsTexture.createView({ dimension: "2d-array" }),
          },
        ],
        layout: compositeInnerPipeline.getBindGroupLayout(0),
      })
    : null;

  // The blur passes read the pocket's air gap to set their radius.
  const frostMapsView = frostMaps.createView();
  const blurHBindGroup = isTransmissive
    ? gpu.device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer } },
          { binding: 2, resource: sampler },
          { binding: 7, resource: frostMapsView },
          { binding: 10, resource: innerRawView },
        ],
        layout: blurHPipeline.getBindGroupLayout(0),
      })
    : null;

  const blurVBindGroup =
    isTransmissive && innerTempView
      ? gpu.device.createBindGroup({
          entries: [
            { binding: 0, resource: { buffer } },
            { binding: 2, resource: sampler },
            { binding: 7, resource: frostMapsView },
            { binding: 10, resource: innerTempView },
          ],
          layout: blurVPipeline.getBindGroupLayout(0),
        })
      : null;

  const bindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 1, resource: outline.createView() },
      { binding: 2, resource: sampler },
      { binding: 3, resource: logoTexture.createView() },
      { binding: 5, resource: glowTexture.createView() },
      { binding: 6, resource: bakedView },
      {
        binding: 7,
        resource: (isTransmissive ? frostMaps : folioMaps).createView(),
      },
      {
        binding: 8,
        resource: frostPrt.createView({ dimension: "2d-array" }),
      },
      { binding: 11, resource: frostLightmap.createView() },
      { binding: 13, resource: innerBlurView },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });

  return {
    bakeBindGroup,
    bakedTexture,
    bakedView,
    bindGroup,
    blurHBindGroup,
    blurVBindGroup,
    buffer,
    compositeInnerBindGroup,
    innerBlurTex,
    innerBlurView,
    innerRawTex,
    innerRawView,
    innerTempTex,
    innerTempView,
  };
};
