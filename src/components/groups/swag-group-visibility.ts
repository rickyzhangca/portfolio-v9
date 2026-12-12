"use no memo";

import { type RefObject, useEffect, useState } from "react";
import { SWAG_MAX_VISIBLE_ROW } from "./swag-group-flight";

const BELOW_FOLD_ROOT_MARGIN = "250px";

export function useSwagVisibility(
  isExpanded: boolean,
  swagCount: number,
  columns: number,
  itemsContainerRef: RefObject<HTMLDivElement | null>
) {
  const [visibleBelowFold, setVisibleBelowFold] = useState<ReadonlySet<number>>(
    () => new Set()
  );
  if (!isExpanded && visibleBelowFold.size > 0) {
    setVisibleBelowFold(new Set());
  }
  useEffect(() => {
    const aboveFoldCount = (SWAG_MAX_VISIBLE_ROW + 1) * columns;
    if (
      !isExpanded ||
      swagCount <= aboveFoldCount ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const container = itemsContainerRef.current;
    if (!container) {
      return;
    }
    const nodes = container.querySelectorAll<HTMLElement>(
      "[data-swag-below-fold]"
    );
    if (nodes.length === 0) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const newlyVisible: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }
          const rawIndex = (entry.target as HTMLElement).dataset.swagIndex;
          if (rawIndex === undefined) {
            continue;
          }
          const parsed = Number(rawIndex);
          if (Number.isInteger(parsed)) {
            newlyVisible.push(parsed);
            observer.unobserve(entry.target);
          }
        }
        if (newlyVisible.length === 0) {
          return;
        }
        setVisibleBelowFold((current) => {
          let changed = false;
          for (const idx of newlyVisible) {
            if (!current.has(idx)) {
              changed = true;
              break;
            }
          }
          if (!changed) {
            return current;
          }
          const next = new Set(current);
          for (const idx of newlyVisible) {
            next.add(idx);
          }
          return next;
        });
      },
      { rootMargin: BELOW_FOLD_ROOT_MARGIN }
    );
    for (const node of nodes) {
      observer.observe(node);
    }
    return () => {
      observer.disconnect();
    };
  }, [columns, isExpanded, itemsContainerRef, swagCount]);
  return visibleBelowFold;
}
