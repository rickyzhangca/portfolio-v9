import { type CanvasLayout, DESKTOP_CANVAS_LAYOUT } from "@/lib/canvas-layout";
import { getExpandedStackLayout, getStackPage } from "@/lib/card-layout";
import type { FanConfig } from "@/lib/fan";
import type { CanvasStackItem, ViewportState } from "@/types/canvas";
import {
  AUTO_PAN_MARGIN,
  calculateCenteredTransform,
  calculateMarginTransform,
  canCenterContent,
  doesExpandedContentOverflow,
  getCompactRevealTarget,
  getVisibleViewport,
} from "./auto-pan-geometry";

export { getExpandedContentBox } from "./auto-pan-content-box";
export {
  AUTO_PAN_DURATION_MS,
  AUTO_PAN_EASING,
  AUTO_PAN_MARGIN,
  type BoundingBox,
} from "./auto-pan-geometry";
export { getSwagStackAutoPanTarget } from "./auto-pan-swag";

/**
 * Main function that determines if auto-pan is needed and returns target transform.
 * Returns null if no pan needed, otherwise target transform {x, y, scale}.
 *
 * Strategy:
 * - If the expanded content fits within the viewport, center it
 * - If it doesn't fit, use "best effort" positioning at the margin
 * - Applies centering logic independently for horizontal and vertical axes
 */
export const getAutoPanTarget = (
  stack: CanvasStackItem,
  fanConfig: FanConfig,
  viewportState: ViewportState,
  windowWidth: number,
  windowHeight: number,
  page = 0,
  layout: CanvasLayout = DESKTOP_CANVAS_LAYOUT
): { x: number; y: number; scale: number } | null => {
  // Calculate bounding box of expanded content
  const expandedLayout = getExpandedStackLayout(
    stack.cover,
    getStackPage(stack, page).cards,
    fanConfig,
    layout.stackColumns
  );
  const expandedBbox = expandedLayout.bounds;
  if (layout.compact) {
    return getCompactRevealTarget(
      stack.position,
      expandedLayout.contentBounds,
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
    !doesExpandedContentOverflow(stack.position, expandedBbox, visibleViewport)
  ) {
    return null; // Content fits, no pan needed
  }

  const canCenter = canCenterContent(
    expandedBbox,
    viewportState.scale,
    windowWidth,
    windowHeight,
    AUTO_PAN_MARGIN
  );

  // Calculate both potential transforms
  const marginTransform = calculateMarginTransform(
    stack.position,
    viewportState.scale,
    AUTO_PAN_MARGIN
  );

  const centeredTransform = calculateCenteredTransform(
    stack.position,
    expandedBbox,
    viewportState.scale,
    windowWidth,
    windowHeight
  );

  // Use centered transform for axes that fit, margin transform for axes that don't
  const result = {
    scale: viewportState.scale,
    x: canCenter.horizontal ? centeredTransform.x : marginTransform.x,
    y: canCenter.vertical ? centeredTransform.y : marginTransform.y,
  };

  return result;
};
