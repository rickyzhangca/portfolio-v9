import { getRotatedBoundingBox, getSwagPosition } from "@/lib/card-layout";
import {
  type CanvasLayout,
  DESKTOP_CANVAS_LAYOUT,
  type SwagLayout,
} from "@/lib/canvas-layout";
import { DEFAULT_FAN_CONFIG, type FanConfig } from "@/lib/fan";
import type { CanvasSwagStackItem, ViewportState } from "@/types/canvas";
import {
  AUTO_PAN_MARGIN,
  type BoundingBox,
  calculateCenteredTransform,
  calculateMarginTransform,
  canCenterContent,
  doesExpandedContentOverflow,
  getCompactRevealTarget,
  getVisibleViewport,
} from "./auto-pan-geometry";

/**
 * Calculate bounding box for expanded swag stack content.
 * Includes the cover + gap + swag grid.
 */
export const getSwagStackExpandedBoundingBox = (
  stack: CanvasSwagStackItem,
  fanConfig: FanConfig,
  swag: SwagLayout
): { bounds: BoundingBox; contentBounds: BoundingBox } => {
  const coverWidth = stack.cover.size.width ?? 240;
  const bounds = {
    maxX: coverWidth,
    maxY: stack.cover.size.height ?? 360,
    minX: 0,
    minY: 0,
  };
  const contentBounds = {
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
  };
  for (let index = 0; index < stack.swags.length; index += 1) {
    const position = getSwagPosition(index, coverWidth, fanConfig, swag);
    const width = swag.itemSize * swag.expandedScale;
    const height = swag.imageHeight * swag.expandedScale;
    const radians = (position.rotate * Math.PI) / 180;
    const rotated = getRotatedBoundingBox(width, height, position.rotate);
    const minX = position.x - Math.max(0, height * Math.sin(radians));
    const minY = position.y + Math.min(0, width * Math.sin(radians));
    for (const box of [bounds, contentBounds]) {
      box.minX = Math.min(box.minX, minX);
      box.minY = Math.min(box.minY, minY);
      box.maxX = Math.max(box.maxX, minX + rotated.width);
      box.maxY = Math.max(box.maxY, minY + rotated.height);
    }
  }
  return {
    bounds,
    contentBounds: stack.swags.length > 0 ? contentBounds : bounds,
  };
};

/**
 * Auto-pan helper for swag stack.
 * Similar to other stacks but accounts for the swag grid layout.
 */
export const getSwagStackAutoPanTarget = (
  swagStack: CanvasSwagStackItem,
  viewportState: ViewportState,
  windowWidth: number,
  windowHeight: number,
  fanConfig: FanConfig = DEFAULT_FAN_CONFIG,
  layout: CanvasLayout = DESKTOP_CANVAS_LAYOUT
): { x: number; y: number; scale: number } | null => {
  const { bounds: expandedBbox, contentBounds } =
    getSwagStackExpandedBoundingBox(swagStack, fanConfig, layout.swag);
  if (layout.compact) {
    return getCompactRevealTarget(
      swagStack.position,
      contentBounds,
      viewportState.scale,
      windowWidth,
      layout.autoPanMargin
    );
  }

  // Get current visible viewport in canvas coordinates
  const visibleViewport = getVisibleViewport(
    viewportState,
    windowWidth,
    windowHeight
  );

  if (
    !doesExpandedContentOverflow(
      swagStack.position,
      expandedBbox,
      visibleViewport
    )
  ) {
    return null;
  }

  const canCenter = canCenterContent(
    expandedBbox,
    viewportState.scale,
    windowWidth,
    windowHeight,
    AUTO_PAN_MARGIN
  );

  const marginTransform = calculateMarginTransform(
    swagStack.position,
    viewportState.scale,
    AUTO_PAN_MARGIN
  );

  const centeredTransform = calculateCenteredTransform(
    swagStack.position,
    expandedBbox,
    viewportState.scale,
    windowWidth,
    windowHeight
  );

  const result = {
    scale: viewportState.scale,
    x: canCenter.horizontal ? centeredTransform.x : marginTransform.x,
    y:
      canCenter.horizontal && canCenter.vertical
        ? centeredTransform.y
        : marginTransform.y,
  };

  return result;
};
