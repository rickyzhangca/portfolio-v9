import type { PointerEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { computeMagneticLift, type IconLiftEffect } from "@/lib/magnetic-lift";
import { readPop } from "./fun-project-helpers";
import { useKeycapPress } from "./fun-project-keycap-press";

// Hover lift, press state and click detection for the keycaps; the card
// wires the handlers it returns onto the desk and each icon.
export const useKeycapInteraction = (
  onSelectProject:
    | ((
        index: number,
        origin: { x: number; y: number },
        keycapRect: DOMRect,
        trigger: HTMLElement
      ) => void)
    | undefined,
  mossWorldOpen: boolean | undefined
) => {
  const iconRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const iconRefCallbacksRef = useRef(
    new Map<number, (el: HTMLDivElement | null) => void>()
  );
  const [liftEffects, setLiftEffects] = useState<Map<number, IconLiftEffect>>(
    new Map()
  );
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);
  const pressStartRef = useRef<{
    index: number;
    x: number;
    y: number;
  } | null>(null);

  const rafRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<{ x: number; y: number } | null>(null);

  const {
    clearPressed,
    handleTilePointerDown,
    handleTilePointerLeave,
    handleTilePointerUp,
  } = useKeycapPress({
    onSelectProject,
    pressedIndex,
    pressStartRef,
    setPressedIndex,
  });
  const popAt = useCallback(
    (index: number) => readPop(iconRefs.current.get(index)),
    []
  );

  // Clear hover lift & pressed state while Sky covers the desk so keycaps are
  // already cleanly at rest before Descent reveals the desk again.
  useEffect(() => {
    if (!mossWorldOpen) {
      return;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pendingPointerRef.current = null;
    pressStartRef.current = null;
    setLiftEffects(new Map());
    setPressedIndex(null);
  }, [mossWorldOpen]);

  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      pendingPointerRef.current = { x: event.clientX, y: event.clientY };
      // RAF-throttle layout reads and state updates to once per frame.
      if (rafRef.current !== null) {
        return;
      }
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const pointer = pendingPointerRef.current;
        if (!pointer) {
          return;
        }
        pendingPointerRef.current = null;
        // Measured each frame, never cached: the camera pans and zooms the
        // card, and the icons mount scaled to nothing for the entrance.
        // Tiles are not moved by their own lift, so lifting cannot feed back.
        const iconRects = new Map<number, DOMRect>();
        for (const [index, element] of iconRefs.current.entries()) {
          iconRects.set(index, element.getBoundingClientRect());
        }
        setLiftEffects(computeMagneticLift(pointer.x, pointer.y, iconRects));
      });
    },
    []
  );

  const handlePointerLeave = useCallback(() => {
    // Cancel any pending RAF update
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pendingPointerRef.current = null;
    pressStartRef.current = null;
    setLiftEffects(new Map());
    setPressedIndex(null);
  }, []);

  const getIconRef = useCallback((index: number) => {
    let callback = iconRefCallbacksRef.current.get(index);
    if (!callback) {
      callback = (el: HTMLDivElement | null) => {
        if (el) {
          iconRefs.current.set(index, el);
        } else {
          iconRefs.current.delete(index);
        }
      };
      iconRefCallbacksRef.current.set(index, callback);
    }
    return callback;
  }, []);

  return {
    clearPressed,
    getIconRef,
    handlePointerLeave,
    handlePointerMove,
    handleTilePointerDown,
    handleTilePointerLeave,
    handleTilePointerUp,
    popAt,
    liftEffects,
    pressedIndex,
  };
};
