import arrowheadMapsUrl from "@/assets/paper-plane/arrowhead-maps.webp?no-inline";
import arrowheadPrtUrl from "@/assets/paper-plane/arrowhead-prt.webp?no-inline";
import basicDartMapsUrl from "@/assets/paper-plane/basic-dart-maps.webp?no-inline";
import basicDartPrtUrl from "@/assets/paper-plane/basic-dart-prt.webp?no-inline";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import {
  cachePerDevice,
  compileShader,
  createMipmappedTextureArray,
} from "./gpu";
import shaderSource from "./plane-mesh-shader.wgsl?raw";
import {
  loadBakedMapsTexture,
  loadBakedPrtTexture,
} from "./plane-renderer-bakes";
import { createPlanePipelines } from "./plane-renderer-pipelines";
import { rasterizeSharedSheet } from "./plane-renderer-sheet";
import { buildLitShaderCode } from "./receiver-shadows";

const VARIANT_BAKE_URLS: Record<
  PaperPlaneVariant,
  { maps: string; prt: string }
> = {
  arrowhead: { maps: arrowheadMapsUrl, prt: arrowheadPrtUrl },
  "basic-dart": { maps: basicDartMapsUrl, prt: basicDartPrtUrl },
};

export interface VariantBakeTextures {
  mapsTexture: GPUTexture;
  prtTexture: GPUTexture;
}

const cacheVariantBake = (variant: PaperPlaneVariant) =>
  cachePerDevice(async ({ device }): Promise<VariantBakeTextures> => {
    const urls = VARIANT_BAKE_URLS[variant];
    const [mapsTexture, prtTexture] = await Promise.all([
      loadBakedMapsTexture(device, urls.maps),
      loadBakedPrtTexture(device, urls.prt),
    ]);
    return { mapsTexture, prtTexture };
  });

const variantBakes = {
  arrowhead: cacheVariantBake("arrowhead"),
  "basic-dart": cacheVariantBake("basic-dart"),
};

export const loadPlaneBake = (variant: PaperPlaneVariant) =>
  variantBakes[variant]();

export const getSharedResources = cachePerDevice(async (gpu) => {
  const [module, sheetLayers] = await Promise.all([
    compileShader(gpu.device, buildLitShaderCode(shaderSource)),
    rasterizeSharedSheet(),
  ]);

  const sheetTexture = await createMipmappedTextureArray(
    gpu.device,
    sheetLayers
  );

  const sampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
  });

  const pipelines = await createPlanePipelines(gpu, module);

  return {
    ...pipelines,
    sampler,
    sheetTexture,
  };
});
