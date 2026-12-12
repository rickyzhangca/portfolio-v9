import { useCallback, useMemo, useReducer, useRef } from "react";
import { getInitialCanvasViewport } from "@/lib/initial-canvas-viewport";
import type {
  CanvasItem,
  CanvasState,
  Position,
  ViewportState,
} from "@/types/canvas";
import { canvasReducer } from "./use-canvas-state-reducer";

export { canvasReducer } from "./use-canvas-state-reducer";

const defaultViewportState: ViewportState = {
  scale: 1,
  positionX: 0,
  positionY: 0,
};

interface UseCanvasStateOptions {
  centerOnWideViewports?: boolean;
  compact?: boolean;
  initialViewport?: ViewportState;
}

const createInitialState = ({
  initialItems,
  options,
}: InitialCanvasState): CanvasState => ({
  items: new Map(initialItems.map((item) => [item.id, item])),
  selectedItemId: null,
  expandedStackId: null,
  maxZIndex: initialItems.reduce((max, item) => Math.max(max, item.zIndex), 0),
  viewportState:
    options.initialViewport ??
    (options.centerOnWideViewports
      ? getInitialCanvasViewport(
          initialItems,
          window.innerWidth,
          window.innerHeight,
          options.compact ?? false
        )
      : defaultViewportState),
  focusedItemId: null,
});

interface InitialCanvasState {
  initialItems: CanvasItem[];
  options: UseCanvasStateOptions;
}

export const useCanvasState = (
  initialItems: CanvasItem[] = [],
  options: UseCanvasStateOptions = {}
) => {
  const initialItemsRef = useRef(initialItems);
  const [state, dispatch] = useReducer(
    canvasReducer,
    { initialItems, options },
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
