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

export const getSharedResources = cachePerDevice(async (gpu) => {
  const loadBake = async (
    variant: PaperPlaneVariant
  ): Promise<VariantBakeTextures> => {
    const urls = VARIANT_BAKE_URLS[variant];
    const [mapsTexture, prtTexture] = await Promise.all([
      loadBakedMapsTexture(gpu.device, urls.maps),
      loadBakedPrtTexture(gpu.device, urls.prt),
    ]);
    return { mapsTexture, prtTexture };
  };

  const [module, sheetLayers, arrowheadBake, basicDartBake] = await Promise.all(
    [
      compileShader(gpu.device, buildLitShaderCode(shaderSource)),
      rasterizeSharedSheet(),
      loadBake("arrowhead"),
      loadBake("basic-dart"),
    ]
  );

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
    bakes: {
      arrowhead: arrowheadBake,
      "basic-dart": basicDartBake,
    } satisfies Record<PaperPlaneVariant, VariantBakeTextures>,
    ...pipelines,
    sampler,
    sheetTexture,
  };
});
