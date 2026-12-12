import { type RefObject, useCallback } from "react";
import {
  type DragInput,
  getTouchById,
  isOtherTouchEnding,
} from "./use-draggable-input";

interface DragEndOptions {
  dragInputRef: RefObject<DragInput | null>;
  finishDrag: (suppressClick?: boolean, updateState?: boolean) => void;
}

export const useDragEndHandlers = ({
  dragInputRef,
  finishDrag,
}: DragEndOptions) => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the ref is stable and read at call time
  const handleMouseUp = useCallback(() => {
    if (dragInputRef.current?.type === "mouse") {
      finishDrag();
    }
  }, [finishDrag]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the ref is stable and read at call time
  const handleTouchEnd = useCallback(
    (event: TouchEvent) => {
      const input = dragInputRef.current;
      if (input?.type !== "touch") {
        return;
      }

      if (isOtherTouchEnding(event, input.identifier)) {
        return;
      }

      if (getTouchById(event.touches, input.identifier)) {
        return;
      }

      finishDrag();
    },
    [finishDrag]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: the ref is stable and read at call time
  const handleTouchCancel = useCallback(
    (event: TouchEvent) => {
      const input = dragInputRef.current;
      if (input?.type !== "touch") {
        return;
      }

      if (isOtherTouchEnding(event, input.identifier)) {
        return;
      }

      finishDrag(true);
    },
    [finishDrag]
  );

  const handleBlur = useCallback(() => {
    finishDrag(true);
  }, [finishDrag]);

  return { handleBlur, handleMouseUp, handleTouchCancel, handleTouchEnd };
};
