"use no memo";

import { useCallback, useMemo, useState } from "react";
import {
  COLLAPSED_VISIBLE_COUNT,
  getExpandedStackLayout,
  type getStackPage,
} from "@/lib/card-layout";
import type { StackCoverWithSize } from "./card-group-cover";

export function useMeasuredSizes(
  onCardHeightMeasured?: (cardId: string, height: number) => void
) {
  const [measuredSizes, setMeasuredSizes] = useState<Record<string, number>>(
    {}
  );
  const handleCardMeasure = useCallback(
    (id: string, height: number) => {
      setMeasuredSizes((prev) => {
        if (prev[id] === height) {
          return prev;
        }
        return { ...prev, [id]: height };
      });
      // Propagate measured height to canvas state
      onCardHeightMeasured?.(id, height);
    },
    [onCardHeightMeasured]
  );
  return { handleCardMeasure, measuredSizes };
}

interface StackPapersOptions {
  columns: number;
  coverWithSize: StackCoverWithSize | undefined;
  fanConfig: Parameters<typeof getExpandedStackLayout>[2];
  isExpanded: boolean;
  measuredSizes: Record<string, number>;
  retainExpandedCards: boolean;
  stackPage: ReturnType<typeof getStackPage>;
}

export function useStackPapers({
  columns,
  coverWithSize,
  fanConfig,
  isExpanded,
  measuredSizes,
  retainExpandedCards,
  stackPage,
}: StackPapersOptions) {
  const projectsWithSizes = useMemo(
    () =>
      stackPage.cards.map((card) => {
        const isFixedSize =
          card.kind === "stickynote" || card.kind === "article";
        return {
          ...card,
          size: {
            ...card.size,
            height: isFixedSize
              ? card.size.height
              : (measuredSizes[card.id] ?? card.size.height),
          },
        };
      }),
    [stackPage.cards, measuredSizes]
  );

  const expandedLayout = useMemo(
    () =>
      getExpandedStackLayout(
        coverWithSize,
        projectsWithSizes,
        fanConfig,
        columns
      ),
    [coverWithSize, projectsWithSizes, fanConfig, columns]
  );
  const renderedCards =
    isExpanded || retainExpandedCards
      ? projectsWithSizes
      : projectsWithSizes.slice(0, COLLAPSED_VISIBLE_COUNT);
  return { expandedLayout, projectsWithSizes, renderedCards };
}
