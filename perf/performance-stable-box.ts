import type { Locator } from "@playwright/test";

export const waitForStableBox = async (
  locator: Locator,
  stableFrames = 5,
  timeoutMs = 10_000
): Promise<void> => {
  await locator.evaluate(
    (element, options) =>
      new Promise<void>((resolve, reject) => {
        let previous: number[] | null = null;
        let stableCount = 0;
        const beganAt = performance.now();

        const check = () => {
          const rect = element.getBoundingClientRect();
          const current = [rect.x, rect.y, rect.width, rect.height];
          if (
            previous &&
            current.every(
              (value, index) => Math.abs(value - (previous?.[index] ?? 0)) < 0.5
            )
          ) {
            stableCount += 1;
          } else {
            stableCount = 0;
          }
          previous = current;

          if (stableCount >= options.stableFrames) {
            resolve();
            return;
          }
          if (performance.now() - beganAt >= options.timeoutMs) {
            reject(
              new Error("Target layout did not settle during the guard window")
            );
            return;
          }
          requestAnimationFrame(check);
        };

        requestAnimationFrame(check);
      }),
    { stableFrames, timeoutMs }
  );
};
