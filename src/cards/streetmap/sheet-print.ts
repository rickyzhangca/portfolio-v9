import { SHEET_HEIGHT, SHEET_WIDTH } from "@/lib/map-fold";
import type { MapView } from "@/lib/map-view";
import type { MapTiles } from "./map-tiles";
import {
  drawScaleBar,
  PAPER,
  printMap,
  toSheetSpace,
  UNDRAWN,
} from "./sheet-art";
import { PANELS } from "./sheet-config";
import type { PanelElements } from "./sheet-pose";
import type { setupSheet } from "./sheet-setup";

type SheetSetup = NonNullable<ReturnType<typeof setupSheet>>;

export const paintSheetFront = (
  setup: SheetSetup,
  panels: PanelElements[],
  tiles: MapTiles | null,
  view: MapView,
  failed: boolean
) => {
  const {
    frameSize,
    frontEdges,
    layout,
    mapCanvas,
    mapContext,
    printCanvas,
    resolution,
    sheetCanvas,
    sheetContext,
    slice,
  } = setup;
  mapContext.setTransform(resolution, 0, 0, resolution, 0, 0);
  mapContext.imageSmoothingQuality = "high";
  mapContext.fillStyle = UNDRAWN;
  mapContext.fillRect(0, 0, frameSize.width, frameSize.height);
  tiles?.draw(mapContext, view, frameSize, resolution);
  if (failed) {
    mapContext.fillStyle = "#6b6760";
    mapContext.font = "500 9px Helvetica Neue, Arial, sans-serif";
    mapContext.textAlign = "center";
    mapContext.fillText(
      "The map could not be loaded. Explore it at toronto.rickyzhang.me",
      frameSize.width / 2,
      frameSize.height / 2
    );
  }
  sheetContext.setTransform(resolution, 0, 0, resolution, 0, 0);
  sheetContext.fillStyle = PAPER;
  sheetContext.fillRect(0, 0, SHEET_WIDTH, SHEET_HEIGHT);
  toSheetSpace(sheetContext, layout);
  printMap(sheetContext, mapCanvas, layout, resolution);
  sheetContext.drawImage(printCanvas, 0, 0, layout.width, layout.height);
  drawScaleBar(sheetContext, view.scale, layout, tiles?.index.meta.mpp);
  sheetContext.setTransform(1, 0, 0, 1, 0, 0);
  for (const [i, { front }] of panels.entries()) {
    if (front) {
      slice(
        front,
        sheetCanvas,
        PANELS[i].column,
        PANELS[i].row,
        frontEdges[i],
        true
      );
    }
  }
};
