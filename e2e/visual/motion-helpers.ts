import type { Page } from "@playwright/test";

const MAX_STABILITY_FRAMES = 600;
const REQUIRED_STABLE_FRAMES = 10;

export const waitForMotionToSettle = async (page: Page) => {
  await page.evaluate(
    async ({ maxFrames, stableFramesRequired }) => {
      const trackedWindow = window as Window & {
        __e2eVisualMutationCount?: number;
      };
      let lastMutationCount = trackedWindow.__e2eVisualMutationCount;
      if (lastMutationCount === undefined) {
        throw new Error("Visual mutation tracking was not installed");
      }

      const getMotionState = () =>
        Array.from(document.querySelectorAll<HTMLElement>("[style]"))
          .filter((element) => element.style.transform || element.style.opacity)
          .map((element) => {
            const bounds = element.getBoundingClientRect();
            const style = window.getComputedStyle(element);
            return [
              Math.round(bounds.x * 100),
              Math.round(bounds.y * 100),
              Math.round(bounds.width * 100),
              Math.round(bounds.height * 100),
              style.transform,
              style.opacity,
            ].join(",");
          })
          .join(";");

      let lastMotionState = getMotionState();
      let stableFrames = 0;
      for (let frame = 0; frame < maxFrames; frame += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: frames are awaited one at a time
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        });

        const nextMutationCount = trackedWindow.__e2eVisualMutationCount;
        const nextMotionState = getMotionState();
        if (
          nextMutationCount === lastMutationCount &&
          nextMotionState === lastMotionState
        ) {
          stableFrames += 1;
          if (stableFrames >= stableFramesRequired) {
            return;
          }
        } else {
          lastMutationCount = nextMutationCount;
          lastMotionState = nextMotionState;
          stableFrames = 0;
        }
      }

      throw new Error(
        `Canvas styles did not settle within ${maxFrames} animation frames`
      );
    },
    {
      maxFrames: MAX_STABILITY_FRAMES,
      stableFramesRequired: REQUIRED_STABLE_FRAMES,
    }
  );
};
