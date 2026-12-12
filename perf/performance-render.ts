import type {
  NumericSummary,
  ScenarioSummary,
} from "./performance-report-types";

export const formatSummary = (
  summary: NumericSummary,
  suffix = "ms"
): string => {
  if (summary.count === 0) {
    return "unavailable";
  }
  return `median ${summary.median?.toFixed(2)}${suffix} (range ${summary.minimum?.toFixed(2)}–${summary.maximum?.toFixed(2)}${suffix})`;
};

export const renderHumanSummary = (report: {
  status: string;
  buildRevision: string;
  buildFingerprintSource: string;
  sourceCheckoutRevision: string;
  buildKind: string;
  trackedWorktreeChangesPresent: boolean;
  repetitions: number;
  testRunCount: number;
  expectedTestRunCount: number;
  sampleCount: number;
  expectedSampleCount: number;
  attachmentParseFailureCount: number;
  validationErrors: string[];
  environment: {
    platform: string;
    architecture: string;
    nodeVersion: string;
    playwrightVersion: string;
    cpuModel: string;
    logicalCpuCount: number;
    totalMemoryBytes: number;
    browsers: string[];
    browserVersions: string[];
    cpuThrottleRate: number | null;
  };
  scenarios: ScenarioSummary[];
}): string => {
  const lines = [
    "Lab-only Playwright interaction performance summary",
    `Overall status: ${report.status}`,
    `Build fingerprint: ${report.buildRevision}`,
    `Build fingerprint source: ${report.buildFingerprintSource}`,
    `Source checkout revision: ${report.sourceCheckoutRevision}`,
    `Build kind: ${report.buildKind}`,
    `Tracked checkout changes were present at report time: ${report.trackedWorktreeChangesPresent}`,
    `Runs: ${report.testRunCount}/${report.expectedTestRunCount} test runs; ${report.sampleCount}/${report.expectedSampleCount} phase samples`,
    `Performance attachment parse failures: ${report.attachmentParseFailureCount}`,
    ...report.validationErrors.map((error) => `Validation error: ${error}`),
    `Configured repetitions per scenario: ${report.repetitions}`,
    `Environment: ${report.environment.platform}/${report.environment.architecture}; Node ${report.environment.nodeVersion}; Playwright ${report.environment.playwrightVersion}`,
    `CPU: ${report.environment.cpuModel} (${report.environment.logicalCpuCount} logical CPUs); memory ${report.environment.totalMemoryBytes} bytes`,
    `Browser: ${report.environment.browsers.join(", ") || "unavailable"}`,
    report.environment.cpuThrottleRate
      ? `CDP CPU throttle: ${report.environment.cpuThrottleRate}x (CPU-only simulation, not a physical-device profile)`
      : "CDP CPU throttle: not applied",
    "",
    "Per-scenario phase summaries:",
  ];

  for (const scenario of report.scenarios) {
    lines.push(
      `- ${scenario.scenario} / ${scenario.phase} (${scenario.repetitionCount} repetitions)`,
      `  First feedback: ${formatSummary(scenario.firstFeedbackMs)}`,
      `  Content ready: ${formatSummary(scenario.contentReadyMs)}`,
      `  Capture duration: ${formatSummary(scenario.captureDurationMs)}`,
      `  rAF intervals sampled (SUM across ${scenario.repetitionCount} repetitions): ${scenario.rafIntervalSampleCount}; interval p50/p95 across runs: ${formatSummary(scenario.rafIntervalP50MsAcrossRuns)} / ${formatSummary(scenario.rafIntervalP95MsAcrossRuns)}`,
      `  Long Animation Frames (SUM across ${scenario.repetitionCount} repetitions): ${scenario.longAnimationFrameCount}; LoAF observer supported on ${scenario.loafSupportedRuns}/${scenario.repetitionCount} runs`,
      `  LoAF script attribution (event counts summed across repetitions): ${scenario.longAnimationFrameAttributions.join(", ") || "none recorded"}`,
      `  Network event counts (SUM across ${scenario.repetitionCount} repetitions): requests started/completed/failed ${scenario.requestEventCount}/${scenario.completedRequestCount}/${scenario.failedRequestCount}; media request events ${scenario.mediaRequestEventCount}; unknown-length requests ${scenario.unknownContentLengthRequestCount}`,
      `  Network byte totals (SUM across ${scenario.repetitionCount} repetitions): known Content-Length ${scenario.knownContentLengthBytes}; Resource Timing transfer/encoded/decoded ${scenario.transferBytes}/${scenario.encodedBodyBytes}/${scenario.decodedBodyBytes}`,
      `  Media resource entries (SUM across ${scenario.repetitionCount} repetitions): ${scenario.mediaResourceCount}; transfer/encoded/decoded bytes ${scenario.mediaTransferBytes}/${scenario.mediaEncodedBodyBytes}/${scenario.mediaDecodedBodyBytes}`,
      `  Resource Timing entries (SUM across ${scenario.repetitionCount} repetitions): ${scenario.resourceTimingEntryCount}`,
      `  DOM element-count delta: ${formatSummary(scenario.domElementCountDelta, " elements")}`,
      `  Chromium heap-used delta: ${formatSummary(scenario.chromiumHeapUsedDeltaBytes, " bytes")}`
    );
  }

  lines.push(
    "",
    "Interpretation notes:",
    "- requestAnimationFrame intervals are scheduling proxies, not actual display FPS.",
    "- First-feedback/content-ready timings end at the named scenario signal and are lab timings, not field INP or real-user latency.",
    "- DOM and Chromium heap samples are short-run trends, not evidence of memory leakage.",
    "- Long Animation Frames are feature-detected; attribution is limited to browser-provided script fields.",
    "- Resource byte totals use Resource Timing. transferSize may be zero for cache hits or cross-origin resources.",
    "- Playwright request events include status and response Content-Length when available; response bodies are not read.",
    "- Exact Google Fonts CSS/font and Umami analytics origins are blocked through CDP Network.setBlockedURLs; Playwright route interception is not used, and Chromium HTTP cache remains enabled.",
    "- Blocked external fonts use browser fallback fonts, so typography and resulting layout are less realistic than the production site.",
    "- Production images and videos still load from the preview build.",
    "- Site animations remain enabled. No performance pass/fail timing thresholds are applied.",
    "- A CDP CPU throttle changes CPU scheduling only and is not a real device or network profile."
  );
  return `${lines.join("\n")}\n`;
};
