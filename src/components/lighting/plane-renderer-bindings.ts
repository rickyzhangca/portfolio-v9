import type { PaperPlaneVariant } from "@/lib/origami-plane";
import { SHADOW_ATLAS_H, SHADOW_ATLAS_W } from "./plane-renderer-passes";
import type { VariantBakeTextures } from "./plane-renderer-resources";

/** GPUTextureUsage.RENDER_ATTACHMENT (0x10). */
export const RENDER_ATTACHMENT_USAGE = 0x10;
/** GPUTextureUsage.RENDER_ATTACHMENT (0x10) + TEXTURE_BINDING (0x04). */
const SHADOW_ATLAS_USAGE = 0x14;

export const createShadowAtlas = (
  device: GPUDevice,
  group1Layout: GPUBindGroupLayout,
  shadowFilterPipelines: GPURenderPipeline[]
) => {
  // Dedicated per-surface shadow atlas so two active canvases in one batched
  // frame encoder never overwrite each other's shadow map.
  const shadowAtlasTexture = device.createTexture({
    format: "r8unorm",
    size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
    usage: SHADOW_ATLAS_USAGE,
  });
  const shadowDepthTexture = device.createTexture({
    format: "depth24plus",
    size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
    usage: RENDER_ATTACHMENT_USAGE,
  });
  const shadowAtlasView = shadowAtlasTexture.createView();
  const shadowDepthView = shadowDepthTexture.createView();

  const filteredShadowTextures = shadowFilterPipelines.map(() =>
    device.createTexture({
      format: "r16float",
      size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
      usage: SHADOW_ATLAS_USAGE,
    })
  );
  const filteredShadowViews = filteredShadowTextures.map((texture) =>
    texture.createView()
  );
  const shadowReadBindGroups = [shadowAtlasView, ...filteredShadowViews].map(
    (view) =>
      device.createBindGroup({
        entries: [{ binding: 0, resource: view }],
        layout: group1Layout,
      })
  );
  return {
    filteredShadowTextures,
    filteredShadowViews,
    shadowAtlasTexture,
    shadowAtlasView,
    shadowDepthTexture,
    shadowDepthView,
    shadowReadBindGroups,
  };
};

export const createPlaneBindGroups = (
  device: GPUDevice,
  group0Layout: GPUBindGroupLayout,
  uniformBuffer: GPUBuffer,
  sheetTexture: GPUTexture,
  sampler: GPUSampler,
  bakes: Record<PaperPlaneVariant, VariantBakeTextures>
) => {
  const sheetArrayView = sheetTexture.createView({ dimension: "2d-array" });
  const makeGroup0 = (bake: VariantBakeTextures) =>
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: sheetArrayView },
        { binding: 2, resource: sampler },
        {
          binding: 3,
          resource: bake.mapsTexture.createView({ dimension: "2d-array" }),
        },
        {
          binding: 4,
          resource: bake.prtTexture.createView({ dimension: "2d-array" }),
        },
      ],
      layout: group0Layout,
    });

  const bindGroups: Record<PaperPlaneVariant, GPUBindGroup> = {
    arrowhead: makeGroup0(bakes.arrowhead),
    "basic-dart": makeGroup0(bakes["basic-dart"]),
  };
  return bindGroups;
};
