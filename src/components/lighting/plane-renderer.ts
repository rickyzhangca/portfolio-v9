import type { PaperPlaneVariant } from "@/lib/origami-plane";
import { configureCanvas, UNIFORM_USAGE } from "./gpu";
import { getFrameEncoder } from "./gpu-frame";
import {
  createPlaneBindGroupFactory,
  createShadowAtlas,
  RENDER_ATTACHMENT_USAGE,
} from "./plane-renderer-bindings";
import { drawPlanePasses } from "./plane-renderer-passes";
import { MSAA_SAMPLES } from "./plane-renderer-pipelines";
import { getSharedResources, loadPlaneBake } from "./plane-renderer-resources";
import type { PaperPlaneSurface } from "./plane-renderer-types";
import {
  createMeshUpdater,
  MAX_VERTICES,
  PLANE_FLOATS,
  packPlaneFrame,
  VERTEX_FLOATS,
} from "./plane-renderer-uniforms";

export { ARROWHEAD_INK_ANCHOR } from "./plane-renderer-sheet";
export type {
  PaperPlaneSurface,
  PlaneRenderFrame,
} from "./plane-renderer-types";

/** GPUBufferUsage.VERTEX (0x20) + COPY_DST (0x08). */
const VERTEX_BUFFER_USAGE = 0x28;

/**
 * Attaches a 4x MSAA depth-tested 3D WebGPU paper airplane renderer with an
 * exact 16-sample area-light 3D mesh shadow atlas to any canvas.
 */
export const attachPaperPlane = async (
  canvas: HTMLCanvasElement,
  initialVariant: PaperPlaneVariant,
  signal: AbortSignal
): Promise<PaperPlaneSurface> => {
  const [shared, initialBake] = await Promise.all([
    getSharedResources(),
    loadPlaneBake(initialVariant),
  ]);
  const {
    gpu,
    value: {
      group0Layout,
      group1Layout,
      meshPipeline,
      sampler,
      shadowAtlasPipeline,
      shadowFilterPipelines,
      shadowPipeline,
      sheetTexture,
    },
  } = shared;
  signal.throwIfAborted();

  const vertexScratch = new Float32Array(MAX_VERTICES * VERTEX_FLOATS);
  const vertexBuffer = gpu.device.createBuffer({
    size: vertexScratch.byteLength,
    usage: VERTEX_BUFFER_USAGE,
  });

  const uniformBuffer = gpu.device.createBuffer({
    size: PLANE_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });

  const {
    filteredShadowTextures,
    filteredShadowViews,
    shadowAtlasTexture,
    shadowAtlasView,
    shadowDepthTexture,
    shadowDepthView,
    shadowReadBindGroups,
  } = createShadowAtlas(gpu.device, group1Layout, shadowFilterPipelines);
  const [, , shadowReadBindGroup] = shadowReadBindGroups;
  const passOptions = {
    filteredShadowViews,
    meshPipeline,
    shadowAtlasPipeline,
    shadowAtlasView,
    shadowDepthView,
    shadowFilterPipelines,
    shadowPipeline,
    shadowReadBindGroup,
    shadowReadBindGroups,
    vertexBuffer,
  };

  const makeBindGroup = createPlaneBindGroupFactory(
    gpu.device,
    group0Layout,
    uniformBuffer,
    sheetTexture,
    sampler
  );
  const bindGroups = new Map([
    [initialVariant, makeBindGroup(initialBake.value)],
  ]);

  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(PLANE_FLOATS);

  const updateMesh = createMeshUpdater(gpu.device, vertexBuffer, vertexScratch);

  let msaaTexture: GPUTexture | null = null;
  let depthTexture: GPUTexture | null = null;
  let attachW = 0;
  let attachH = 0;

  const ensureAttachments = (width: number, height: number) => {
    if (
      msaaTexture &&
      depthTexture &&
      attachW === width &&
      attachH === height
    ) {
      return;
    }
    msaaTexture?.destroy();
    depthTexture?.destroy();
    msaaTexture = gpu.device.createTexture({
      format: gpu.format,
      sampleCount: MSAA_SAMPLES,
      size: [width, height],
      usage: RENDER_ATTACHMENT_USAGE,
    });
    depthTexture = gpu.device.createTexture({
      format: "depth24plus",
      sampleCount: MSAA_SAMPLES,
      size: [width, height],
      usage: RENDER_ATTACHMENT_USAGE,
    });
    attachW = width;
    attachH = height;
  };

  return {
    destroy: () => {
      context.unconfigure();
      msaaTexture?.destroy();
      depthTexture?.destroy();
      shadowAtlasTexture.destroy();
      for (const texture of filteredShadowTextures) {
        texture.destroy();
      }
      shadowDepthTexture.destroy();
      vertexBuffer.destroy();
      uniformBuffer.destroy();
    },
    prepareVariant: async (variant) => {
      if (!bindGroups.has(variant)) {
        const { value } = await loadPlaneBake(variant);
        signal.throwIfAborted();
        if (!bindGroups.has(variant)) {
          bindGroups.set(variant, makeBindGroup(value));
        }
      }
    },
    render: (frame) => {
      const activeBindGroup = bindGroups.get(frame.variant);
      if (!activeBindGroup) {
        return;
      }
      const pw = Math.max(1, Math.round(frame.pixelWidth));
      const ph = Math.max(1, Math.round(frame.pixelHeight));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ensureAttachments(pw, ph);
      if (!(msaaTexture && depthTexture)) {
        return;
      }

      const foldProgress = Math.min(1, Math.max(0, frame.foldProgress));
      const vertexCount = updateMesh(frame.variant, foldProgress);

      packPlaneFrame(frame, foldProgress, vertexCount, vertexScratch, data);
      gpu.device.queue.writeBuffer(uniformBuffer, 0, data);

      const sharedEncoder = getFrameEncoder(gpu.device);
      const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();

      drawPlanePasses(
        passOptions,
        encoder,
        activeBindGroup,
        frame,
        vertexCount,
        context,
        msaaTexture,
        depthTexture
      );
      if (!sharedEncoder) {
        gpu.device.queue.submit([encoder.finish()]);
      }
    },
  };
};
