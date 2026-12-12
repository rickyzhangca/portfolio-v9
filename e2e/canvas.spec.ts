import { expect } from "@playwright/test";
import { test } from "./fixtures";

const NONEMPTY_NAME = /.+/u;
test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("keyboard expansion and Escape preserve a usable canvas", async ({
  page,
}) => {
  const cover = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  await cover.focus();
  await cover.press("Enter");
  await expect(cover).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(cover).toHaveAttribute("aria-expanded", "false");
});

test("keyboard activation keeps a tall collection at its reading anchor", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? Number.POSITIVE_INFINITY) < 640,
    "Phones hide the swag collection (src/scenes/compact-scene.ts)"
  );
  const cover = page.getByRole("button", {
    name: "Toggle swag collection",
    exact: true,
  });
  await cover.press("Enter");
  await expect(cover).toHaveAttribute("aria-expanded", "true");
  // The grid is taller than the screen, so the camera pins the cover 40px
  // (AUTO_PAN_MARGIN) from the top; it fits across, so it is centred there.
  await expect
    .poll(async () => {
      const bounds = await cover.boundingBox();
      return bounds ? Math.abs(bounds.y - 40) : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(1);
  const bounds = await cover.boundingBox();
  expect(bounds?.x ?? -1).toBeGreaterThanOrEqual(40);
});

test("document dialogs contain focus, close with Escape and restore the opener", async ({
  page,
}) => {
  for (const kind of ["about", "resume"]) {
    const opener = page.getByRole("button", {
      name: `Open ${kind}`,
      exact: true,
    });
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    await opener.focus();
    await opener.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleName(NONEMPTY_NAME);
    await expect
      .poll(() =>
        dialog.evaluate((element) => {
          const event = new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            ctrlKey: true,
            deltaY: 10,
          });
          element.dispatchEvent(event);
          return event.defaultPrevented;
        })
      )
      .toBe(true);
    const focusable = dialog.locator(
      'a[href], area[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, object, embed, [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
    );
    const firstFocusable = focusable.first();
    const lastFocusable = focusable.last();
    await expect(focusable).not.toHaveCount(0);
    await lastFocusable.focus();
    await page.keyboard.press("Tab");
    await expect(firstFocusable).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(lastFocusable).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  }
});

test("cancelled touch drag releases the card without expanding it", async ({
  page,
  isMobile,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium" || !isMobile,
    "CDP touch cancellation is only supported in Chromium mobile emulation"
  );
  const cover = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  await expect(cover).toBeVisible();
  await expect
    .poll(async () => (await cover.boundingBox())?.width ?? 0)
    .toBeGreaterThan(200);
  const bounds = await cover.boundingBox();
  expect(bounds).not.toBeNull();
  if (!bounds) {
    throw new Error("Cover has no rendered bounds");
  }
  const client = await page.context().newCDPSession(page);
  const point = { x: bounds.x + 50, y: bounds.y + 50 };
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [point],
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: point.x + 40, y: point.y + 40 }],
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
  await expect(page.locator(".cursor-grabbing")).toHaveCount(0);
  await expect(cover).toHaveAttribute("aria-expanded", "false");
  await client.detach();
});
