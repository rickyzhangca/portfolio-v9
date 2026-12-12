"use no memo";

import { type PointerEvent as ReactPointerEvent, useCallback } from "react";
import { useCanvasSession } from "@/context/canvas-session";
import { useTogglePress } from "@/hooks/use-toggle-press";

interface FunCardPressOptions {
  cardButtonRef: React.RefObject<HTMLDivElement | null>;
  onToggleExpanded: () => void;
  openFirstStation: () => void;
}

export function useFunCardPress({
  cardButtonRef,
  onToggleExpanded,
  openFirstStation,
}: FunCardPressOptions) {
  const { openMossWorld } = useCanvasSession();
  const handleSelectProject = useCallback(
    (
      index: number,
      origin: { x: number; y: number },
      keycapRect: DOMRect,
      trigger: HTMLElement
    ) => {
      openMossWorld?.(
        index,
        origin,
        keycapRect,
        cardButtonRef.current ?? trigger
      );
    },
    [cardButtonRef, openMossWorld]
  );

  const togglePress = useTogglePress(
    openMossWorld ? openFirstStation : onToggleExpanded
  );
  const handleCardPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (
        openMossWorld &&
        event.target instanceof Element &&
        event.target.closest("[data-keycap-index]")
      ) {
        return;
      }
      togglePress.onPointerDown(event);
    },
    [openMossWorld, togglePress]
  );
  return { handleCardPointerDown, handleSelectProject, togglePress };
}
