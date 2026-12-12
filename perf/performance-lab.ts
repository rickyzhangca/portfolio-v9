import type { Browser, CDPSession, Page, TestInfo } from "@playwright/test";
import type { ChromiumHeapSampler } from "./performance-heap";
import { trackRequests } from "./performance-requests";
import { buildSample } from "./performance-sample";
import type {
  DurationSignal,
  PerformanceLab,
  PerformanceSample,
} from "./performance-sample-types";
import type { CaptureToken } from "./performance-types";

export const createLab = async (
  page: Page,
  browser: Browser,
  cdp: CDPSession,
  heapSampler: ChromiumHeapSampler,
  testInfo: TestInfo
): Promise<PerformanceLab> => {
  const tracker = trackRequests(page);

  const throttleValue = Number(process.env.PERF_CPU_THROTTLE_RATE);
  const cpuThrottleRate =
    Number.isFinite(throttleValue) && throttleValue > 1 ? throttleValue : null;

  if (cpuThrottleRate !== null) {
    await cdp.send("Emulation.setCPUThrottlingRate", {
      rate: cpuThrottleRate,
    });
  }

  const initialHeapSequence = heapSampler.nextSampleSequence();
  const initialHeapDropped = heapSampler.droppedCount();

  const startCapture = async (
    scenario: string,
    phase: string
  ): Promise<CaptureToken> => {
    const heapStartSequence = heapSampler.nextSampleSequence();
    const heapDroppedAtStart = heapSampler.droppedCount();
    const requestDroppedAtStart = tracker.droppedCount();
    const captureTiming = await page.evaluate((label) => {
      const startedAt =
        window.__portfolioPerformanceRecorder?.start(label) ??
        performance.now();
      return {
        startedAt,
        requestStartEpochMs: performance.timeOrigin + startedAt,
      };
    }, `${scenario}:${phase}`);
    await heapSampler.takeSample();
    return {
      startedAt: captureTiming.startedAt,
      heapStartSequence,
      heapDroppedAtStart,
      requestStartEpochMs: captureTiming.requestStartEpochMs,
      requestDroppedAtStart,
    };
  };

  const initialCapture = async (): Promise<CaptureToken> => {
    const captureTiming = await page.evaluate(() => {
      const startedAt =
        window.__portfolioPerformanceRecorder?.startedAt ?? performance.now();
      return {
        startedAt,
        requestStartEpochMs: performance.timeOrigin + startedAt,
      };
    });
    return {
      startedAt: captureTiming.startedAt,
      heapStartSequence: initialHeapSequence,
      heapDroppedAtStart: initialHeapDropped,
      requestStartEpochMs: captureTiming.requestStartEpochMs,
      requestDroppedAtStart: 0,
    };
  };

  const elapsedMs = async (token: CaptureToken): Promise<number> => {
    const now = await page.evaluate(() => performance.now());
    return Math.max(0, now - token.startedAt);
  };

  const firstContentfulPaint = async (
    token: CaptureToken
  ): Promise<DurationSignal | null> =>
    page.evaluate((startedAt) => {
      const entry = performance
        .getEntriesByType("paint")
        .find((candidate) => candidate.name === "first-contentful-paint");
      return entry
        ? {
            durationMs: Math.max(0, entry.startTime - startedAt),
            signal: "first-contentful-paint",
          }
        : null;
    }, token.startedAt);

  const finishCapture = async (
    token: CaptureToken,
    scenario: string,
    phase: string,
    firstFeedback: DurationSignal,
    contentReady: DurationSignal,
    workload: Record<string, string | number | boolean>
  ): Promise<PerformanceSample> => {
    const browserCapture = await page.evaluate(
      () => window.__portfolioPerformanceRecorder?.stop() ?? null
    );
    const requestsAtStop = tracker.requestRecords
      .filter(
        (request) => request.startedAtEpochMs >= token.requestStartEpochMs
      )
      .map((request) => ({
        ...request,
        startOffsetMs: Math.max(
          0,
          request.startedAtEpochMs - token.requestStartEpochMs
        ),
      }));
    const droppedRequestsAtStop = tracker.droppedCount();
    await heapSampler.takeSample();
    if (!browserCapture) {
      throw new Error(`No active browser capture for ${scenario}:${phase}`);
    }

    const userAgent = await page.evaluate(() => navigator.userAgent);
    return buildSample({
      browserCapture,
      browserEngine: browser.browserType().name(),
      browserVersion: browser.version(),
      contentReady,
      cpuThrottleRate,
      droppedRequestsAtStop,
      firstFeedback,
      heapTrend: heapSampler.summarize(token),
      phase,
      repetition: testInfo.repeatEachIndex + 1,
      requests: requestsAtStop,
      scenario,
      token,
      userAgent,
      workload,
    });
  };

  return {
    cpuThrottleRate,
    initialCapture,
    startCapture,
    elapsedMs,
    firstContentfulPaint,
    finishCapture,
    attachSamples: async (samples) => {
      for (const sample of samples) {
        // biome-ignore lint/performance/noAwaitInLoops: attachments are written in sample order
        await testInfo.attach(
          `performance-${sample.scenario}-${sample.phase}.json`,
          {
            body: JSON.stringify(sample),
            contentType: "application/json",
          }
        );
      }
    },
    cleanup: async () => {
      try {
        await page.evaluate(() =>
          window.__portfolioPerformanceRecorder?.stop()
        );
      } catch {
        // The test may have failed before the first navigation.
      }
      await heapSampler.stop();
      await cdp.detach().catch(() => undefined);
    },
  };
};
