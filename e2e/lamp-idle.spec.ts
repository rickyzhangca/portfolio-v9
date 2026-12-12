import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

interface LampWork {
  bounds: number;
  styles: number;
}

declare global {
  interface Window {
    __lampWork: LampWork;
    __presentedSurfaces: WeakSet<HTMLCanvasElement>;
  }
}

const sampleWork = (page: Page) =>
  page.evaluate(async () => {
    window.__lampWork = { bounds: 0, styles: 0 };
    await new Promise((resolve) => setTimeout(resolve, 500));
    return window.__lampWork;
  });

const expectSleeping = async (page: Page) => {
  await expect
    .poll(() => sampleWork(page), { timeout: 10_000 })
    .toEqual({
      bounds: 0,
      styles: 0,
    });
};

test.use({
  channel: "chromium",
  deviceScaleFactor: 2,
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
  viewport: { height: 900, width: 1440 },
});
test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "requires desktop WebGPU"
);

test("folders warm in reach of the first pan, not across the whole desk", async ({
  page,
}) => {
  await page.setViewportSize({ height: 480, width: 700 });
  await page.addInitScript(() => {
    window.__presentedSurfaces = new WeakSet();
    if (typeof GPUCanvasContext === "undefined") {
      return;
    }
    const present = GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture = function () {
      const texture = present.call(this);
      if (this.canvas instanceof HTMLCanvasElement) {
        window.__presentedSurfaces.add(this.canvas);
      }
      return texture;
    };
  });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.getByRole("radiogroup", { name: "Color scheme" }).count()),
    "WebGPU adapter unavailable"
  );
  const company = page.getByRole("button", {
    name: "Toggle Mosaic",
    exact: true,
  });
  await expect(company).not.toBeInViewport();
  await expect(company).toHaveCSS("filter", "none");
  const mosaicSurface = company.locator("[data-folder-lighting]");
  const mosaicPresented = () =>
    mosaicSurface.evaluate((canvas) =>
      window.__presentedSurfaces.has(canvas as HTMLCanvasElement)
    );

  const folder = page.locator('[data-card-stack-id="writing-stack"]');
  const cover = folder.locator('[data-lamp-shape="folder"]');
  const paper = folder.locator("[data-paper-frame] > canvas.z-10");
  await expect(cover).not.toBeInViewport();
  await expect
    .poll(() =>
      paper.evaluateAll(
        (layers) =>
          layers.length > 0 &&
          layers.every(
            (layer) =>
              layer instanceof HTMLCanvasElement &&
              window.__presentedSurfaces.has(layer) &&
              getComputedStyle(layer).opacity === "1"
          )
      )
    )
    .toBe(true);

  await page.mouse.move(5, 5);
  expect(await mosaicPresented()).toBe(false);
  await page.mouse.wheel(125, 0);
  await expect.poll(mosaicPresented).toBe(true);
  await expect(company).not.toBeInViewport();
  await expect(mosaicSurface).toHaveCSS("opacity", "1");

  const y = await cover.evaluate((el) => el.getBoundingClientRect().top);
  // Chromium halves the wheel delta at 2x DPR.
  await page.mouse.wheel(0, 2 * (y - 100));
  await expect(cover).toBeInViewport();
  await expect(paper.first()).toHaveCSS("opacity", "1");
});

test("the lamp sleeps, wakes for interaction and sleeps with a reader open", async ({
  page,
}) => {
  // Waits out several wakes, each up to 10s to settle.
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    window.__lampWork = { bounds: 0, styles: 0 };
    const readStyle = window.getComputedStyle;
    window.getComputedStyle = function (...args) {
      window.__lampWork.styles += 1;
      return readStyle.apply(this, args);
    };
    const readBounds = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      if (this.matches("[data-lamp-shadow], .react-transform-component")) {
        window.__lampWork.bounds += 1;
      }
      return readBounds.call(this);
    };
  });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  // The colour scheme tabs appear in the toolbar only once the lamp is running.
  const scheme = page.getByRole("radiogroup", { name: "Color scheme" });
  test.skip((await scheme.count()) === 0, "WebGPU adapter unavailable");
  await expectSleeping(page);
  await page.mouse.move(1100, 100);
  expect((await sampleWork(page)).bounds).toBeGreaterThan(0);
  await expectSleeping(page);

  // ID-1's paddle and copy button travel, glow and LED land exactly on
  // their targets, so a hovered or flashed unit stops asking for frames.
  const linkedin = page.getByRole("link", { exact: true, name: "LinkedIn" });
  await linkedin.hover();
  await expect(page.locator("[data-id1-readout]")).toHaveText(
    "/in/ricky-zhang ↗"
  );
  await expectSleeping(page);
  await page
    .getByRole("button", { exact: true, name: "Copy email address" })
    .click();
  await expectSleeping(page);
  await page.mouse.move(5, 5);
  await expectSleeping(page);

  const wealthsimple = page.getByRole("button", {
    exact: true,
    name: "Toggle Wealthsimple",
  });
  await wealthsimple.click();
  await expect(wealthsimple).toHaveAttribute("aria-expanded", "true");
  await page.mouse.move(5, 5);
  await expectSleeping(page);
  await page.keyboard.press("Escape");
  await expectSleeping(page);

  const swag = page.getByRole("button", {
    exact: true,
    name: "Toggle swag collection",
  });
  await swag.press("Enter");
  await expect(swag).toHaveAttribute("aria-expanded", "true");
  await page.mouse.move(5, 5);
  await expectSleeping(page);
  await page.keyboard.press("Escape");
  await expectSleeping(page);

  const about = page.getByRole("button", { exact: true, name: "Open about" });
  await about.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectSleeping(page);
  await page.mouse.move(500, 300);
  await expectSleeping(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.mouse.move(1200, 400);
  expect((await sampleWork(page)).bounds).toBeGreaterThan(0);
  await expectSleeping(page);

  // Settled in Nocturne the rig is stationary: pointer moves away from the
  // cards wake nothing.
  await scheme.getByRole("radio", { name: "Dark" }).click();
  await page.mouse.move(700, 160);
  await expectSleeping(page);
  await page.mouse.move(760, 180, { steps: 8 });
  expect(await sampleWork(page)).toEqual({ bounds: 0, styles: 0 });
});
