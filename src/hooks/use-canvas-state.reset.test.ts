import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createMockSingle, createMockStack } from "@/test-utils/test-helpers";
import { canvasReducer, useCanvasState } from "./use-canvas-state";
import { createMockState } from "./use-canvas-state-test-support";

describe("useCanvasState - Reducer Action Coverage", () => {
  describe("RESET_ITEMS", () => {
    it("restores initial item positions", () => {
      const s1 = createMockStack("s1", 100, 100, 1);
      const state = createMockState([s1]);
      const modifiedState = canvasReducer(state, {
        type: "UPDATE_ITEM_POSITION",
        payload: { id: "s1", position: { x: 999, y: 999 } },
      });
      const resetState = canvasReducer(modifiedState, {
        type: "RESET_ITEMS",
        payload: { initialItems: [s1] },
      });
      expect(resetState.items.get("s1")?.position).toEqual({ x: 100, y: 100 });
    });

    it("clears selectedItemId", () => {
      const s1 = createMockStack("s1", 0, 0);
      const state = createMockState([s1]);
      const modifiedState = { ...state, selectedItemId: "s1" as string | null };
      const resetState = canvasReducer(modifiedState, {
        type: "RESET_ITEMS",
        payload: { initialItems: [s1] },
      });
      expect(resetState.selectedItemId).toBeNull();
    });

    it("clears expandedStackId", () => {
      const s1 = createMockStack("s1", 0, 0);
      const state = createMockState([s1]);
      const modifiedState = {
        ...state,
        expandedStackId: "s1" as string | null,
      };
      const resetState = canvasReducer(modifiedState, {
        type: "RESET_ITEMS",
        payload: { initialItems: [s1] },
      });
      expect(resetState.expandedStackId).toBeNull();
    });

    it("clears focusedItemId", () => {
      const s1 = createMockStack("s1", 0, 0);
      const state = createMockState([s1]);
      const modifiedState = {
        ...state,
        focusedItemId: "s1" as string | null,
      };
      const resetState = canvasReducer(modifiedState, {
        type: "RESET_ITEMS",
        payload: { initialItems: [s1] },
      });
      expect(resetState.focusedItemId).toBeNull();
    });

    it("restores maxZIndex from initial items", () => {
      const s1 = createMockStack("s1", 0, 0, 5);
      const state = createMockState([s1]);
      const resetState = canvasReducer(state, {
        type: "RESET_ITEMS",
        payload: { initialItems: [s1] },
      });
      expect(resetState.maxZIndex).toBe(5);
    });

    it("handles multiple items", () => {
      const s1 = createMockStack("s1", 0, 0, 1);
      const s2 = createMockStack("s2", 100, 100, 2);
      const state = createMockState([s1, s2]);
      const resetState = canvasReducer(state, {
        type: "RESET_ITEMS",
        payload: { initialItems: [s1, s2] },
      });
      expect(resetState.items.size).toBe(2);
      expect(resetState.maxZIndex).toBe(2);
    });

    it("handles mixed single and stack items", () => {
      const s1 = createMockSingle("single1", 0, 0, 1);
      const s2 = createMockStack("stack1", 100, 100, 2);
      const state = createMockState([s1, s2]);
      const resetState = canvasReducer(state, {
        type: "RESET_ITEMS",
        payload: { initialItems: [s1, s2] },
      });
      expect(resetState.items.size).toBe(2);
      expect(resetState.maxZIndex).toBe(2);
    });
  });
});

describe("useCanvasState - Actions Identity", () => {
  it("keeps actions object stable across unrelated state updates", () => {
    const initialItems = [createMockStack("s1", 0, 0)];
    const { result } = renderHook(() => useCanvasState(initialItems));
    const initialActions = result.current.actions;

    act(() => {
      result.current.actions.setExpandedStack("s1");
    });
    expect(result.current.actions).toBe(initialActions);

    act(() => {
      result.current.actions.setFocusedItem("s1");
    });
    expect(result.current.actions).toBe(initialActions);

    act(() => {
      result.current.actions.setExpandedStack(null);
      result.current.actions.setFocusedItem(null);
    });
    expect(result.current.actions).toBe(initialActions);
  });
});
