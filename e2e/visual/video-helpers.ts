import { expect, type Locator } from "@playwright/test";

export const freezeVisibleVideosAtStart = async (videos: Locator) => {
  await expect
    .poll(
      () =>
        videos.evaluateAll((elements) => {
          const visibleVideos = elements.filter((element) => {
            if (!(element instanceof HTMLVideoElement)) {
              return false;
            }
            const bounds = element.getBoundingClientRect();
            return (
              bounds.width > 0 &&
              bounds.height > 0 &&
              bounds.right > 0 &&
              bounds.bottom > 0 &&
              bounds.left < window.innerWidth &&
              bounds.top < window.innerHeight
            );
          });
          return visibleVideos.every(
            (video) =>
              video instanceof HTMLVideoElement &&
              Boolean(video.currentSrc) &&
              (video.readyState >= 2 || video.error !== null)
          );
        }),
      { timeout: 15_000 }
    )
    .toBe(true);

  await videos.evaluateAll(async (elements) => {
    for (const element of elements) {
      if (!(element instanceof HTMLVideoElement)) {
        continue;
      }
      const bounds = element.getBoundingClientRect();
      const isInViewport =
        bounds.width > 0 &&
        bounds.height > 0 &&
        bounds.right > 0 &&
        bounds.bottom > 0 &&
        bounds.left < window.innerWidth &&
        bounds.top < window.innerHeight;
      if (!isInViewport) {
        continue;
      }

      element.pause();
      if (element.error || element.readyState < 2) {
        continue;
      }
      // Seek even when already at 0: a video paused before it ever played
      // still shows its poster, and only a seek swaps in the first frame.

      const seeked = new Promise<void>((resolve) => {
        element.addEventListener("seeked", () => resolve(), { once: true });
      });
      element.currentTime = 0;
      if (element.seeking) {
        // biome-ignore lint/performance/noAwaitInLoops: frames are awaited one at a time
        await seeked;
      }
      element.pause();
    }
  });
};
