import { expect } from "@playwright/test";
import type { PerformanceSample } from "./performance-support";
import { test } from "./performance-support";
import {
  SAMPLE_COUNT_ANNOTATION,
  prepareCanvasForInteraction,
  panElementIntoView,
  measureInteractionFeedback,
  measureCanvasReady,
  saveSamples,
} from "./interactions-support";
import {
  videoHasSource,
  waitForPlayableVideo,
  centerVideoAndMeasure,
} from "./interactions-media-support";

test.setTimeout(120_000);

test("cold and warm visible project video", {
  annotation: { type: SAMPLE_COUNT_ANNOTATION, description: "2" },
}, async ({ page, lab }) => {
  await prepareCanvasForInteraction(page);
  const funToggle = page.getByRole("button", {
    name: "Toggle fun projects",
    exact: true,
  });
  await panElementIntoView(page, funToggle);

  const coldToken = await lab.startCapture("visible-video", "cold-visible");
  await funToggle.click();
  await expect(funToggle).toHaveAttribute("aria-expanded", "true");
  const funStack = page.locator('[data-fun-stack-id="fun-projects-stack"]');
  await expect(funStack).toHaveAttribute("data-expanded", "true");
  await expect(funStack).toHaveAttribute("data-layout-ready", "true");

  const videoCard = page.locator('[data-fun-content-card-index="6"]');
  const video = videoCard.locator("video");
  await expect(video).toHaveCount(1);
  const samples: PerformanceSample[] = [];
  await centerVideoAndMeasure(page, lab, coldToken, video, samples);

  const offscreenAnchor = page.locator('[data-fun-content-card-index="0"]');
  await panElementIntoView(page, offscreenAnchor);
  await expect
    .poll(() =>
      video.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return (
          bounds.right <= 0 ||
          bounds.bottom <= 0 ||
          bounds.left >= window.innerWidth ||
          bounds.top >= window.innerHeight
        );
      })
    )
    .toBe(true);
  await expect.poll(() => videoHasSource(video)).toBe(false);
  await expect
    .poll(() => video.evaluate((element: HTMLVideoElement) => element.paused))
    .toBe(true);
  await expect(video).toHaveAttribute("preload", "none");
  expect(
    await video.evaluate((element: HTMLVideoElement) => element.autoplay)
  ).toBe(false);

  const warmToken = await lab.startCapture("visible-video", "warm-visible");
  await panElementIntoView(page, video);
  await expect.poll(() => videoHasSource(video)).toBe(true);
  const warmFeedback = await measureInteractionFeedback(
    lab,
    warmToken,
    "Revisited visible video receives its source after offscreen unload"
  );
  await waitForPlayableVideo(video);
  const warmMediaResource = await video.evaluate((element, startedAt) => {
    const matchingEntries = (
      performance.getEntriesByType("resource") as PerformanceResourceTiming[]
    ).filter(
      (entry) =>
        entry.name === (element as HTMLVideoElement).currentSrc &&
        entry.startTime >= startedAt
    );
    const latest = matchingEntries.at(-1);
    return {
      resourceTimingEntryCount: matchingEntries.length,
      transferSizeBytes: latest?.transferSize ?? -1,
      encodedBodyBytes: latest?.encodedBodySize ?? -1,
      decodedBodyBytes: latest?.decodedBodySize ?? -1,
    };
  }, warmToken.startedAt);
  const warmReady = await measureCanvasReady(
    lab,
    warmToken,
    "Warm visible video has a decoded frame and resumes playback"
  );
  const warmSample = await lab.finishCapture(
    warmToken,
    "visible-video",
    "warm-visible",
    warmFeedback,
    warmReady,
    {
      projectCardIndex: 6,
      assetType: "local production WebM",
      readyState: "HAVE_CURRENT_DATA or greater with decoded dimensions",
      playbackActive: true,
      videoWasUnloadedOffscreen: true,
      browserHttpCacheEnabled: true,
      cacheState: "offscreen unload followed by revisit in the warmed context",
      warmMediaResourceTimingEntries:
        warmMediaResource.resourceTimingEntryCount,
      warmMediaTransferSizeBytes: warmMediaResource.transferSizeBytes,
      warmMediaEncodedBodyBytes: warmMediaResource.encodedBodyBytes,
      warmMediaDecodedBodyBytes: warmMediaResource.decodedBodyBytes,
    }
  );
  samples.push(warmSample);
  await saveSamples(lab, samples);
});
