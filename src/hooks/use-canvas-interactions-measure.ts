import { useCallback, useRef } from "react";
import { getFunStackAutoPanTarget } from "@/lib/auto-pan";
import type { CanvasLayout } from "@/lib/canvas-layout";
import type { CanvasState, ViewportState } from "@/types/canvas";
import type { InteractionRefs } from "./use-canvas-interactions-types";

interface MeasureOptions
  extends Pick<InteractionRefs, "pendingLayoutRef" | "preStackViewportRef"> {
  isLocked: boolean;
  layout: CanvasLayout;
  panTo: (target: ViewportState) => void;
  state: CanvasState;
}

export const useCanvasContentMeasure = ({
  isLocked,
  layout,
  panTo,
  pendingLayoutRef,
  preStackViewportRef,
  state,
}: MeasureOptions) => {
  const contentHeightsRef = useRef<Record<string, number>>({});
  const getContentHeights = useCallback(() => contentHeightsRef.current, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are stable and read at call time
  const measureContentLayout = useCallback(
    (id: string, height: number) => {
      // Remembered even when no camera correction follows: it bounds scrolling.
      contentHeightsRef.current[id] = height;
      const pending = pendingLayoutRef.current;
      if (pending?.id !== id || state.expandedStackId !== id) {
        return;
      }
      pendingLayoutRef.current = null;
      const item = state.items.get(id);
      if (isLocked || item?.kind !== "funstack") {
        return;
      }
      // Use the requested destination, not an intermediate animation frame.
      const current = pending.viewport;
      const target = getFunStackAutoPanTarget(
        item,
        current,
        window.innerWidth,
        window.innerHeight,
        height,
        layout
      );
      // Refine once per expansion, never continuously follow late media changes.
      if (
        target &&
        (Math.abs(target.x - current.positionX) > 1 ||
          Math.abs(target.y - current.positionY) > 1)
      ) {
        preStackViewportRef.current ??= { ...current };
        panTo({
          positionX: target.x,
          positionY: target.y,
          scale: target.scale,
        });
      }
    },
    [isLocked, layout, panTo, state.expandedStackId, state.items]
  );

  return { getContentHeights, measureContentLayout };
};
