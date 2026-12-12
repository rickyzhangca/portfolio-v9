import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "../fixtures";
import {
  expectVisualSnapshot,
  waitForVisualFonts,
  waitForVisualStability,
} from "./helpers";

/**
 * The 1440px states only see the desk's top-left corner. A screen this size
 * shows the whole resting scene at once, items below the first view (the toy
 * time machine, the street map) included.
 */
test.use({
  viewport: { width: 3000, height: 2200 },
});

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await waitForVisualFonts(page);
});

test("captures the whole resting desk", async ({ page }) => {
  await expectVisualSnapshot(page, "overview-desk.png");
});

test("captures the time machine timeline", async ({ page }) => {
  const car = page.getByRole("button", {
    name: "Time travel to earlier portfolios",
  });
  await car.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Older version" })
  ).toBeVisible();
  await waitForVisualStability(page);
  await expectVisualSnapshot(page, "overview-time-machine.png");
});
