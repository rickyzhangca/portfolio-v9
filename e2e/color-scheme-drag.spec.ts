import { expect } from "@playwright/test";
import { test } from "./fixtures";
import { openSchemeControl } from "./color-scheme-support";

test.use({
  channel: "chromium",
  colorScheme: "light",
  deviceScaleFactor: 2,
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});

test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "desktop WebGPU control"
);

test("night scheme glass shows the lit folder while the desk is still moving", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() =>
    localStorage.setItem("color-scheme", '"dark"')
  );
  const scheme = await openSchemeControl(page);
  const dark = scheme.getByRole("radio", { name: "Dark" });
  await expect(dark).toBeChecked();
  const folder = page.locator('[data-card-stack-id="mintlify-stack"]');
  await expect(folder.locator("canvas[data-folder-lighting]")).toHaveCSS(
    "opacity",
    "1"
  );
  const glass = await scheme.boundingBox();
  const selected = await dark.boundingBox();
  if (!(glass && selected)) {
    throw new Error("Missing scheme control or selected option bounds");
  }
  const x = Math.round(glass.x + 7);
  const trackY = Math.round(glass.y + 40);
  const pillY = Math.round(selected.y + selected.height / 2);

  // Move the green WebGPU cover under the toolbar. Sample what the browser
  // composites, both under the glass and just outside it, before releasing.
  await page.mouse.move(480, 160);
  await page.mouse.down();
  await page.mouse.move(1210, 650, { steps: 24 });
  const clip = { height: pillY - trackY + 1, width: 42, x, y: trackY };
  const screenshot = await page.screenshot({ clip, scale: "css" });
  await page.mouse.up();
  const [track, exposed, pill, abovePill] = await page.evaluate(async (png) => {
    const image = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${png}`)).blob()
    );
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Missing screenshot decoding context");
    }
    ctx.drawImage(image, 0, 0);
    const pixel = (left: number, top: number) => {
      const [red, green] = ctx.getImageData(left, top, 1, 1).data;
      return { green, hue: green - red };
    };
    const bottom = image.height - 1;
    return [
      pixel(0, 0),
      pixel(image.width - 1, 0),
      pixel(1, bottom),
      pixel(1, bottom - 20),
    ];
  }, screenshot.toString("base64"));
  expect(exposed.hue).toBeGreaterThan(24);
  expect(track.hue).toBeGreaterThan(exposed.hue * 0.32);
  expect(pill.hue).toBeGreaterThan(4);
  expect(pill.green).toBeGreaterThan(abovePill.green + 15);
});

test("a diagonal scheme drag carries the lens and commits only on release", async ({
  page,
}) => {
  const track = await openSchemeControl(page);
  const auto = track.getByRole("radio", { name: "Auto" });
  const dark = track.getByRole("radio", { name: "Dark" });
  await expect(auto).toBeChecked();
  const { x, y } = await auto.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  // A sideways wobble used to leave the lens stuck at its starting row.
  // Pause between stops, cross Dark, reverse, then release near Dark. The
  // kit's lens draws on a canvas, so what can be seen is that it is out
  // (data-glass-moving) while nothing has been chosen yet.
  const moveTo = async (dy: number) => {
    await page.mouse.move(x + 7, y + dy, { steps: 3 });
    await expect(track).toHaveAttribute("data-glass-moving", "");
    await expect(auto).toBeChecked();
    await expect(page.locator("html")).not.toContainClass("dark");
    expect(
      await page.evaluate(() => localStorage.getItem("color-scheme"))
    ).toBeNull();
  };
  await moveTo(8);
  await moveTo(14);
  await moveTo(68);
  await moveTo(29);
  await moveTo(65);
  // Dropped on Dark, the lens stays there: the day/night turn must not send
  // it back to Auto to travel again, as a tap does. Sample every frame from
  // release (the old option's launch pill lasts up to 250ms): Auto never
  // wears the pill again.
  await page.mouse.up();
  const sampleAuto = auto.evaluate(
    (el) =>
      new Promise<string[]>((resolve) => {
        const seen = new Set<string>();
        const started = performance.now();
        const sample = () => {
          seen.add(getComputedStyle(el).backgroundColor);
          if (el.querySelector("[data-glass-highlight]")) {
            seen.add("highlight");
          }
          if (performance.now() - started < 400) {
            requestAnimationFrame(sample);
          } else {
            resolve([...seen]);
          }
        };
        sample();
      })
  );
  // Dropping on Dark also turns day into night, which remounts the lens in
  // night's colours: that must wait until it has landed, not cut it short.
  await expect(track).toHaveAttribute("data-glass-moving", "", {
    timeout: 150,
  });
  expect(await sampleAuto).toEqual(["rgba(0, 0, 0, 0)"]);
  await expect(dark).toBeChecked();
  await expect(dark).toBeFocused();
  await expect(dark.locator("[data-glass-highlight]")).toBeVisible();
  await expect(page.locator("html")).toContainClass("dark");
  expect(await page.evaluate(() => localStorage.getItem("color-scheme"))).toBe(
    '"dark"'
  );

  await page.keyboard.press("ArrowUp");
  await expect(track.getByRole("radio", { name: "Light" })).toBeChecked();
});
