import folioMapsUrl from "@/assets/folders/folder-folio-maps.webp?no-inline";
import frostLightmapUrl from "@/assets/folders/folder-frost-lightmap.webp?no-inline";
import frostMapsUrl from "@/assets/folders/folder-frost-maps.webp?no-inline";
import frostPrtUrl from "@/assets/folders/folder-frost-prt.webp?no-inline";
import {
  loadPrtTexture,
  loadStraightRgbaTexture,
} from "./folder-renderer-textures";
import shaderSource from "./folder-shader.wgsl?raw";
import { cachePerDevice, compileShader, createQuadPipeline } from "./gpu";
import { buildLitShaderCode } from "./receiver-shadows";

// ---------------------------------------------------------------------------
// Shared GPUDevice resources (compiled pipelines + Cycles maps)
// ---------------------------------------------------------------------------

export const createPassPipeline = (
  device: GPUDevice,
  module: GPUShaderModule,
  entryPoint: string
) =>
  device.createRenderPipelineAsync({
    fragment: {
      entryPoint,
      module,
      targets: [{ format: "rgba8unorm" }],
    },
    layout: "auto",
    primitive: { topology: "triangle-strip" },
    vertex: { entryPoint: "vsPass", module },
  });

export const getSharedResources = cachePerDevice(async (gpu) => {
  const [module, frostMaps, frostPrt, frostLightmap, folioMaps] =
    await Promise.all([
      compileShader(gpu.device, buildLitShaderCode(shaderSource)),
      loadStraightRgbaTexture(gpu.device, frostMapsUrl),
      loadPrtTexture(gpu.device, frostPrtUrl),
      loadStraightRgbaTexture(gpu.device, frostLightmapUrl),
      loadStraightRgbaTexture(gpu.device, folioMapsUrl),
    ]);
  const [
    pipeline,
    bakePipeline,
    compositeInnerPipeline,
    blurHPipeline,
    blurVPipeline,
  ] = await Promise.all([
    createQuadPipeline(gpu, module),
    createPassPipeline(gpu.device, module, "fsBake"),
    createPassPipeline(gpu.device, module, "fsCompositeInner"),
    createPassPipeline(gpu.device, module, "fsBlurH"),
    createPassPipeline(gpu.device, module, "fsBlurV"),
  ]);
  return {
    bakePipeline,
    blurHPipeline,
    blurVPipeline,
    compositeInnerPipeline,
    folioMaps,
    frostLightmap,
    frostMaps,
    frostPrt,
    pipeline,
    sampler: gpu.device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
    }),
  };
});
