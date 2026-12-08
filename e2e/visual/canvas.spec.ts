import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "../fixtures";
import {
  expectVisualSnapshot,
  waitForPinnedFonts,
  waitForVisualStability,
} from "./helpers";

const EXPLORING_AI = /Exploring AI/u;

test.use({ pinVisualFonts: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForPinnedFonts(page);
  await waitForCanvasEntrance(page);
});

test("captures the initial canvas", async ({ page }) => {
  const welcomeNote = page
    .locator('[data-card-stack-id="github-stack"]')
    .getByText(EXPLORING_AI);
  await expect
    .poll(() =>
      welcomeNote.evaluate((element) => {
        let current: HTMLElement | null = element as HTMLElement;
        while (current) {
          if (
            Number.parseFloat(window.getComputedStyle(current).opacity) <= 0
          ) {
            return false;
          }
          current = current.parentElement;
        }
        return true;
      })
    )
    .toBe(true);
  await expectVisualSnapshot(page, "canvas-initial.png");
});

test("captures the expanded GitHub stack", async ({ page }) => {
  const github = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  await github.press("Enter");
  await github.evaluate((element) => element.blur());
  await expect(github).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.locator('[data-card-stack-id="github-stack"]').getByText(EXPLORING_AI)
  ).toBeVisible();
  await expectVisualSnapshot(page, "canvas-github-expanded.png");
});

test("captures SV-1 lifted with its first slide inserted", async ({ page }) => {
  const envelope = page.getByRole("button", { name: "View FPSR", exact: true });
  await envelope.press("Enter");
  const viewer = page.locator("[data-sv1-viewer]");
  await expect(viewer).toHaveAttribute("data-sv1-seated", "0");
  await page.locator(":focus").evaluate((element) => {
    (element as HTMLElement).blur();
  });
  await waitForVisualStability(page);
  await expectVisualSnapshot(page, "canvas-fun-expanded.png");
});

test("captures the expanded swag collection", async ({ page }) => {
  const swagCollection = page.getByRole("button", {
    name: "Toggle swag collection",
    exact: true,
  });
  await swagCollection.press("Enter");
  await swagCollection.evaluate((element) => element.blur());
  await expect(swagCollection).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.locator('[data-swag-stack-id="swag-stack"] img').first()
  ).toBeVisible();
  await expectVisualSnapshot(page, "canvas-swag-expanded.png");
});

test("captures the about dialog", async ({ page }) => {
  await page.getByRole("button", { name: "Open about", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "About" })).toBeVisible();
  await expectVisualSnapshot(page, "canvas-dialog.png");
});
