import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import {
  openTimeMachine,
  canvasWindow,
  currentWindow,
  versionWindow,
  centerOffset,
} from "./time-machine-support";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
});

test("an open version steps to its neighbours", async ({ page }) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  await expect(
    page.getByRole("dialog", { name: "Time machine" })
  ).toBeAttached();
  await expect(
    page.locator('[data-time-machine-window="v8"] button')
  ).toBeFocused();
  await page.keyboard.press("Enter");

  // The newest version has nothing newer; the close button takes focus.
  const close = page.getByRole("button", { name: "Back to all versions" });
  const newer = page.getByRole("button", { name: "Newer version" });
  const older = page.getByRole("button", { name: "Older version" });
  await expect(close).toBeFocused();
  await expect(newer).toBeDisabled();

  /** How far `id`'s window is from filling the open window's place. */
  const offsetFromOpen = async (id: string) => {
    const box = await page
      .locator(`[data-time-machine-window="${id}"]`)
      .boundingBox();
    const viewport = page.viewportSize();
    if (!(box && viewport)) {
      return Number.POSITIVE_INFINITY;
    }
    return Math.abs(box.x + box.width / 2 - viewport.width / 2);
  };

  // Each step flies the camera to the next window, which opens in place.
  const [first, second] = await page
    .locator("[data-time-machine-window]")
    .evaluateAll((elements) =>
      elements.map((element) =>
        element.getAttribute("data-time-machine-window")
      )
    );
  expect(first).toBe("v8");
  await older.click();
  await expect.poll(() => offsetFromOpen(String(second))).toBeLessThan(1);
  await expect(newer).toBeEnabled();

  // The arrow keys step too.
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => offsetFromOpen("v8")).toBeLessThan(1);
  await expect(newer).toBeDisabled();

  // A step from the keyboard keeps focus on the arrow pressed. (Safari does
  // not focus buttons on click, so this goes through the keyboard.)
  await older.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => offsetFromOpen(String(second))).toBeLessThan(1);
  await expect(older).toBeFocused();
});

test("clicking the clipped current window centres it before a second click closes", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const present = currentWindow(page);
  const viewportWidth = page.viewportSize()?.width ?? 0;
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(1.5);
  const clipped = await present.boundingBox();
  if (!clipped) {
    throw new Error("the present has no box");
  }
  expect(clipped.x).toBeLessThan(0);
  await page.mouse.click(
    (clipped.x + clipped.width) / 2,
    clipped.y + clipped.height / 2
  );
  await expect.poll(() => centerOffset(page, present)).toBeLessThan(1.5);
  const box = await present.boundingBox();
  if (!box) {
    throw new Error("the present has no box");
  }
  await page.mouse.click(viewportWidth / 2, box.y + box.height / 2);
  await expect(page.getByRole("dialog", { name: "Time machine" })).toHaveCount(
    0
  );
  await expect(canvasWindow(page)).not.toHaveAttribute("inert", "");
});

test("reduced motion lands on the first past era without moving the car", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  const car = await openTimeMachine(page, { dispatch: true });
  const v8 = versionWindow(page, "v8");
  await expect(v8.locator("button")).toBeFocused();
  expect(await centerOffset(page, v8)).toBeLessThan(1.5);
  const step = await page
    .locator("[data-time-machine-scroller]")
    .evaluate((element) => {
      const current = document
        .querySelector("[data-time-machine-current]")
        ?.getBoundingClientRect();
      const newest = document
        .querySelector('[data-time-machine-window="v8"]')
        ?.getBoundingClientRect();
      if (!(current && newest)) {
        throw new Error("The timeline windows are missing");
      }
      return (
        element.scrollTop -
        (newest.x + newest.width / 2 - current.x - current.width / 2)
      );
    });
  expect(Math.abs(step)).toBeLessThan(1);
  // Empty dark space on the timeline is non-interactive; Escape closes directly.
  await page.mouse.click(10, 10);
  await expect(
    page.getByRole("dialog", { name: "Time machine" })
  ).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(car).toBeFocused();
  await expect(
    page.locator(".canvas-entrance-item[data-time-travel]")
  ).toHaveCount(0);
});
