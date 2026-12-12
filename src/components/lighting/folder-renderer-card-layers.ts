import { tintFolderPrint } from "./folder-print-tint";
import {
  drawImageCover,
  drawRoundedRect,
  wrapLines,
} from "./folder-renderer-draw";
import type { FolderCardPreview } from "./folder-renderer-types";

/**
 * Renders one canonical square project print (`[0..1] × [0..1]`) with a crisp
 * 5px `#f4f4f1` border around rich dark-contrasted `#070f13` artwork so the
 * frosted sleeve reveals dramatic `frostfolder` silhouette contrast against
 * the translucent back cover.
 */
export const drawProjectCardLayer = (
  ctx: OffscreenCanvasRenderingContext2D,
  img: ImageBitmap | null,
  sizePx: number
) => {
  const border = Math.max(4, Math.round((5 / 350) * sizePx));
  ctx.fillStyle = "#f4f4f1";
  ctx.fillRect(0, 0, sizePx, sizePx);

  const innerW = sizePx - border * 2;
  const innerH = sizePx - border * 2;
  ctx.fillStyle = "#070f13";
  ctx.fillRect(border, border, innerW, innerH);

  if (img) {
    const scratch = new OffscreenCanvas(innerW, innerH);
    const sctx = scratch.getContext("2d");
    if (sctx) {
      drawImageCover(sctx, img, 0, 0, innerW, innerH);
      const imageData = sctx.getImageData(0, 0, innerW, innerH);
      tintFolderPrint(imageData.data);
      sctx.putImageData(imageData, 0, 0);
      ctx.drawImage(scratch, border, border, innerW, innerH);
    }
  } else {
    // Fallback architectural plate if an image is unavailable.
    const grad = ctx.createLinearGradient(border, border, sizePx, sizePx);
    grad.addColorStop(0, "#101c22");
    grad.addColorStop(1, "#060c10");
    ctx.fillStyle = grad;
    ctx.fillRect(border, border, innerW, innerH);
  }
};

/**
 * Renders one canonical article card (`240 × 360` scaled 1.5× -> `360 × 540`)
 * with crisp `#f5f7fa` cotton paper and rich dark `#11181c` editorial header,
 * graphic figure block, and prose columns.
 */
export const drawArticleCardLayer = (
  ctx: OffscreenCanvasRenderingContext2D,
  card: Extract<FolderCardPreview, { kind: "article" }>,
  width: number,
  height: number
) => {
  const scale = width / 240;
  ctx.save();
  ctx.scale(scale, scale);
  const w = 240;
  const h = height / scale;

  ctx.fillStyle = "#f5f7fa";
  ctx.fillRect(0, 0, w, h);

  const inset = 18;
  const contentW = w - inset * 2;
  let y = inset + 14;

  const metaParts = [
    card.date,
    card.readingMinutes ? `${card.readingMinutes} min read` : undefined,
  ].filter(Boolean);
  if (metaParts.length > 0) {
    ctx.fillStyle = "#48545c";
    ctx.font = "600 9px Allo, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(metaParts.join(" · ").toUpperCase(), inset, y);
    y += 20;
  } else {
    y += 8;
  }

  ctx.fillStyle = "#11181c";
  ctx.font = "700 18px Allo, -apple-system, BlinkMacSystemFont, sans-serif";
  for (const line of wrapLines(ctx, card.title, contentW, 3)) {
    ctx.fillText(line, inset, y);
    y += 22;
  }

  y += 4;
  ctx.fillStyle = "rgba(17, 24, 28, 0.28)";
  ctx.fillRect(inset, y, contentW * 0.72, 1.2);
  y += 14;

  if (card.subtitle) {
    ctx.fillStyle = "#263238";
    ctx.font = "400 10.5px Allo, -apple-system, BlinkMacSystemFont, sans-serif";
    for (const line of wrapLines(ctx, card.subtitle, contentW, 3)) {
      ctx.fillText(line, inset, y);
      y += 15;
    }
    y += 8;
  }

  // Subtle warm-editorial callout box & balanced prose paragraphs (no black brick).
  const proseWidths = [
    0.95, 0.98, 0.89, 0.76, 0.94, 0.97, 0.86, 0.92, 0.81, 0.64,
  ];
  ctx.fillStyle = "rgba(28, 24, 20, 0.28)";
  for (const [lineIndex, ratio] of proseWidths.entries()) {
    if (y > h - inset - 6) {
      break;
    }
    drawRoundedRect(ctx, inset, y, contentW * ratio, 3.6, 1.2);
    ctx.fill();
    y += lineIndex === 3 ? 17 : 10.5;
  }
  ctx.restore();
};
