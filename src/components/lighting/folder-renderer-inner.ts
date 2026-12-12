import {
  drawArticleCardLayer,
  drawProjectCardLayer,
} from "./folder-renderer-card-layers";
import {
  ARTICLE_CARD_LAYER_H,
  ARTICLE_CARD_LAYER_W,
  MAX_LIVE_CARDS,
  PROJECT_CARD_LAYER_PX,
} from "./folder-renderer-constants";
import { loadOptionalBitmap } from "./folder-renderer-textures";
import type { FolderCardPreview } from "./folder-renderer-types";

/**
 * Rasterizes up to 3 cards into a 3-layer canonical `innerCards` bitmap array
 * (`420 × 420` per layer for projects, `360 × 540` per layer for articles).
 */
export const rasterizeInnerCardLayers = async (
  previews: readonly FolderCardPreview[]
): Promise<ImageBitmap[] | null> => {
  const sliced = previews.slice(0, MAX_LIVE_CARDS);
  if (sliced.length === 0) {
    return null;
  }
  const isArticle = sliced[0]?.kind === "article";
  const layerW = isArticle ? ARTICLE_CARD_LAYER_W : PROJECT_CARD_LAYER_PX;
  const layerH = isArticle ? ARTICLE_CARD_LAYER_H : PROJECT_CARD_LAYER_PX;

  const projectBitmaps = isArticle
    ? []
    : await Promise.all(
        sliced.map((card) =>
          card.kind === "project"
            ? loadOptionalBitmap(card.imageSrc)
            : Promise.resolve(null)
        )
      );

  const bitmapPromises: Promise<ImageBitmap>[] = [];
  for (let k = 0; k < MAX_LIVE_CARDS; k += 1) {
    const canvas = new OffscreenCanvas(layerW, layerH);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("No 2D context for folder inner card layer");
    }
    const preview = sliced[k];
    if (preview) {
      if (preview.kind === "article") {
        drawArticleCardLayer(ctx, preview, layerW, layerH);
      } else {
        const img = projectBitmaps[k] ?? null;
        drawProjectCardLayer(ctx, img, layerW);
        img?.close();
      }
    }
    bitmapPromises.push(
      createImageBitmap(canvas, {
        colorSpaceConversion: "none",
        premultiplyAlpha: "premultiply",
      })
    );
  }
  return Promise.all(bitmapPromises);
};
