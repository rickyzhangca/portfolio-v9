import type { CanvasState } from "@/types/canvas";

export const updateCardHeight = (
  state: CanvasState,
  payload: { itemId: string; cardId: string; height: number }
): CanvasState => {
  const { itemId, cardId, height } = payload;
  const item = state.items.get(itemId);
  if (!item) {
    return state;
  }

  const newItems = new Map(state.items);

  if (item.kind === "single") {
    // Single item: update the card directly
    if (item.card.id === cardId && item.card.size.height !== height) {
      newItems.set(itemId, {
        ...item,
        card: {
          ...item.card,
          size: { ...item.card.size, height },
        },
      });
      return { ...state, items: newItems };
    }
    return state;
  }

  if (item.kind === "funstack") {
    // Fun stack item: update the card directly
    if (item.card.id === cardId && item.card.size.height !== height) {
      newItems.set(itemId, {
        ...item,
        card: {
          ...item.card,
          size: { ...item.card.size, height },
        },
      });
      return { ...state, items: newItems };
    }
    return state;
  }

  if (item.kind === "swagstack") {
    // Swag stack item: update the cover card
    if (item.cover.id === cardId && item.cover.size.height !== height) {
      newItems.set(itemId, {
        ...item,
        cover: {
          ...item.cover,
          size: { ...item.cover.size, height },
        },
      });
      return { ...state, items: newItems };
    }
    return state;
  }

  // Stack item (kind === "stack"): check cover and stack cards
  if (item.kind !== "stack") {
    return state;
  }

  if (item.cover.id === cardId) {
    if (item.cover.size.height === height) {
      return state; // No change needed
    }
    newItems.set(itemId, {
      ...item,
      cover: {
        ...item.cover,
        size: { ...item.cover.size, height },
      },
    });
    return { ...state, items: newItems };
  }

  const stackIndex = item.stack.findIndex((c) => c.id === cardId);
  if (stackIndex === -1) {
    return state;
  }

  const stackCard = item.stack[stackIndex];
  if (stackCard.size.height === height) {
    return state; // No change needed
  }

  const newStack = [...item.stack];
  newStack[stackIndex] = {
    ...stackCard,
    size: { ...stackCard.size, height },
  };

  newItems.set(itemId, {
    ...item,
    stack: newStack,
  });
  return { ...state, items: newItems };
};
