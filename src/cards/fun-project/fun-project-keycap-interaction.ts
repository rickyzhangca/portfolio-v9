"use no memo";

import type { PointerEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { computeMagneticLift, type IconLiftEffect } from "@/lib/magnetic-lift";
import type { FunProjectCardProps } from "./fun-project-card";
import {
  getKeycapRef,
  KEYCAP_CLICK_MOVE_THRESHOLD_PX,
  readPop,
} from "./fun-project-helpers";

// Hover lift, press state and click detection for the keycaps; the card
// wires the handlers it returns onto the desk and each icon.
export const useKeycapInteraction = (
  onSelectProject: FunProjectCardProps["onSelectProject"],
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

  useEffect(() => {
    if (pressedIndex === null) {
      return;
    }
    const clear = () => {
      pressStartRef.current = null;
      setPressedIndex(null);
    };
    window.addEventListener("pointerup", clear, { passive: true });
    window.addEventListener("pointercancel", clear, { passive: true });
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("pointerup", clear);
      window.removeEventListener("pointercancel", clear);
      window.removeEventListener("blur", clear);
    };
  }, [pressedIndex]);

  const handleTilePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }
      const index = Number(event.currentTarget.dataset.keycapIndex);
      if (!Number.isNaN(index)) {
        pressStartRef.current = {
          index,
          x: event.clientX,
          y: event.clientY,
        };
        setPressedIndex(index);
      }
    },
    []
  );

  const handleTilePointerUp = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const start = pressStartRef.current;
      pressStartRef.current = null;
      setPressedIndex(null);
      if (!(start && onSelectProject)) {
        return;
      }
      const index = Number(event.currentTarget.dataset.keycapIndex);
      if (Number.isNaN(index) || start.index !== index) {
        return;
      }
      const moved = Math.hypot(
        event.clientX - start.x,
        event.clientY - start.y
      );
      if (moved < KEYCAP_CLICK_MOVE_THRESHOLD_PX) {
        const rect = event.currentTarget.getBoundingClientRect();
        onSelectProject(
          index,
          {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          },
          rect,
          event.currentTarget
        );
      }
    },
    [onSelectProject]
  );

  const clearPressed = useCallback(() => {
    pressStartRef.current = null;
    setPressedIndex(null);
  }, []);

  const handleTilePointerLeave = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const index = Number(event.currentTarget.dataset.keycapIndex);
      if (pressStartRef.current?.index === index) {
        pressStartRef.current = null;
      }
      setPressedIndex((current) => (current === index ? null : current));
    },
    []
  );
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

  const getIconRef = useCallback(
    (index: number) =>
      getKeycapRef(index, iconRefs.current, iconRefCallbacksRef.current),
    []
  );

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
