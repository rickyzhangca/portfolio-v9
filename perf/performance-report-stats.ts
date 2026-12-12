import type { NumericSummary } from "./performance-report-types";

export const percentile = (
  sortedValues: number[],
  proportion: number
): number | null =>
  sortedValues.length
    ? (sortedValues[
        Math.min(
          sortedValues.length - 1,
          Math.ceil(proportion * sortedValues.length) - 1
        )
      ] ?? null)
    : null;

export const summarize = (
  values: Array<number | null | undefined>
): NumericSummary => {
  const sorted = values
    .filter(
      (value): value is number =>
        typeof value === "number" && Number.isFinite(value)
    )
    .sort((left, right) => left - right);

  return {
    count: sorted.length,
    minimum: sorted[0] ?? null,
    median: percentile(sorted, 0.5),
    maximum: sorted.at(-1) ?? null,
  };
};
