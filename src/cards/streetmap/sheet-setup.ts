import {
  FOLD_PARAMS,
  PANEL_WIDTH,
  SHEET_HEIGHT,
  SHEET_WIDTH,
} from "@/lib/map-fold";
import { drawFrontPrint } from "./sheet-art";
import {
  BLEED,
  COMPACT_FIT_MARGIN,
  COVER_BLEED,
  FIT_MARGIN,
  getFrameSize,
  getPrintLayout,
  MAX_SCREEN_SCALE,
  SHADOW_PAD,
} from "./sheet-config";
import { createFaceSlicer } from "./sheet-faces";
import type { PanelElements } from "./sheet-pose";

export const makeSheetCanvas = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

export const setupSheet = (
  stage: HTMLDivElement,
  shadow: HTMLCanvasElement,
  panels: PanelElements[],
  compact: boolean
) => {
  const magnify =
    FOLD_PARAMS.perspective / (FOLD_PARAMS.perspective - FOLD_PARAMS.liftZ);
  const layout = getPrintLayout(compact);
  const turn = layout.turned ? 90 : 0;
  const frameSize = getFrameSize(layout);
  const frameOffset = {
    x: layout.frame.x + layout.frame.width / 2 - layout.width / 2,
    y: layout.frame.y + layout.frame.height / 2 - layout.height / 2,
  };
  const stageRect = stage.getBoundingClientRect();
  const cameraScale = stageRect.width > 0 ? stageRect.width / PANEL_WIDTH : 1;
  const margin = compact ? COMPACT_FIT_MARGIN : FIT_MARGIN;
  const openScale = Math.min(
    (window.innerWidth - margin.x * 2) / layout.width,
    (window.innerHeight - margin.y * 2) / layout.height,
    MAX_SCREEN_SCALE
  );
  const focusScale = openScale / (magnify * cameraScale);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const resolution = Math.max(
    1,
    Math.min(3, Math.round(openScale * pixelRatio * 8) / 8)
  );
  const sheetCanvas = makeSheetCanvas(
    SHEET_WIDTH * resolution,
    SHEET_HEIGHT * resolution
  );
  const sheetContext = sheetCanvas.getContext("2d");
  const mapCanvas = makeSheetCanvas(
    frameSize.width * resolution,
    frameSize.height * resolution
  );
  const mapContext = mapCanvas.getContext("2d");
  const printCanvas = makeSheetCanvas(
    layout.width * resolution,
    layout.height * resolution
  );
  const printContext = printCanvas.getContext("2d");
  if (!(sheetContext && mapContext && printContext)) {
    return null;
  }
  printContext.scale(resolution, resolution);
  drawFrontPrint(printContext, layout);
  const { sizeFace, slice } = createFaceSlicer(resolution);
  const frontEdges = panels.map(({ front }) =>
    front ? sizeFace(front, BLEED) : 0
  );
  const backEdges = panels.map(({ back }, i) =>
    back ? sizeFace(back, i === 0 ? COVER_BLEED : BLEED) : 0
  );
  const shadowSpan = (side: number) =>
    (turn ? Math.max(SHEET_WIDTH, SHEET_HEIGHT) : side) *
      Math.max(1, focusScale) +
    SHADOW_PAD * 2;
  const shadowWidth = shadowSpan(SHEET_WIDTH);
  const shadowHeight = shadowSpan(SHEET_HEIGHT);
  const density = Math.min(1, 0.5 * cameraScale * pixelRatio);
  shadow.width = Math.round(shadowWidth * density);
  shadow.height = Math.round(shadowHeight * density);
  shadow.style.width = `${shadowWidth}px`;
  shadow.style.height = `${shadowHeight}px`;
  shadow.style.left = `${-shadowWidth / 2}px`;
  shadow.style.top = `${-shadowHeight / 2}px`;
  const mask = makeSheetCanvas(shadow.width, shadow.height);
  const shadowState = {
    context: shadow.getContext("2d"),
    density,
    height: shadowHeight,
    mask,
    maskContext: mask.getContext("2d"),
    shadow,
    width: shadowWidth,
  };
  return {
    backEdges,
    cameraScale,
    focusScale,
    frameOffset,
    frameSize,
    frontEdges,
    layout,
    mapCanvas,
    mapContext,
    openScale,
    printCanvas,
    resolution,
    shadowState,
    sheetCanvas,
    sheetContext,
    slice,
    turn,
  };
};
