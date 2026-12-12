import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FUN_STACK_LAYOUT } from "@/lib/card-layout";
import type { CanvasFunStackItem } from "@/types/canvas";
import { useReportContentHeight } from "./fun-project-group-report";

const VERTICAL_GAP = FUN_STACK_LAYOUT.verticalGap;
const CONTENT_CARD_HEIGHT = FUN_STACK_LAYOUT.estimatedCardHeight;
import_placeholder
const COLD_MEASUREMENT_SETTLE_MS = 280;
const MEASUREMENT_MAX_WAIT_MS = 1500;

export function useFunContentLayout(
  item: CanvasFunStackItem,
  isExpanded: boolean,
  onContentLayoutMeasured?: (height: number) => void
) {
  const [contentCardHeights, setContentCardHeights] = useState<
    Record<number, number>
  >({});
  const [isContentLayoutReady, setIsContentLayoutReady] = useState(false);
  const [hasCompletedFirstExpand, setHasCompletedFirstExpand] = useState(false);
  const [readyDescriptions, setReadyDescriptions] = useState<Set<number>>(
    () => new Set()
  );
  const contentCardElementsRef = useRef(new Map<number, HTMLDivElement>());
  const contentCardRefCallbacksRef = useRef(
    new Map<number, (el: HTMLDivElement | null) => void>()
  );
  const measurementSettleTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const measurementMaxWaitTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);

  const handleContentCardMeasure = useCallback(
    (index: number, height: number) => {
      if (height <= 0) {
        return;
      }

      setContentCardHeights((prev) => {
        if (prev[index] === height) {
          return prev; // Prevent unnecessary re-renders
        }
        return { ...prev, [index]: height };
      });
    },
    []
  );

  const getContentCardRefCallback = useCallback(
    (index: number) => {
      let callback = contentCardRefCallbacksRef.current.get(index);
      if (!callback) {
        callback = (el: HTMLDivElement | null) => {
          if (el) {
            contentCardElementsRef.current.set(index, el);
            // Layout pixels, unaffected by the entrance scale or canvas transform.
            const initialHeight = el.offsetHeight;
            handleContentCardMeasure(index, initialHeight);
          } else {
            contentCardElementsRef.current.delete(index);
          }
        };
        contentCardRefCallbacksRef.current.set(index, callback);
      }
      return callback;
    },
    [handleContentCardMeasure]
  );

  const handleDescriptionReady = useCallback((index: number) => {
    setReadyDescriptions((previous) =>
      previous.has(index) ? previous : new Set([...previous, index])
    );
  }, []);

  const clearMeasurementTimeouts = useCallback(() => {
    if (measurementSettleTimeoutRef.current) {
      clearTimeout(measurementSettleTimeoutRef.current);
      measurementSettleTimeoutRef.current = null;
    }

    if (measurementMaxWaitTimeoutRef.current) {
      clearTimeout(measurementMaxWaitTimeoutRef.current);
      measurementMaxWaitTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isExpanded) {
      clearMeasurementTimeouts();
      setIsContentLayoutReady(false);
      return;
    }

    const observers = new Map<number, ResizeObserver>();
    for (const [index, element] of contentCardElementsRef.current.entries()) {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const height =
            entry.borderBoxSize && entry.borderBoxSize.length > 0
              ? entry.borderBoxSize[0].blockSize
              : element.offsetHeight;
          handleContentCardMeasure(index, height);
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
  }, [clearMeasurementTimeouts, isExpanded, handleContentCardMeasure]);

  useEffect(() => {
    if (!isExpanded) {
      return;
    }

    setIsContentLayoutReady(false);
    clearMeasurementTimeouts();
    measurementMaxWaitTimeoutRef.current = setTimeout(() => {
      setIsContentLayoutReady(true);
    }, MEASUREMENT_MAX_WAIT_MS);

    return clearMeasurementTimeouts;
  }, [clearMeasurementTimeouts, isExpanded]);

  const contentCardOffsets = useMemo(() => {
    let offsetY = 0;
    return item.card.content.items.map((_, index) => {
      const currentOffset = offsetY;
      const cardHeight = contentCardHeights[index] ?? CONTENT_CARD_HEIGHT;
      offsetY += cardHeight + VERTICAL_GAP;
      return currentOffset;
    });
  }, [item.card.content.items, contentCardHeights]);

  const allContentCardsMeasured = useMemo(
    () =>
      item.card.content.items.every(
        (_, index) =>
          (contentCardHeights[index] ?? 0) > 0 && readyDescriptions.has(index)
      ),
    [item.card.content.items, contentCardHeights, readyDescriptions]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: Restart the settling window on every height change, even after all cards have a measurement.
  useEffect(() => {
    if (!isExpanded || isContentLayoutReady || !allContentCardsMeasured) {
      return;
    }

    const settleDelay = hasCompletedFirstExpand
      ? MEASUREMENT_SETTLE_MS
      : COLD_MEASUREMENT_SETTLE_MS;

    if (measurementSettleTimeoutRef.current) {
      clearTimeout(measurementSettleTimeoutRef.current);
    }
    measurementSettleTimeoutRef.current = setTimeout(() => {
      setIsContentLayoutReady(true);
      if (!hasCompletedFirstExpand) {
        setHasCompletedFirstExpand(true);
      }
    }, settleDelay);
    return () => {
      if (measurementSettleTimeoutRef.current !== null) {
        clearTimeout(measurementSettleTimeoutRef.current);
        measurementSettleTimeoutRef.current = null;
      }
    };
  }, [
    allContentCardsMeasured,
    contentCardHeights,
    hasCompletedFirstExpand,
    isContentLayoutReady,
    isExpanded,
  ]);

  useReportContentHeight({
    allContentCardsMeasured,
    contentCardHeights,
    contentCardOffsets,
    isContentLayoutReady,
    isExpanded,
    itemCount: item.card.content.items.length,
    onContentLayoutMeasured,
  });

  return {
    allContentCardsMeasured,
    contentCardOffsets,
    getContentCardRefCallback,
    handleDescriptionReady,
    isContentLayoutReady,
  };
}
