"use no memo";

import { useEffect, useRef } from "react";
import { useDraggable } from "@/hooks/use-draggable";
import { AnalyticsEvents, track } from "@/lib/analytics";
import type { CanvasStackItem, Position } from "@/types/canvas";

interface StackDragOptions {
  dragDisabled: boolean;
  onBringToFront: () => void;
  onDragEnd?: () => void;
  onDragStart?: () => void;
  onPositionUpdate: (position: Position) => void;
  scale: number;
  stack: CanvasStackItem;
}

export function useStackDrag({
  dragDisabled,
  onBringToFront,
  onDragEnd,
  onDragStart,
  onPositionUpdate,
  scale,
  stack,
}: StackDragOptions) {
  const movedItemsRef = useRef<Set<string>>(new Set());
  const dragTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef<boolean>(false);
  // Cleanup timeout on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (dragTimeoutRef.current) {
        clearTimeout(dragTimeoutRef.current);
      }
    };
  }, []);

  return useDraggable({
    disabled: dragDisabled,
    onDragEnd: (finalPosition) => {
      onPositionUpdate(finalPosition);
      onDragEnd?.();
      if (!isMountedRef.current) {
        return;
      }

      // Track this item as moved
      movedItemsRef.current.add(stack.id);

      // Clear existing timeout
      if (dragTimeoutRef.current) {
        clearTimeout(dragTimeoutRef.current);
      }

      // Set new timeout to track rearrangement after user stops dragging
      dragTimeoutRef.current = setTimeout(() => {
        const count = movedItemsRef.current.size;
        if (count > 0) {
          track(AnalyticsEvents.CANVAS_REARRANGEMENT, { items_moved: count });
          movedItemsRef.current.clear();
        }
      }, 500);
    },
    onDragStart: () => {
      onBringToFront();
      onDragStart?.();
    },
    position: stack.position,
    scale,
  });
}
