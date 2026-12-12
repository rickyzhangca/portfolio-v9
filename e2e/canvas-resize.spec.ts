import { expect } from "@playwright/test";
import { test } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("repeated open-close cycles stay synchronized across resizes", async ({
  page,
}) => {
  const cover = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  const controls = page.getByRole("button", {
    name: "Open playground",
    exact: true,
  });
  // The phone layout has no controls to keep in view, and the playground is
  // a console for the desk lamp, which e2e browsers never switch on.
  const isLit = await page.evaluate(() =>
    ["lamp", "nocturne"].includes(
      document.documentElement.dataset.lighting ?? ""
    )
  );
  const hasControls =
    isLit && (page.viewportSize()?.width ?? Number.POSITIVE_INFINITY) >= 640;
  const viewports = [
    { width: 1440, height: 1000 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
    { width: 1440, height: 1000 },
  ];
  const expectControlsWithinViewport = async (viewport: {
    width: number;
    height: number;
  }) => {
    if (!hasControls) {
      await expect(controls).toHaveCount(0);
      return;
    }
    const bounds = await controls.boundingBox();
    expect(bounds).not.toBeNull();
    if (!bounds) {
      throw new Error("Playground control has no rendered bounds");
    }
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
  };

  for (let iteration = 0; iteration < 3; iteration += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    await cover.click();
    await expect(cover).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(cover).toHaveAttribute("aria-expanded", "false");
  }

  for (let index = 0; index < viewports.length; index += 1) {
    const viewport = viewports.at(index);
    const resizedViewport = viewports.at((index + 1) % viewports.length);
    if (!(viewport && resizedViewport)) {
      throw new Error("Resize scenario is missing a viewport");
    }
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    await page.setViewportSize(viewport);
    await expect(cover).toBeVisible();
    await expectControlsWithinViewport(viewport);

    await cover.click();
    await expect(cover).toHaveAttribute("aria-expanded", "true");
    await page.setViewportSize(resizedViewport);
    await expectControlsWithinViewport(resizedViewport);
    await page.keyboard.press("Escape");
    await expect(cover).toHaveAttribute("aria-expanded", "false");
  }
});
