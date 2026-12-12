import { test as base, expect, type Page } from "@playwright/test";
import { PINNED_FONT_STYLESHEET } from "./visual/font-stylesheet";

interface E2EOptions {
  enableLamp: boolean;
  pinVisualFonts: boolean;
}

export const test = base.extend<E2EOptions>({
  enableLamp: [false, { option: true }],
  page: async ({ baseURL, enableLamp, page, pinVisualFonts }, use) => {
    if (!baseURL) {
      throw new Error("E2E tests require a configured baseURL");
    }

    const appOrigin = new URL(baseURL).origin;
    await page.addInitScript(
      ({ keepLamp }) => {
        // The desk lamp switches on wherever WebGPU works, and hosted runners
        // differ in GPU support. Hide WebGPU so every run gets the DOM shading.
        if (!keepLamp) {
          Reflect.deleteProperty(Navigator.prototype, "gpu");
        }

        let seed = 0x7a_4d_13_5b;
        Math.random = () => {
          seed = (seed * 48_271) % 2_147_483_647;
          return (seed - 1) / 2_147_483_646;
        };

        const trackedWindow = window as Window & {
          __e2eVisualMutationCount?: number;
        };
        trackedWindow.__e2eVisualMutationCount = 0;
        const observer = new MutationObserver((records) => {
          if (
            records.some(
              (record) =>
                record.type === "childList" || record.attributeName === "style"
            )
          ) {
            trackedWindow.__e2eVisualMutationCount =
              (trackedWindow.__e2eVisualMutationCount ?? 0) + 1;
          }
        });
        observer.observe(document.documentElement, {
          attributeFilter: ["style"],
          attributes: true,
          childList: true,
          subtree: true,
        });
      },
      { keepLamp: enableLamp }
    );

    await page.route("**/*", async (route) => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin === appOrigin) {
        await route.continue();
        return;
      }

      if (
        pinVisualFonts &&
        requestUrl.origin === "https://fonts.googleapis.com"
      ) {
        await route.fulfill({
          body: PINNED_FONT_STYLESHEET,
          contentType: "text/css; charset=utf-8",
        });
        return;
      }

      await route.abort("blockedbyclient");
    });

    await use(page);
  },
  pinVisualFonts: [false, { option: true }],
});

/**
 * The canvas holds its first view hidden, then plays a short entrance in
 * which every item rises and tilts into place. Geometry read before it ends
 * is mid-flight; the container drops `data-entrance` once it has settled.
 */
export const waitForCanvasEntrance = async (page: Page) => {
  await expect(page.locator(".react-transform-component")).toBeAttached();
  // Headless Chromium without a GPU draws WebGL in software, and the swag
  // bag's first frames then hold the main thread for ~3s, so the entrance
  // ends ~5s after load: right at the default timeout, which failed about
  // half the canvas specs at random.
  await expect(page.locator("[data-entrance]")).toHaveCount(0, {
    timeout: 15_000,
  });
};
