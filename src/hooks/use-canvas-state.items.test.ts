import { describe, expect, it } from "vitest";
import { createMockSingle, createMockStack } from "@/test-utils/test-helpers";
import { canvasReducer } from "./use-canvas-state";
import { createMockState } from "./use-canvas-state-test-support";

describe("useCanvasState - Reducer Action Coverage", () => {
  describe("LOAD_STATE", () => {
    it("merges payload into state", () => {
      const state = createMockState([]);
      const itemsMap = new Map();
      itemsMap.set("s1", createMockStack("s1", 0, 0, 5));
      const newState = canvasReducer(state, {
        type: "LOAD_STATE",
        payload: { items: itemsMap, maxZIndex: 5 },
      });
      expect(newState.items.get("s1")).toBeDefined();
      expect(newState.maxZIndex).toBe(5);
    });

    it("preserves existing state properties not in payload", () => {
      const state = createMockState([]);
      const stateWithSelection = { ...state, selectedItemId: "test" };
      const newState = canvasReducer(stateWithSelection, {
        type: "LOAD_STATE",
        payload: { items: new Map(), maxZIndex: 1 },
      });
      expect(newState.selectedItemId).toBe("test");
    });
  });

  describe("ADD_ITEM", () => {
    it("adds stack item with incremented zIndex", () => {
      const s1 = createMockStack("s1", 0, 0, 1);
      const state = createMockState([s1]);
      const s2 = createMockStack("s2", 100, 100, 0);
      const newState = canvasReducer(state, {
        type: "ADD_ITEM",
        payload: s2,
      });
      expect(newState.items.has("s2")).toBe(true);
      expect(newState.items.get("s2")?.zIndex).toBe(2);
      expect(newState.maxZIndex).toBe(2);
    });

    it("adds single item with incremented zIndex", () => {
      const s1 = createMockSingle("s1", 0, 0, 1);
      const state = createMockState([s1]);
      const s2 = createMockSingle("s2", 100, 100, 0);
      const newState = canvasReducer(state, {
        type: "ADD_ITEM",
        payload: s2,
      });
      expect(newState.items.has("s2")).toBe(true);
      expect(newState.items.get("s2")?.zIndex).toBe(2);
      expect(newState.maxZIndex).toBe(2);
    });
  });

  describe("DELETE_ITEM", () => {
    it("removes item from items", () => {
      const i1 = createMockStack("i1", 0, 0);
      const state = createMockState([i1]);
      const newState = canvasReducer(state, {
        type: "DELETE_ITEM",
        payload: { id: "i1" },
      });
      expect(newState.items.has("i1")).toBe(false);
    });

    it("clears selectedItemId when deleted item was selected", () => {
      const i1 = createMockStack("i1", 0, 0);
      const state = createMockState([i1]);
      const stateWithSelection = {
        ...state,
        selectedItemId: "i1" as string | null,
      };
      const newState = canvasReducer(stateWithSelection, {
        type: "DELETE_ITEM",
        payload: { id: "i1" },
      });
      expect(newState.selectedItemId).toBeNull();
    });

    it("preserves selectedItemId when different item deleted", () => {
      const i1 = createMockStack("i1", 0, 0);
      const i2 = createMockStack("i2", 100, 100);
      const state = createMockState([i1, i2]);
      const stateWithSelection = {
        ...state,
        selectedItemId: "i1" as string | null,
      };
      const newState = canvasReducer(stateWithSelection, {
        type: "DELETE_ITEM",
        payload: { id: "i2" },
      });
      expect(newState.selectedItemId).toBe("i1");
    });

    it("clears expandedStackId when deleted stack was expanded", () => {
      const s1 = createMockStack("s1", 0, 0);
      const state = createMockState([s1]);
      const stateWithExpansion = {
        ...state,
        expandedStackId: "s1" as string | null,
      };
      const newState = canvasReducer(stateWithExpansion, {
        type: "DELETE_ITEM",
        payload: { id: "s1" },
      });
      expect(newState.expandedStackId).toBeNull();
    });

    it("preserves expandedStackId when different stack deleted", () => {
      const s1 = createMockStack("s1", 0, 0);
      const s2 = createMockStack("s2", 100, 100);
      const state = createMockState([s1, s2]);
      const stateWithExpansion = {
        ...state,
        expandedStackId: "s1" as string | null,
      };
      const newState = canvasReducer(stateWithExpansion, {
        type: "DELETE_ITEM",
        payload: { id: "s2" },
      });
      expect(newState.expandedStackId).toBe("s1");
    });

    it("clears focusedItemId when deleted item was focused", () => {
      const i1 = createMockStack("i1", 0, 0);
      const state = createMockState([i1]);
      const stateWithFocus = {
        ...state,
        focusedItemId: "i1" as string | null,
      };
      const newState = canvasReducer(stateWithFocus, {
        type: "DELETE_ITEM",
        payload: { id: "i1" },
      });
      expect(newState.focusedItemId).toBeNull();
    });
  });

  describe("default case", () => {
    it("returns same state for unknown action type", () => {
      const state = createMockState([]);
      const newState = canvasReducer(state, {
        type: "UNKNOWN" as never,
        payload: {},
      });
      expect(newState).toBe(state);
    });
  });
});
