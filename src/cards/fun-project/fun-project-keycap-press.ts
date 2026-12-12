import type { Dispatch, PointerEvent, RefObject, SetStateAction } from "react";
import { useCallback, useEffect } from "react";
import { KEYCAP_CLICK_MOVE_THRESHOLD_PX } from "./fun-project-helpers";

interface PressStart {
  index: number;
  x: number;
  y: number;
}

// Press state for the keycaps: which one is held, and whether a release over
// the same one was a click rather than a drag.
export const useKeycapPress = ({
  onSelectProject,
  pressedIndex,
  pressStartRef,
  setPressedIndex,
}: {
  onSelectProject:
    | ((
        index: number,
        origin: { x: number; y: number },
        keycapRect: DOMRect,
        trigger: HTMLElement
      ) => void)
    | undefined;
  pressedIndex: number | null;
  pressStartRef: RefObject<PressStart | null>;
  setPressedIndex: Dispatch<SetStateAction<number | null>>;
}) => {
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
  }, [pressedIndex, pressStartRef, setPressedIndex]);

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
    [setPressedIndex, pressStartRef]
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
    [onSelectProject, pressStartRef.current, pressStartRef, setPressedIndex]
  );

  const clearPressed = useCallback(() => {
    pressStartRef.current = null;
    setPressedIndex(null);
  }, [pressStartRef, setPressedIndex]);

  const handleTilePointerLeave = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const index = Number(event.currentTarget.dataset.keycapIndex);
      if (pressStartRef.current?.index === index) {
        pressStartRef.current = null;
      }
      setPressedIndex((current) => (current === index ? null : current));
    },
    [setPressedIndex, pressStartRef.current?.index, pressStartRef]
  );

  return {
    clearPressed,
    handleTilePointerDown,
    handleTilePointerLeave,
    handleTilePointerUp,
  };
};
