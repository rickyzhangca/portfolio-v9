import { useCallback, useEffect, useRef } from "react";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { useOutsideClick } from "@/hooks/use-outside-click";
import { AnalyticsEvents, track } from "@/lib/analytics";
import type { CanvasState, ViewportState } from "@/types/canvas";
import type { InteractionRefs } from "./use-canvas-interactions-types";

/** How long the street map folds in place before the camera returns. */
const STREETMAP_RETURN_DELAY_MS = 320;
/** How long the visible swag stickers tuck back before the camera returns. */
const SWAG_RETURN_CAMERA_DELAY_MS = 220;

interface ClosingOptions extends InteractionRefs {
  elementsRef: { current: Map<string, HTMLDivElement> };
  getViewport: () => ViewportState;
  isLocked: boolean;
  panTo: (target: ViewportState) => void;
  setExpandedStack: (id: string | null) => void;
  setFocusedItem: (id: string | null) => void;
  state: CanvasState;
}

export const useCanvasClosing = ({
  elementsRef,
  getViewport,
  isLocked,
  panTo,
  pendingLayoutRef,
  preFocusViewportRef,
  preStackViewportRef,
  setExpandedStack,
  setFocusedItem,
  state,
}: ClosingOptions) => {
  const isStreetmap = useCallback(
    (id: string | null) => {
      const item = id ? state.items.get(id) : undefined;
      return item?.kind === "single" && item.card.kind === "streetmap";
    },
    [state.items]
  );
  const isSwagStack = useCallback(
    (id: string | null) => {
      const item = id ? state.items.get(id) : undefined;
      return item?.kind === "swagstack";
    },
    [state.items]
  );
  const returnTimerRef = useRef(0);
  const cancelFocusReturn = useCallback(() => {
    window.clearTimeout(returnTimerRef.current);
    returnTimerRef.current = 0;
  }, []);
  useEffect(() => cancelFocusReturn, [cancelFocusReturn]);

  const scheduleCameraReturn = useCallback(
    (target: ViewportState, delayMs: number) => {
      const { positionX, positionY } = getViewport();
      returnTimerRef.current = window.setTimeout(() => {
        returnTimerRef.current = 0;
        const now = getViewport();
        if (
          Math.abs(now.positionX - positionX) < 2 &&
          Math.abs(now.positionY - positionY) < 2
        ) {
          panTo(target);
        }
      }, delayMs);
    },
    [getViewport, panTo]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are stable and read at call time
  const closeStack = useCallback(() => {
    pendingLayoutRef.current = null;
    const target = preStackViewportRef.current;
    preStackViewportRef.current = null;
    cancelFocusReturn();
    if (target && isSwagStack(state.expandedStackId)) {
      // Let the outer sticker wave dissolve in place before gliding the camera back.
      scheduleCameraReturn(target, SWAG_RETURN_CAMERA_DELAY_MS);
    } else if (target) {
      panTo(target);
    }
    setExpandedStack(null);
  }, [
    cancelFocusReturn,
    isSwagStack,
    panTo,
    scheduleCameraReturn,
    setExpandedStack,
    state.expandedStackId,
  ]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are stable and read at call time
  const closeFocus = useCallback(() => {
    const target = preFocusViewportRef.current;
    preFocusViewportRef.current = null;
    cancelFocusReturn();
    if (target && isStreetmap(state.focusedItemId)) {
      // The street map folds where it is held, then the camera carries the
      // booklet back as it drops; a camera that moved meanwhile stays put.
      scheduleCameraReturn(target, STREETMAP_RETURN_DELAY_MS);
    } else if (target) {
      panTo(target);
    }
    setFocusedItem(null);
  }, [
    cancelFocusReturn,
    isStreetmap,
    panTo,
    scheduleCameraReturn,
    setFocusedItem,
    state.focusedItemId,
  ]);

  useOutsideClick({
    // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are stable and read at call time
    getElement: useCallback(
      () => elementsRef.current.get(state.expandedStackId ?? ""),
      [state.expandedStackId]
    ),
    isActive: !!state.expandedStackId && !isLocked,
    onClickOutside: useCallback(() => {
      closeStack();
      track(AnalyticsEvents.STACK_CLOSE, {
        close_method: "outside_click",
        stack_type: state.expandedStackId,
      });
    }, [closeStack, state.expandedStackId]),
  });
  useOutsideClick({
    // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are stable and read at call time
    getElement: useCallback(
      () => elementsRef.current.get(state.focusedItemId ?? ""),
      [state.focusedItemId]
    ),
    isActive: !!state.focusedItemId && !isLocked,
    onClickOutside: closeFocus,
  });
  const trackFocus = useCallback(
    (id: string, opening: boolean) => {
      if (isStreetmap(id)) {
        track(AnalyticsEvents.STREETMAP_TOGGLE, {
          direction: opening ? "open" : "close",
        });
      } else {
        track(AnalyticsEvents.MACBOOK_ZOOM, {
          direction: opening ? "in" : "out",
        });
      }
    },
    [isStreetmap]
  );
  useEscapeKey({
    isActive: !!state.expandedStackId || !!state.focusedItemId,
    isLocked,
    onEscape: useCallback(() => {
      if (state.expandedStackId) {
        closeStack();
        track(AnalyticsEvents.KEYBOARD_ESCAPE, { context: "stack" });
      } else {
        closeFocus();
        track(AnalyticsEvents.KEYBOARD_ESCAPE, {
          context: isStreetmap(state.focusedItemId) ? "streetmap" : "macbook",
        });
      }
    }, [
      closeFocus,
      closeStack,
      isStreetmap,
      state.expandedStackId,
      state.focusedItemId,
    ]),
  });

  return {
    cancelFocusReturn,
    closeFocus,
    closeStack,
    isStreetmap,
    trackFocus,
  };
};
