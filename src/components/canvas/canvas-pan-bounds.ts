import { getInteractionPolicy } from "@/cards/registry";
import type { useCanvasInteractions } from "@/hooks/use-canvas-interactions";
import type { useCanvasViewport } from "@/hooks/use-canvas-viewport";
import type { CanvasLayout } from "@/lib/canvas-layout";
import type { FanConfig } from "@/lib/fan";
import { getCompactPanBounds } from "@/lib/pan-bounds";
import type { CanvasState } from "@/types/canvas";

/** The phone camera's bounds for what the scene shows right now. */
export const getScenePanBounds = (
  state: CanvasState,
  fanConfig: FanConfig,
  interaction: ReturnType<typeof useCanvasInteractions>,
  layout: CanvasLayout,
  viewport: ReturnType<typeof useCanvasViewport>
) =>
  getCompactPanBounds({
    expandedStackId: state.expandedStackId,
    fanConfig,
    focusedItemId: state.focusedItemId,
    funContentHeights: interaction.getContentHeights(),
    getFocusScale: (item) =>
      getInteractionPolicy(item.card.kind).focusScale ?? 1,
    items: state.items,
    layout,
    stackPages: interaction.stackPages,
    viewport: {
      height: window.innerHeight,
      scale: viewport.viewportRef.current.scale,
      width: window.innerWidth,
    },
  });
