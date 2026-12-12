"use no memo";

import { useCallback, useState } from "react";
import type { SwagLayout } from "@/lib/canvas-layout";
import { getSwagPosition } from "@/lib/card-layout";
import type { FanConfig } from "@/lib/fan";
import { BAG_SLIT_DEPTH, BAG_ZIP_SPLIT, getBagMouthPose } from "@/lib/swag-bag";
import { getSwagFlight } from "@/lib/swag-flight";

export const BAG_INSIDE_SCALE = 0.5;
const BAG_LIFT_SCALE = 1.1;
const BAG_INSIDE_TOP = BAG_ZIP_SPLIT + BAG_SLIT_DEPTH + 6;
export const SWAG_OUT_S = 0.62;
export const SWAG_IN_S = 0.6;
export const SWAG_BASE_DELAY_S = 0.02;
const SWAG_OPEN_COL_STEP_S = 0.012;
const SWAG_OPEN_ROW_STEP_S = 0.03;
/** The last flying row sets off within this, however many rows fly. */
const SWAG_OPEN_ROWS_S = 0.24;
const SWAG_CLOSE_COL_STEP_S = 0.01;
const SWAG_CLOSE_ROW_STEP_S = 0.032;
/**
 * The first flying row sets off home within this. The bag's window refills
 * on this timeline (`ENTER_DELAY_S` in `swag-bag-constants.ts`).
 */
const SWAG_CLOSE_ROWS_S = 0.2;
/** Fewest rows that fly out of the bag; rows below fade in where they rest. */
export const SWAG_MAX_VISIBLE_ROW = 6;

/**
 * The last row that can be on screen once the camera settles on the open
 * bag: the viewport's height in canvas units over one row, plus one row of
 * slack for the fan's arc. A fixed cutoff let tall screens see the lower
 * rows appear in place while the rows above them were still flying.
 */
export const getSwagMaxVisibleRow = (
  viewportHeight: number,
  zoom: number,
  rowStep: number
) => {
  if (!(viewportHeight > 0 && zoom > 0 && rowStep > 0)) {
    return SWAG_MAX_VISIBLE_ROW;
  }
  return Math.max(
    SWAG_MAX_VISIBLE_ROW,
    Math.ceil(viewportHeight / zoom / rowStep)
  );
};

const readViewportHeight = () =>
  typeof window === "undefined" ? 0 : window.innerHeight;

interface SwagFlightOptions {
  coverWidth: number;
  expandedPositions: Array<{ rotate: number; x: number; y: number }>;
  fanConfig: FanConfig;
  isExpanded: boolean;
  scale: number;
  swagCount: number;
  swagLayout: SwagLayout;
}

export function useSwagFlight({
  coverWidth,
  expandedPositions,
  fanConfig,
  isExpanded,
  scale,
  swagCount,
  swagLayout,
}: SwagFlightOptions) {
  const rowStep = swagLayout.itemSize + fanConfig.expandRowGapPx;
  // Fixed when the bag opens, so zooming mid-flight cannot retime stickers.
  const [fold, setFold] = useState(() => ({
    isExpanded,
    row: getSwagMaxVisibleRow(readViewportHeight(), scale, rowStep),
  }));
  if (fold.isExpanded !== isExpanded) {
    setFold({
      isExpanded,
      row: isExpanded
        ? getSwagMaxVisibleRow(readViewportHeight(), scale, rowStep)
        : fold.row,
    });
  }
  const maxVisibleRow = fold.row;
  const openRowStep = Math.min(
    SWAG_OPEN_ROW_STEP_S,
    SWAG_OPEN_ROWS_S / Math.max(maxVisibleRow, 1)
  );
  const getSwagOffset = useCallback(
    (index: number) => {
      const expanded =
        expandedPositions[index] ??
        getSwagPosition(index, coverWidth, fanConfig, swagLayout);
      const mouth = getBagMouthPose(index);
      const width = swagLayout.itemSize * BAG_INSIDE_SCALE;
      const inside = {
        rotate: mouth.angle * 0.4,
        scale: BAG_INSIDE_SCALE,
        x: mouth.x - width / 2,
        y: BAG_INSIDE_TOP,
      };
      const placed = {
        rotate: expanded.rotate,
        scale: swagLayout.expandedScale,
        x: expanded.x,
        y: expanded.y,
      };
      const flightOptions = {
        imageHeight: swagLayout.imageHeight,
        liftScale: BAG_INSIDE_SCALE * BAG_LIFT_SCALE,
      };
      return {
        back: getSwagFlight(inside, placed, "in", flightOptions),
        expandedX: expanded.x,
        expandedY: expanded.y,
        fanRotate: expanded.rotate,
        inside,
        out: getSwagFlight(inside, placed, "out", flightOptions),
      };
    },
    [coverWidth, expandedPositions, fanConfig, swagLayout]
  );
  const getStickerTiming = useCallback(
    (index: number) => {
      const col = index % swagLayout.columns;
      const row = Math.floor(index / swagLayout.columns);
      const isFarBelowFold = row > maxVisibleRow;
      const openDelay =
        SWAG_BASE_DELAY_S +
        Math.min(row, maxVisibleRow) * openRowStep +
        col * SWAG_OPEN_COL_STEP_S;
      const lastRow = Math.floor(
        Math.max(swagCount - 1, 0) / swagLayout.columns
      );
      const maxCloseRow = Math.min(maxVisibleRow, lastRow);
      const reverseRow = Math.max(0, maxCloseRow - row);
      const closeRowStep = Math.min(
        SWAG_CLOSE_ROW_STEP_S,
        SWAG_CLOSE_ROWS_S / Math.max(maxCloseRow, 1)
      );
      const reverseCol = Math.max(0, swagLayout.columns - 1 - col);
      const closeDelay = isFarBelowFold
        ? 0
        : reverseRow * closeRowStep + reverseCol * SWAG_CLOSE_COL_STEP_S;
      const { back, out } = isFarBelowFold
        ? { back: null, out: null }
        : getSwagOffset(index);
      return {
        closeDelay,
        // Rows past the fold fade in as the last flying row sets off.
        belowFoldFadeDelay: SWAG_BASE_DELAY_S + maxVisibleRow * openRowStep,
        closeSwap: back
          ? closeDelay + back.clearUntil * SWAG_IN_S
          : Number.POSITIVE_INFINITY,
        isFarBelowFold,
        openDelay,
        openSwap: out ? openDelay + out.clearFrom * SWAG_OUT_S : 0,
      };
    },
    [getSwagOffset, maxVisibleRow, openRowStep, swagCount, swagLayout.columns]
  );
  return { getStickerTiming, getSwagOffset, maxVisibleRow };
}
