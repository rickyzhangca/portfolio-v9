"use no memo";

import { useEffect } from "react";

export const MEASUREMENT_SETTLE_MS = 120;

interface ContentHeightReport {
  allContentCardsMeasured: boolean;
  contentCardHeights: Record<number, number>;
  contentCardOffsets: number[];
  isContentLayoutReady: boolean;
  isExpanded: boolean;
  itemCount: number;
  onContentLayoutMeasured?: (height: number) => void;
}

export function useReportContentHeight({
  allContentCardsMeasured,
  contentCardHeights,
  contentCardOffsets,
  isContentLayoutReady,
  isExpanded,
  itemCount,
  onContentLayoutMeasured,
}: ContentHeightReport) {
  useEffect(() => {
    if (!(isExpanded && isContentLayoutReady && allContentCardsMeasured)) {
      return;
    }
    const lastIndex = itemCount - 1;
    const height =
      lastIndex < 0
        ? 0
        : contentCardOffsets[lastIndex] + contentCardHeights[lastIndex];
    const timeout = setTimeout(
      () => onContentLayoutMeasured?.(height),
      MEASUREMENT_SETTLE_MS
    );
    return () => clearTimeout(timeout);
  }, [
    allContentCardsMeasured,
    contentCardHeights,
    contentCardOffsets,
    isContentLayoutReady,
    isExpanded,
    itemCount,
    onContentLayoutMeasured,
  ]);
}
