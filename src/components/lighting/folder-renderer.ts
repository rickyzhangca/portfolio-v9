import { packReceiverProxies } from "./desk-proxies";
import { readCoverOpen, readCoverOpenAngle } from "./folder-renderer-cards";
import { hexToSrgb, hexToTintRgb } from "./folder-renderer-color";
import {
  FOLDER_CARD_INV_OFFSET,
  FOLDER_CASTERS_OFFSET,
  FOLDER_FLOATS,
  FOLDER_HINGE_OFFSET,
  FOLDER_RIG_OFFSET,
} from "./folder-renderer-constants";
import { createLiveCardTracker } from "./folder-renderer-live";
import { loadFolderTextures } from "./folder-renderer-load";
import {
  createBakeTracker,
  encodeBakePass,
  encodeInnerPasses,
  encodeMainPass,
} from "./folder-renderer-passes";
import { createFolderTargets } from "./folder-renderer-targets";
import type {
  AttachFolderOptions,
  FolderSurface,
} from "./folder-renderer-types";
import {
  createFolderUniformContext,
  packFolderUniforms,
} from "./folder-renderer-uniforms";
import { configureCanvas, getFrameEncoder } from "./gpu";
import { packStudioRig } from "./lighting-rig";

/**
 * Prepares the 4-pass separable-Gaussian optical pocket compositor over one
 * folder cover (strictly `240 × 340`; only the final pass overhangs it by
 * `FOLDER_CANVAS_MARGIN`).
 */
export const attachFolder = async ({
  canvas,
  cardPreviews,
  coverRepulsionEl,
  glows,
  logo,
  material,
  optics,
  pattern,
  signal,
  size,
  stackRootEl,
}: AttachFolderOptions): Promise<FolderSurface> => {
  const isTransmissive = optics !== null;

  const { glowTexture, innerCardsTexture, logoTexture, outline, seam, shared } =
    await loadFolderTextures({
      cardPreviews,
      glows,
      isTransmissive,
      logo,
      material,
      signal,
      size,
    });

  const {
    gpu,
    value: {
      bakePipeline,
      blurHPipeline,
      blurVPipeline,
      compositeInnerPipeline,
      pipeline,
    },
  } = shared;

  const {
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
  } = createFolderTargets({
    glowTexture,
    innerCardsTexture,
    isTransmissive,
    logoTexture,
    outline,
    seam,
    shared,
    size,
  });

  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(FOLDER_FLOATS);
  const { getLiveCount, liveMatrices, syncLiveCards } = createLiveCardTracker({
    coverRepulsionEl,
    isTransmissive,
    size,
    stackRootEl,
  });

  const uniformContext = createFolderUniformContext({
    cardPreviews,
    glows,
    logo,
    material,
    optics,
    pattern,
  });

  const bake = createBakeTracker();

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
      bakedTexture.destroy();
      outline.destroy();
      logoTexture.destroy();
      seam.destroy();
      glowTexture.destroy();
      innerCardsTexture.destroy();
      innerRawTex.destroy();
      innerTempTex?.destroy();
      innerBlurTex.destroy();
    },
    render: (frame) => {
      // Ensure live card matrices reflect any DOM update right before GPU upload.
      syncLiveCards();
      const tint = hexToTintRgb(frame.tint);
      const boardBaseRgb = hexToSrgb(frame.boardBase);
      packFolderUniforms(
        data,
        frame,
        uniformContext,
        tint,
        boardBaseRgb,
        getLiveCount()
      );
      data.set(liveMatrices, FOLDER_CARD_INV_OFFSET);
      data.set(
        [readCoverOpenAngle(readCoverOpen(stackRootEl)), 0, 0, 0],
        FOLDER_HINGE_OFFSET
      );
      packStudioRig(frame.rig, data, FOLDER_RIG_OFFSET);
      packReceiverProxies(frame.shadows, data, FOLDER_CASTERS_OFFSET);
      gpu.device.queue.writeBuffer(buffer, 0, data);

      if (
        canvas.width !== frame.pixelWidth ||
        canvas.height !== frame.pixelHeight
      ) {
        canvas.width = frame.pixelWidth;
        canvas.height = frame.pixelHeight;
      }

      const sharedEncoder = getFrameEncoder(gpu.device);
      const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();

      if (bake.isStale(frame)) {
        encodeBakePass(encoder, bakePipeline, bakeBindGroup, bakedView);
        bake.record(frame);
      }

      if (
        isTransmissive &&
        compositeInnerBindGroup &&
        blurHBindGroup &&
        blurVBindGroup &&
        innerTempView
      ) {
        encodeInnerPasses(encoder, {
          blurHBindGroup,
          blurHPipeline,
          blurVBindGroup,
          blurVPipeline,
          compositeInnerBindGroup,
          compositeInnerPipeline,
          innerBlurView,
          innerRawView,
          innerTempView,
        });
      }

      encodeMainPass(encoder, context, pipeline, bindGroup);

      if (!sharedEncoder) {
        gpu.device.queue.submit([encoder.finish()]);
      }
    },
    syncLiveCards,
  };
};
export * from "./folder-renderer-exports";
