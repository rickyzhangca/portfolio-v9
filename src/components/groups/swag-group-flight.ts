"use no memo";

import { useCallback } from "react";
import type { SwagLayout } from "@/lib/canvas-layout";
import { getSwagPosition } from "@/lib/card-layout";
import type { FanConfig } from "@/lib/fan";
import { BAG_SLIT_DEPTH, BAG_ZIP_SPLIT, getBagMouthPose } from "@/lib/swag-bag";
import { getSwagFlight } from "@/lib/swag-flight";

export const BAG_INSIDE_SCALE = 0.5;
const BAG_LIFT_SCALE = 1.1;
const BAG_INSIDE_TOP = BAG_ZIP_SPLIT + BAG_SLIT_DEPTH + 6;
export const SWAG_OUT_S = 0.95;
export const SWAG_IN_S = 0.8;
export const SWAG_BASE_DELAY_S = 0.02;
const SWAG_OPEN_COL_STEP_S = 0.018;
export const SWAG_OPEN_ROW_STEP_S = 0.055;
const SWAG_CLOSE_COL_STEP_S = 0.01;
const SWAG_CLOSE_ROW_STEP_S = 0.032;
export const SWAG_MAX_VISIBLE_ROW = 6;

interface SwagFlightOptions {
  coverWidth: number;
  expandedPositions: Array<{ rotate: number; x: number; y: number }>;
  fanConfig: FanConfig;
  swagCount: number;
  swagLayout: SwagLayout;
}

export function useSwagFlight({
  coverWidth,
  expandedPositions,
  fanConfig,
  swagCount,
  swagLayout,
}: SwagFlightOptions) {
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
      const isFarBelowFold = row > SWAG_MAX_VISIBLE_ROW;
      const openDelay =
        SWAG_BASE_DELAY_S +
        Math.min(row, SWAG_MAX_VISIBLE_ROW) * SWAG_OPEN_ROW_STEP_S +
        col * SWAG_OPEN_COL_STEP_S;
      const lastRow = Math.floor(
        Math.max(swagCount - 1, 0) / swagLayout.columns
      );
      const maxCloseRow = Math.min(SWAG_MAX_VISIBLE_ROW, lastRow);
      const reverseRow = Math.max(0, maxCloseRow - row);
      const reverseCol = Math.max(0, swagLayout.columns - 1 - col);
      const closeDelay = isFarBelowFold
        ? 0
        : reverseRow * SWAG_CLOSE_ROW_STEP_S +
          reverseCol * SWAG_CLOSE_COL_STEP_S;
      const { back, out } = isFarBelowFold
        ? { back: null, out: null }
        : getSwagOffset(index);
      return {
        closeDelay,
        closeSwap: back
          ? closeDelay + back.clearUntil * SWAG_IN_S
          : Number.POSITIVE_INFINITY,
        isFarBelowFold,
        openDelay,
        openSwap: out ? openDelay + out.clearFrom * SWAG_OUT_S : 0,
      };
    },
    [getSwagOffset, swagCount, swagLayout.columns]
  );
  return { getStickerTiming, getSwagOffset };
}
