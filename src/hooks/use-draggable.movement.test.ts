import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockMouseEvent,
  createMockTouchEvent,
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

  it("calls onDragEnd with final position on mouse up", () => {
    const onDragEnd = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        onDragEnd,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });

    act(() => {
      const moveEvent = new MouseEvent("mousemove", {
        clientX: 150,
        clientY: 150,
      });
      window.dispatchEvent(moveEvent);
    });

    act(() => {
      const upEvent = new MouseEvent("mouseup");
      window.dispatchEvent(upEvent);
    });

    expect(onDragEnd).toHaveBeenCalledWith({ x: 50, y: 50 });
  });

  it("respects custom click threshold", () => {
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        clickThreshold: 20,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });

    act(() => {
      const moveEvent = new MouseEvent("mousemove", {
        clientX: 110,
        clientY: 100,
      });
      window.dispatchEvent(moveEvent);
    });

    expect(result.current.didDragRef.current).toBe(false);
  });

  it("marks as dragged when movement exceeds threshold", () => {
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        clickThreshold: 6,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });

    act(() => {
      const moveEvent = new MouseEvent("mousemove", {
        clientX: 110,
        clientY: 100,
      });
      window.dispatchEvent(moveEvent);
    });

    expect(result.current.didDragRef.current).toBe(true);
  });

  it("handles touch events", () => {
    const onDragStart = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        onDragStart,
      })
    );

    act(() => {
      result.current.handleMouseDown(
        createMockTouchEvent([{ clientX: 100, clientY: 100 }])
      );
    });

    expect(result.current.isDragging).toBe(true);
    expect(onDragStart).toHaveBeenCalled();
  });

  it("cleans up event listeners on unmount", () => {
    const removeEventListenerSpy = vi.spyOn(window, "removeEventListener");
    const { result, unmount } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });

    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalled();
  });

  it("does not update position when not dragging", () => {
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 100, y: 100 },
        scale: 1,
      })
    );

    act(() => {
      const moveEvent = new MouseEvent("mousemove", {
        clientX: 200,
        clientY: 200,
      });
      window.dispatchEvent(moveEvent);
    });

    expect(result.current.currentPosition).toEqual({ x: 100, y: 100 });
  });
});
