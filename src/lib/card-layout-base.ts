import { DESKTOP_CANVAS_LAYOUT, type SwagLayout } from "@/lib/canvas-layout";
import type { FanConfig } from "@/lib/fan";
import type { CanvasStackItem } from "@/types/canvas";

export const STACK_OFFSET_PX = 6;
export const EXPAND_MAX_PER_ROW = DESKTOP_CANVAS_LAYOUT.stackColumns;
export const COLLAPSED_VISIBLE_COUNT = 2;
export const FUN_STACK_LAYOUT = {
  contentGap: 24,
  contentWidth: DESKTOP_CANVAS_LAYOUT.funContentWidth,
  estimatedCardHeight: 120,
  verticalGap: 16,
} as const;
export const SWAG_LAYOUT = DESKTOP_CANVAS_LAYOUT.swag;

export const getFanTransform = (
  index: number,
  config: FanConfig,
  columns = EXPAND_MAX_PER_ROW
) => {
  const column = index % columns;
  return {
    arcY: (column + 1) ** 2 * config.arcStepPx,
    rotate: (column + 1) * config.rotateStepDeg,
  };
};

export const getSwagPosition = (
  index: number,
  coverWidth: number,
  config: FanConfig,
  swag: SwagLayout = SWAG_LAYOUT
) => {
  const fan = getFanTransform(index, config, swag.columns);
  return {
    rotate: fan.rotate,
    x:
      coverWidth +
      config.expandGapPx +
      (index % swag.columns) * (swag.itemSize + config.expandGapPx),
    y:
      Math.floor(index / swag.columns) *
        (swag.itemSize + config.expandRowGapPx) +
      fan.arcY,
  };
};

/**
 * Where a closed company folder's two visible cards lie behind its cover,
 * peeking out past the thumb notch on the right. Cards turn about their top
 * left corner, so the front card's lower left corner swings left by its
 * height times the sine of its turn; at 5 degrees from x 18 it poked out
 * past the cover's left edge, and its lamp shadow further when the lamp
 * hovered the cover. This keeps that corner about 10px inside the edge.
 */
export const COLLAPSED_POSITIONS = [
  { rotate: 3, x: 24, y: 24 },
  { rotate: 0, x: 32, y: 72 },
];

/** Resting offset between writing cards tucked behind the folder. */
export const WRITING_COLLAPSED_GAP_PX = 8;
/** Keeps each tucked card slightly shorter than the folder. */
const WRITING_COLLAPSED_INSET_PX = 8;
/** Pulls the tucked stack slightly further under the folder. */
const WRITING_COLLAPSED_SHIFT_X_PX = 4;

export function getWritingCollapsedPose(
  index: number,
  cover: { height: number; width: number },
  card: { height: number; width: number },
  gapPx: number
) {
  const scale = Math.min(
    1,
    (cover.height - WRITING_COLLAPSED_INSET_PX * 2) / card.height,
    (cover.width - WRITING_COLLAPSED_INSET_PX * 2) / card.width
  );
  const visualWidth = card.width * scale;
  const visualHeight = card.height * scale;
  return {
    rotate: 0,
    scale,
    x:
      cover.width -
      visualWidth +
      gapPx * (index + 1) -
      WRITING_COLLAPSED_SHIFT_X_PX,
    y: (cover.height - visualHeight) / 2,
  };
}

export function getStackPage(stack: CanvasStackItem, requestedPage = 0) {
  const pageSize =
    stack.pageSize && Number.isInteger(stack.pageSize) && stack.pageSize > 0
      ? stack.pageSize
      : Math.max(1, stack.stack.length);
  const pageCount = Math.max(1, Math.ceil(stack.stack.length / pageSize));
  const page = Math.min(
    pageCount - 1,
    Math.max(0, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 0)
  );
  return {
    cards: stack.stack.slice(page * pageSize, (page + 1) * pageSize),
    page,
    pageCount,
  };
}
