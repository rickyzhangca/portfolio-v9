import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

interface MossTargets {
  ascii: number;
  cloudWidths: number[];
  frost: number;
  scenes: number;
}

declare global {
  interface Window {
    __mossTargets: MossTargets;
  }
}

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

test("Moss adapts only clouds, skips unused targets and returns to full quality for flight", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__mossTargets = { ascii: 0, cloudWidths: [], frost: 0, scenes: 0 };
    if (typeof GPUDevice === "undefined") {
      return;
    }
    const { createTexture } = GPUDevice.prototype;
    GPUDevice.prototype.createTexture = function (descriptor) {
      const texture = createTexture.call(this, descriptor);
      const targets = window.__mossTargets;
      if (texture.label === "Moss cloud color") {
        targets.cloudWidths.push(texture.width);
      } else if (texture.label === "Moss ASCII flow") {
        targets.ascii += 1;
        const destroy = texture.destroy.bind(texture);
        texture.destroy = () => {
          targets.ascii -= 1;
          destroy();
        };
      } else if (texture.label.startsWith("Moss frost")) {
        targets.frost += 1;
        const destroy = texture.destroy.bind(texture);
        texture.destroy = () => {
          targets.frost -= 1;
          destroy();
        };
      } else if (texture.label === "Moss scene") {
        targets.scenes += 1;
      }
      return texture;
    };
    const { getMappedRange } = GPUBuffer.prototype;
    GPUBuffer.prototype.getMappedRange = function (...args) {
      if (this.label === "Moss cloud timing readback") {
        return new BigUint64Array([0n, 12_000_000n]).buffer;
      }
      return getMappedRange.apply(this, args);
    };
  });
  await page.goto("/?moss-quality=adaptive");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.evaluate(async () =>
      (await navigator.gpu?.requestAdapter())?.features.has("timestamp-query")
    )),
    "WebGPU timestamp queries unavailable"
  );
  await page
    .getByRole("button", { name: "Toggle fun projects" })
    .press("Enter");
  const moss = page.getByRole("dialog", { name: "Moss World" });
  await expect(moss).toBeVisible();
  const targets = () => page.evaluate(() => window.__mossTargets);
  await expect.poll(targets, { timeout: 15_000 }).toEqual({
    ascii: 1,
    cloudWidths: [1224, 1008],
    // The dock's and Close's glass blur what they bend: half + two quarters.
    frost: 3,
    scenes: 1,
  });
  await page.keyboard.press("m");
  await expect.poll(async () => (await targets()).ascii).toBe(0);
  await page.keyboard.press("m");
  await expect.poll(async () => (await targets()).ascii).toBe(1);
  await page.keyboard.press("Escape");
  await expect(moss).toHaveCount(0, { timeout: 10_000 });
  expect(await targets()).toEqual({
    ascii: 0,
    cloudWidths: [1224, 1008, 1224],
    frost: 0,
    scenes: 1,
  });
});
