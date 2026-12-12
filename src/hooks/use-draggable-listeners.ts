"use no memo";

import { type RefObject, useEffect } from "react";
import type { DragInput } from "./use-draggable-input";

interface DragListeners {
  dragInputRef: RefObject<DragInput | null>;
  handleBlur: () => void;
  handleMouseUp: () => void;
  handleMove: (event: MouseEvent | TouchEvent) => void;
  handleTouchCancel: (event: TouchEvent) => void;
  handleTouchEnd: (event: TouchEvent) => void;
  isDragging: boolean;
}

export const useDragListeners = ({
  dragInputRef,
  handleBlur,
  handleMouseUp,
  handleMove,
  handleTouchCancel,
  handleTouchEnd,
  isDragging,
}: DragListeners) => {
  useEffect(() => {
    if (!isDragging) {
      return;
    }

    window.addEventListener("blur", handleBlur);
    if (dragInputRef.current?.type === "touch") {
      window.addEventListener("touchmove", handleMove);
      window.addEventListener("touchend", handleTouchEnd);
      window.addEventListener("touchcancel", handleTouchCancel);

      return () => {
        window.removeEventListener("blur", handleBlur);
        window.removeEventListener("touchmove", handleMove);
        window.removeEventListener("touchend", handleTouchEnd);
        window.removeEventListener("touchcancel", handleTouchCancel);
      };
    }

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [
    dragInputRef,
    isDragging,
    handleMove,
    handleMouseUp,
    handleTouchEnd,
    handleTouchCancel,
    handleBlur,
  ]);
};
