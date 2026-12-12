import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "../fixtures";
import {
  expectVisualSnapshot,
  freezeVisibleVideosAtStart,
  waitForPinnedFonts,
  waitForVisualStability,
} from "./helpers";

const STREET_MAP_NAME = /Tiny Toronto street map/u;

test.use({ pinVisualFonts: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForPinnedFonts(page);
  await waitForCanvasEntrance(page);
});

test("captures the initial canvas", async ({ page }) => {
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
  await expectVisualSnapshot(page, "canvas-github-expanded.png");
});

// The fun-projects card opens Moss World on desktop; without WebGPU it is
// the DOM fallback, which reduced motion opens without the flight.
test("captures Moss World opened from fun projects", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page
    .getByRole("button", { name: "Toggle fun projects", exact: true })
    .press("Enter");
  const mossWorld = page.getByRole("dialog", { name: "Moss World" });
  await expect(mossWorld).toBeVisible();
  await waitForVisualStability(page);
  await freezeVisibleVideosAtStart(mossWorld.locator("video"));
  await expectVisualSnapshot(page, "canvas-moss-world.png");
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

const expandByKeyboard = async (page: Page, name: string) => {
  const toggle = page.getByRole("button", { name, exact: true });
  await toggle.press("Enter");
  await toggle.evaluate((element) => element.blur());
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
};

for (const company of ["Wealthsimple", "Mintlify", "RBC", "Mosaic"]) {
  test(`captures the expanded ${company} stack`, async ({ page }) => {
    await expandByKeyboard(page, `Toggle ${company}`);
    await expectVisualSnapshot(
      page,
      `canvas-${company.toLowerCase()}-expanded.png`
    );
  });
}

test("captures the expanded writing folder", async ({ page }) => {
  await expandByKeyboard(page, "Toggle Thoughts folder");
  await expect(
    page.getByRole("link", { exact: true, name: "Read Ephemeral Design" })
  ).toBeVisible();
  await expectVisualSnapshot(page, "canvas-writing-expanded.png");
});

test("captures an article opened from the writing folder", async ({ page }) => {
  await expandByKeyboard(page, "Toggle Thoughts folder");
  await page
    .getByRole("link", { exact: true, name: "Read Ephemeral Design" })
    .press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("h1")).toHaveText("Ephemeral Design");
  await expect(page.locator("article[aria-busy]")).toHaveCount(0);
  await expectVisualSnapshot(page, "canvas-article-reader.png");
});

test("captures the resume dialog", async ({ page }) => {
  await page.getByRole("button", { name: "Open resume", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectVisualSnapshot(page, "canvas-resume.png");
});

test("captures the focused laptop", async ({ page }) => {
  const laptop = page.getByRole("button", {
    name: "Open macbook",
    exact: true,
  });
  const restingWidth = (await laptop.boundingBox())?.width ?? 0;
  await laptop.press("Enter");
  await laptop.evaluate((element) => element.blur());
  // Focusing scales the laptop up (focusScale 2) under the camera.
  await expect
    .poll(async () => (await laptop.boundingBox())?.width ?? 0)
    .toBeGreaterThan(restingWidth * 1.5);
  await expectVisualSnapshot(page, "canvas-laptop-focused.png");
});

// Map tiles come from another origin, which the fixture blocks, so this pins
// the unfolded sheet and its chrome, not the streets.
test("captures the unfolded street map", async ({ page }) => {
  await page
    .locator('[data-card-item-id="streetmap-item"] [role="button"]')
    .press("Enter");
  // The sheet's root is a 0x0 anchor for its 3D folds, so it is never "visible".
  await expect(
    page.getByRole("application", { name: STREET_MAP_NAME })
  ).toBeAttached();
  await page.mouse.move(0, 0);
  await expectVisualSnapshot(page, "canvas-streetmap-open.png");
});

// These land on references other states own: the desk must come back to
// exactly how it was, and reduced motion must end where the motion does.
test.describe("invariants", () => {
  test("closing a stack returns the desk to its first view", async ({
    page,
  }) => {
    await expandByKeyboard(page, "Toggle GitHub");
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { exact: true, name: "Toggle GitHub" })
    ).toHaveAttribute("aria-expanded", "false");
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    await expectVisualSnapshot(page, "canvas-initial.png");
  });

  test("reduced motion lands on the same first view", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await waitForPinnedFonts(page);
    await waitForCanvasEntrance(page);
    await expectVisualSnapshot(page, "canvas-initial.png");
  });
});
