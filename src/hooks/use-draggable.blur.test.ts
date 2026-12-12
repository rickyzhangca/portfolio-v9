import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { createElement, StrictMode } from "react";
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

  it("finishes a touch drag on window blur", () => {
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
        createTouchStartEvent([createTouch(12, 100, 100)])
      );
    });
    act(() => {
      dispatchTouchEvent(
        "touchmove",
        [createTouch(12, 110, 100)],
        [createTouch(12, 110, 100)]
      );
      window.dispatchEvent(new Event("blur"));
    });

    expect(result.current.isDragging).toBe(false);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith({ x: 10, y: 0 });
  });

  it("keeps global listeners stable while RAF updates drag position", () => {
    const addEventListenerSpy = vi.spyOn(window, "addEventListener");
    const removeEventListenerSpy = vi.spyOn(window, "removeEventListener");
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });
    act(() => {
      window.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 120, clientY: 100 })
      );
      flushRaf();
    });

    expect(
      addEventListenerSpy.mock.calls.filter(([type]) => type === "mousemove")
    ).toHaveLength(1);
    expect(
      removeEventListenerSpy.mock.calls.filter(([type]) => type === "mousemove")
    ).toHaveLength(0);
  });

  it("finishes safely when disabled mid-drag without enabling a click", () => {
    const onDragEnd = vi.fn();
    const { result, rerender } = renderHook(
      ({ disabled }) =>
        useDraggable({
          position: { x: 2, y: 3 },
          scale: 1,
          disabled,
          onDragEnd,
        }),
      { initialProps: { disabled: false } }
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });
    act(() => {
      window.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 115, clientY: 100 })
      );
    });
    rerender({ disabled: true });

    expect(result.current.isDragging).toBe(false);
    expect(result.current.didDragRef.current).toBe(true);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith({ x: 17, y: 3 });

    act(() => {
      window.dispatchEvent(new MouseEvent("mouseup"));
    });
    expect(onDragEnd).toHaveBeenCalledTimes(1);
  });

  it("cancels pending RAF and finishes once when unmounted", () => {
    const onDragEnd = vi.fn();
    const { result, unmount } = renderHook(() =>
      useDraggable({
        position: { x: 4, y: 6 },
        scale: 1,
        onDragEnd,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });
    act(() => {
      window.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 125, clientY: 118 })
      );
    });
    expect(rafCallbacks.size).toBe(1);

    unmount();

    expect(rafCallbacks.size).toBe(0);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledWith({ x: 29, y: 24 });
    act(() => {
      window.dispatchEvent(new MouseEvent("mouseup"));
      flushRaf();
    });
    expect(onDragEnd).toHaveBeenCalledTimes(1);
  });

  it("does not finish twice after normal end and StrictMode unmount", () => {
    const onDragEnd = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(StrictMode, null, children);
    const { result, unmount } = renderHook(
      () =>
        useDraggable({
          position: { x: 0, y: 0 },
          scale: 1,
          onDragEnd,
        }),
      { wrapper }
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });
    act(() => {
      window.dispatchEvent(new MouseEvent("mouseup"));
    });
    expect(onDragEnd).toHaveBeenCalledTimes(1);

    unmount();
    expect(onDragEnd).toHaveBeenCalledTimes(1);
  });
});
