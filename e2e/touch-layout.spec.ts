import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import { centerOf } from "./touch-support";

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

test("an opened folder keeps its first card on screen", async ({ page }) => {
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error("Phone projects use a fixed viewport");
  }
  const point = await centerOf(page, "Toggle Wealthsimple").catch(() => null);
  const cover = page.getByRole("button", {
    name: "Toggle Wealthsimple",
    exact: true,
  });
  if (point && point.y < viewport.height) {
    await page.touchscreen.tap(point.x, point.y);
  } else {
    await cover.press("Enter");
  }
  await expect(cover).toHaveAttribute("aria-expanded", "true");
  // The first card after the cover: the compact reveal may slide the cover
  // itself off to the side, and its logo is the first image in the stack.
  await expect
    .poll(() =>
      page.evaluate((width) => {
        const card = Array.from(
          document.querySelectorAll(
            '[data-card-stack-id="wealthsimple-stack"] :is(a, img)'
          )
        ).find(
          (element) => !element.closest('[aria-label="Toggle Wealthsimple"]')
        );
        const bounds = card?.getBoundingClientRect();
        return bounds ? bounds.x >= 0 && bounds.right <= width : false;
      }, viewport.width)
    )
    .toBe(true);
});

test("the close button leaves touch users a way out", async ({ page }) => {
  const stack = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  await expect(
    page.getByRole("button", { name: "Close", exact: true })
  ).toHaveCount(0);
  await stack.press("Enter");
  await expect(stack).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Close", exact: true }).tap();
  await expect(stack).toHaveAttribute("aria-expanded", "false");
  await expect(
    page.getByRole("button", { name: "Close", exact: true })
  ).toHaveCount(0);
});

test("a tapped swag item names itself and a second tap elsewhere hides it", async ({
  page,
}) => {
  // Phones hide the swag; a tablet-sized touch screen keeps the desk layout.
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.reload();
  await waitForCanvasEntrance(page);
  await page
    .getByRole("button", { name: "Toggle swag collection", exact: true })
    .press("Enter");
  const items = page.locator(
    '[data-swag-stack-id] [data-slot="tooltip-trigger"]'
  );
  await expect(items.first()).toBeVisible();
  // Tap once the camera has landed: on a slow runner it moves hundreds of
  // pixels per frame, and a tap aimed mid-flight lands on empty canvas.
  let previous = "";
  await expect
    .poll(
      async () => {
        const box = await items.first().boundingBox();
        const position = box ? `${Math.round(box.x)},${Math.round(box.y)}` : "";
        const settled = Boolean(box && box.x >= 0) && position === previous;
        previous = position;
        return settled;
      },
      { intervals: [250] }
    )
    .toBe(true);
  const popup = page.locator('[data-slot="tooltip-popup"]');
  await items.first().tap();
  await expect(popup).toHaveCount(1);
  await expect(popup).not.toHaveText("");
  await items.nth(1).tap();
  await expect(popup).toHaveCount(1);
  await page.getByRole("button", { name: "Close", exact: true }).tap();
  await expect(popup).toHaveCount(0);
});

test("resume and about fit inside the phone without sideways scrolling", async ({
  page,
}) => {
  for (const kind of ["resume", "about"]) {
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    await page
      .getByRole("button", { name: `Open ${kind}`, exact: true })
      .press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect
      .poll(() =>
        dialog.evaluate((element) => {
          const viewport = element.querySelector("[data-reader-viewport]");
          const document = element.querySelector("[data-reader-document]");
          return viewport && document
            ? document.scrollWidth <= viewport.clientWidth
            : false;
        })
      )
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});
