import { applyMatrix, type PrintLayout } from "./sheet-art-layout";

export {
  LANDSCAPE_PRINT,
  PAPER,
  PORTRAIT_PRINT,
  type PrintLayout,
  type PrintRect,
  UNDRAWN,
} from "./sheet-art-layout";
export { drawFrontPrint, drawScaleBar } from "./sheet-art-front";
export { drawSheetBack } from "./sheet-art-back";

/** Draws in layout px onto a context whose transform maps them to the sheet. */
export const toSheetSpace = (
  context: CanvasRenderingContext2D,
  layout: PrintLayout
) => {
  applyMatrix(context, layout.toSheet);
};

/**
 * Prints the map, a canvas of exactly the frame at `resolution` device px
 * per layout px, onto the sheet pixel for pixel: placed on whole device px,
 * never resampled. Printed as drawn, too: tinting it with the paper's cream,
 * washing it and knocking back its saturation made it warmer and duller than
 * the live map, and an off-register ghost plate softened every edge.
 */
export const printMap = (
  context: CanvasRenderingContext2D,
  map: CanvasImageSource,
  layout: PrintLayout,
  resolution: number
) => {
  const [a, b, c, d, e, f] = layout.toSheet;
  context.save();
  context.setTransform(a, b, c, d, e * resolution, f * resolution);
  context.drawImage(
    map,
    Math.round(layout.frame.x * resolution),
    Math.round(layout.frame.y * resolution)
  );
  context.restore();
};
