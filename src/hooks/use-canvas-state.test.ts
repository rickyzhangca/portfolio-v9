import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createMockStack } from "@/test-utils/test-helpers";
import { canvasReducer, useCanvasState } from "./use-canvas-state";
import { createMockState } from "./use-canvas-state-test-support";

describe("useCanvasState - Reducer Action Coverage", () => {
  it("initializes synchronously and treats initialItems as a mount-time baseline", () => {
    const initial = [createMockStack("s1", 10, 20)];
    const { result, rerender } = renderHook(
      ({ items }) => useCanvasState(items),
      {
        initialProps: { items: initial },
      }
    );
    expect(result.current.state.items.get("s1")?.position).toEqual({
      x: 10,
      y: 20,
    });
    act(() =>
      result.current.actions.updateItemPosition("s1", { x: 30, y: 40 })
    );
    rerender({ items: [createMockStack("s1", 100, 200)] });
    expect(result.current.state.items.get("s1")?.position).toEqual({
      x: 30,
      y: 40,
    });
    act(() => result.current.actions.resetItems());
    expect(result.current.state.items.get("s1")?.position).toEqual({
      x: 10,
      y: 20,
    });
  });

  it("uses the supplied initial camera position", () => {
    const initialViewport = { positionX: 120, positionY: 80, scale: 1 };
    const { result } = renderHook(() =>
      useCanvasState([], { initialViewport })
    );
    expect(result.current.state.viewportState).toEqual(initialViewport);
  });

  describe("UPDATE_ITEM_POSITION", () => {
    it("updates position when changed", () => {
      const i1 = createMockStack("i1", 0, 0);
      const state = createMockState([i1]);
      const newState = canvasReducer(state, {
        type: "UPDATE_ITEM_POSITION",
        payload: { id: "i1", position: { x: 100, y: 100 } },
      });
      expect(newState.items.get("i1")?.position).toEqual({ x: 100, y: 100 });
    });

    it("returns same state reference when position unchanged", () => {
      const i1 = createMockStack("i1", 0, 0);
      const state = createMockState([i1]);
      const newState = canvasReducer(state, {
        type: "UPDATE_ITEM_POSITION",
        payload: { id: "i1", position: { x: 0, y: 0 } },
      });
      expect(newState).toBe(state);
    });

    it("returns same state when item not found", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "UPDATE_ITEM_POSITION",
        payload: { id: "missing", position: { x: 10, y: 10 } },
      });
      expect(newState).toBe(state);
    });
  });

  describe("BRING_ITEM_TO_FRONT", () => {
    it("increments zIndex and maxZIndex", () => {
      const i1 = createMockStack("i1", 0, 0, 1);
      const state = createMockState([i1]);
      const newState = canvasReducer(state, {
        type: "BRING_ITEM_TO_FRONT",
        payload: { id: "i1" },
      });
      expect(newState.items.get("i1")?.zIndex).toBe(2);
      expect(newState.maxZIndex).toBe(2);
    });

    it("returns same state when item not found", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "BRING_ITEM_TO_FRONT",
        payload: { id: "missing" },
      });
      expect(newState).toBe(state);
    });
  });

  describe("SELECT_ITEM", () => {
    it("updates selectedItemId", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "SELECT_ITEM",
        payload: { id: "i1" },
      });
      expect(newState.selectedItemId).toBe("i1");
    });

    it("can set selectedItemId to null", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "SELECT_ITEM",
        payload: { id: null },
      });
      expect(newState.selectedItemId).toBeNull();
    });
  });

  describe("SET_EXPANDED_STACK", () => {
    it("updates expandedStackId", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "SET_EXPANDED_STACK",
        payload: { id: "s1" },
      });
      expect(newState.expandedStackId).toBe("s1");
    });

    it("can set expandedStackId to null", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "SET_EXPANDED_STACK",
        payload: { id: null },
      });
      expect(newState.expandedStackId).toBeNull();
    });
  });

  describe("SET_FOCUSED_ITEM", () => {
    it("updates focusedItemId", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "SET_FOCUSED_ITEM",
        payload: { id: "i1" },
      });
      expect(newState.focusedItemId).toBe("i1");
    });

    it("can set focusedItemId to null", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "SET_FOCUSED_ITEM",
        payload: { id: null },
      });
      expect(newState.focusedItemId).toBeNull();
    });
  });

  describe("UPDATE_VIEWPORT", () => {
    it("updates viewportState", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "UPDATE_VIEWPORT",
        payload: { scale: 2, positionX: 100, positionY: 200 },
      });
      expect(newState.viewportState).toEqual({
        scale: 2,
        positionX: 100,
        positionY: 200,
      });
    });

    it("returns same state reference when viewport values are unchanged", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "UPDATE_VIEWPORT",
        payload: { scale: 1, positionX: 0, positionY: 0 },
      });
      expect(newState).toBe(state);
    });
  });
});
