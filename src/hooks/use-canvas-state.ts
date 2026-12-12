import { useCallback, useMemo, useReducer, useRef } from "react";
import type {
  CanvasItem,
  CanvasState,
  Position,
  ViewportState,
} from "@/types/canvas";
import { canvasReducer } from "./use-canvas-state-reducer";

export { canvasReducer } from "./use-canvas-state-reducer";

const initialViewportState: ViewportState = {
  scale: 1,
  positionX: 0,
  positionY: 0,
};

const createInitialState = (items: CanvasItem[]): CanvasState => ({
  items: new Map(items.map((item) => [item.id, item])),
  selectedItemId: null,
  expandedStackId: null,
  maxZIndex: items.reduce((max, item) => Math.max(max, item.zIndex), 0),
  viewportState: initialViewportState,
  focusedItemId: null,
});

export const useCanvasState = (initialItems: CanvasItem[] = []) => {
  const initialItemsRef = useRef(initialItems);
  const [state, dispatch] = useReducer(
    canvasReducer,
    initialItems,
    createInitialState
  );

  // Action creators
  const updateItemPosition = useCallback((id: string, position: Position) => {
    dispatch({ type: "UPDATE_ITEM_POSITION", payload: { id, position } });
  }, []);

  const bringItemToFront = useCallback((id: string) => {
    dispatch({ type: "BRING_ITEM_TO_FRONT", payload: { id } });
  }, []);

  const selectItem = useCallback((id: string | null) => {
    dispatch({ type: "SELECT_ITEM", payload: { id } });
  }, []);

  const setExpandedStack = useCallback((id: string | null) => {
    dispatch({ type: "SET_EXPANDED_STACK", payload: { id } });
  }, []);

  const updateViewport = useCallback((viewport: ViewportState) => {
    dispatch({ type: "UPDATE_VIEWPORT", payload: viewport });
  }, []);

  const addItem = useCallback((item: CanvasItem) => {
    dispatch({ type: "ADD_ITEM", payload: item });
  }, []);

  const deleteItem = useCallback((id: string) => {
    dispatch({ type: "DELETE_ITEM", payload: { id } });
  }, []);

  const resetItems = useCallback(() => {
    dispatch({
      type: "RESET_ITEMS",
      payload: { initialItems: initialItemsRef.current },
    });
  }, []);

  const updateCardHeight = useCallback(
    (itemId: string, cardId: string, height: number) => {
      dispatch({
        type: "UPDATE_CARD_HEIGHT",
        payload: { itemId, cardId, height },
      });
    },
    []
  );

  const setFocusedItem = useCallback((id: string | null) => {
    dispatch({ type: "SET_FOCUSED_ITEM", payload: { id } });
  }, []);

  const actions = useMemo(
    () => ({
      updateItemPosition,
      bringItemToFront,
      selectItem,
      setExpandedStack,
      updateViewport,
      addItem,
      deleteItem,
      resetItems,
      updateCardHeight,
      setFocusedItem,
    }),
    [
      updateItemPosition,
      bringItemToFront,
      selectItem,
      setExpandedStack,
      updateViewport,
      addItem,
      deleteItem,
      resetItems,
      updateCardHeight,
      setFocusedItem,
    ]
  );

  return { state, actions };
};
