import { useCallback, useEffect, useRef } from "react";
import { useCanvasSession } from "@/context/canvas-session";
import { AnalyticsEvents, track } from "@/lib/analytics";
import { type CanvasLayout, DESKTOP_CANVAS_LAYOUT } from "@/lib/canvas-layout";
import type { FanConfig } from "@/lib/fan";
import type { CanvasState, ViewportState } from "@/types/canvas";
import { useCanvasActivate } from "./use-canvas-interactions-activate";
import { useCanvasClosing } from "./use-canvas-interactions-closing";
import { useCanvasContentMeasure } from "./use-canvas-interactions-measure";
import { useCanvasStack } from "./use-canvas-interactions-stack";
import type {
  ActiveDocument,
  PendingLayout,
} from "./use-canvas-interactions-types";

export type { ActiveDocument } from "./use-canvas-interactions-types";
interface InteractionOptions {
  activeDocument: ActiveDocument;
  bringItemToFront: (id: string) => void;
  cancelPendingPan: () => void;
  fanConfig: FanConfig;
  getViewport: () => ViewportState;
  layout?: CanvasLayout;
  panTo: (target: ViewportState) => void;
  setActiveDocument: (document: ActiveDocument) => void;
  setExpandedStack: (id: string | null) => void;
  setFocusedItem: (id: string | null) => void;
  state: CanvasState;
}

export const useCanvasInteractions = ({
  state,
  activeDocument,
  setActiveDocument,
  fanConfig,
  getViewport,
  layout = DESKTOP_CANVAS_LAYOUT,
  panTo,
  cancelPendingPan,
  bringItemToFront,
  setExpandedStack,
  setFocusedItem,
}: InteractionOptions) => {
  const session = useCanvasSession();
  const elementsRef = useRef(new Map<string, HTMLDivElement>());
  const preStackViewportRef = useRef<ViewportState | null>(null);
  const preFocusViewportRef = useRef<ViewportState | null>(null);
  const pendingLayoutRef = useRef<PendingLayout | null>(null);
  const isLocked =
    activeDocument !== null || session.articleOpen || !session.canvasVisible;

  const cancelLayoutCorrection = useCallback(() => {
    pendingLayoutRef.current = null;
    cancelPendingPan();
  }, [cancelPendingPan]);

  useEffect(() => {
    window.addEventListener("resize", cancelLayoutCorrection);
    return () => window.removeEventListener("resize", cancelLayoutCorrection);
  }, [cancelLayoutCorrection]);

  const registerElement = useCallback(
    (id: string, element: HTMLDivElement | null) => {
      if (element) {
        elementsRef.current.set(id, element);
      } else {
        elementsRef.current.delete(id);
      }
    },
    []
  );

  /** The camera centred on a single item at the current zoom. */
  const getFocusViewport = useCallback(
    (id: string): ViewportState | null => {
      const item = state.items.get(id);
      if (item?.kind !== "single") {
        return null;
      }
      const { scale } = getViewport();
      return {
        positionX:
          window.innerWidth / 2 -
          (item.position.x + (item.card.size.width ?? 0) / 2) * scale,
        positionY:
          window.innerHeight / 2 -
          (item.position.y + (item.card.size.height ?? 360) / 2) * scale,
        scale,
      };
    },
    [getViewport, state.items]
  );

  const { cancelFocusReturn, closeFocus, closeStack, trackFocus } =
    useCanvasClosing({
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
    });

  const activate = useCanvasActivate({
    bringItemToFront,
    cancelFocusReturn,
    closeFocus,
    getFocusViewport,
    getViewport,
    isLocked,
    panTo,
    pendingLayoutRef,
    preFocusViewportRef,
    session,
    setActiveDocument,
    setFocusedItem,
    state,
    trackFocus,
  });

  const { changePage, stackPages, toggleExpanded } = useCanvasStack({
    bringItemToFront,
    cancelFocusReturn,
    closeStack,
    fanConfig,
    getViewport,
    isLocked,
    layout,
    panTo,
    pendingLayoutRef,
    preStackViewportRef,
    setExpandedStack,
    state,
  });

  const { getContentHeights, measureContentLayout } = useCanvasContentMeasure({
    isLocked,
    layout,
    panTo,
    pendingLayoutRef,
    preStackViewportRef,
    state,
  });

  /** Touch has no Escape key: closes whichever stack or focused card is open. */
  const closeActive = useCallback(() => {
    if (isLocked) {
      return;
    }
    if (state.expandedStackId) {
      closeStack();
      track(AnalyticsEvents.STACK_CLOSE, {
        close_method: "close_button",
        stack_type: state.expandedStackId,
      });
    } else if (state.focusedItemId) {
      closeFocus();
    }
  }, [
    closeFocus,
    closeStack,
    isLocked,
    state.expandedStackId,
    state.focusedItemId,
  ]);

  const clearReturnPositions = useCallback(() => {
    pendingLayoutRef.current = null;
    preStackViewportRef.current = null;
    preFocusViewportRef.current = null;
    cancelFocusReturn();
  }, [cancelFocusReturn]);
  const closeDocument = useCallback(
    () => setActiveDocument(null),
    [setActiveDocument]
  );

  return {
    activate,
    activeDocument,
    cancelLayoutCorrection,
    changePage,
    clearReturnPositions,
    closeActive,
    closeDocument,
    getContentHeights,
    getFocusViewport,
    isLocked,
    measureContentLayout,
    registerElement,
    stackPages,
    toggleExpanded,
  };
};
