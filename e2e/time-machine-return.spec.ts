import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import {
  openTimeMachine,
  canvasScale,
  versionWindow,
  centerOffset,
} from "./time-machine-support";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
});

test("returning from the time machine never slides resume or about away from their frames", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page, { dispatch: true });
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(1.5);

  const recording = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let maxOffset = 0;
        const start = performance.now();
        const sample = () => {
          for (const id of ["resume-item", "about-item"]) {
            const item = document.querySelector(`[data-card-item-id="${id}"]`);
            const frame = item?.querySelector("[data-paper-frame]");
            const surface = item?.querySelector("[data-paper-surface]");
            if (frame && surface) {
              const fb = frame.getBoundingClientRect();
              const sb = surface.getBoundingClientRect();
              maxOffset = Math.max(
                maxOffset,
                Math.hypot(sb.x - fb.x, sb.y - fb.y)
              );
            }
          }
          if (performance.now() - start < 1500) {
            requestAnimationFrame(sample);
          } else {
            resolve(maxOffset);
          }
        };
        requestAnimationFrame(sample);
      })
  );

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Time machine" })).toHaveCount(
    0
  );
  expect(await recording).toBeLessThan(2);
  expect(await canvasScale(page)).toBe(1);
});

test("the opening zoom and sideways glide follow the same spring", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "samples mid-flight compositor frames on desktop Chromium"
  );
  const sampling = page.evaluate(
    () =>
      new Promise<{ left: number; scale: number }[]>((resolve) => {
        const wrapper = document
          .querySelector(".react-transform-wrapper")
          ?.closest<HTMLElement>("div.fixed.inset-0");
        const started = performance.now();
        const samples: { left: number; scale: number }[] = [];
        const sample = () => {
          if (wrapper?.style.transform) {
            const matrix = new DOMMatrixReadOnly(wrapper.style.transform);
            samples.push({ left: matrix.e, scale: matrix.a });
            if (matrix.a < 0.61) {
              resolve(samples);
              return;
            }
          }
          if (performance.now() - started > 10_000) {
            resolve(samples);
          } else {
            requestAnimationFrame(sample);
          }
        };
        requestAnimationFrame(sample);
      })
  );
  await openTimeMachine(page, { cinematic: true });
  const samples = await sampling;
  const width = page.viewportSize()?.width ?? 0;
  const early = samples.find(({ scale }) => scale > 0.8 && scale < 0.96);
  expect(early).toBeDefined();
  if (!early) {
    return;
  }
  const earlyCenter = early.left + (early.scale * width) / 2;
  // A native scroll jump would send the desk offscreen at this scale.
  expect(earlyCenter).toBeGreaterThan(0);
  expect(earlyCenter).toBeLessThan(width / 2 - 10);
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(1.5);
});

for (const origin of ["v8", "2018"]) {
  test(`the car starts returning before the desk lands from ${origin}`, async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop",
      "samples mid-flight compositor frames on desktop Chromium"
    );
    const car = await openTimeMachine(page, { cinematic: true });
    if (origin === "2018") {
      await page.locator("[data-time-machine-scroller]").evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
    }
    await expect
      .poll(() => centerOffset(page, versionWindow(page, origin)))
      .toBeLessThan(1.5);
    const travelling = page.locator(".canvas-entrance-item[data-time-travel]");
    await expect(travelling).toHaveCount(0);
    const sampling = page.evaluate(
      () =>
        new Promise<{ approach: number; toolbar: number }>((resolve) => {
          const wrapper = document
            .querySelector(".react-transform-wrapper")
            ?.closest<HTMLElement>("div.fixed.inset-0");
          const controls = document.querySelector(".canvas-entrance-chrome");
          const scroller = document.querySelector(
            "[data-time-machine-scroller]"
          );
          const started = performance.now();
          let approach = 0;
          let toolbar = 0;
          const sample = () => {
            if (
              !(wrapper && scroller?.isConnected) ||
              performance.now() - started > 3000
            ) {
              resolve({ approach, toolbar });
              return;
            }
            if (wrapper.style.transform) {
              const scale = new DOMMatrixReadOnly(wrapper.style.transform).a;
              if (
                !approach &&
                document.querySelector(
                  ".canvas-entrance-item[data-time-travel]"
                )
              ) {
                approach = scale;
              }
              if (!toolbar && controls && !controls.hasAttribute("inert")) {
                toolbar = scale;
              }
            }
            requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        })
    );
    await page.keyboard.press("Escape");
    const { approach, toolbar } = await sampling;
    expect(approach).toBeGreaterThanOrEqual(0.68);
    expect(approach).toBeLessThan(0.99);
    expect(toolbar).toBeGreaterThanOrEqual(0.99);
    await expect(car).toBeFocused();
    await expect(car.locator("> div").first()).not.toHaveCSS("opacity", "0");
  });
}
