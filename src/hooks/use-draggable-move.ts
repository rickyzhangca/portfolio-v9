import { type RefObject, useCallback } from "react";
import type { Position } from "@/types/canvas";
import { type DragInput, getDragPoint } from "./use-draggable-input";

interface DragMoveOptions {
  didDragRef: RefObject<boolean>;
  dragInputRef: RefObject<DragInput | null>;
  dragOffsetRef: RefObject<Position>;
  dragStartPosRef: RefObject<{ x: number; y: number } | null>;
  finishDrag: (suppressClick?: boolean, updateState?: boolean) => void;
  isDraggingRef: RefObject<boolean>;
  latestOptionsRef: RefObject<{
    clickThreshold: number;
    disabled: boolean;
    scale: number;
  }>;
  pendingOffsetRef: RefObject<Position | null>;
  rafRef: RefObject<number | null>;
  setDragOffset: (offset: Position) => void;
  setIsDragged: (dragged: boolean) => void;
}

export const useDragMove = ({
  didDragRef,
  dragInputRef,
  dragOffsetRef,
  dragStartPosRef,
  finishDrag,
  isDraggingRef,
  latestOptionsRef,
  pendingOffsetRef,
  rafRef,
  setDragOffset,
  setIsDragged,
}: DragMoveOptions) =>
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs and setters are stable and read at call time
  useCallback(
    (event: MouseEvent | TouchEvent) => {
      const input = dragInputRef.current;
      const startPosition = dragStartPosRef.current;
      if (!(isDraggingRef.current && input && startPosition)) {
        return;
      }

      const latestOptions = latestOptionsRef.current;
      if (latestOptions.disabled) {
        finishDrag(true);
        return;
      }

      const point = getDragPoint(event, input);
      if (!point) {
        return;
      }
      const { clientX, clientY } = point;

      const rawDeltaX = clientX - startPosition.x;
      const rawDeltaY = clientY - startPosition.y;
      if (!didDragRef.current) {
        const crossed =
          Math.hypot(rawDeltaX, rawDeltaY) >= latestOptions.clickThreshold;
        didDragRef.current = crossed;
        if (crossed) {
          setIsDragged(true);
        }
      }

      const offset = {
        x: rawDeltaX / latestOptions.scale,
        y: rawDeltaY / latestOptions.scale,
      };
      pendingOffsetRef.current = offset;

      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          if (!isDraggingRef.current) {
            return;
          }

          const pendingOffset = pendingOffsetRef.current;
          if (pendingOffset) {
            dragOffsetRef.current = pendingOffset;
            setDragOffset(pendingOffset);
          }
        });
      }
    },
    [finishDrag]
  );
