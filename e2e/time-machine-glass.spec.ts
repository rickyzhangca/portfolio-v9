import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import {
  openTimeMachine,
  versionWindow,
  centerOffset,
} from "./time-machine-support";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
});

test("clear room glass reflects moving windows in real time", async ({
  browserName,
  page,
}) => {
  test.skip(
    browserName !== "chromium" || (page.viewportSize()?.width ?? 0) < 640,
    "samples desktop Chromium's WebGL output"
  );
  await openTimeMachine(page, { dispatch: true });

  // Give consecutive archive screenshots distinct solid colours so the test
  // reads real WebGL glass pixels without depending on screenshot artwork.
  await Promise.all(
    [
      ["v8", "#ff3200"],
      ["2022-12", "#0080ff"],
    ].map(([id, color]) =>
      versionWindow(page, id)
        .locator("img")
        .evaluate(async (element, fill) => {
          if (!(element instanceof HTMLImageElement)) {
            throw new Error("window screenshot is not an img");
          }
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${fill}"/></svg>`;
          element.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
          await element.decode();
        }, color)
    )
  );

  const sampleTopRim = (button: ReturnType<typeof page.getByRole>) =>
    button.locator("canvas").evaluate((element) => {
      if (!(element instanceof HTMLCanvasElement)) {
        throw new Error("the glass surface is not a canvas");
      }
      const ctx = element.getContext("2d");
      if (!(ctx && element.parentElement) || element.width < 2) {
        return { luma: 0, redMinusBlue: 0 };
      }
      const glassBox = element.getBoundingClientRect();
      const buttonBox = element.parentElement.getBoundingClientRect();
      if (glassBox.width < 2 || buttonBox.width < 2) {
        return { luma: 0, redMinusBlue: 0 };
      }
      const scale = element.width / glassBox.width;
      const x = (buttonBox.left + buttonBox.width / 2 - glassBox.left) * scale;
      const y = (buttonBox.top - glassBox.top) * scale;
      const { data } = ctx.getImageData(
        Math.round(x - 6 * scale),
        Math.round(y + 2 * scale),
        Math.round(12 * scale),
        Math.round(8 * scale)
      );
      let redMinusBlue = 0;
      let luma = 0;
      const count = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        redMinusBlue += data[i] - data[i + 2];
        luma += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      }
      return { luma: luma / count, redMinusBlue: redMinusBlue / count };
    });

  const older = page.getByRole("button", { name: "Older version" });
  const back = page.getByRole("button", { name: "Back to all versions" });

  // On the timeline, v8 lights the rim red, stepping right updates promptly to
  // blue, and stepping back to Now still reflects the bright desk.
  await expect(versionWindow(page, "v8").locator("button")).toBeFocused();
  await expect
    .poll(async () => (await sampleTopRim(older)).redMinusBlue)
    .toBeGreaterThan(8);

  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => (await sampleTopRim(older)).redMinusBlue, {
      timeout: 700,
    })
    .toBeLessThan(-8);

  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(async () => (await sampleTopRim(older)).luma, { timeout: 900 })
    .toBeGreaterThan(40);

  // Opening v8 updates the emerging Back button promptly, and stepping while
  // open switches its rim to blue without waiting for spring rest or cooldown.
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(2);
  await page.keyboard.press("Enter");
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS("outline-style", "solid");
  await expect
    .poll(async () => (await sampleTopRim(back)).redMinusBlue, {
      timeout: 700,
    })
    .toBeGreaterThan(8);

  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => (await sampleTopRim(back)).redMinusBlue, {
      timeout: 700,
    })
    .toBeLessThan(-8);
  await expect(back).toHaveCSS("backdrop-filter", "none");
  await page.keyboard.press("Space");
  await expect(versionWindow(page, "2022-12").locator("button")).toBeFocused();
});

test("the step buttons go away while the wheel leaves the row between windows", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  test.skip(
    page.context().browser()?.browserType().name() === "webkit" &&
      (page.viewportSize()?.width ?? 0) < 768,
    "WebKit iPhone emulation has no mouse wheel"
  );
  await openTimeMachine(page);
  const older = page.getByRole("button", { name: "Older version" });
  await expect(older).toHaveCSS("opacity", "1");
  await page.mouse.move(
    (page.viewportSize()?.width ?? 0) / 2,
    (page.viewportSize()?.height ?? 0) / 2
  );
  await page.mouse.wheel(0, 120);
  await expect(older).toHaveCSS("opacity", "0");
  await expect(older.locator("..")).toHaveAttribute("inert", "");
  // A click on the window the screen's edge cuts glides to it: they return.
  const nextEra = await versionWindow(page, "2022-12").boundingBox();
  if (!nextEra) {
    throw new Error("Dec 2022's window is missing");
  }
  await page.mouse.click(
    Math.min(
      nextEra.x + nextEra.width / 2,
      (page.viewportSize()?.width ?? 0) - 20
    ),
    nextEra.y + nextEra.height / 2
  );
  await expect(older).toHaveCSS("opacity", "1");
});
