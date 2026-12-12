import type { PerformanceSample } from "./performance-support";
import type { ScenarioSummary } from "./performance-report-types";
import { summarize } from "./performance-report-stats";

export const summarizeScenarios = (
  samples: PerformanceSample[]
): ScenarioSummary[] => {
  const groups = new Map<string, PerformanceSample[]>();
  for (const sample of samples) {
    const key = `${sample.scenario}\u0000${sample.phase}`;
    const existing = groups.get(key) ?? [];
    existing.push(sample);
    groups.set(key, existing);
  }

  return [...groups.values()].map((group) => {
    const [first] = group;
    if (!first) {
      throw new Error("Scenario grouping produced an empty sample set");
    }
    const attributionCounts = new Map<string, number>();
    for (const sample of group) {
      for (const frame of sample.longAnimationFrames.records) {
        for (const script of frame.scripts) {
          const attribution =
            script.sourceUrl ||
            script.sourceFunctionName ||
            script.invoker ||
            "unknown script";
          attributionCounts.set(
            attribution,
            (attributionCounts.get(attribution) ?? 0) + 1
          );
        }
      }
    }
    return {
      scenario: first.scenario,
      phase: first.phase,
      repetitionCount: group.length,
      firstFeedbackMs: summarize(
        group.map((sample) => sample.firstFeedback.durationMs)
      ),
      contentReadyMs: summarize(
        group.map((sample) => sample.contentReady.durationMs)
      ),
      captureDurationMs: summarize(
        group.map((sample) => sample.captureDurationMs)
      ),
      rafIntervalP50MsAcrossRuns: summarize(
        group.map((sample) => sample.rafIntervalDistribution.p50Ms)
      ),
      rafIntervalP95MsAcrossRuns: summarize(
        group.map((sample) => sample.rafIntervalDistribution.p95Ms)
      ),
      longAnimationFrameCount: group.reduce(
        (total, sample) => total + sample.longAnimationFrames.records.length,
        0
      ),
      longAnimationFrameAttributions: [...attributionCounts.entries()]
        .sort((left, right) => right[1] - left[1])
        .slice(0, 3)
        .map(([source, count]) => `${source} (${count})`),
      loafSupportedRuns: group.filter(
        (sample) => sample.longAnimationFrames.supported
      ).length,
      rafIntervalSampleCount: group.reduce(
        (total, sample) => total + sample.rafIntervalDistribution.sampleCount,
        0
      ),
      resourceTimingEntryCount: group.reduce(
        (total, sample) => total + sample.network.resourceTimingEntryCount,
        0
      ),
      transferBytes: group.reduce(
        (total, sample) => total + sample.network.transferBytes,
        0
      ),
      encodedBodyBytes: group.reduce(
        (total, sample) => total + sample.network.encodedBodyBytes,
        0
      ),
      decodedBodyBytes: group.reduce(
        (total, sample) => total + sample.network.decodedBodyBytes,
        0
      ),
      mediaResourceCount: group.reduce(
        (total, sample) => total + sample.network.mediaResourceCount,
        0
      ),
      mediaTransferBytes: group.reduce(
        (total, sample) => total + sample.network.mediaTransferBytes,
        0
      ),
      mediaEncodedBodyBytes: group.reduce(
        (total, sample) => total + sample.network.mediaEncodedBodyBytes,
        0
      ),
      mediaDecodedBodyBytes: group.reduce(
        (total, sample) => total + sample.network.mediaDecodedBodyBytes,
        0
      ),
      requestEventCount: group.reduce(
        (total, sample) => total + sample.network.requestEventCount,
        0
      ),
      completedRequestCount: group.reduce(
        (total, sample) => total + sample.network.completedRequestCount,
        0
      ),
      failedRequestCount: group.reduce(
        (total, sample) => total + sample.network.failedRequestCount,
        0
      ),
      mediaRequestEventCount: group.reduce(
        (total, sample) => total + sample.network.mediaRequestEventCount,
        0
      ),
      knownContentLengthBytes: group.reduce(
        (total, sample) => total + sample.network.knownContentLengthBytes,
        0
      ),
      unknownContentLengthRequestCount: group.reduce(
        (total, sample) =>
          total + sample.network.unknownContentLengthRequestCount,
        0
      ),
      domElementCountDelta: summarize(
        group.map((sample) => sample.domTrend.deltaElementCount)
      ),
      chromiumHeapUsedDeltaBytes: summarize(
        group.map((sample) => sample.heapTrend.deltaUsedBytes)
      ),
    };
  });
};
