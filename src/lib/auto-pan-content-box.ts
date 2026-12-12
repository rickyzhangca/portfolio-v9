import type { CanvasLayout } from "@/lib/canvas-layout";
import { getExpandedStackLayout, getStackPage } from "@/lib/card-layout";
import type { FanConfig } from "@/lib/fan";
import type { CanvasItem } from "@/types/canvas";
import type { BoundingBox } from "./auto-pan-geometry";
import { getSwagStackExpandedBoundingBox } from "./auto-pan-swag";

interface ExpandedContentOptions {
  fanConfig: FanConfig;
  layout: CanvasLayout;
  page?: number;
}

/**
 * Canvas-space box of what an expanded item reveals, without its cover: the
 * region the compact camera is allowed to scroll across.
 */
export const getExpandedContentBox = (
  item: CanvasItem,
  { fanConfig, layout, page = 0 }: ExpandedContentOptions
): BoundingBox | null => {
  const offset = (box: BoundingBox): BoundingBox => ({
    maxX: item.position.x + box.maxX,
    maxY: item.position.y + box.maxY,
    minX: item.position.x + box.minX,
    minY: item.position.y + box.minY,
  });
  switch (item.kind) {
    case "stack":
      return offset(
        getExpandedStackLayout(
          item.cover,
          getStackPage(item, page).cards,
          fanConfig,
          layout.stackColumns
        ).contentBounds
      );
    case "swagstack":
      return offset(
        getSwagStackExpandedBoundingBox(item, fanConfig, layout.swag)
          .contentBounds
      );
    default:
      return null;
  }
};
