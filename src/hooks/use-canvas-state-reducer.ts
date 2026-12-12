import type { CanvasAction, CanvasItem, CanvasState } from "@/types/canvas";
import { updateCardHeight } from "./use-canvas-state-card-height";

export const canvasReducer = (
  state: CanvasState,
  action: CanvasAction
): CanvasState => {
  switch (action.type) {
    case "UPDATE_ITEM_POSITION": {
      const item = state.items.get(action.payload.id);
      if (!item) {
        return state;
      }

      if (
        item.position.x === action.payload.position.x &&
        item.position.y === action.payload.position.y
      ) {
        return state;
      }

      const newItems = new Map(state.items);
      newItems.set(action.payload.id, {
        ...item,
        position: action.payload.position,
      });
      return { ...state, items: newItems };
    }

    case "BRING_ITEM_TO_FRONT": {
      const item = state.items.get(action.payload.id);
      if (item) {
        const newZIndex = state.maxZIndex + 1;
        const newItems = new Map(state.items);
        newItems.set(action.payload.id, {
          ...item,
          zIndex: newZIndex,
        });
        return { ...state, items: newItems, maxZIndex: newZIndex };
      }
      return state;
    }

    case "SELECT_ITEM": {
      if (state.selectedItemId === action.payload.id) {
        return state;
      }
      return { ...state, selectedItemId: action.payload.id };
    }

    case "SET_EXPANDED_STACK": {
      if (state.expandedStackId === action.payload.id) {
        return state;
      }
      return { ...state, expandedStackId: action.payload.id };
    }

    case "UPDATE_VIEWPORT": {
      if (
        state.viewportState.scale === action.payload.scale &&
        state.viewportState.positionX === action.payload.positionX &&
        state.viewportState.positionY === action.payload.positionY
      ) {
        return state;
      }
      return { ...state, viewportState: action.payload };
    }

    case "LOAD_STATE": {
      return {
        ...state,
        ...action.payload,
      };
    }

    case "ADD_ITEM": {
      const newItems = new Map(state.items);
      const newZIndex = state.maxZIndex + 1;
      newItems.set(action.payload.id, {
        ...action.payload,
        zIndex: newZIndex,
      });
      return { ...state, items: newItems, maxZIndex: newZIndex };
    }

    case "DELETE_ITEM": {
      if (!state.items.has(action.payload.id)) {
        return state;
      }
      const newItems = new Map(state.items);
      newItems.delete(action.payload.id);
      return {
        ...state,
        items: newItems,
        selectedItemId:
          state.selectedItemId === action.payload.id
            ? null
            : state.selectedItemId,
        expandedStackId:
          state.expandedStackId === action.payload.id
            ? null
            : state.expandedStackId,
        focusedItemId:
          state.focusedItemId === action.payload.id
            ? null
            : state.focusedItemId,
      };
    }

    case "RESET_ITEMS": {
      const initialItemsMap = new Map<string, CanvasItem>();
      let maxZIndex = 0;

      for (const item of action.payload.initialItems) {
        initialItemsMap.set(item.id, item);
        maxZIndex = Math.max(maxZIndex, item.zIndex);
      }

      return {
        ...state,
        items: initialItemsMap,
        maxZIndex,
        selectedItemId: null,
        expandedStackId: null,
        focusedItemId: null,
      };
    }

    case "UPDATE_CARD_HEIGHT": {
      return updateCardHeight(state, action.payload);
    }

    case "SET_FOCUSED_ITEM": {
      if (state.focusedItemId === action.payload.id) {
        return state;
      }
      return { ...state, focusedItemId: action.payload.id };
    }

    default:
      return state;
  }
};
