import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockMouseEvent,
  createMockTouchEvent,
  flushRaf,
  installRafMocks,
} from "./use-draggable-test-support";
import { useDraggable } from "./use-draggable";

describe("useDraggable", () => {
  beforeEach(() => {
    installRafMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("handles touch move events", () => {
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
      })
    );

    act(() => {
      result.current.handleMouseDown(
        createMockTouchEvent([{ clientX: 100, clientY: 100 }])
      );
    });

    act(() => {
      const touchMoveEvent = new TouchEvent("touchmove", {
        touches: [
          { identifier: 0, clientX: 150, clientY: 150 } as unknown as Touch,
        ],
      } as TouchEventInit);
      window.dispatchEvent(touchMoveEvent);
    });

    act(() => {
      flushRaf();
    });

    expect(result.current.currentPosition.x).toBe(50);
  });

  it("handles touch end events", () => {
    const onDragEnd = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        onDragEnd,
      })
    );

    act(() => {
      result.current.handleMouseDown(
        createMockTouchEvent([{ clientX: 100, clientY: 100 }])
      );
    });

    act(() => {
      const touchEndEvent = new TouchEvent("touchend");
      window.dispatchEvent(touchEndEvent);
    });

    expect(onDragEnd).toHaveBeenCalled();
  });

  it("ignores a non-primary mouse button", () => {
    const onDragStart = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        onDragStart,
      })
    );
    const secondaryButtonEvent = {
      ...createMockMouseEvent(0, 0, 100, 100),
      button: 2,
    } as unknown as React.MouseEvent;

    act(() => {
      result.current.handleMouseDown(secondaryButtonEvent);
    });

    expect(result.current.isDragging).toBe(false);
    expect(onDragStart).not.toHaveBeenCalled();
  });

  it("uses the latest callback and position when ending a drag", () => {
    const oldOnDragEnd = vi.fn();
    const latestOnDragEnd = vi.fn();
    const { result, rerender } = renderHook(
      ({ position, onDragEnd }) =>
        useDraggable({ position, scale: 1, onDragEnd }),
      {
        initialProps: {
          position: { x: 0, y: 0 },
          onDragEnd: oldOnDragEnd,
        },
      }
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });
    act(() => {
      window.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 110, clientY: 100 })
      );
      flushRaf();
    });

    rerender({
      position: { x: 50, y: 25 },
      onDragEnd: latestOnDragEnd,
    });
    act(() => {
      window.dispatchEvent(new MouseEvent("mouseup"));
    });

    expect(oldOnDragEnd).not.toHaveBeenCalled();
    expect(latestOnDragEnd).toHaveBeenCalledWith({ x: 60, y: 25 });
  });
});
