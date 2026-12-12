import type { Locator, Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

export const BLUR_BACKDROP_RE = /blur\(/u;

export const openSchemeControl = async (page: Page) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.evaluate(
      async () => !!(await navigator.gpu?.requestAdapter())
    )),
    "WebGPU adapter unavailable"
  );
  return page.getByRole("radiogroup", { name: "Color scheme" });
};

// Sample the painted lens, not the DOM icon underneath it. Check the icon
// contrast and that the lens fades over the already visible resting pill.
export const sampleLanding = (radio: Locator) =>
  radio.evaluate(async (item) => {
    const track = item.closest("[role=radiogroup]");
    const icon = item.querySelector("svg");
    if (!(track && icon)) {
      throw new Error("Missing scheme track or icon");
    }
    const box = icon.getBoundingClientRect();
    const sign = document.documentElement.classList.contains("dark") ? 1 : -1;
    let last: number | undefined;
    let fadedOverPill = false;
    let finishedBeforeHandoff = false;
    await new Promise<void>((resolve, reject) => {
      const deadline = performance.now() + 5000;
      const sample = () => {
        const canvas = track.querySelector("canvas");
        const ctx = canvas?.getContext("2d");
        if (
          canvas &&
          ctx &&
          track.hasAttribute("data-glass-moving") &&
          !track.hasAttribute("data-glass-traveling")
        ) {
          const rect = canvas.getBoundingClientRect();
          const scale = canvas.width / rect.width;
          const x = Math.round((box.left - rect.left) * scale);
          const y = Math.round((box.top - rect.top) * scale);
          const w = Math.round(box.width * scale);
          const h = Math.round(box.height * scale);
          const pill = ctx.getImageData(x - 2 * scale, y + h / 2, 1, 1).data;
          if (pill[3] === 255) {
            const pixels = ctx.getImageData(x, y, w, h).data;
            let contrast = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              contrast = Math.max(contrast, sign * (pixels[i] - pill[0]));
            }
            const highlight = item.querySelector("[data-glass-highlight]");
            if (highlight && getComputedStyle(highlight).opacity === "1") {
              const opacity = Number(getComputedStyle(canvas).opacity);
              fadedOverPill ||= opacity > 0.05 && opacity < 0.95;
              finishedBeforeHandoff ||= opacity === 0;
            }
            last = contrast;
          }
        } else if (
          last !== undefined &&
          !track.hasAttribute("data-glass-moving")
        ) {
          resolve();
          return;
        }
        if (performance.now() > deadline) {
          reject(new Error("No painted lens landing and handoff"));
          return;
        }
        requestAnimationFrame(sample);
      };
      sample();
    });
    return { contrast: last, fadedOverPill, finishedBeforeHandoff };
  });
