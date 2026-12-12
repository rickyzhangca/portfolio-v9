import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import type { PerformanceLab, PerformanceSample } from "./performance-support";
import {
  transformStyle,
  panElementIntoView,
  measureInteractionFeedback,
  measureCanvasReady,
} from "./interactions-support";

export const countVisibleDecodedProjectImages = async (
  stack: Locator
): Promise<number> =>
  stack.evaluate((root) => {
    const intersectsViewport = (image: HTMLImageElement): boolean => {
      const bounds = image.getBoundingClientRect();
      const style = getComputedStyle(image);
      return (
        bounds.width > 0 &&
        bounds.height > 0 &&
        bounds.right > 0 &&
        bounds.bottom > 0 &&
        bounds.left < window.innerWidth &&
        bounds.top < window.innerHeight &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    return [...root.querySelectorAll<HTMLImageElement>("img[alt]")]
      .filter((image) => image.alt !== "Wealthsimple")
      .filter(intersectsViewport)
      .filter((image) => image.complete && image.naturalWidth > 0).length;
  });

export const waitForVisibleDecodedProjectImages = async (
  stack: Locator
): Promise<number> => {
  await expect
    .poll(() => countVisibleDecodedProjectImages(stack))
    .toBeGreaterThanOrEqual(3);
  const decodedCount = await stack.evaluate(async (root) => {
    const visibleImages = [
      ...root.querySelectorAll<HTMLImageElement>("img[alt]"),
    ]
      .filter((image) => image.alt !== "Wealthsimple")
      .filter((image) => {
        const bounds = image.getBoundingClientRect();
        const style = getComputedStyle(image);
        return (
          bounds.width > 0 &&
          bounds.height > 0 &&
          bounds.right > 0 &&
          bounds.bottom > 0 &&
          bounds.left < window.innerWidth &&
          bounds.top < window.innerHeight &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity) > 0
        );
      });
    await Promise.all(visibleImages.map((image) => image.decode()));
    return visibleImages.filter(
      (image) => image.complete && image.naturalWidth > 0
    ).length;
  });
  expect(decodedCount).toBeGreaterThanOrEqual(3);
  return decodedCount;
};

export const openWealthsimpleStack = async (
  page: Page,
  lab: PerformanceLab,
  samples: PerformanceSample[],
  phase: string
): Promise<void> => {
  const wealthsimpleToggle = page.getByRole("button", {
    name: "Toggle Wealthsimple",
    exact: true,
  });
  const stack = page.locator('[data-card-stack-id="wealthsimple-stack"]');
  const projectImages = stack.locator("img[alt]");
  const token = await lab.startCapture("wealthsimple-large-stack", phase);

  await wealthsimpleToggle.click();
  await expect(wealthsimpleToggle).toHaveAttribute("aria-expanded", "true");
  await expect(stack).toHaveAttribute("data-expanded", "true");
  const feedback = await measureInteractionFeedback(
    lab,
    token,
    "Wealthsimple cover aria-expanded becomes true"
  );

  await expect(projectImages).toHaveCount(15);
  const visibleDecodedProjectImages =
    await waitForVisibleDecodedProjectImages(stack);
  const ready = await measureCanvasReady(
    lab,
    token,
    "All 14 image-rich project cards are present and at least three visible project images decode"
  );
  samples.push(
    await lab.finishCapture(
      token,
      "wealthsimple-large-stack",
      phase,
      feedback,
      ready,
      {
        childCards: 14,
        projectImageElements: 14,
        visibleDecodedProjectImages,
        cacheState: phase === "cold" ? "first stack expansion" : "warm reopen",
      }
    )
  );
};

export const spinWheelPan = async (
  page: Page,
  steps: number
): Promise<{ before: string; after: string }> => {
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error("Performance scenarios require a fixed viewport");
  }

  const before = await transformStyle(page);
  await page.mouse.move(20, viewport.height - 12);
  for (let index = 0; index < steps; index += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    await page.mouse.wheel(index % 2 === 0 ? 3 : 2, 4);
    await page.waitForTimeout(12);
  }
  const after = await transformStyle(page);
  return { before, after };
};

export const videoHasSource = async (video: Locator): Promise<boolean> =>
  video.evaluate((element) =>
    Boolean(element.getAttribute("src") || element.querySelector("source[src]"))
  );

export const waitForPlayableVideo = async (video: Locator): Promise<void> => {
  await expect
    .poll(() =>
      video.evaluate(
        (element: HTMLVideoElement) =>
          element.readyState >= 2 &&
          element.videoWidth > 0 &&
          element.videoHeight > 0 &&
          !element.paused
      )
    )
    .toBe(true);
};

export const centerVideoAndMeasure = async (
  page: Page,
  lab: PerformanceLab,
  token: Awaited<ReturnType<PerformanceLab["startCapture"]>>,
  video: Locator,
  samples: PerformanceSample[]
): Promise<void> => {
  await panElementIntoView(page, video);
  await expect.poll(() => videoHasSource(video)).toBe(true);
  const feedback = await measureInteractionFeedback(
    lab,
    token,
    "Visible project video receives a source"
  );
  await waitForPlayableVideo(video);
  const ready = await measureCanvasReady(
    lab,
    token,
    "Visible video has a decoded frame and is actively playing"
  );
  samples.push(
    await lab.finishCapture(
      token,
      "visible-video",
      "cold-visible",
      feedback,
      ready,
      {
        projectCardIndex: 6,
        assetType: "local production WebM",
        readyState: "HAVE_CURRENT_DATA or greater with decoded dimensions",
        playbackActive: true,
        cacheState: "first visible load",
      }
    )
  );
};
