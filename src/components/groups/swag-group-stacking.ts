"use no memo";

import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";
import type { useSwagFlight } from "./swag-group-flight";

export function useSwagStacking(
  isExpanded: boolean,
  swagCount: number,
  getStickerTiming: ReturnType<typeof useSwagFlight>["getStickerTiming"],
  itemsContainerRef: RefObject<HTMLDivElement | null>
) {
  // Motion jumps z-index to its final keyframe, so swap it at the bag's lip.
  const stickerZRef = useRef({
    isExpanded,
    toggledAt: Number.NEGATIVE_INFINITY,
  });
  const getStickerZ = useCallback(
    (index: number) => {
      const { isExpanded: expanded, toggledAt } = stickerZRef.current;
      const timing = getStickerTiming(index);
      const elapsed = (performance.now() - toggledAt) / 1000;
      const isOut = expanded
        ? elapsed >= timing.openSwap
        : elapsed < timing.closeSwap;
      return isOut ? swagCount * 2 + 1 - index : swagCount - index;
    },
    [getStickerTiming, swagCount]
  );
  const getStickerZLatest = useRef(getStickerZ);
  getStickerZLatest.current = getStickerZ;
  const applyStickerZ = useCallback((element: HTMLElement | null) => {
    if (element?.dataset.swagIndex) {
      element.style.zIndex = String(
        getStickerZLatest.current(Number(element.dataset.swagIndex))
      );
    }
  }, []);
  useLayoutEffect(() => {
    if (stickerZRef.current.isExpanded === isExpanded) {
      return;
    }
    stickerZRef.current = { isExpanded, toggledAt: performance.now() };
    const applyAll = () => {
      for (const element of itemsContainerRef.current?.querySelectorAll<HTMLElement>(
        "[data-swag-index]"
      ) ?? []) {
        applyStickerZ(element);
      }
    };
    applyAll();
    const swaps = new Set<number>();
    for (let index = 0; index < swagCount; index += 1) {
      const timing = getStickerTiming(index);
      const swap = isExpanded ? timing.openSwap : timing.closeSwap;
      if (Number.isFinite(swap) && swap > 0) {
        swaps.add(swap);
      }
    }
    const timers = [...swaps].map((swap) =>
      setTimeout(applyAll, swap * 1000 + 1)
    );
    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [
    applyStickerZ,
    getStickerTiming,
    isExpanded,
    itemsContainerRef,
    swagCount,
  ]);
  return applyStickerZ;
}
