import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockMouseEvent,
  createTouch,
  createTouchStartEvent,
  dispatchTouchEvent,
  flushRaf,
  installRafMocks,
  rafCallbacks,
} from "./use-draggable-test-support";
import { useDraggable } from "./use-draggable";

describe("useDraggable", () => {
  beforeEach(() => {
    installRafMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses pending movement and cancels RAF when a drag ends", () => {
    const onDragEnd = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 3, y: 4 },
        scale: 1,
        onDragEnd,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });
    act(() => {
      window.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 120, clientY: 115 })
      );
    });
    expect(rafCallbacks.size).toBe(1);

    act(() => {
      window.dispatchEvent(new MouseEvent("mouseup"));
    });

    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith({ x: 23, y: 19 });
    expect(rafCallbacks.size).toBe(0);
  });

  it("tracks the active touch and ignores unrelated touchend events", () => {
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
        createTouchStartEvent([createTouch(7, 100, 100)])
      );
    });
    act(() => {
      dispatchTouchEvent(
        "touchmove",
        [createTouch(8, 800, 800), createTouch(7, 120, 115)],
        [createTouch(7, 120, 115)]
      );
      flushRaf();
    });
    expect(result.current.currentPosition).toEqual({ x: 20, y: 15 });

    act(() => {
      dispatchTouchEvent(
        "touchend",
        [createTouch(7, 120, 115)],
        [createTouch(8, 800, 800)]
      );
    });
    expect(result.current.isDragging).toBe(true);
    expect(onDragEnd).not.toHaveBeenCalled();

    act(() => {
      dispatchTouchEvent("touchend", [], [createTouch(7, 120, 115)]);
    });
    expect(result.current.isDragging).toBe(false);
    expect(onDragEnd).toHaveBeenCalledWith({ x: 20, y: 15 });
  });

  it("finishes touchcancel once and suppresses click activation", () => {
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
        createTouchStartEvent([createTouch(3, 100, 100)])
      );
    });
    act(() => {
      dispatchTouchEvent(
        "touchmove",
        [createTouch(3, 105, 100)],
        [createTouch(3, 105, 100)]
      );
    });
    act(() => {
      dispatchTouchEvent("touchcancel", [], [createTouch(3, 105, 100)]);
      dispatchTouchEvent("touchend", [], [createTouch(3, 105, 100)]);
    });

    expect(result.current.isDragging).toBe(false);
    expect(result.current.didDragRef.current).toBe(true);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith({ x: 5, y: 0 });
  });

  it("finishes an active drag on window blur", () => {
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
      window.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 110, clientY: 100 })
      );
      window.dispatchEvent(new Event("blur"));
    });

    expect(result.current.isDragging).toBe(false);
    expect(result.current.didDragRef.current).toBe(true);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith({ x: 10, y: 0 });
  });
});
