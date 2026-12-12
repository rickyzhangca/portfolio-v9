import { useCallback, useState } from "react";
import { getAutoPanTarget, getSwagStackAutoPanTarget } from "@/lib/auto-pan";
import type { CanvasLayout } from "@/lib/canvas-layout";
import { getStackPage } from "@/lib/card-layout";
import type { FanConfig } from "@/lib/fan";
import type { CanvasState, ViewportState } from "@/types/canvas";
import type { InteractionRefs } from "./use-canvas-interactions-types";

interface StackOptions extends Pick<InteractionRefs, "preStackViewportRef"> {
  bringItemToFront: (id: string) => void;
  cancelFocusReturn: () => void;
  closeStack: () => void;
  fanConfig: FanConfig;
  getViewport: () => ViewportState;
  isLocked: boolean;
  layout: CanvasLayout;
  panTo: (target: ViewportState) => void;
  setExpandedStack: (id: string | null) => void;
  state: CanvasState;
}

export const useCanvasStack = ({
  bringItemToFront,
  cancelFocusReturn,
  closeStack,
  fanConfig,
  getViewport,
  isLocked,
  layout,
  panTo,
  preStackViewportRef,
  setExpandedStack,
  state,
}: StackOptions) => {
  const [stackPages, setStackPages] = useState<Record<string, number>>({});

  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are stable and read at call time
  const toggleExpanded = useCallback(
    (id: string) => {
      const item = state.items.get(id);
      if (isLocked || (item?.kind !== "stack" && item?.kind !== "swagstack")) {
        return;
      }
      cancelFocusReturn();
      if (state.expandedStackId === id) {
        closeStack();
        return;
      }
      const viewport = getViewport();
      const { innerWidth: width, innerHeight: height } = window;
      const target =
        item.kind === "stack"
          ? getAutoPanTarget(
              item,
              fanConfig,
              viewport,
              width,
              height,
              stackPages[id] ?? 0,
              layout
            )
          : getSwagStackAutoPanTarget(
              item,
              viewport,
              width,
              height,
              fanConfig,
              layout
            );
      bringItemToFront(id);
      setExpandedStack(id);
      if (target) {
        preStackViewportRef.current ??= { ...viewport };
        panTo({
          positionX: target.x,
          positionY: target.y,
          scale: target.scale,
        });
      }
    },
    [
      bringItemToFront,
      cancelFocusReturn,
      closeStack,
      fanConfig,
      getViewport,
      isLocked,
      layout,
      panTo,
      setExpandedStack,
      state.expandedStackId,
      state.items,
      stackPages,
    ]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are stable and read at call time
  const changePage = useCallback(
    (id: string, page: number) => {
      const item = state.items.get(id);
      if (isLocked || item?.kind !== "stack") {
        return;
      }
      const nextPage = getStackPage(item, page).page;
      setStackPages((previous) =>
        previous[id] === nextPage ? previous : { ...previous, [id]: nextPage }
      );
      const current = getViewport();
      const target = getAutoPanTarget(
        item,
        fanConfig,
        current,
        window.innerWidth,
        window.innerHeight,
        nextPage,
        layout
      );
      if (target) {
        preStackViewportRef.current ??= { ...current };
        panTo({
          positionX: target.x,
          positionY: target.y,
          scale: target.scale,
        });
      }
    },
    [fanConfig, getViewport, isLocked, layout, panTo, state.items]
  );

  return { changePage, stackPages, toggleExpanded };
};
