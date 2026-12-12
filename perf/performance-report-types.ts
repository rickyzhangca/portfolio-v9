export interface TestRunRecord {
  title: string;
  project: string;
  repetition: number;
  status: string;
  expectedStatus: string;
  durationMs: number;
  errors: string[];
  sampleCount: number;
  expectedSampleCount: number | null;
}

export interface NumericSummary {
  count: number;
  minimum: number | null;
  median: number | null;
  maximum: number | null;
}

export interface ScenarioSummary {
  scenario: string;
  phase: string;
  repetitionCount: number;
  firstFeedbackMs: NumericSummary;
  contentReadyMs: NumericSummary;
  captureDurationMs: NumericSummary;
  rafIntervalP50MsAcrossRuns: NumericSummary;
  rafIntervalP95MsAcrossRuns: NumericSummary;
  longAnimationFrameCount: number;
  longAnimationFrameAttributions: string[];
  loafSupportedRuns: number;
  rafIntervalSampleCount: number;
  resourceTimingEntryCount: number;
  transferBytes: number;
  encodedBodyBytes: number;
  decodedBodyBytes: number;
  mediaResourceCount: number;
  mediaTransferBytes: number;
  mediaEncodedBodyBytes: number;
  mediaDecodedBodyBytes: number;
  requestEventCount: number;
  completedRequestCount: number;
  failedRequestCount: number;
  mediaRequestEventCount: number;
  knownContentLengthBytes: number;
  unknownContentLengthRequestCount: number;
  domElementCountDelta: NumericSummary;
  chromiumHeapUsedDeltaBytes: NumericSummary;
}
