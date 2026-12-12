import type { Page } from "@playwright/test";
import { BLOCKED_EXTERNAL_ORIGINS } from "./performance-constants";
import type { ActiveCapture } from "./performance-types";

// The recorder's in-page code is installed as two init scripts that run in
// order: this one defines the entry recorders and hands them over on the
// window, and `performance-recorder.ts` takes them off it again.
export const installRecorderParts = async (page: Page): Promise<void> => {
  await page.addInitScript(
    (blockedOrigins: string[]) => {
      const RESOURCE_ENTRY_LIMIT = 500;
      const LONG_FRAME_LIMIT = 100;
      const DOM_SAMPLE_LIMIT = 256;
      const MEDIA_EXTENSIONS = [
        ".mp4",
        ".m4v",
        ".mov",
        ".webm",
        ".m3u8",
        ".mpd",
      ];
      const blockedOriginSet = new Set(blockedOrigins);
      const recordResource = (
        capture: ActiveCapture,
        entry: PerformanceEntry
      ) => {
        const resource = entry as PerformanceResourceTiming;
        if (resource.startTime < capture.startedAt) {
          return;
        }
        try {
          if (blockedOriginSet.has(new URL(resource.name).origin)) {
            return;
          }
        } catch {
          // Keep non-URL Resource Timing entries in the report.
        }

        if (capture.resources.length >= RESOURCE_ENTRY_LIMIT) {
          capture.droppedResources += 1;
          return;
        }
        const mediaPath = resource.name
          .toLowerCase()
          .split("?")[0]
          ?.split("#")[0];
        let sanitizedUrl = resource.name;
        try {
          const parsedUrl = new URL(resource.name);
          sanitizedUrl = `${parsedUrl.origin}${parsedUrl.pathname}`;
        } catch {
          sanitizedUrl = resource.name;
        }

        capture.resources.push({
          url: sanitizedUrl,
          initiatorType: resource.initiatorType,
          startTimeMs: resource.startTime - capture.startedAt,
          durationMs: resource.duration,
          transferSizeBytes: resource.transferSize || 0,
          encodedBodyBytes: resource.encodedBodySize || 0,
          decodedBodyBytes: resource.decodedBodySize || 0,
          isMedia: MEDIA_EXTENSIONS.some((extension) =>
            (mediaPath ?? "").endsWith(extension)
          ),
        });
      };

      const recordLongFrame = (
        capture: ActiveCapture,
        entry: PerformanceEntry
      ) => {
        if (capture.longFrames.length >= LONG_FRAME_LIMIT) {
          capture.droppedLongFrames += 1;
          return;
        }

        const longFrame = entry as PerformanceEntry & {
          blockingDuration?: number;
          renderStart?: number;
          scripts?: Array<{
            duration: number;
            executionStart: number;
            forcedStyleAndLayoutDuration: number;
            invoker: string;
            invokerType: string;
            sourceFunctionName: string;
            sourceURL: string;
          }>;
          styleAndLayoutStart?: number;
        };

        capture.longFrames.push({
          startTimeMs: longFrame.startTime - capture.startedAt,
          durationMs: longFrame.duration,
          renderStartMs: Math.max(
            0,
            (longFrame.renderStart ?? capture.startedAt) - capture.startedAt
          ),
          styleAndLayoutStartMs: Math.max(
            0,
            (longFrame.styleAndLayoutStart ?? capture.startedAt) -
              capture.startedAt
          ),
          blockingDurationMs: longFrame.blockingDuration ?? 0,
          scripts: (longFrame.scripts ?? []).slice(0, 12).map((script) => ({
            durationMs: script.duration,
            executionStartMs: Math.max(
              0,
              script.executionStart - capture.startedAt
            ),
            invoker: script.invoker,
            invokerType: script.invokerType,
            sourceFunctionName: script.sourceFunctionName,
            sourceUrl: script.sourceURL,
            forcedStyleAndLayoutDurationMs: script.forcedStyleAndLayoutDuration,
          })),
        });
      };

      const recordDomSample = (capture: ActiveCapture) => {
        if (!capture.active) {
          return;
        }
        if (capture.domSamples.length >= DOM_SAMPLE_LIMIT) {
          capture.droppedDomSamples += 1;
          return;
        }
        capture.domSamples.push({
          timeMs: performance.now() - capture.startedAt,
          elementCount: document.querySelectorAll("*").length,
          imageCount: document.images.length,
          videoCount: document.querySelectorAll("video").length,
        });
      };

      window.__portfolioPerformanceParts = {
        recordDomSample,
        recordLongFrame,
        recordResource,
      };
    },
    [...BLOCKED_EXTERNAL_ORIGINS]
  );
};
