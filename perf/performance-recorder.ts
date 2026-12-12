import type { Page } from "@playwright/test";
import { installRecorderParts } from "./performance-recorder-parts";
import type { ActiveCapture, BrowserCaptureMetrics } from "./performance-types";

export const createBrowserRecorder = async (page: Page): Promise<void> => {
  await installRecorderParts(page);
  await page.addInitScript(() => {
    const parts = window.__portfolioPerformanceParts;
    if (!parts) {
      throw new Error("Performance recorder parts were not installed");
    }
    window.__portfolioPerformanceParts = undefined;
    const { recordDomSample, recordLongFrame, recordResource } = parts;
    const FRAME_SAMPLE_LIMIT = 7200;
    let activeCapture: ActiveCapture | null = null;

    const stopActiveCapture = (): BrowserCaptureMetrics | null => {
      const capture = activeCapture;
      if (!capture) {
        return null;
      }

      recordDomSample(capture);
      capture.active = false;
      if (capture.frameRequestId !== null) {
        window.cancelAnimationFrame(capture.frameRequestId);
      }
      if (capture.domIntervalId !== null) {
        window.clearInterval(capture.domIntervalId);
      }

      for (const [observer, callback] of [
        [capture.longFrameObserver, recordLongFrame],
        [capture.resourceObserver, recordResource],
      ] as const) {
        if (!observer) {
          continue;
        }
        for (const entry of observer.takeRecords()) {
          callback(capture, entry);
        }
        observer.disconnect();
      }

      const stoppedAt = performance.now();
      activeCapture = null;
      return {
        label: capture.label,
        durationMs: stoppedAt - capture.startedAt,
        frameIntervalsMs: capture.frameIntervalsMs,
        droppedFrameSamples: capture.droppedFrameSamples,
        longAnimationFrames: {
          supported: capture.longFramesSupported,
          unavailableReason: capture.longFramesUnavailableReason,
          records: capture.longFrames,
          droppedEntries: capture.droppedLongFrames,
        },
        resources: {
          records: capture.resources,
          droppedEntries: capture.droppedResources,
          unavailableReason: capture.resourceTimingUnavailableReason,
        },
        domSamples: capture.domSamples,
        droppedDomSamples: capture.droppedDomSamples,
      };
    };

    const startCapture = (label: string): number => {
      stopActiveCapture();
      const startedAt = performance.now();
      const capture: ActiveCapture = {
        label,
        startedAt,
        active: true,
        lastFrameTime: null,
        frameIntervalsMs: [],
        droppedFrameSamples: 0,
        frameRequestId: null,
        longFrameObserver: null,
        longFramesSupported: false,
        longFramesUnavailableReason: null,
        longFrames: [],
        droppedLongFrames: 0,
        resourceObserver: null,
        resources: [],
        droppedResources: 0,
        resourceTimingUnavailableReason: null,
        domIntervalId: null,
        domSamples: [],
        droppedDomSamples: 0,
      };
      activeCapture = capture;

      recordDomSample(capture);
      capture.domIntervalId = window.setInterval(
        () => recordDomSample(capture),
        250
      );

      const sampleFrame = (timestamp: number) => {
        if (!capture.active) {
          return;
        }
        if (capture.lastFrameTime !== null) {
          if (capture.frameIntervalsMs.length >= FRAME_SAMPLE_LIMIT) {
            capture.droppedFrameSamples += 1;
          } else {
            capture.frameIntervalsMs.push(timestamp - capture.lastFrameTime);
          }
        }
        capture.lastFrameTime = timestamp;
        capture.frameRequestId = window.requestAnimationFrame(sampleFrame);
      };
      capture.frameRequestId = window.requestAnimationFrame(sampleFrame);

      const supportedTypes = PerformanceObserver.supportedEntryTypes ?? [];
      capture.longFramesSupported = supportedTypes.includes(
        "long-animation-frame"
      );
      if (capture.longFramesSupported) {
        try {
          capture.longFrameObserver = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              recordLongFrame(capture, entry);
            }
          });
          capture.longFrameObserver.observe({
            type: "long-animation-frame",
            buffered: false,
          });
        } catch (error) {
          capture.longFramesSupported = false;
          capture.longFramesUnavailableReason =
            error instanceof Error ? error.message : String(error);
          capture.longFrameObserver?.disconnect();
          capture.longFrameObserver = null;
        }
      } else {
        capture.longFramesUnavailableReason =
          "PerformanceObserver does not list long-animation-frame";
      }

      try {
        capture.resourceObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            recordResource(capture, entry);
          }
        });
        capture.resourceObserver.observe({
          type: "resource",
          buffered: true,
        });
      } catch (error) {
        capture.resourceObserver?.disconnect();
        capture.resourceObserver = null;
        capture.resourceTimingUnavailableReason =
          error instanceof Error ? error.message : String(error);
      }

      return startedAt;
    };

    window.__portfolioPerformanceRecorder = {
      startedAt: 0,
      start(label: string) {
        const startedAt = startCapture(label);
        this.startedAt = startedAt;
        return startedAt;
      },
      stop: stopActiveCapture,
    };
    window.__portfolioPerformanceRecorder.start("initial-navigation");
  });
};
