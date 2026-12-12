export interface FrameAttribution {
  durationMs: number;
  executionStartMs: number;
  invoker: string;
  invokerType: string;
  sourceFunctionName: string;
  sourceUrl: string;
  forcedStyleAndLayoutDurationMs: number;
}

export interface LongFrameRecord {
  startTimeMs: number;
  durationMs: number;
  renderStartMs: number;
  styleAndLayoutStartMs: number;
  blockingDurationMs: number;
  scripts: FrameAttribution[];
}

export interface ResourceRecord {
  url: string;
  initiatorType: string;
  startTimeMs: number;
  durationMs: number;
  transferSizeBytes: number;
  encodedBodyBytes: number;
  decodedBodyBytes: number;
  isMedia: boolean;
}

export interface DomSample {
  timeMs: number;
  elementCount: number;
  imageCount: number;
  videoCount: number;
}

export interface NetworkRequestEvent {
  url: string;
  resourceType: string;
  startedAt: string;
  startedAtEpochMs: number;
  startOffsetMs: number;
  durationMs: number | null;
  responseStatus: number | null;
  contentLengthBytes: number | null;
  isMedia: boolean;
  completed: boolean;
  failure: string | null;
}

export interface BrowserCaptureMetrics {
  label: string;
  durationMs: number;
  frameIntervalsMs: number[];
  droppedFrameSamples: number;
  longAnimationFrames: {
    supported: boolean;
    unavailableReason: string | null;
    records: LongFrameRecord[];
    droppedEntries: number;
  };
  resources: {
    records: ResourceRecord[];
    droppedEntries: number;
    unavailableReason: string | null;
  };
  domSamples: DomSample[];
  droppedDomSamples: number;
}

export interface BrowserRecorder {
  startedAt: number;
  start: (label: string) => number;
  stop: () => BrowserCaptureMetrics | null;
}

declare global {
  interface Window {
    __portfolioPerformanceParts?: RecorderParts;
    __portfolioPerformanceRecorder?: BrowserRecorder;
  }
}

export interface HeapSample {
  sequence: number;
  capturedAt: string;
  usedBytes: number;
  totalBytes: number;
  embedderHeapUsedBytes: number;
  backingStorageBytes: number;
}

export interface HeapTrend {
  source: "Chrome DevTools Protocol Runtime.getHeapUsage";
  supported: boolean;
  unavailableReason: string | null;
  sampleIntervalMs: number;
  sampleCount: number;
  droppedSamples: number;
  firstUsedBytes: number | null;
  lastUsedBytes: number | null;
  deltaUsedBytes: number | null;
  minimumUsedBytes: number | null;
  maximumUsedBytes: number | null;
  interpretation: string;
}

export interface CaptureToken {
  startedAt: number;
  heapStartSequence: number;
  heapDroppedAtStart: number;
  requestStartEpochMs: number;
  requestDroppedAtStart: number;
}

export interface ActiveCapture {
  label: string;
  startedAt: number;
  active: boolean;
  lastFrameTime: number | null;
  frameIntervalsMs: number[];
  droppedFrameSamples: number;
  frameRequestId: number | null;
  longFrameObserver: PerformanceObserver | null;
  longFramesSupported: boolean;
  longFramesUnavailableReason: string | null;
  longFrames: LongFrameRecord[];
  droppedLongFrames: number;
  resourceObserver: PerformanceObserver | null;
  resources: ResourceRecord[];
  droppedResources: number;
  resourceTimingUnavailableReason: string | null;
  domIntervalId: number | null;
  domSamples: DomSample[];
  droppedDomSamples: number;
}

export interface RecorderParts {
  recordDomSample: (capture: ActiveCapture) => void;
  recordLongFrame: (capture: ActiveCapture, entry: PerformanceEntry) => void;
  recordResource: (capture: ActiveCapture, entry: PerformanceEntry) => void;
}
