import { expect, type Locator, type Page } from "@playwright/test";
import { waitForCanvasEntrance } from "../fixtures";
import { waitForMotionToSettle } from "./motion-helpers";
import { waitForVisibleImages } from "./image-helpers";

export { waitForPinnedFonts } from "./fonts-helper";
export { freezeVisibleVideosAtStart } from "./video-helpers";

export const waitForVisualStability = async (page: Page) => {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  // Article and error pages have no canvas, so no entrance to wait for.
  if ((await page.locator(".react-transform-component").count()) > 0) {
    await waitForCanvasEntrance(page);
  }
  await waitForMotionToSettle(page);
  await waitForVisibleImages(page);
  await waitForMotionToSettle(page);
};

const PNG_EXTENSION = /\.png$/u;

/**
 * One state of the page: its pixels, and its accessibility tree (roles,
 * names, text and states), which catches a lost label or a changed control
 * even where the pixels happen to agree.
 */
export const expectVisualSnapshot = async (
  page: Page,
  name: string,
  {
    mask = [],
    maxDiffPixels,
  }: {
    mask?: Locator[];
    /**
     * Only for states drawn by a live simulation stepped by frame timing,
     * with a comment saying why; everything else must match exactly.
     */
    maxDiffPixels?: number;
  } = {}
) => {
  await waitForVisualStability(page);
  // Soft, so a changed state reports both its pixel and its tree differences.
  await expect.soft(page).toHaveScreenshot(name, {
    animations: "disabled",
    caret: "hide",
    mask,
    ...(maxDiffPixels === undefined ? {} : { maxDiffPixels }),
  });
  await expect.soft(page.locator("body")).toMatchAriaSnapshot({
    name: name.replace(PNG_EXTENSION, ".aria.yml"),
  });
};
