import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "../fixtures";
import { expectVisualSnapshot, waitForPinnedFonts } from "./helpers";

/**
 * The compact layout: one column, a bounded camera and Close pills. Phones
 * have no fun projects, swag, laptop, street map or time machine.
 */
test.use({ pinVisualFonts: true });

const openDesk = async (page: Page) => {
  await page.goto("/");
  await waitForPinnedFonts(page);
  await waitForCanvasEntrance(page);
};

const expandByKeyboard = async (page: Page, name: string) => {
  const toggle = page.getByRole("button", { name, exact: true });
  await toggle.press("Enter");
  await toggle.evaluate((element) => element.blur());
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
};

test("captures the compact desk", async ({ page }) => {
  await openDesk(page);
  await expectVisualSnapshot(page, "phone-desk.png");
});

test("captures a compact expanded stack", async ({ page }) => {
  await openDesk(page);
  await expandByKeyboard(page, "Toggle GitHub");
  await expect(
    page.getByRole("button", { name: "Close", exact: true })
  ).toBeVisible();
  await expectVisualSnapshot(page, "phone-github-expanded.png");
});

test("captures the compact writing folder", async ({ page }) => {
  await openDesk(page);
  await expandByKeyboard(page, "Toggle Thoughts folder");
  await expectVisualSnapshot(page, "phone-writing-expanded.png");
});

test("captures an article opened from the compact folder", async ({ page }) => {
  await openDesk(page);
  await expandByKeyboard(page, "Toggle Thoughts folder");
  await page
    .getByRole("link", { exact: true, name: "Read Ephemeral Design" })
    .press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("h1")).toHaveText("Ephemeral Design");
  await expect(page.locator("article[aria-busy]")).toHaveCount(0);
  await expectVisualSnapshot(page, "phone-article-reader.png");
});

test("captures the compact about reader", async ({ page }) => {
  await openDesk(page);
  await page
    .getByRole("button", { name: "Open about", exact: true })
    .press("Enter");
  await expect(page.getByRole("dialog", { name: "About" })).toBeVisible();
  await expectVisualSnapshot(page, "phone-about.png");
});

test("captures the compact resume reader", async ({ page }) => {
  await openDesk(page);
  await page
    .getByRole("button", { name: "Open resume", exact: true })
    .press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectVisualSnapshot(page, "phone-resume.png");
});

test("captures the compact article page", async ({ page }) => {
  await page.goto("/writing/en/ephemeral-design");
  await waitForPinnedFonts(page);
  await expect(page.locator("h1")).toHaveText("Ephemeral Design");
  await expectVisualSnapshot(page, "phone-article.png");
});
