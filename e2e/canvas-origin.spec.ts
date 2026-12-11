import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

test("the incomplete keycap row is centered without changing cap sizes", async ({
  page,
}) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await expect
    .poll(() =>
      page.locator("[data-keycap-index]").evaluateAll((keys) => {
        const boxes = keys.map((key) => key.getBoundingClientRect());
        const first = boxes.slice(0, 5);
        const second = boxes.slice(5);
        const firstCenter = (first[0].left + first[4].right) / 2;
        const secondCenter = (second[0].left + second[3].right) / 2;
        return {
          centered: Math.abs(firstCenter - secondCenter) < 1,
          equalSize: boxes.every(
            (box) => Math.abs(box.width - first[0].width) < 1
          ),
          twoRows:
            first.every((box) => Math.abs(box.top - first[0].top) < 1) &&
            second.every((box) => Math.abs(box.top - second[0].top) < 1) &&
            second[0].top > first[0].bottom,
        };
      })
    )
    .toEqual({ centered: true, equalSize: true, twoRows: true });
});

test("the receding desk reveals objects beyond its original viewport during Moss flight", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const wrapper = page.locator(".react-transform-wrapper");
  const desk = page.locator(".fixed.inset-0").filter({ has: wrapper });
  const cover = page.getByRole("button", {
    name: "Toggle Mosaic",
    exact: true,
  });

  // Hold a mid-flight pose so the clip is tested even without a WebGPU adapter.
  await wrapper.evaluate((el) => {
    el.style.transform = "scale(0.45)";
  });
  await expect(cover).not.toBeInViewport();
  await desk.evaluate((el) => el.setAttribute("data-moss-flight", ""));
  await expect(cover).toBeInViewport({ ratio: 0.99 });
  await desk.evaluate((el) => el.removeAttribute("data-moss-flight"));
  await expect(cover).not.toBeInViewport();
});

test("initial canvas and resize preserve the scene origin", async ({
  page,
}) => {
  await page.setViewportSize({ width: 2000, height: 1080 });
  await page.goto("/");
  const content = page.locator(".react-transform-component");
  const cover = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });

  for (const viewport of [
    { width: 2000, height: 1080 },
    { width: 1024, height: 768 },
    { width: 2000, height: 1080 },
  ]) {
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    await page.setViewportSize(viewport);
    await expect
      .poll(() =>
        content.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
          };
        })
      )
      .toEqual({ x: 0, y: 0, ...viewport });
    await expect
      .poll(async () => {
        const bounds = await cover.boundingBox();
        return bounds && { x: bounds.x, y: bounds.y };
      })
      .toEqual({ x: 80, y: 200 });
  }
});
