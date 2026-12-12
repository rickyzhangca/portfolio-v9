import {
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  useCallback,
  useMemo,
  useState,
} from "react";
import type { CanvasSingleItem } from "@/types/canvas";

/** The card sized to its measured height, and the callback that measures it. */
export const useSingleCardMeasure = (
  item: CanvasSingleItem,
  onCardHeightMeasured?: (cardId: string, height: number) => void
) => {
  const [measuredHeight, setMeasuredHeight] = useState<number | undefined>(
    item.card.size.height
  );

  const cardWithSize = useMemo(
    () => ({
      ...item.card,
      size: {
        ...item.card.size,
        height: measuredHeight ?? item.card.size.height,
      },
    }),
    [item.card, measuredHeight]
  ) as typeof item.card;

  const handleCardMeasure = useCallback(
    (height: number) => {
      if (measuredHeight !== height) {
        setMeasuredHeight(height);
      }
      // Propagate measured height to canvas state
      onCardHeightMeasured?.(item.card.id, height);
    },
    [measuredHeight, onCardHeightMeasured, item.card.id]
  );
  return { cardWithSize, handleCardMeasure };
};

/** The card's click, capture and keyboard handlers. */
export const useSingleCardHandlers = (
  isActivatable: boolean,
  onActivate: ((trigger?: HTMLElement) => void) | undefined,
  didDragRef: RefObject<boolean>
) => {
  const handleActivate = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest(".no-drag")) {
        return;
      }

      if (isActivatable && onActivate) {
        onActivate(e.currentTarget);
      }
    },
    [isActivatable, onActivate]
  );
  // The click that ends a drag reaches neither the item nor the card's own
  // controls (the profile picture flips on click). Caught on the way down,
  // since the card's handlers run before the item's.
  const handleClickCapture = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (didDragRef.current) {
        didDragRef.current = false;
        e.stopPropagation();
      }
    },
    [didDragRef]
  );
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget || !isActivatable) {
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onActivate?.(event.currentTarget);
      }
    },
    [isActivatable, onActivate]
  );
  return { handleActivate, handleClickCapture, handleKeyDown };
};
