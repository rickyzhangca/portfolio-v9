import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

const SCALE_PATTERN = /scale\(([\d.]+)\)/u;
const TRANSFORM_STYLE = /transform/u;
const DATE_LABEL = /^[A-Z][a-z]{2} \d{4}$/u;

// The toy car on the desk is the way in. It parks below the first view, so
// the desk is wheeled until it is in view and then clicked, as a person
// would. Where an open stack covers the car, a test that has pressed
// something already can `dispatch` it.
const openTimeMachine = async (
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

const canvasWindow = (page: Page) =>
  page.locator("div.fixed.inset-0", {
    has: page.locator(".react-transform-wrapper"),
  });

const canvasScale = async (page: Page) => {
  const transform = await canvasWindow(page).evaluate(
    (element) => element.style.transform
  );
  return Number(SCALE_PATTERN.exec(transform)?.[1] ?? 1);
};

const currentWindow = (page: Page) =>
  page.locator("[data-time-machine-current]");
const versionWindow = (page: Page, id: string) =>
  page.locator(`[data-time-machine-window="${id}"]`);
const centerOffset = async (
  page: Page,
  window: ReturnType<typeof versionWindow>
) => {
  const box = await window.boundingBox();
  return box
    ? Math.abs(box.x + box.width / 2 - (page.viewportSize()?.width ?? 0) / 2)
    : Number.POSITIVE_INFINITY;
};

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

test("clear room glass reflects moving windows in real time", async ({
  browserName,
  page,
}) => {
  test.skip(
    browserName !== "chromium" || (page.viewportSize()?.width ?? 0) < 640,
    "samples desktop Chromium's WebGL output"
  );
  await openTimeMachine(page, { dispatch: true });

  // Give consecutive archive screenshots distinct solid colours so the test
  // reads real WebGL glass pixels without depending on screenshot artwork.
  await Promise.all(
    [
      ["v8", "#ff3200"],
      ["2022-12", "#0080ff"],
    ].map(([id, color]) =>
      versionWindow(page, id)
        .locator("img")
        .evaluate(async (element, fill) => {
          if (!(element instanceof HTMLImageElement)) {
            throw new Error("window screenshot is not an img");
          }
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${fill}"/></svg>`;
          element.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
          await element.decode();
        }, color)
    )
  );

  const sampleTopRim = (button: ReturnType<typeof page.getByRole>) =>
    button.locator("canvas").evaluate((element) => {
      if (!(element instanceof HTMLCanvasElement)) {
        throw new Error("the glass surface is not a canvas");
      }
      const ctx = element.getContext("2d");
      if (!(ctx && element.parentElement) || element.width < 2) {
        return { luma: 0, redMinusBlue: 0 };
      }
      const glassBox = element.getBoundingClientRect();
      const buttonBox = element.parentElement.getBoundingClientRect();
      if (glassBox.width < 2 || buttonBox.width < 2) {
        return { luma: 0, redMinusBlue: 0 };
      }
      const scale = element.width / glassBox.width;
      const x = (buttonBox.left + buttonBox.width / 2 - glassBox.left) * scale;
      const y = (buttonBox.top - glassBox.top) * scale;
      const { data } = ctx.getImageData(
        Math.round(x - 6 * scale),
        Math.round(y + 2 * scale),
        Math.round(12 * scale),
        Math.round(8 * scale)
      );
      let redMinusBlue = 0;
      let luma = 0;
      const count = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        redMinusBlue += data[i] - data[i + 2];
        luma += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      }
      return { luma: luma / count, redMinusBlue: redMinusBlue / count };
    });

  const older = page.getByRole("button", { name: "Older version" });
  const back = page.getByRole("button", { name: "Back to all versions" });

  // On the timeline, v8 lights the rim red, stepping right updates promptly to
  // blue, and stepping back to Now still reflects the bright desk.
  await expect(versionWindow(page, "v8").locator("button")).toBeFocused();
  await expect
    .poll(async () => (await sampleTopRim(older)).redMinusBlue)
    .toBeGreaterThan(8);

  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => (await sampleTopRim(older)).redMinusBlue, {
      timeout: 700,
    })
    .toBeLessThan(-8);

  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(async () => (await sampleTopRim(older)).luma, { timeout: 900 })
    .toBeGreaterThan(40);

  // Opening v8 updates the emerging Back button promptly, and stepping while
  // open switches its rim to blue without waiting for spring rest or cooldown.
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(2);
  await page.keyboard.press("Enter");
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS("outline-style", "solid");
  await expect
    .poll(async () => (await sampleTopRim(back)).redMinusBlue, {
      timeout: 700,
    })
    .toBeGreaterThan(8);

  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => (await sampleTopRim(back)).redMinusBlue, {
      timeout: 700,
    })
    .toBeLessThan(-8);
  await expect(back).toHaveCSS("backdrop-filter", "none");
  await page.keyboard.press("Space");
  await expect(versionWindow(page, "2022-12").locator("button")).toBeFocused();
});

test("the step buttons go away while the wheel leaves the row between windows", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  test.skip(
    page.context().browser()?.browserType().name() === "webkit" &&
      (page.viewportSize()?.width ?? 0) < 768,
    "WebKit iPhone emulation has no mouse wheel"
  );
  await openTimeMachine(page);
  const older = page.getByRole("button", { name: "Older version" });
  await expect(older).toHaveCSS("opacity", "1");
  await page.mouse.move(
    (page.viewportSize()?.width ?? 0) / 2,
    (page.viewportSize()?.height ?? 0) / 2
  );
  await page.mouse.wheel(0, 120);
  await expect(older).toHaveCSS("opacity", "0");
  await expect(older.locator("..")).toHaveAttribute("inert", "");
  // A click on the window the screen's edge cuts glides to it: they return.
  const nextEra = await versionWindow(page, "2022-12").boundingBox();
  if (!nextEra) {
    throw new Error("Dec 2022's window is missing");
  }
  await page.mouse.click(
    Math.min(
      nextEra.x + nextEra.width / 2,
      (page.viewportSize()?.width ?? 0) - 20
    ),
    nextEra.y + nextEra.height / 2
  );
  await expect(older).toHaveCSS("opacity", "1");
});

test("a window one click opens lights up under the pointer", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const focusedVeil = page.locator(
    '[data-time-machine-window="v8"] [data-time-machine-veil]'
  );
  const pastVeil = versionWindow(page, "2022-12").locator(
    "[data-time-machine-veil]"
  );
  const veilOf = (veil: typeof focusedVeil) =>
    veil.evaluate((element) => Number((element as HTMLElement).style.opacity));
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(1.5);
  // Safari can show keyboard focus after a programmatic focus from a click.
  // Read only the pointer lift here.
  await versionWindow(page, "v8").locator("button").blur();
  await page.mouse.move(10, 10);
  await expect.poll(() => veilOf(focusedVeil)).toBeGreaterThan(0.01);

  // Jan 2025 lies wholly on screen: it rises and its veil clears.
  const focused = await versionWindow(page, "v8").boundingBox();
  if (!focused) {
    throw new Error("Jan 2025's window is missing");
  }
  await page.mouse.move(
    focused.x + focused.width / 2,
    focused.y + focused.height / 2
  );
  await expect.poll(() => veilOf(focusedVeil)).toBeLessThan(0.001);

  // The screen's edge cuts the next window: a click only slides it, so it
  // stays down, and Jan 2025 settles back.
  const viewportWidth = page.viewportSize()?.width ?? 0;
  await page.mouse.move(viewportWidth - 10, focused.y + focused.height / 2);
  await expect.poll(() => veilOf(focusedVeil)).toBeGreaterThan(0.01);
  await expect.poll(() => veilOf(pastVeil)).toBeGreaterThan(0.01);

  // Hovering and clicking the date label behaves like hovering and clicking
  // its window: it lifts Jan 2025 and opens it on click.
  const label = page
    .getByRole("dialog", { name: "Time machine" })
    .getByText("Jan 2025", { exact: true });
  const labelBox = await label.boundingBox();
  if (!labelBox) {
    throw new Error("Jan 2025's date label is missing");
  }
  await page.mouse.move(
    labelBox.x + labelBox.width / 2,
    labelBox.y + labelBox.height / 2
  );
  await expect.poll(() => veilOf(focusedVeil)).toBeLessThan(0.001);
  await expect(page.locator("[data-time-machine-scroller]")).toHaveCSS(
    "cursor",
    "pointer"
  );
  await page.mouse.click(
    labelBox.x + labelBox.width / 2,
    labelBox.y + labelBox.height / 2
  );
  const close = page.getByRole("button", { name: "Back to all versions" });
  await expect(close).toBeFocused();
  // Empty dark space around an open window is non-interactive.
  await page.mouse.click(10, 10);
  await expect(page.locator("[data-time-machine-scroller]")).toHaveCSS(
    "pointer-events",
    "none"
  );
  await expect(close.locator("..")).toHaveCSS("opacity", "1");
});

test("the timeline's sides go soft and clear when a version opens", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  // An opacity below 1 on a side would make it its layers' backdrop root,
  // and they would blur nothing until the fade ended: only layers fade.
  const sampling = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let lowest = 1;
        const started = performance.now();
        const sample = () => {
          for (const side of document.querySelectorAll(
            "[data-time-machine-depth]"
          )) {
            lowest = Math.min(lowest, Number(getComputedStyle(side).opacity));
          }
          if (performance.now() - started < 800) {
            requestAnimationFrame(sample);
          } else {
            resolve(lowest);
          }
        };
        requestAnimationFrame(sample);
      })
  );
  await openTimeMachine(page);
  expect(await sampling).toBe(1);
  const sides = page.locator("[data-time-machine-depth]");
  await expect(sides).toHaveCount(2);
  await Promise.all(
    (await sides.all()).map((side) =>
      expect(side).toHaveCSS("visibility", "visible")
    )
  );
  await Promise.all(
    (await sides.locator("> div").all()).map((layer) =>
      expect(layer).toHaveCSS("opacity", "1")
    )
  );
  // The scroller covers the windows: open the middle one by position.
  const v8 = page.locator('[data-time-machine-window="v8"]');
  const viewportWidth = page.viewportSize()?.width ?? 0;
  await expect
    .poll(async () => {
      const box = await v8.boundingBox();
      return box ? Math.abs(box.x + box.width / 2 - viewportWidth / 2) : 1e9;
    })
    .toBeLessThan(1.5);
  const box = await v8.boundingBox();
  if (!box) {
    throw new Error("v8's window is missing");
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(
    page.getByRole("button", { name: "Back to all versions" })
  ).toBeFocused();
  await Promise.all(
    (await sides.all()).map((side) =>
      expect(side).toHaveCSS("visibility", "hidden")
    )
  );
});

test("quick presses of a step button add up", async ({ page }) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const viewportWidth = page.viewportSize()?.width ?? 0;
  const older = page.getByRole("button", { name: "Older version" });
  // The buttons rise with the opening camera; press once they rest.
  await older.click({ trial: true });
  // Three presses before the first glide has landed: three windows along.
  for (let press = 0; press < 3; press += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: the presses are sequential by design.
    await older.click({ force: true });
  }
  await expect
    .poll(async () => {
      const box = await page
        .locator('[data-time-machine-window="2019"]')
        .boundingBox();
      return box
        ? Math.abs(box.x + box.width / 2 - viewportWidth / 2)
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(1.5);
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

test("returning from the time machine never slides resume or about away from their frames", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page, { dispatch: true });
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(1.5);

  const recording = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let maxOffset = 0;
        const start = performance.now();
        const sample = () => {
          for (const id of ["resume-item", "about-item"]) {
            const item = document.querySelector(`[data-card-item-id="${id}"]`);
            const frame = item?.querySelector("[data-paper-frame]");
            const surface = item?.querySelector("[data-paper-surface]");
            if (frame && surface) {
              const fb = frame.getBoundingClientRect();
              const sb = surface.getBoundingClientRect();
              maxOffset = Math.max(
                maxOffset,
                Math.hypot(sb.x - fb.x, sb.y - fb.y)
              );
            }
          }
          if (performance.now() - start < 1500) {
            requestAnimationFrame(sample);
          } else {
            resolve(maxOffset);
          }
        };
        requestAnimationFrame(sample);
      })
  );

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Time machine" })).toHaveCount(
    0
  );
  expect(await recording).toBeLessThan(2);
  expect(await canvasScale(page)).toBe(1);
});

test("the opening zoom and sideways glide follow the same spring", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "samples mid-flight compositor frames on desktop Chromium"
  );
  const sampling = page.evaluate(
    () =>
      new Promise<{ left: number; scale: number }[]>((resolve) => {
        const wrapper = document
          .querySelector(".react-transform-wrapper")
          ?.closest<HTMLElement>("div.fixed.inset-0");
        const started = performance.now();
        const samples: { left: number; scale: number }[] = [];
        const sample = () => {
          if (wrapper?.style.transform) {
            const matrix = new DOMMatrixReadOnly(wrapper.style.transform);
            samples.push({ left: matrix.e, scale: matrix.a });
            if (matrix.a < 0.61) {
              resolve(samples);
              return;
            }
          }
          if (performance.now() - started > 10_000) {
            resolve(samples);
          } else {
            requestAnimationFrame(sample);
          }
        };
        requestAnimationFrame(sample);
      })
  );
  await openTimeMachine(page, { cinematic: true });
  const samples = await sampling;
  const width = page.viewportSize()?.width ?? 0;
  const early = samples.find(({ scale }) => scale > 0.8 && scale < 0.96);
  expect(early).toBeDefined();
  if (!early) {
    return;
  }
  const earlyCenter = early.left + (early.scale * width) / 2;
  // A native scroll jump would send the desk offscreen at this scale.
  expect(earlyCenter).toBeGreaterThan(0);
  expect(earlyCenter).toBeLessThan(width / 2 - 10);
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v8")))
    .toBeLessThan(1.5);
});

for (const origin of ["v8", "2018"]) {
  test(`the car starts returning before the desk lands from ${origin}`, async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop",
      "samples mid-flight compositor frames on desktop Chromium"
    );
    const car = await openTimeMachine(page, { cinematic: true });
    if (origin === "2018") {
      await page.locator("[data-time-machine-scroller]").evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
    }
    await expect
      .poll(() => centerOffset(page, versionWindow(page, origin)))
      .toBeLessThan(1.5);
    const travelling = page.locator(".canvas-entrance-item[data-time-travel]");
    await expect(travelling).toHaveCount(0);
    const sampling = page.evaluate(
      () =>
        new Promise<{ approach: number; toolbar: number }>((resolve) => {
          const wrapper = document
            .querySelector(".react-transform-wrapper")
            ?.closest<HTMLElement>("div.fixed.inset-0");
          const controls = document.querySelector(".canvas-entrance-chrome");
          const scroller = document.querySelector(
            "[data-time-machine-scroller]"
          );
          const started = performance.now();
          let approach = 0;
          let toolbar = 0;
          const sample = () => {
            if (
              !(wrapper && scroller?.isConnected) ||
              performance.now() - started > 3000
            ) {
              resolve({ approach, toolbar });
              return;
            }
            if (wrapper.style.transform) {
              const scale = new DOMMatrixReadOnly(wrapper.style.transform).a;
              if (
                !approach &&
                document.querySelector(
                  ".canvas-entrance-item[data-time-travel]"
                )
              ) {
                approach = scale;
              }
              if (!toolbar && controls && !controls.hasAttribute("inert")) {
                toolbar = scale;
              }
            }
            requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        })
    );
    await page.keyboard.press("Escape");
    const { approach, toolbar } = await sampling;
    expect(approach).toBeGreaterThanOrEqual(0.68);
    expect(approach).toBeLessThan(0.99);
    expect(toolbar).toBeGreaterThanOrEqual(0.99);
    await expect(car).toBeFocused();
    await expect(car.locator("> div").first()).not.toHaveCSS("opacity", "0");
  });
}

test("the toy time machine on the desk opens it, and phones have none", async ({
  page,
}) => {
  const car = page.getByRole("button", {
    name: "Time travel to earlier portfolios",
  });
  if ((page.viewportSize()?.width ?? 0) < 640) {
    await expect(car).toHaveCount(0);
    return;
  }
  // It parks below the first view; the keyboard reaches it all the same.
  await car.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Older version" })
  ).toBeVisible();
});

test("hovering the toy time machine never leaves it floating over opened items", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await page.mouse.move(720, 500);
  await page.mouse.wheel(150, 420);

  const car = page.getByRole("button", {
    name: "Time travel to earlier portfolios",
  });
  const carWrapper = page
    .locator('[data-card-item-id="timecar-item"]')
    .locator("xpath=ancestor::*[contains(@class,'canvas-entrance-item')]");

  const chargeCar = async () => {
    let lastY = Number.NaN;
    await expect
      .poll(async () => {
        const box = await car.boundingBox();
        if (!box || box.y <= 0 || box.y + box.height >= 1000) {
          return Number.POSITIVE_INFINITY;
        }
        const delta = Math.abs(box.y - lastY);
        lastY = box.y;
        return delta;
      })
      .toBeLessThan(0.5);
    const box = await car.boundingBox();
    if (!box) {
      throw new Error("the toy time machine is missing");
    }
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(carWrapper).toHaveAttribute("data-time-travel", "");
  };

  // Focused MacBook brings its backdrop over the car.
  await chargeCar();
  await page
    .locator('[data-card-item-id="macbook-item"] [role="button"]')
    .click();
  await expect(carWrapper).not.toHaveAttribute("data-time-travel");
  await page.keyboard.press("Escape");

  // Folder / collection opens with its backdrop over the car.
  await chargeCar();
  await page.getByRole("button", { name: "Toggle swag collection" }).click();
  await expect(carWrapper).not.toHaveAttribute("data-time-travel");
  await page.keyboard.press("Escape");

  // Street map unfolds over the car's spot.
  await chargeCar();
  await page
    .locator('[data-card-item-id="streetmap-item"] [role="button"]')
    .click();
  await expect(carWrapper).not.toHaveAttribute("data-time-travel");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const carEl = document
          .querySelector('[data-card-item-id="timecar-item"]')
          ?.closest(".canvas-entrance-item");
        const mapEl = document
          .querySelector('[data-card-item-id="streetmap-item"]')
          ?.closest(".canvas-entrance-item");
        return (
          Number(carEl ? getComputedStyle(carEl).zIndex : 0) <
          Number(mapEl ? getComputedStyle(mapEl).zIndex : 0)
        );
      })
    )
    .toBe(true);
});
