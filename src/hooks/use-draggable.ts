import { useCallback, useEffect, useRef, useState } from "react";
import type { Position } from "@/types/canvas";
import { type DragInput, getDragStart } from "./use-draggable-input";
import { useDragEndHandlers } from "./use-draggable-end";
import { useDragMove } from "./use-draggable-move";
import { useDragListeners } from "./use-draggable-listeners";

interface UseDraggableOptions {
  position: Position;
  scale: number;
  onDragStart?: () => void;
  onDragEnd?: (position: Position) => void;
  disabled?: boolean;
  clickThreshold?: number;
}

export const useDraggable = ({
  position,
  scale,
  onDragStart,
  onDragEnd,
  disabled = false,
  clickThreshold = 6,
}: UseDraggableOptions) => {
  const [isDragging, setIsDragging] = useState(false);
  /** True only once pointer travel crosses `clickThreshold` (not a plain click). */
  const [isDragged, setIsDragged] = useState(false);
  const [dragOffset, setDragOffset] = useState<Position>({ x: 0, y: 0 });
  const didDragRef = useRef<boolean>(false);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragInputRef = useRef<DragInput | null>(null);
  const dragOffsetRef = useRef<Position>({ x: 0, y: 0 });
  const pendingOffsetRef = useRef<Position | null>(null);
  const rafRef = useRef<number | null>(null);
  const options = {
    position,
    scale,
    onDragStart,
    onDragEnd,
    disabled,
    clickThreshold,
  };
  const latestOptionsRef = useRef(options);
  latestOptionsRef.current = options;

  const finishDrag = useCallback(
    (suppressClick = false, updateState = true) => {
      if (!(isDraggingRef.current && dragStartPosRef.current)) {
        return;
      }

      isDraggingRef.current = false;
      const latestOptions = latestOptionsRef.current;
      const finalOffset = pendingOffsetRef.current ?? dragOffsetRef.current;
      const finalPosition = {
        x: latestOptions.position.x + finalOffset.x,
        y: latestOptions.position.y + finalOffset.y,
      };

      if (suppressClick) {
        didDragRef.current = true;
      }

      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      dragStartPosRef.current = null;
      dragInputRef.current = null;
      pendingOffsetRef.current = null;
      dragOffsetRef.current = { x: 0, y: 0 };

      if (updateState) {
        setIsDragging(false);
        setIsDragged(false);
        setDragOffset({ x: 0, y: 0 });
      }

      latestOptions.onDragEnd?.(finalPosition);
    },
    []
  );

  const handleMouseDown = useCallback(
    (event: React.MouseEvent | React.TouchEvent) => {
      const latestOptions = latestOptionsRef.current;
      if (latestOptions.disabled || isDraggingRef.current) {
        return;
      }

      const target = event.target as HTMLElement;
      if (target.closest(".no-drag")) {
        return;
      }

      const start = getDragStart(event);
      if (!start) {
        return;
      }
      const { input, clientX, clientY } = start;

      event.stopPropagation();
      isDraggingRef.current = true;
      dragInputRef.current = input;
      dragStartPosRef.current = { x: clientX, y: clientY };
      didDragRef.current = false;
      pendingOffsetRef.current = null;
      dragOffsetRef.current = { x: 0, y: 0 };

      setIsDragging(true);
      setIsDragged(false);
      setDragOffset({ x: 0, y: 0 });
      latestOptions.onDragStart?.();
    },
    []
  );

  const handleMove = useDragMove({
    dragInputRef,
    dragOffsetRef,
    dragStartPosRef,
    didDragRef,
    finishDrag,
    isDraggingRef,
    latestOptionsRef,
    pendingOffsetRef,
    rafRef,
    setDragOffset,
    setIsDragged,
  });

  const { handleBlur, handleMouseUp, handleTouchCancel, handleTouchEnd } =
    useDragEndHandlers({ dragInputRef, finishDrag });

  useDragListeners({
    dragInputRef,
    handleBlur,
    handleMouseUp,
    handleMove,
    handleTouchCancel,
    handleTouchEnd,
    isDragging,
  });

  useEffect(() => {
    if (disabled) {
      finishDrag(true);
    }
  }, [disabled, finishDrag]);

  useEffect(
    () => () => {
      finishDrag(true, false);
    },
    [finishDrag]
  );

  return {
    isDragging,
    isDragged,
    didDragRef,
    handleMouseDown,
    currentPosition: {
      x: position.x + dragOffset.x,
      y: position.y + dragOffset.y,
    },
  };
};
