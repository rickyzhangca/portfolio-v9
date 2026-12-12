import type { CanvasItem, ViewportState } from "@/types/canvas";

export interface SceneBounds {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

const DEFAULT_CARD_HEIGHT = 360;
const DEFAULT_CARD_WIDTH = 240;
const DEFAULT_FUN_COVER_HEIGHT = 156;

export const getSceneBounds = (
  items: readonly CanvasItem[]
): SceneBounds | null => {
  if (items.length === 0) {
    return null;
  }

  return items.reduce<SceneBounds>(
    (bounds, item) => {
      const card =
        item.kind === "single" || item.kind === "funstack"
          ? item.card
          : item.cover;
      const width = card.size.width ?? DEFAULT_CARD_WIDTH;
      const height =
        card.size.height ??
        (item.kind === "funstack"
          ? DEFAULT_FUN_COVER_HEIGHT
          : DEFAULT_CARD_HEIGHT);
      return {
        bottom: Math.max(bounds.bottom, item.position.y + height),
        left: Math.min(bounds.left, item.position.x),
        right: Math.max(bounds.right, item.position.x + width),
        top: Math.min(bounds.top, item.position.y),
      };
    },
    {
      bottom: Number.NEGATIVE_INFINITY,
      left: Number.POSITIVE_INFINITY,
      right: Number.NEGATIVE_INFINITY,
      top: Number.POSITIVE_INFINITY,
    }
  );
};

export const getInitialCanvasViewport = (
  items: readonly CanvasItem[],
  viewportWidth: number,
  viewportHeight: number,
  compact: boolean
): ViewportState => {
  const bounds = compact ? null : getSceneBounds(items);
  if (!bounds) {
    return { positionX: 0, positionY: 0, scale: 1 };
  }

  const sceneWidth = bounds.right - bounds.left;
  const sceneHeight = bounds.bottom - bounds.top;
  return {
    positionX:
      viewportWidth >= sceneWidth
        ? (viewportWidth - sceneWidth) / 2 - bounds.left
        : 0,
    positionY:
      viewportHeight >= sceneHeight
        ? (viewportHeight - sceneHeight) / 2 - bounds.top
        : 0,
    scale: 1,
  };
};
