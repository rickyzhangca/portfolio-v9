import { expect, type Locator, type Page } from "@playwright/test";
import { waitForCanvasEntrance } from "../fixtures";
import { waitForPinnedFonts, waitForVisualStability } from "./helpers";

// The archived portfolios' hosts (src/components/time-machine/versions.ts).
const ARCHIVE_HOSTS = new Set(["archive.rickyzhang.me", "v8.rickyzhang.me"]);

export const openDesk = async (page: Page) => {
  await page.goto("/");
  await waitForPinnedFonts(page);
  await waitForCanvasEntrance(page);
};

export const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

export const expandByKeyboard = async (page: Page, name: string) => {
  const toggle = button(page, name);
  await toggle.press("Enter");
  await toggle.evaluate((element) => element.blur());
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
};

/**
 * Rests the pointer on the middle of the visible part of an element, as a
 * visitor would, once whatever just opened has landed: a pointer aimed
 * mid-flight misses, and cards at the screen's foot are only partly shown.
 */
export const hoverCentre = async (page: Page, target: Locator) => {
  await waitForVisualStability(page);
  const box = await target.boundingBox();
  const viewport = page.viewportSize();
  if (!(box && viewport)) {
    throw new Error("Hover target has no rendered bounds");
  }
  const left = Math.max(box.x, 0);
  const top = Math.max(box.y, 0);
  const right = Math.min(box.x + box.width, viewport.width);
  const bottom = Math.min(box.y + box.height, viewport.height);
  if (right <= left || bottom <= top) {
    throw new Error("Hover target is off screen");
  }
  await page.mouse.move((left + right) / 2, (top + bottom) / 2, { steps: 4 });
};

export const stubArchiveHosts = async (page: Page) => {
  // The archived sites live on another origin; stand in a fixed page so
  // the frame shows the same thing on every run.
  await page.route(
    (url) => ARCHIVE_HOSTS.has(url.hostname),
    (route) =>
      route.fulfill({
        body: '<!doctype html><html><body style="margin:0;display:grid;place-items:center;height:100vh;font:24px sans-serif;background:#e8e4da;color:#555">Archived portfolio</body></html>',
        contentType: "text/html",
      })
  );
};

export const scrollReaderToEnd = async (viewport: Locator) => {
  // The article keeps growing as images decode and the layout settles, so
  // scroll again until the bottom stays the bottom.
  let lastHeight = -1;
  await expect
    .poll(
      async () => {
        const height = await viewport.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
          return element.scrollHeight;
        });
        const settled = height === lastHeight;
        lastHeight = height;
        return settled;
      },
      { intervals: [250] }
    )
    .toBe(true);
};
