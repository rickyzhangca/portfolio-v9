import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import { centerOf, readCamera } from "./touch-support";

test.skip(
  ({ isMobile }) => !isMobile,
  "Touch layout and gestures are covered on phone-sized projects"
);

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Toggle GitHub", exact: true })
  ).toBeVisible();
  await waitForCanvasEntrance(page);
});

test("the first screen is a single column that fits the phone", async ({
  page,
}) => {
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error("Phone projects use a fixed viewport");
  }
  const introduction = page.getByRole("button", {
    name: "Copy email address",
    exact: true,
  });
  await expect(introduction).toBeVisible();
  const id1 = await page.locator("[data-id1]").boundingBox();
  expect(id1?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((id1?.x ?? 0) + (id1?.width ?? 0)).toBeLessThanOrEqual(viewport.width);
  for (const name of [
    "Toggle GitHub",
    "Toggle Wealthsimple",
    "Open resume",
    "Open about",
    "Toggle Thoughts folder",
  ]) {
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    const bounds = await page
      .getByRole("button", { name, exact: true })
      .boundingBox();
    expect(bounds, name).not.toBeNull();
    expect(bounds?.x ?? -1, name).toBeGreaterThanOrEqual(0);
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0), name).toBeLessThanOrEqual(
      viewport.width
    );
  }
  // Phones leave out the desk toys (src/scenes/compact-scene.ts).
  await Promise.all(
    [
      "Toggle fun projects",
      "Toggle swag collection",
      "Open macbook",
      "Time travel to earlier portfolios",
    ].map((name) =>
      expect(page.getByRole("button", { name, exact: true })).toHaveCount(0)
    )
  );
  // The folders start on the first screen, not behind a desktop-sized scene.
  const github = await page
    .getByRole("button", { name: "Toggle GitHub", exact: true })
    .boundingBox();
  expect(github?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(viewport.height);
});

test("tapping a folder always slides the camera onto its cards", async ({
  page,
}) => {
  const cover = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  const start = await readCamera(page);
  // Each tap must start the camera move and nothing may interrupt it.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    const point = await centerOf(page, "Toggle GitHub");
    await page.touchscreen.tap(point.x, point.y);
    await expect(cover).toHaveAttribute("aria-expanded", "true");
    await expect
      .poll(async () => (await readCamera(page)).x, {
        message: `camera did not move on attempt ${attempt}`,
      })
      .toBeLessThan(start.x - 100);
    await page.getByRole("button", { name: "Close", exact: true }).tap();
    await expect(cover).toHaveAttribute("aria-expanded", "false");
    await expect.poll(() => readCamera(page)).toEqual(start);
  }
});

test("a tap does not reach the canvas as a mouse press", async ({ page }) => {
  // Browsers replay a tap as mousedown/mouseup. The pan library treats a
  // mousedown as a new gesture and stops the camera move the tap just began.
  await page.evaluate(() => {
    const presses: string[] = [];
    Object.assign(window, { __mousePresses: presses });
    for (const type of ["mousedown", "mouseup"]) {
      window.addEventListener(type, () => presses.push(type));
    }
  });
  const point = await centerOf(page, "Toggle GitHub");
  await page.touchscreen.tap(point.x, point.y);
  await expect(
    page.getByRole("button", { name: "Toggle GitHub", exact: true })
  ).toHaveAttribute("aria-expanded", "true");
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(
      () => (window as unknown as { __mousePresses: string[] }).__mousePresses
    )
  ).toEqual([]);
});
