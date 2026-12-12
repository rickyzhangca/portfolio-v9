import type {
  Distribution,
  PerformanceSample,
} from "./performance-sample-types";
import type { DomSample } from "./performance-types";

export const summarizeDistribution = (values: number[]): Distribution => {
  if (values.length === 0) {
    return {
      sampleCount: 0,
      minimumMs: null,
      p50Ms: null,
      p75Ms: null,
      p95Ms: null,
      p99Ms: null,
      maximumMs: null,
      over16_7Ms: 0,
      over33_3Ms: 0,
      over50Ms: 0,
    };
  }

  const sorted = [...values].sort((left, right) => left - right);
  const percentile = (value: number) =>
    sorted[Math.min(sorted.length - 1, Math.ceil(value * sorted.length) - 1)] ??
    null;

  return {
    sampleCount: sorted.length,
    minimumMs: sorted[0] ?? null,
    p50Ms: percentile(0.5),
    p75Ms: percentile(0.75),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    maximumMs: sorted.at(-1) ?? null,
    over16_7Ms: values.filter((value) => value > 16.7).length,
    over33_3Ms: values.filter((value) => value > 33.3).length,
    over50Ms: values.filter((value) => value > 50).length,
  };
};

export const summarizeDom = (
  samples: DomSample[],
  droppedSamples: number
): PerformanceSample["domTrend"] => {
  const elementCounts = samples.map((sample) => sample.elementCount);
  return {
    sampleIntervalMs: 250,
    sampleCount: samples.length,
    droppedSamples,
    firstElementCount: elementCounts[0] ?? null,
    lastElementCount: elementCounts.at(-1) ?? null,
    deltaElementCount:
      elementCounts.length > 1
        ? (elementCounts.at(-1) ?? 0) - (elementCounts[0] ?? 0)
        : null,
    minimumElementCount: elementCounts.length
      ? Math.min(...elementCounts)
      : null,
    maximumElementCount: elementCounts.length
      ? Math.max(...elementCounts)
      : null,
    firstImageCount: samples[0]?.imageCount ?? null,
    lastImageCount: samples.at(-1)?.imageCount ?? null,
    firstVideoCount: samples[0]?.videoCount ?? null,
    lastVideoCount: samples.at(-1)?.videoCount ?? null,
  };
};
