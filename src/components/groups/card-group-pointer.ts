"use no memo";

import {
  type Dispatch,
  type KeyboardEvent,
  type MutableRefObject,
  type PointerEvent,
  type SetStateAction,
  useCallback,
  useRef,
} from "react";
import { AnalyticsEvents, track } from "@/lib/analytics";
import type { CanvasStackItem } from "@/types/canvas";
import { COVER_OPEN_BURST_MS } from "./card-group-constants";

interface CoverPointerHandlersOptions {
  isExpanded: boolean;
  onToggleExpanded: () => void;
  releaseFlingTimerRef: MutableRefObject<number>;
  setCoverPressed: Dispatch<SetStateAction<boolean>>;
  setIsCoverFlung: Dispatch<SetStateAction<boolean>>;
  setIsPeeking: Dispatch<SetStateAction<boolean>>;
  stack: CanvasStackItem;
  wasOpenedByPressRef: MutableRefObject<boolean>;
}

export function useCoverPointerHandlers({
  isExpanded,
  onToggleExpanded,
  releaseFlingTimerRef,
  setCoverPressed,
  setIsCoverFlung,
  setIsPeeking,
  stack,
  wasOpenedByPressRef,
}: CoverPointerHandlersOptions) {
  const coverPointerDownRef = useRef<{
    clientX: number;
    clientY: number;
  } | null>(null);

  const handleCoverPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest(".no-drag")) {
        coverPointerDownRef.current = null;
        return;
      }

      if (e.button !== 0) {
        coverPointerDownRef.current = null;
        return;
      }

      coverPointerDownRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
      };
      setCoverPressed(true);
    },
    [setCoverPressed]
  );

  const handleCoverPointerUp = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const start = coverPointerDownRef.current;
      coverPointerDownRef.current = null;
      setCoverPressed(false);

      if (!start) {
        return;
      }

      const moved = Math.hypot(
        e.clientX - start.clientX,
        e.clientY - start.clientY
      );

      // Treat as a click only when the pointer didn't move (pan/drag should not toggle).
      if (moved < 6) {
        if (!isExpanded) {
          // The press lets go before the folder reports open: stay wide
          // across that gap instead of dipping toward the hover pose.
          wasOpenedByPressRef.current = true;
          setIsCoverFlung(true);
          window.clearTimeout(releaseFlingTimerRef.current);
          releaseFlingTimerRef.current = window.setTimeout(
            () => setIsCoverFlung(false),
            COVER_OPEN_BURST_MS
          );
          track(AnalyticsEvents.STACK_EXPAND, {
            item_count: stack.stack.length,
            stack_type: stack.id,
          });
        }
        onToggleExpanded();
      }
    },
    [
      isExpanded,
      onToggleExpanded,
      releaseFlingTimerRef,
      setCoverPressed,
      setIsCoverFlung,
      stack.id,
      stack.stack.length,
      wasOpenedByPressRef,
    ]
  );

  const handleCoverKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (
        event.target === event.currentTarget &&
        (event.key === "Enter" || event.key === " ")
      ) {
        event.preventDefault();
        onToggleExpanded();
      }
    },
    [onToggleExpanded]
  );
  const handleCoverPointerCancel = useCallback(() => {
    setIsPeeking(false);
    setCoverPressed(false);
    coverPointerDownRef.current = null;
  }, [setCoverPressed, setIsPeeking]);

  return {
    handleCoverKeyDown,
    handleCoverPointerCancel,
    handleCoverPointerDown,
    handleCoverPointerUp,
  };
}
