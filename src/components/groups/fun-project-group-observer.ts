"use no memo";

import { type RefObject, useEffect } from "react";

export function useObserveFunContent(
  isExpanded: boolean,
  elements: RefObject<Map<number, HTMLDivElement>>,
  onMeasure: (index: number, height: number) => void
) {
  useEffect(() => {
    if (!isExpanded) {
      return;
    }
    const observers = new Map<number, ResizeObserver>();
    for (const [index, element] of elements.current.entries()) {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const height =
            entry.borderBoxSize && entry.borderBoxSize.length > 0
              ? entry.borderBoxSize[0].blockSize
              : element.offsetHeight;
          onMeasure(index, height);
        }
      });
      observer.observe(element);
      observers.set(index, observer);
    }
    return () => {
      for (const observer of observers.values()) {
        observer.disconnect();
      }
    };
  }, [elements, isExpanded, onMeasure]);
}
