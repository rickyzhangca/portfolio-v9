import type {
  BrowserCaptureMetrics,
  CaptureToken,
  HeapTrend,
  NetworkRequestEvent,
  ResourceRecord,
} from "./performance-types";

export interface DurationSignal {
  durationMs: number;
  signal: string;
}

export interface Distribution {
  sampleCount: number;
  minimumMs: number | null;
  p50Ms: number | null;
  p75Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  maximumMs: number | null;
  over16_7Ms: number;
  over33_3Ms: number;
  over50Ms: number;
}

export interface PerformanceSample {
  scenario: string;
  phase: string;
  repetition: number;
  cpuThrottleRate: number | null;
  workload: Record<string, string | number | boolean>;
  browser: {
    engine: string;
    version: string;
    userAgent: string;
  };
  firstFeedback: DurationSignal;
  contentReady: DurationSignal;
  captureDurationMs: number;
  rafIntervalDistribution: Distribution & {
    proxyDescription: string;
    droppedSamples: number;
    samplesMs: number[];
  };
  longAnimationFrames: BrowserCaptureMetrics["longAnimationFrames"];
  network: {
    resourceTimingEntryCount: number;
    droppedResourceEntries: number;
    resourceTimingUnavailableReason: string | null;
    transferBytes: number;
    encodedBodyBytes: number;
    decodedBodyBytes: number;
    mediaResourceCount: number;
    mediaTransferBytes: number;
    mediaEncodedBodyBytes: number;
    mediaDecodedBodyBytes: number;
    requestEventCount: number;
    droppedRequestEvents: number;
    completedRequestCount: number;
    failedRequestCount: number;
    mediaRequestEventCount: number;
    knownContentLengthBytes: number;
    unknownContentLengthRequestCount: number;
    requests: NetworkRequestEvent[];
    entries: ResourceRecord[];
    byteNotes: string;
    requestEventNotes: string;
  };
  domTrend: {
    sampleIntervalMs: number;
    sampleCount: number;
    droppedSamples: number;
    firstElementCount: number | null;
    lastElementCount: number | null;
    deltaElementCount: number | null;
    minimumElementCount: number | null;
    maximumElementCount: number | null;
    firstImageCount: number | null;
    lastImageCount: number | null;
    firstVideoCount: number | null;
    lastVideoCount: number | null;
  };
  heapTrend: HeapTrend;
}

export interface PerformanceLab {
  readonly cpuThrottleRate: number | null;
  initialCapture: () => Promise<CaptureToken>;
  startCapture: (scenario: string, phase: string) => Promise<CaptureToken>;
  elapsedMs: (token: CaptureToken) => Promise<number>;
  firstContentfulPaint: (token: CaptureToken) => Promise<DurationSignal | null>;
  finishCapture: (
    token: CaptureToken,
    scenario: string,
    phase: string,
    firstFeedback: DurationSignal,
    contentReady: DurationSignal,
    workload: Record<string, string | number | boolean>
  ) => Promise<PerformanceSample>;
  attachSamples: (samples: PerformanceSample[]) => Promise<void>;
  cleanup: () => Promise<void>;
}
