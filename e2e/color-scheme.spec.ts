import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

test.use({
  channel: "chromium",
  colorScheme: "light",
  deviceScaleFactor: 2,
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});

test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "desktop WebGPU control"
);

test("a saved dark desk paints before the app loads and stays dark through startup", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("color-scheme", '"dark"')
  );
  let releaseScripts!: () => void;
  const appScripts = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") {
      await appScripts;
    }
    await route.fallback();
  });
  try {
    await page.goto("/", { waitUntil: "commit" });
    test.skip(
      !(await page.evaluate(
        async () => !!(await navigator.gpu?.requestAdapter())
      )),
      "WebGPU adapter unavailable"
    );
    const root = page.locator("html");
    await expect(root).toHaveAttribute("data-nocturne-start", "");
    await expect(root).toHaveCSS("--night-surface", "1");
    const minimumNight = await page.evaluateHandle(() => {
      const samples = { minimum: 1 };
      const html = document.documentElement;
      const record = () => {
        samples.minimum = Math.min(
          samples.minimum,
          Number(getComputedStyle(html).getPropertyValue("--night-surface"))
        );
        if (html.dataset.lighting !== "nocturne") {
          requestAnimationFrame(record);
        }
      };
      record();
      return samples;
    });
    releaseScripts();
    await expect(root).toHaveAttribute("data-lighting", "nocturne");
    await expect(root).not.toHaveAttribute("data-nocturne-start", "");
    await expect(root).toHaveCSS("--night-surface", "1");
    expect(await minimumNight.evaluate(({ minimum }) => minimum)).toBe(1);
  } finally {
    releaseScripts();
  }
});

test("the playground control fades in with the first wave", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "commit" });
  const canvas = page.locator("[data-entrance]");
  await expect(canvas).toBeAttached();
  const fadeStart = await canvas.evaluate(
    (root) =>
      new Promise<number>((resolve) => {
        let start: number | undefined;
        const sample = (now: number) => {
          if (root.getAttribute("data-entrance") === "playing") {
            start ??= now;
            const control = root.querySelector(
              '[aria-label="Open playground"]'
            );
            const opacity = control
              ? Number(getComputedStyle(control).opacity)
              : 0;
            if (opacity > 0.05 && opacity < 0.95) {
              resolve(now - start);
              return;
            }
          } else if (!root.hasAttribute("data-entrance")) {
            resolve(Number.POSITIVE_INFINITY);
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      })
  );
  expect(fadeStart).toBeLessThan(360);
});

test("a folder below the fold is already lit when it scrolls into view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 650 });
  await page.addInitScript(() =>
    localStorage.setItem("color-scheme", '"dark"')
  );
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.evaluate(
      async () => !!(await navigator.gpu?.requestAdapter())
    )),
    "WebGPU adapter unavailable"
  );

  const cover = page.locator(
    '[data-card-stack-id="writing-stack"] [data-folder-open]'
  );
  const glass = cover.locator("canvas[data-folder-lighting]");
  await expect(page.locator("html")).toHaveCSS("--night-surface", "1");
  expect(
    await cover.evaluate((el) => el.getBoundingClientRect().top)
  ).toBeGreaterThan(await page.evaluate(() => window.innerHeight));

  // The glass is drawn and the CSS look dropped before anything scrolls in.
  await expect(glass).toHaveCSS("opacity", "1");
  await expect(cover.locator("[data-folder-css-surface]")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)"
  );

  // From the first frame the folder shows, the glass must already be opaque.
  await cover.evaluate((el) => {
    const frames: { glass: string; top: number }[] = [];
    (window as unknown as { __folderFrames: typeof frames }).__folderFrames =
      frames;
    const canvas = el.querySelector("canvas[data-folder-lighting]");
    const sample = () => {
      const { top } = el.getBoundingClientRect();
      if (canvas && top < window.innerHeight) {
        frames.push({ glass: getComputedStyle(canvas).opacity, top });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.mouse.move(20, 20);
  await page.mouse.wheel(0, 660);
  await expect
    .poll(() => cover.evaluate((el) => el.getBoundingClientRect().top))
    .toBeLessThan(await page.evaluate(() => window.innerHeight));
  await page.waitForTimeout(500);

  const shown = await page.evaluate(
    () =>
      (window as unknown as { __folderFrames: { glass: string }[] })
        .__folderFrames
  );
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.filter((frame) => frame.glass !== "1")).toEqual([]);
});
