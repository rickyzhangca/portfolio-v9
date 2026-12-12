import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import { readCamera } from "./touch-support";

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

test.describe("chromium touch gestures", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "CDP touch input is only available in Chromium"
  );

  interface TouchStep {
    type: "touchStart" | "touchMove" | "touchEnd";
    wait?: number;
    x?: number;
    y?: number;
  }
  const touch = async (page: Page, steps: TouchStep[]) => {
    const client = await page.context().newCDPSession(page);
    for (const step of steps) {
      // biome-ignore lint/performance/noAwaitInLoops: touch events must be delivered in order
      await client.send("Input.dispatchTouchEvent", {
        touchPoints:
          step.x === undefined || step.y === undefined
            ? []
            : [{ x: step.x, y: step.y }],
        type: step.type,
      });
      await page.waitForTimeout(step.wait ?? 16);
    }
    await client.detach();
  };

  for (const [pace, stepMs] of [
    ["quick", 16],
    // Slow input must pan just as well: nothing may mistake it for a card drag.
    ["slow", 120],
  ] as const) {
    test(`a ${pace} swipe over a card pans the canvas and leaves the card in place`, async ({
      page,
    }) => {
      const before = await page
        .getByRole("button", { name: "Toggle GitHub", exact: true })
        .boundingBox();
      const start = await readCamera(page);
      if (!before) {
        throw new Error("Cover has no rendered bounds");
      }
      const x = before.x + 100;
      const y = before.y + 260;
      await touch(page, [
        { type: "touchStart", x, y, wait: stepMs },
        ...Array.from(
          { length: 10 },
          (_, index): TouchStep => ({
            type: "touchMove",
            x,
            y: y - (index + 1) * 12,
            wait: stepMs,
          })
        ),
        { type: "touchEnd" },
      ]);
      await expect
        .poll(async () => (await readCamera(page)).y)
        .toBeLessThan(start.y - 60);
      const stack = page.locator('[data-card-stack-id="github-stack"]');
      await expect(stack).toHaveAttribute("data-expanded", "false");
      // Panning moved the whole canvas; the card kept its place on it. Read the
      // camera and the card together so momentum cannot skew the comparison.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const content = document.querySelector(
              ".react-transform-component"
            );
            const card = document.querySelector('[aria-label="Toggle GitHub"]');
            if (!(content && card)) {
              throw new Error("Canvas or card is missing");
            }
            const camera = new DOMMatrix(getComputedStyle(content).transform);
            const bounds = card.getBoundingClientRect();
            return [
              Math.round(bounds.x - camera.e),
              Math.round(bounds.y - camera.f),
            ];
          })
        )
        .toEqual([
          Math.round(before.x - start.x),
          Math.round(before.y - start.y),
        ]);
    });
  }

  test("a diagonal swipe scrolls the column without drifting sideways", async ({
    page,
  }) => {
    const start = await readCamera(page);
    await touch(page, [
      { type: "touchStart", x: 300, y: 400 },
      ...Array.from(
        { length: 10 },
        (_, index): TouchStep => ({
          type: "touchMove",
          x: 300 - (index + 1) * 20,
          y: 400 - (index + 1) * 12,
        })
      ),
      { type: "touchEnd" },
    ]);
    await expect
      .poll(async () => (await readCamera(page)).y)
      .toBeLessThan(start.y - 60);
    expect((await readCamera(page)).x).toBe(start.x);
  });

  const swipe = (
    page: Page,
    from: { x: number; y: number },
    to: { x: number; y: number }
  ) =>
    touch(page, [
      { type: "touchStart", ...from },
      ...Array.from(
        { length: 8 },
        (_, index): TouchStep => ({
          type: "touchMove",
          x: from.x + ((to.x - from.x) * (index + 1)) / 8,
          y: from.y + ((to.y - from.y) * (index + 1)) / 8,
        })
      ),
      { type: "touchEnd" },
    ]);

  test("the column cannot be thrown past its top or its last card", async ({
    page,
  }) => {
    const viewport = page.viewportSize();
    if (!viewport) {
      throw new Error("Phone projects use a fixed viewport");
    }
    for (let attempt = 0; attempt < 6; attempt += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each flick starts where the last one ended
      await swipe(
        page,
        { x: 200, y: 100 },
        { x: 200, y: viewport.height - 40 }
      );
    }
    await expect.poll(async () => (await readCamera(page)).y).toBe(0);
    for (let attempt = 0; attempt < 12; attempt += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each flick starts where the last one ended
      await swipe(page, { x: 200, y: viewport.height - 40 }, { x: 200, y: 60 });
    }
    // The last card is still on screen, not scrolled away into empty canvas.
    const last = page.getByRole("button", {
      name: "Toggle Thoughts folder",
      exact: true,
    });
    await expect
      .poll(async () => {
        const bounds = await last.boundingBox();
        return bounds ? bounds.y + bounds.height : Number.POSITIVE_INFINITY;
      })
      .toBeLessThan(viewport.height);
    await expect
      .poll(async () => {
        const bounds = await last.boundingBox();
        return bounds ? bounds.y + bounds.height : 0;
      })
      .toBeGreaterThan(viewport.height / 2);
  });
});
