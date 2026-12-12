import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import { DART_SHEET_LENGTH, DART_SHEET_WIDTH } from "@/lib/origami-plane";
import { getArrowheadUpperWingAffine } from "./plane-renderer-affine";
import { loadPlaneBitmap } from "./plane-renderer-bakes";

/** 4x supersampled unfolded sheet texture (`1224 × 1584`) for razor-sharp grid & handwriting. */
const SHEET_TEX_SCALE = 4;
const GRID_STEP_PX = 8.5;

/**
 * Fixed physical placement of Ricky's handwritten `Side projects` on the single
 * shared 8.5 x 11 sheet, calibrated so that when folded into the default
 * Arrowhead (#58), it sits centered on Arrowhead's upper wing — and stays glued
 * to that exact physical patch of paper during unfold and across all variants!
 */
export const ARROWHEAD_INK_ANCHOR = {
  angleDeg: 16.5,
  cx: 164,
  cy: 77,
  height: 33.6,
  width: 96,
} as const;

const drawGraphPaperBase = (ctx: OffscreenCanvasRenderingContext2D) => {
  // Crisp bright natural white bond/graph paper (zero yellow cast!).
  ctx.fillStyle = "#fcfcfb";
  ctx.fillRect(0, 0, DART_SHEET_WIDTH, DART_SHEET_LENGTH);

  // Clean engineering graph grid in flat unfolded sheet space.
  ctx.strokeStyle = "rgba(92, 148, 212, 0.25)";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let x = GRID_STEP_PX * 0.5; x < DART_SHEET_WIDTH; x += GRID_STEP_PX) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, DART_SHEET_LENGTH);
  }
  for (let y = GRID_STEP_PX * 0.5; y < DART_SHEET_LENGTH; y += GRID_STEP_PX) {
    ctx.moveTo(0, y);
    ctx.lineTo(DART_SHEET_WIDTH, y);
  }
  ctx.stroke();

  // Subtle coral-red notebook margin rule running down the sheet.
  ctx.strokeStyle = "rgba(218, 112, 112, 0.24)";
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.lineTo(34, DART_SHEET_LENGTH);
  ctx.stroke();

  // Neutral subtle paper fibre specks (never yellow/brown).
  let seed = 1_337_421;
  const next = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return seed / 4_294_967_296;
  };
  for (let i = 0; i < 800; i += 1) {
    const x = next() * DART_SHEET_WIDTH;
    const y = next() * DART_SHEET_LENGTH;
    const size = 0.3 + next() * 0.55;
    ctx.fillStyle =
      next() > 0.5 ? "rgba(148, 154, 164, 0.05)" : "rgba(255, 255, 255, 0.20)";
    ctx.fillRect(x, y, size * 1.4, size);
  }
};

/**
 * Rasterizes ONE single physical 8.5 x 11 graph-paper sheet shared by all
 * variants. Ricky's `Side projects` handwriting is stamped once at its fixed
 * sheet coordinates (calibrated to Arrowhead's upper wing on Layer 0, with a
 * faint 14% reverse-side paper bleed-through on Layer 1) so the ink NEVER
 * teleports when unfolding or refolding into other variants!
 */
export const rasterizeSharedSheet = async (): Promise<
  [ImageBitmap, ImageBitmap]
> => {
  const width = DART_SHEET_WIDTH * SHEET_TEX_SCALE;
  const height = DART_SHEET_LENGTH * SHEET_TEX_SCALE;

  const frontCanvas = new OffscreenCanvas(width, height);
  const frontCtx = frontCanvas.getContext("2d");
  if (!frontCtx) {
    throw new Error("No 2D context for paper plane front texture");
  }
  frontCtx.scale(SHEET_TEX_SCALE, SHEET_TEX_SCALE);
  frontCtx.imageSmoothingQuality = "high";
  drawGraphPaperBase(frontCtx);

  const backCanvas = new OffscreenCanvas(width, height);
  const backCtx = backCanvas.getContext("2d");
  if (!backCtx) {
    throw new Error("No 2D context for paper plane back texture");
  }
  backCtx.scale(SHEET_TEX_SCALE, SHEET_TEX_SCALE);
  backCtx.imageSmoothingQuality = "high";
  drawGraphPaperBase(backCtx);

  const ink = await loadPlaneBitmap(sideProjectsInkUrl);
  if (ink) {
    try {
      const [a, b, c, d, e, f] = getArrowheadUpperWingAffine();
      const stampInk = (
        ctx: OffscreenCanvasRenderingContext2D,
        alpha: number
      ) => {
        ctx.save();
        ctx.transform(a, b, c, d, e, f);
        ctx.translate(ARROWHEAD_INK_ANCHOR.cx, ARROWHEAD_INK_ANCHOR.cy);
        ctx.rotate((ARROWHEAD_INK_ANCHOR.angleDeg * Math.PI) / 180);
        ctx.globalAlpha = alpha;
        ctx.drawImage(
          ink,
          -ARROWHEAD_INK_ANCHOR.width * 0.5,
          -ARROWHEAD_INK_ANCHOR.height * 0.5,
          ARROWHEAD_INK_ANCHOR.width,
          ARROWHEAD_INK_ANCHOR.height
        );
        ctx.restore();
      };
      // Layer 0 (front face): full ballpoint ink; Layer 1 (back face): subtle
      // reverse-side bleed-through when a flap folds upside down over the ink!
      stampInk(frontCtx, 0.92);
      stampInk(backCtx, 0.14);
    } finally {
      ink.close();
    }
  }

  const [frontBitmap, backBitmap] = await Promise.all([
    createImageBitmap(frontCanvas, {
      colorSpaceConversion: "none",
      premultiplyAlpha: "premultiply",
    }),
    createImageBitmap(backCanvas, {
      colorSpaceConversion: "none",
      premultiplyAlpha: "premultiply",
    }),
  ]);
  return [frontBitmap, backBitmap];
};
