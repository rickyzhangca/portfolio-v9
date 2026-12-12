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

  it("initializes with dragging state false", () => {
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
      })
    );

    expect(result.current.isDragging).toBe(false);
    expect(result.current.currentPosition).toEqual({ x: 0, y: 0 });
    expect(result.current.didDragRef.current).toBe(false);
  });

  it("does not start drag when disabled", () => {
    const onDragStart = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        disabled: true,
        onDragStart,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });

    expect(result.current.isDragging).toBe(false);
    expect(onDragStart).not.toHaveBeenCalled();
  });

  it("starts drag on mouse down", () => {
    const onDragStart = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        onDragStart,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });

    expect(result.current.isDragging).toBe(true);
    expect(onDragStart).toHaveBeenCalled();
  });

  it("does not start drag when target has no-drag class", () => {
    const onDragStart = vi.fn();
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 1,
        onDragStart,
      })
    );

    const mockEvent = {
      ...createMockMouseEvent(0, 0, 100, 100),
      target: {
        closest: (sel: string) =>
          sel === ".no-drag" ? document.createElement("div") : null,
      },
      stopPropagation: vi.fn(),
    } as unknown as React.MouseEvent;

    act(() => {
      result.current.handleMouseDown(mockEvent);
    });

    expect(result.current.isDragging).toBe(false);
    expect(onDragStart).not.toHaveBeenCalled();
  });

  it("updates drag offset on mouse move", () => {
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

  it("compensates drag by scale factor", () => {
    const { result } = renderHook(() =>
      useDraggable({
        position: { x: 0, y: 0 },
        scale: 2,
      })
    );

    act(() => {
      result.current.handleMouseDown(createMockMouseEvent(0, 0, 100, 100));
    });

    act(() => {
      const moveEvent = new MouseEvent("mousemove", {
        clientX: 200,
        clientY: 200,
      });
      window.dispatchEvent(moveEvent);
    });

    act(() => {
      flushRaf();
    });

    expect(result.current.currentPosition.x).toBe(50);
    expect(result.current.currentPosition.y).toBe(50);
  });
});
