import { FOLD_COLUMNS, SHEET_HEIGHT, SHEET_WIDTH } from "@/lib/map-fold";
import { drawSheetBack } from "./sheet-art";
import { PANELS } from "./sheet-config";
import type { PanelElements } from "./sheet-pose";
import { makeSheetCanvas, type setupSheet } from "./sheet-setup";

export const bakeSheetBack = (
  source: string,
  setup: NonNullable<ReturnType<typeof setupSheet>>,
  panels: PanelElements[],
  disposed: () => boolean,
  onReady: () => void
) => {
  const cover = new Image();
  cover.src = source;
  cover
    .decode()
    .catch(() => {
      // A cover that fails leaves its panel plain paper.
    })
    .then(() => {
      if (disposed()) {
        return;
      }
      const { backEdges, resolution, slice } = setup;
      const backCanvas = makeSheetCanvas(
        SHEET_WIDTH * resolution,
        SHEET_HEIGHT * resolution
      );
      const backContext = backCanvas.getContext("2d");
      if (backContext) {
        backContext.scale(resolution, resolution);
        drawSheetBack(backContext, cover.naturalWidth > 0 ? cover : null);
      }
      for (const [i, { back }] of panels.entries()) {
        if (back) {
          slice(
            back,
            backCanvas,
            FOLD_COLUMNS - 1 - PANELS[i].column,
            PANELS[i].row,
            backEdges[i]
          );
        }
      }
      onReady();
    });
};
