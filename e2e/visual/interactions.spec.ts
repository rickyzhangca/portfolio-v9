import { expect } from "@playwright/test";
import { test } from "../fixtures";
import { expectVisualSnapshot, freezeVisibleVideosAtStart } from "./helpers";
import {
  button,
  expandByKeyboard,
  hoverCentre,
  openDesk,
  scrollReaderToEnd,
  stubArchiveHosts,
} from "./interactions-helpers";

/**
 * What the desk looks like during and after interactions: hover and press
 * states, the second step inside opened items and a dragged card. The
 * resting states, and the invariants that must land on them, live in
 * canvas.spec.ts.
 */
test.describe("hover and press", () => {
  test.beforeEach(async ({ page }) => {
    await openDesk(page);
  });

  test("captures a folder peeking under the pointer", async ({ page }) => {
    await hoverCentre(page, button(page, "Toggle Thoughts folder"));
    await expectVisualSnapshot(page, "hover-folder-peek.png");
  });

  test("captures a company stack under the pointer", async ({ page }) => {
    await hoverCentre(page, button(page, "Toggle GitHub"));
    await expectVisualSnapshot(page, "hover-stack.png");
  });

  test("captures the swag bag unzipping under the pointer", async ({
    page,
  }) => {
    await hoverCentre(page, button(page, "Toggle swag collection"));
    // The film and the pile are a live simulation stepped by frame timing:
    // repeated runs of one build differ by a few edge pixels (8 seen). A real
    // change to the bag moves thousands (unzipping itself moves ~9,600).
    await expectVisualSnapshot(page, "hover-swag-bag.png", {
      maxDiffPixels: 100,
    });
  });

  test("captures the paper plane under the pointer", async ({ page }) => {
    await hoverCentre(page, button(page, "Toggle fun projects"));
    await expectVisualSnapshot(page, "hover-paper-plane.png");
  });

  test("captures an ID-9 paddle under the pointer", async ({ page }) => {
    await hoverCentre(page, page.getByRole("link", { name: "LinkedIn" }));
    await expectVisualSnapshot(page, "hover-id9-paddle.png");
  });

  test("captures an ID-9 paddle held down", async ({ page }) => {
    await hoverCentre(
      page,
      page.getByRole("link", { exact: true, name: "GitHub" })
    );
    await page.mouse.down();
    await expectVisualSnapshot(page, "press-id9-paddle.png");
    await page.mouse.up();
  });

  test("captures a sticker naming itself in the swag collection", async ({
    page,
  }) => {
    await expandByKeyboard(page, "Toggle swag collection");
    const sticker = page
      .locator('[data-swag-stack-id] [data-slot="tooltip-trigger"]')
      .first();
    await expect(sticker).toBeVisible();
    await hoverCentre(page, sticker);
    await expect(page.locator('[data-slot="tooltip-popup"]')).toHaveCount(1);
    await expectVisualSnapshot(page, "hover-swag-sticker.png");
  });

  test("captures an article card lifting in the open folder", async ({
    page,
  }) => {
    await expandByKeyboard(page, "Toggle Thoughts folder");
    const card = page.getByRole("link", {
      exact: true,
      name: "Read Ephemeral Design",
    });
    await expect(card).toBeVisible();
    await hoverCentre(page, card);
    await expectVisualSnapshot(page, "hover-article-card.png");
  });

  test("captures a laptop sticker note", async ({ page }) => {
    const laptop = button(page, "Open macbook");
    const restingWidth = (await laptop.boundingBox())?.width ?? 0;
    await laptop.press("Enter");
    await laptop.evaluate((element) => element.blur());
    await expect
      .poll(async () => (await laptop.boundingBox())?.width ?? 0)
      .toBeGreaterThan(restingWidth * 1.5);
    await hoverCentre(page, page.locator("[data-sticker-src]").first());
    await expect(page.locator('[data-slot="tooltip-popup"]')).toHaveCount(1);
    await expectVisualSnapshot(page, "hover-laptop-sticker.png");
  });
});

test.describe("inside opened items", () => {
  test.beforeEach(async ({ page }) => {
    await openDesk(page);
  });

  test("captures the end of an article in the reader", async ({ page }) => {
    await expandByKeyboard(page, "Toggle Thoughts folder");
    await page
      .getByRole("link", { exact: true, name: "Read Ephemeral Design" })
      .press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("h1")).toHaveText("Ephemeral Design");
    await expect(page.locator("article[aria-busy]")).toHaveCount(0);
    await scrollReaderToEnd(dialog.locator("[data-reader-viewport]"));
    await expectVisualSnapshot(page, "reader-article-end.png");
  });

  test("captures Moss World on its next project and from the dock", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await button(page, "Toggle fun projects").press("Enter");
    const mossWorld = page.getByRole("dialog", { name: "Moss World" });
    await expect(mossWorld).toBeVisible();

    await page.keyboard.press("ArrowRight");
    await freezeVisibleVideosAtStart(mossWorld.locator("video"));
    await expectVisualSnapshot(page, "moss-next-project.png");

    const dock = mossWorld.getByRole("navigation", {
      name: "Fun projects dock",
    });
    await dock.getByRole("button").last().click();
    await page.mouse.move(0, 0);
    // The freeze passes at once while no video is on screen yet.
    await expect(mossWorld.locator("video")).toBeVisible();
    await freezeVisibleVideosAtStart(mossWorld.locator("video"));
    await expectVisualSnapshot(page, "moss-last-project.png");
  });

  test("captures the time machine stepping back and opening a version", async ({
    page,
  }) => {
    await stubArchiveHosts(page);
    const car = button(page, "Time travel to earlier portfolios");
    await car.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Time machine" });
    const older = dialog.getByRole("button", { name: "Older version" });
    await expect(older).toBeVisible();

    // The most recent past version opens focused; Enter opens it.
    await page.keyboard.press("Enter");
    await expect(dialog.locator("iframe")).toBeAttached();
    await expect
      .poll(() =>
        dialog
          .locator("iframe")
          .contentFrame()
          .locator("body")
          .textContent()
          .catch(() => "")
      )
      .toBe("Archived portfolio");
    await expectVisualSnapshot(page, "time-machine-version-open.png");

    // Back to the row, one version further back.
    await page.keyboard.press("Escape");
    await expect(
      page.locator('[data-time-machine-window="v8"] button')
    ).toBeFocused();
    await older.click();
    await page.mouse.move(0, 0);
    await expectVisualSnapshot(page, "time-machine-older.png");
  });

  test("captures a card dragged across the desk", async ({ page }) => {
    const cover = button(page, "Toggle Mintlify");
    const box = await cover.boundingBox();
    if (!box) {
      throw new Error("Mintlify cover has no rendered bounds");
    }
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 3 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 160, start.y + 120, { steps: 12 });
    await page.mouse.up();
    await page.mouse.move(0, 0);
    await expect(cover).toHaveAttribute("aria-expanded", "false");
    await expectVisualSnapshot(page, "drag-stack.png");
  });
});
