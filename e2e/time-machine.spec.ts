import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import {
  TRANSFORM_STYLE,
  DATE_LABEL,
  openTimeMachine,
  canvasWindow,
  canvasScale,
  currentWindow,
  versionWindow,
  centerOffset,
} from "./time-machine-support";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
});

test("timeline navigation never mounts archived pages", async ({ page }) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const dialog = page.getByRole("dialog", { name: "Time machine" });
  await expect.poll(() => canvasScale(page)).toBeLessThan(0.6);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.mouse.move((page.viewportSize()?.width ?? 0) / 2, 300);
  await expect(dialog.locator("iframe")).toHaveCount(0);
  const selected = dialog.locator("[data-time-machine-window]").filter({
    has: page.locator("button:focus"),
  });
  await expect(selected).toHaveCount(1);
  await expect
    .poll(async () => {
      const box = await selected.boundingBox();
      return box
        ? Math.abs(
            box.x + box.width / 2 - (page.viewportSize()?.width ?? 0) / 2
          )
        : 1e9;
    })
    .toBeLessThan(1.5);
  await selected.locator("button").dispatchEvent("pointerenter");
  const box = await selected.boundingBox();
  if (!box) {
    throw new Error("the selected window has no box");
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(dialog.locator("iframe")).toHaveCount(0);
  const selectedId = await selected.getAttribute("data-time-machine-window");
  await page.keyboard.press("Enter");
  await expect(dialog.locator("iframe")).toHaveCount(1);
  await expect(
    dialog.locator(`[data-time-machine-window="${selectedId}"] iframe`)
  ).toBeAttached();
  await page.getByRole("button", { name: "Newer version" }).hover();
  await expect(dialog.locator("iframe")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.locator("iframe")).toHaveCount(1);
});

test("the time machine shrinks the canvas, opens an earlier version and restores the canvas", async ({
  page,
}) => {
  // Phones get no canvas controls, so there is no time machine there.
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  const cover = page.getByRole("button", {
    exact: true,
    name: "Toggle GitHub",
  });
  await cover.click();
  await expect(cover).toHaveAttribute("aria-expanded", "true");

  // The stack now covers the car; the cover took a real press.
  const trigger = await openTimeMachine(page, { dispatch: true });
  const dialog = page.getByRole("dialog", { name: "Time machine" });
  await expect(dialog).toBeAttached();
  await expect(canvasWindow(page)).toHaveAttribute("inert", "");
  await expect.poll(() => canvasScale(page)).toBeLessThan(0.6);

  // The canvas controls belong to the desk, so they hide.
  const controls = page.locator(".canvas-entrance-chrome");
  await expect(controls).toHaveCSS("visibility", "hidden");

  // January 2025 opens centred and focused; the desk peeks in from the left.
  const v8 = versionWindow(page, "v8");
  await expect.poll(() => centerOffset(page, v8)).toBeLessThan(1.5);
  await expect(v8.locator("button")).toBeFocused();
  await expect(
    dialog.getByRole("button", { name: "Newer version" })
  ).toBeEnabled();
  expect((await currentWindow(page).boundingBox())?.x).toBeLessThan(0);
  // Every window settles to the same size, labelled by when it went live.
  await expect
    .poll(async () => {
      const presentBox = await page
        .locator("[data-time-machine-current]")
        .boundingBox();
      const pastBox = await page
        .locator('[data-time-machine-window="v8"]')
        .boundingBox();
      return Math.abs((presentBox?.width ?? 0) - (pastBox?.width ?? 1));
    })
    .toBeLessThan(1);
  await expect(dialog.getByText("Now", { exact: true })).toBeAttached();
  await expect(dialog.getByText(DATE_LABEL).first()).toBeAttached();

  // An earlier version opens inset by the same padding at its sides and top,
  // with more below it for its controls.
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => {
      const box = await v8.boundingBox();
      const viewport = page.viewportSize();
      if (!(box && viewport)) {
        return Number.POSITIVE_INFINITY;
      }
      const gaps = [box.x, box.y, viewport.width - box.x - box.width];
      return Math.max(...gaps) - Math.min(...gaps);
    })
    .toBeLessThan(1);
  const openBox = await v8.boundingBox();
  const viewportHeight = page.viewportSize()?.height ?? 0;
  expect(
    viewportHeight - (openBox?.y ?? 0) - (openBox?.height ?? 0)
  ).toBeGreaterThan((openBox?.y ?? 0) + 40);
  await expect(page.locator('iframe[title*="version 8"]')).toBeAttached();

  // Escape steps back: first to the overview, then to the canvas.
  await page.keyboard.press("Escape");
  await expect(
    page.locator('[data-time-machine-window="v8"] button')
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(canvasWindow(page)).not.toHaveAttribute(
    "style",
    TRANSFORM_STYLE
  );
  await expect(canvasWindow(page)).not.toHaveAttribute("inert", "");
  await expect(trigger).toBeFocused();
  await expect(controls).toHaveCSS("visibility", "visible");

  // The canvas kept its state and still responds.
  await expect(cover).toHaveAttribute("aria-expanded", "true");
  await expect(controls).toHaveAttribute("inert", "");
  await page.keyboard.press("Escape");
  await expect(cover).toHaveAttribute("aria-expanded", "false");
  await expect(controls).not.toHaveAttribute("inert", "");
});
