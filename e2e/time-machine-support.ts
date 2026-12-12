import { expect, type Page } from "@playwright/test";

export const SCALE_PATTERN = /scale\(([\d.]+)\)/u;
export const TRANSFORM_STYLE = /transform/u;
export const DATE_LABEL = /^[A-Z][a-z]{2} \d{4}$/u;

// The toy car on the desk is the way in. It parks below the first view, so
// the desk is wheeled until it is in view and then clicked, as a person
// would. Where an open stack covers the car, a test that has pressed
// something already can `dispatch` it.
export const openTimeMachine = async (
  page: Page,
  { cinematic = false, dispatch = false } = {}
) => {
  const car = page.getByRole("button", {
    name: "Time travel to earlier portfolios",
  });
  if (dispatch) {
    await car.dispatchEvent("click");
    await expect(
      page.getByRole("dialog", { name: "Time machine" })
    ).toBeAttached();
    return car;
  }
  const viewport = page.viewportSize() ?? { height: 0, width: 0 };
  const box = await car.boundingBox();
  if (!box) {
    throw new Error("the toy time machine is missing");
  }
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.mouse.wheel(
    centre.x - viewport.width / 2,
    centre.y - viewport.height / 2
  );
  await expect
    .poll(async () => {
      const moved = await car.boundingBox();
      return moved
        ? Math.abs(moved.y + moved.height / 2 - viewport.height / 2)
        : 1e9;
    })
    .toBeLessThan(viewport.height / 4);
  if (cinematic) {
    await car.hover();
    await expect(
      page.locator(".canvas-entrance-item[data-time-travel]")
    ).toBeAttached();
  }
  await car.click();
  await expect(
    page.getByRole("dialog", { name: "Time machine" })
  ).toBeAttached();
  return car;
};

export const canvasWindow = (page: Page) =>
  page.locator("div.fixed.inset-0", {
    has: page.locator(".react-transform-wrapper"),
  });

export const canvasScale = async (page: Page) => {
  const transform = await canvasWindow(page).evaluate(
    (element) => element.style.transform
  );
  return Number(SCALE_PATTERN.exec(transform)?.[1] ?? 1);
};

export const currentWindow = (page: Page) =>
  page.locator("[data-time-machine-current]");
export const versionWindow = (page: Page, id: string) =>
  page.locator(`[data-time-machine-window="${id}"]`);
export const centerOffset = async (
  page: Page,
  window: ReturnType<typeof versionWindow>
) => {
  const box = await window.boundingBox();
  return box
    ? Math.abs(box.x + box.width / 2 - (page.viewportSize()?.width ?? 0) / 2)
    : Number.POSITIVE_INFINITY;
};
