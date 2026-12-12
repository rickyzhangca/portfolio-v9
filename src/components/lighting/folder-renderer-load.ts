import type { BoardGlow, FolderMaterial } from "@/cards/registry";
import { MAX_LIVE_CARDS } from "./folder-renderer-constants";
import { rasterizeInnerCardLayers } from "./folder-renderer-inner";
import { rasterizeGlows, rasterizeSeam } from "./folder-renderer-raster";
import { getFolderOutline, getSharedResources } from "./folder-renderer-shared";
import {
  createBlankTexture,
  createBlankTextureArray,
  rasterizeLogo,
} from "./folder-renderer-textures";
import type {
  FolderCardPreview,
  FolderLogoInput,
} from "./folder-renderer-types";
import { createMipmappedTexture, createMipmappedTextureArray } from "./gpu";

export const loadFolderTextures = async ({
  cardPreviews,
  glows,
  isTransmissive,
  logo,
  material,
  signal,
  size,
}: {
  cardPreviews: readonly FolderCardPreview[];
  glows: readonly BoardGlow[];
  isTransmissive: boolean;
  logo: FolderLogoInput | null;
  material: FolderMaterial;
  signal: AbortSignal;
  size: { height: number; width: number };
}) => {
  const [shared, outline, logoBitmap, seamBitmap, glowBitmap, cardBitmaps] =
    await Promise.all([
      getSharedResources(),
      getFolderOutline(size),
      logo ? rasterizeLogo(logo) : Promise.resolve(null),
      material === "leather" ? rasterizeSeam(size) : Promise.resolve(null),
      glows.length > 0 ? rasterizeGlows(size, glows) : Promise.resolve(null),
      isTransmissive
        ? rasterizeInnerCardLayers(cardPreviews)
        : Promise.resolve(null),
    ]);

  if (signal.aborted) {
    logoBitmap?.close();
    seamBitmap?.close();
    glowBitmap?.close();
    if (cardBitmaps) {
      for (const bmp of cardBitmaps) {
        bmp.close();
      }
    }
    signal.throwIfAborted();
  }

  const [logoTexture, seam, glowTexture, innerCardsTexture] = await Promise.all(
    [
      logoBitmap
        ? createMipmappedTexture(shared.gpu.device, logoBitmap)
        : Promise.resolve(createBlankTexture(shared.gpu.device)),
      seamBitmap
        ? createMipmappedTexture(shared.gpu.device, seamBitmap)
        : Promise.resolve(createBlankTexture(shared.gpu.device)),
      glowBitmap
        ? createMipmappedTexture(shared.gpu.device, glowBitmap)
        : Promise.resolve(createBlankTexture(shared.gpu.device)),
      cardBitmaps
        ? createMipmappedTextureArray(shared.gpu.device, cardBitmaps)
        : Promise.resolve(
            createBlankTextureArray(shared.gpu.device, MAX_LIVE_CARDS)
          ),
    ]
  );

  if (signal.aborted) {
    logoTexture.destroy();
    seam.destroy();
    glowTexture.destroy();
    innerCardsTexture.destroy();
    signal.throwIfAborted();
  }

  return { glowTexture, innerCardsTexture, logoTexture, outline, seam, shared };
};
