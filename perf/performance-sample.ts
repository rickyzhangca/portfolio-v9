import type {
  DurationSignal,
  PerformanceSample,
} from "./performance-sample-types";
import { summarizeDistribution, summarizeDom } from "./performance-summaries";
import type {
  BrowserCaptureMetrics,
  CaptureToken,
  HeapTrend,
  NetworkRequestEvent,
} from "./performance-types";

export interface SampleInputs {
  browserCapture: BrowserCaptureMetrics;
  browserEngine: string;
  browserVersion: string;
  contentReady: DurationSignal;
  cpuThrottleRate: number | null;
  droppedRequestsAtStop: number;
  firstFeedback: DurationSignal;
  heapTrend: HeapTrend;
  phase: string;
  repetition: number;
  requests: NetworkRequestEvent[];
  scenario: string;
  token: CaptureToken;
  userAgent: string;
  workload: Record<string, string | number | boolean>;
}

export const buildSample = ({
  browserCapture,
  browserEngine,
  browserVersion,
  contentReady,
  cpuThrottleRate,
  droppedRequestsAtStop,
  firstFeedback,
  heapTrend,
  phase,
  repetition,
  requests,
  scenario,
  token,
  userAgent,
  workload,
}: SampleInputs): PerformanceSample => {
  const frameDistribution = summarizeDistribution(
    browserCapture.frameIntervalsMs
  );
  const resources = browserCapture.resources.records;
  const mediaResources = resources.filter((resource) => resource.isMedia);
  const mediaRequests = requests.filter((request) => request.isMedia);
  const sum = (values: number[]) =>
    values.reduce((total, value) => total + value, 0);

  return {
    scenario,
    phase,
    repetition,
    cpuThrottleRate,
    workload,
    browser: {
      engine: browserEngine,
      version: browserVersion,
      userAgent,
    },
    firstFeedback: {
      ...firstFeedback,
      durationMs: Number(firstFeedback.durationMs.toFixed(2)),
    },
    contentReady: {
      ...contentReady,
      durationMs: Number(contentReady.durationMs.toFixed(2)),
    },
    captureDurationMs: Number(browserCapture.durationMs.toFixed(2)),
    rafIntervalDistribution: {
      ...frameDistribution,
      proxyDescription:
        "requestAnimationFrame callback interval; a scheduling proxy, not actual display FPS.",
      droppedSamples: browserCapture.droppedFrameSamples,
      samplesMs: browserCapture.frameIntervalsMs.map((value) =>
        Number(value.toFixed(2))
      ),
    },
    longAnimationFrames: browserCapture.longAnimationFrames,
    network: {
      resourceTimingEntryCount: resources.length,
      droppedResourceEntries: browserCapture.resources.droppedEntries,
      resourceTimingUnavailableReason:
        browserCapture.resources.unavailableReason,
      transferBytes: sum(
        resources.map((resource) => resource.transferSizeBytes)
      ),
      encodedBodyBytes: sum(
        resources.map((resource) => resource.encodedBodyBytes)
      ),
      decodedBodyBytes: sum(
        resources.map((resource) => resource.decodedBodyBytes)
      ),
      mediaResourceCount: mediaResources.length,
      mediaTransferBytes: sum(
        mediaResources.map((resource) => resource.transferSizeBytes)
      ),
      mediaEncodedBodyBytes: sum(
        mediaResources.map((resource) => resource.encodedBodyBytes)
      ),
      mediaDecodedBodyBytes: sum(
        mediaResources.map((resource) => resource.decodedBodyBytes)
      ),
      requestEventCount: requests.length,
      droppedRequestEvents: droppedRequestsAtStop - token.requestDroppedAtStart,
      completedRequestCount: requests.filter((request) => request.completed)
        .length,
      failedRequestCount: requests.filter((request) => request.failure !== null)
        .length,
      mediaRequestEventCount: mediaRequests.length,
      knownContentLengthBytes: sum(
        requests.map((request) => request.contentLengthBytes ?? 0)
      ),
      unknownContentLengthRequestCount: requests.filter(
        (request) => request.contentLengthBytes === null
      ).length,
      requests,
      entries: resources,
      byteNotes:
        "Resource Timing byte counts; transferSize can be zero for cache hits or cross-origin resources. Encoded/decoded sizes are reported separately.",
      requestEventNotes:
        "Playwright request events include status, completion/failure and response Content-Length when available; unknown lengths remain null. Exact Google Fonts CSS/font and Umami origins blocked by CDP are excluded. Response bodies are not read.",
    },
    domTrend: summarizeDom(
      browserCapture.domSamples,
      browserCapture.droppedDomSamples
    ),
    heapTrend,
  };
};
