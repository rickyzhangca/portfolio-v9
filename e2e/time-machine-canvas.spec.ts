import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import {
  openTimeMachine,
  currentWindow,
  versionWindow,
  centerOffset,
} from "./time-machine-support";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
});

test("the wheel scrolls the timeline and a click opens the window under it", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const dialog = page.getByRole("dialog", { name: "Time machine" });
  await expect(dialog).toBeAttached();
  const viewportWidth = page.viewportSize()?.width ?? 0;
  // The oldest version ends the row, so scrolling past it stops there.
  const oldest = page.locator("[data-time-machine-window]").last();
  const centerOfOldest = async () => {
    const box = await oldest.boundingBox();
    return box ? box.x + box.width / 2 : Number.NaN;
  };
  await expect.poll(centerOfOldest).toBeGreaterThan(viewportWidth);

  // A plain wheel scrolls natively; the row clamps at its last window.
  await page.mouse.move(viewportWidth / 2, 300);
  for (let step = 0; step < 4; step += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: wheel notches arrive in turn
    await page.mouse.wheel(0, 3000);
  }
  await expect
    .poll(async () => Math.abs((await centerOfOldest()) - viewportWidth / 2))
    .toBeLessThan(1.5);

  // Windows sit under the scroller; a click there opens the one beneath.
  const box = await oldest.boundingBox();
  if (!box) {
    throw new Error("the oldest window has no box");
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(
    page.getByRole("button", { name: "Back to all versions" })
  ).toBeFocused();
});

test("a click on a window cut by the screen's edge slides it to the middle first", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const viewportWidth = page.viewportSize()?.width ?? 0;
  const nextEra = versionWindow(page, "2022-12");
  // Once the zoom has settled, Dec 2022 peeks in from the right edge.
  const present = page.locator("[data-time-machine-current]");
  let lastWidth = 0;
  await expect
    .poll(async () => {
      const width = (await present.boundingBox())?.width ?? 0;
      const change = Math.abs(width - lastWidth);
      lastWidth = width;
      return change;
    })
    .toBeLessThan(0.01);
  await expect
    .poll(async () => {
      const box = await nextEra.boundingBox();
      return box ? box.x + box.width : 0;
    })
    .toBeGreaterThan(viewportWidth);
  const peek = await nextEra.boundingBox();
  if (!peek) {
    throw new Error("Dec 2022 has no box");
  }
  await page.mouse.click(
    (peek.x + viewportWidth) / 2,
    peek.y + peek.height / 2
  );
  await expect.poll(() => centerOffset(page, nextEra)).toBeLessThan(1.5);
  const close = page.getByRole("button", { name: "Back to all versions" });
  await expect(close).not.toBeFocused();
  await expect(page.locator("[data-time-machine-scroller]")).toHaveCSS(
    "pointer-events",
    "auto"
  );

  // Wholly in view now, the same window opens.
  const centred = await nextEra.boundingBox();
  if (!centred) {
    throw new Error("Dec 2022 has no box");
  }
  await page.mouse.click(
    centred.x + centred.width / 2,
    centred.y + centred.height / 2
  );
  await expect(close).toBeFocused();
});

test("the step buttons slide the timeline and close only shows when open", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const newer = page.getByRole("button", { name: "Newer version" });
  const older = page.getByRole("button", { name: "Older version" });
  const close = page.getByRole("button", { name: "Back to all versions" });
  // From Jan 2025, Newer slides to the present without closing it.
  await expect(newer).toBeEnabled();
  await expect(older).toBeEnabled();
  await newer.click();
  const present = currentWindow(page);
  await expect.poll(() => centerOffset(page, present)).toBeLessThan(1.5);
  await expect(newer).toBeDisabled();
  await expect(older).toBeEnabled();
  await expect(close.locator("..")).toHaveCSS("opacity", "0");
  // A step that has run out is gone, not dimmed.
  await expect(newer).toHaveCSS("opacity", "0");

  // The arrows flank the window in the middle, under its corners. The
  // disabled one has shrunk inside its slot, so measure the slot.
  await expect
    .poll(async () => {
      const box = await present.boundingBox();
      const arrow = await newer.locator("..").boundingBox();
      return box && arrow ? Math.abs(arrow.x - box.x) : 1e9;
    })
    .toBeLessThan(1);

  await older.click();
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(1.5);
  await expect(newer).toBeEnabled();
  // Still the timeline: the step only scrolled.
  await expect(close.locator("..")).toHaveCSS("opacity", "0");
  await newer.click();
  await expect.poll(() => centerOffset(page, present)).toBeLessThan(1.5);
  await expect(newer).toBeDisabled();
});
