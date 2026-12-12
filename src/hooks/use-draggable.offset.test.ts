import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockMouseEvent,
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

  it("calculates drag delta correctly with negative movement", () => {
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 100, y: 100 },
        scale: 1,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 200, 200));
    });

    act(() => {
      const moveEvent = new MouseEvent("mousemove", {
        clientX: 150,
        clientY: 150,
      });
      window.dispatchEvent(moveEvent);
    });

    act(() => {
      flushRaf();
    });

    expect(result.current.currentPosition.x).toBe(50);
    expect(result.current.currentPosition.y).toBe(50);
  });

  it("handles diagonal movement", () => {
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
      const moveEvent = new MouseEvent("mousemove", {
        clientX: 130,
        clientY: 140,
      });
      window.dispatchEvent(moveEvent);
    });

    act(() => {
      flushRaf();
    });

    expect(result.current.currentPosition.x).toBe(30);
    expect(result.current.currentPosition.y).toBe(40);
  });

  it("does not update onDragEnd when not dragging", () => {
    const onDragEnd = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        onDragEnd,
      })
    );

    act(() => {
      const upEvent = new MouseEvent("mouseup");
      window.dispatchEvent(upEvent);
    });

    expect(onDragEnd).not.toHaveBeenCalled();
    expect(result.current.isDragging).toBe(false);
  });

  it("resets drag offset after drag ends", () => {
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
      flushRaf();
    });

    expect(result.current.currentPosition).toEqual({ x: 50, y: 50 });

    act(() => {
      const upEvent = new MouseEvent("mouseup");
      window.dispatchEvent(upEvent);
    });

    expect(onDragEnd).toHaveBeenCalled();
  });
});
