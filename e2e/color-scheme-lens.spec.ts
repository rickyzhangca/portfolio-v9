import { expect, type Locator } from "@playwright/test";
import { test } from "./fixtures";
import {
  BLUR_BACKDROP_RE,
  openSchemeControl,
  sampleLanding,
} from "./color-scheme-support";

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
