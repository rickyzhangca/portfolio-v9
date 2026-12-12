import type { CanvasItem } from "@/types/canvas";

export const createMockState = (items: CanvasItem[] = []) => {
  const itemsMap = new Map<string, CanvasItem>();
  let maxZIndex = 0;
  for (const item of items) {
    itemsMap.set(item.id, item);
    maxZIndex = Math.max(maxZIndex, item.zIndex);
  }
  return {
    items: itemsMap,
    selectedItemId: null,
    expandedStackId: null,
    maxZIndex,
    viewportState: { scale: 1, positionX: 0, positionY: 0 },
    focusedItemId: null,
  };
};
