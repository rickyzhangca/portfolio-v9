import { expect, type Locator, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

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

const BLUR_BACKDROP_RE = /blur\(/u;

const openSchemeControl = async (page: Page) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.evaluate(
      async () => !!(await navigator.gpu?.requestAdapter())
    )),
    "WebGPU adapter unavailable"
  );
  return page.getByRole("radiogroup", { name: "Color scheme" });
};

test("a saved dark desk paints before the app loads and stays dark through startup", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("color-scheme", '"dark"')
  );
  let releaseScripts!: () => void;
  const appScripts = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") {
      await appScripts;
    }
    await route.fallback();
  });
  try {
    await page.goto("/", { waitUntil: "commit" });
    test.skip(
      !(await page.evaluate(
        async () => !!(await navigator.gpu?.requestAdapter())
      )),
      "WebGPU adapter unavailable"
    );
    const root = page.locator("html");
    await expect(root).toHaveAttribute("data-nocturne-start", "");
    await expect(root).toHaveCSS("--night-surface", "1");
    const minimumNight = await page.evaluateHandle(() => {
      const samples = { minimum: 1 };
      const html = document.documentElement;
      const record = () => {
        samples.minimum = Math.min(
          samples.minimum,
          Number(getComputedStyle(html).getPropertyValue("--night-surface"))
        );
        if (html.dataset.lighting !== "nocturne") {
          requestAnimationFrame(record);
        }
      };
      record();
      return samples;
    });
    releaseScripts();
    await expect(root).toHaveAttribute("data-lighting", "nocturne");
    await expect(root).not.toHaveAttribute("data-nocturne-start", "");
    await expect(root).toHaveCSS("--night-surface", "1");
    expect(await minimumNight.evaluate(({ minimum }) => minimum)).toBe(1);
  } finally {
    releaseScripts();
  }
});

test("the playground control fades in with the first wave", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "commit" });
  const canvas = page.locator("[data-entrance]");
  await expect(canvas).toBeAttached();
  const fadeStart = await canvas.evaluate(
    (root) =>
      new Promise<number>((resolve) => {
        let start: number | undefined;
        const sample = (now: number) => {
          if (root.getAttribute("data-entrance") === "playing") {
            start ??= now;
            const control = root.querySelector(
              '[aria-label="Open playground"]'
            );
            const opacity = control
              ? Number(getComputedStyle(control).opacity)
              : 0;
            if (opacity > 0.05 && opacity < 0.95) {
              resolve(now - start);
              return;
            }
          } else if (!root.hasAttribute("data-entrance")) {
            resolve(Number.POSITIVE_INFINITY);
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      })
  );
  expect(fadeStart).toBeLessThan(360);
});

// Sample the painted lens, not the DOM icon underneath it. Check the icon
// contrast and that the lens fades over the already visible resting pill.
const sampleLanding = (radio: Locator) =>
  radio.evaluate(async (item) => {
    const track = item.closest("[role=radiogroup]");
    const icon = item.querySelector("svg");
    if (!(track && icon)) {
      throw new Error("Missing scheme track or icon");
    }
    const box = icon.getBoundingClientRect();
    const sign = document.documentElement.classList.contains("dark") ? 1 : -1;
    let last: number | undefined;
    let fadedOverPill = false;
    let finishedBeforeHandoff = false;
    await new Promise<void>((resolve, reject) => {
      const deadline = performance.now() + 5000;
      const sample = () => {
        const canvas = track.querySelector("canvas");
        const ctx = canvas?.getContext("2d");
        if (
          canvas &&
          ctx &&
          track.hasAttribute("data-glass-moving") &&
          !track.hasAttribute("data-glass-traveling")
        ) {
          const rect = canvas.getBoundingClientRect();
          const scale = canvas.width / rect.width;
          const x = Math.round((box.left - rect.left) * scale);
          const y = Math.round((box.top - rect.top) * scale);
          const w = Math.round(box.width * scale);
          const h = Math.round(box.height * scale);
          const pill = ctx.getImageData(x - 2 * scale, y + h / 2, 1, 1).data;
          if (pill[3] === 255) {
            const pixels = ctx.getImageData(x, y, w, h).data;
            let contrast = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              contrast = Math.max(contrast, sign * (pixels[i] - pill[0]));
            }
            const highlight = item.querySelector("[data-glass-highlight]");
            if (highlight && getComputedStyle(highlight).opacity === "1") {
              const opacity = Number(getComputedStyle(canvas).opacity);
              fadedOverPill ||= opacity > 0.05 && opacity < 0.95;
              finishedBeforeHandoff ||= opacity === 0;
            }
            last = contrast;
          }
        } else if (
          last !== undefined &&
          !track.hasAttribute("data-glass-moving")
        ) {
          resolve();
          return;
        }
        if (performance.now() > deadline) {
          reject(new Error("No painted lens landing and handoff"));
          return;
        }
        requestAnimationFrame(sample);
      };
      sample();
    });
    return { contrast: last, fadedOverPill, finishedBeforeHandoff };
  });

test("the glass lands with the new scheme's icon before handing it back to the page", async ({
  page,
}) => {
  const track = await openSchemeControl(page);
  const light = track.getByRole("radio", { name: "Light" });
  const dark = track.getByRole("radio", { name: "Dark" });
  await light.press("Space");
  await expect(light).toBeChecked();
  await dark.click();
  await expect(page.locator("html")).toContainClass("dark");
  const nightLanding = await sampleLanding(dark);
  expect(nightLanding.contrast).toBeGreaterThan(140);
  expect(nightLanding.fadedOverPill).toBe(true);
  expect(nightLanding.finishedBeforeHandoff).toBe(true);
  await light.click();
  await expect(page.locator("html")).not.toContainClass("dark");
  expect((await sampleLanding(light)).contrast).toBeGreaterThan(140);
});

test("a tap that turns day into night leaves the old option once", async ({
  page,
}) => {
  const track = await openSchemeControl(page);
  const light = track.getByRole("radio", { name: "Light" });
  const dark = track.getByRole("radio", { name: "Dark" });
  await light.press("Space");
  await expect(light).toBeChecked();
  await expect(track).not.toHaveAttribute("data-glass-moving");
  await expect(light.locator("[data-glass-highlight]")).toHaveCSS(
    "opacity",
    "1"
  );
  // Every frame from the press: whether Light still shows its pill (its own
  // highlight, or the launch pill it wears until the lens sets off). It may
  // go once; remounting the lens on the day/night turn brought it back and
  // replayed the trip from Light.
  const box = await dark.boundingBox();
  if (!box) {
    throw new Error("Dark has no box");
  }
  type Sampler = Window & { lightPill?: boolean[] };
  await light.evaluate((el) => {
    const shows: boolean[] = [];
    (window as Sampler).lightPill = shows;
    const started = performance.now();
    const sample = () => {
      const highlight = el.querySelector<HTMLElement>("[data-glass-highlight]");
      const pill =
        getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)" ||
        (highlight !== null && getComputedStyle(highlight).opacity !== "0");
      if (shows.at(-1) !== pill) {
        shows.push(pill);
      }
      if (performance.now() - started < 1200) {
        requestAnimationFrame(sample);
      }
    };
    sample();
  });
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("html")).toContainClass("dark");
  await expect(dark.locator("[data-glass-highlight]")).toHaveCSS(
    "opacity",
    "1"
  );
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as Sampler).lightPill)).toEqual([
    true,
    false,
  ]);
});

test("both round toolbar buttons use live native glass at rest and hand off to the kit on morph", async ({
  page,
}) => {
  await openSchemeControl(page);
  const toolbar = page.getByRole("toolbar", { name: "Canvas controls" });
  const lamp = toolbar.getByRole("button", {
    name: "Lamp mode (localhost only)",
  });
  const playground = toolbar.getByRole("button", { name: "Open playground" });

  const expectNativeGlass = async (button: Locator) => {
    await expect(button).toHaveAttribute("data-glass-ready", "");
    await expect(button.locator(":scope > canvas")).toHaveCSS(
      "visibility",
      "hidden"
    );
    await expect(button).toHaveCSS("backdrop-filter", BLUR_BACKDROP_RE);
  };
  await expectNativeGlass(lamp);
  await expectNativeGlass(playground);

  await playground.click();
  const panel = page.getByRole("dialog", { name: "Playground" });
  await expect(panel).toBeVisible();
  await expect(playground).toHaveAttribute("data-glass-morphing", "");
  await expect(playground.locator(":scope > canvas")).toHaveCSS(
    "visibility",
    "visible"
  );
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expectNativeGlass(playground);
});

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

test("Thoughts keeps the same night paper when tucked, opened and tucked again", async ({
  page,
}) => {
  const scheme = await openSchemeControl(page);
  const folder = page.locator('[data-card-stack-id="writing-stack"]');
  const cover = folder.getByRole("button", { name: "Toggle Thoughts folder" });
  const paperColors = () =>
    folder.locator("[data-paper-surface]").evaluateAll(async (papers) => {
      await Promise.all(
        papers
          .flatMap((el) => el.getAnimations())
          .map((animation) => animation.finished)
      );
      return [
        ...new Set(papers.map((el) => getComputedStyle(el).backgroundColor)),
      ];
    });
  const day = await paperColors();
  await scheme.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveCSS("--night-surface", "1");
  const night = await paperColors();
  expect(night).toHaveLength(1);
  expect(night).not.toEqual(day);
  await cover.press("Enter");
  await expect(cover).toHaveAttribute("aria-expanded", "true");
  expect(await paperColors()).toEqual(night);
  await page.keyboard.press("Escape");
  await expect(cover).toHaveAttribute("aria-expanded", "false");
  expect(await paperColors()).toEqual(night);
  await scheme.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveCSS("--night-surface", "0");
  // Tucked papers turn grey again only once the closing flight has landed.
  await expect.poll(paperColors).toEqual(day);
});

test("a folder below the fold is already lit when it scrolls into view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 650 });
  await page.addInitScript(() =>
    localStorage.setItem("color-scheme", '"dark"')
  );
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.evaluate(
      async () => !!(await navigator.gpu?.requestAdapter())
    )),
    "WebGPU adapter unavailable"
  );

  const cover = page.locator(
    '[data-card-stack-id="writing-stack"] [data-folder-open]'
  );
  const glass = cover.locator("canvas[data-folder-lighting]");
  await expect(page.locator("html")).toHaveCSS("--night-surface", "1");
  expect(
    await cover.evaluate((el) => el.getBoundingClientRect().top)
  ).toBeGreaterThan(await page.evaluate(() => window.innerHeight));

  // The glass is drawn and the CSS look dropped before anything scrolls in.
  await expect(glass).toHaveCSS("opacity", "1");
  await expect(cover.locator("[data-folder-css-surface]")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)"
  );

  // From the first frame the folder shows, the glass must already be opaque.
  await cover.evaluate((el) => {
    const frames: { glass: string; top: number }[] = [];
    (window as unknown as { __folderFrames: typeof frames }).__folderFrames =
      frames;
    const canvas = el.querySelector("canvas[data-folder-lighting]");
    const sample = () => {
      const { top } = el.getBoundingClientRect();
      if (canvas && top < window.innerHeight) {
        frames.push({ glass: getComputedStyle(canvas).opacity, top });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.mouse.move(20, 20);
  await page.mouse.wheel(0, 660);
  await expect
    .poll(() => cover.evaluate((el) => el.getBoundingClientRect().top))
    .toBeLessThan(await page.evaluate(() => window.innerHeight));
  await page.waitForTimeout(500);

  const shown = await page.evaluate(
    () =>
      (window as unknown as { __folderFrames: { glass: string }[] })
        .__folderFrames
  );
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.filter((frame) => frame.glass !== "1")).toEqual([]);
});
