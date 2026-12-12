import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "../fixtures";
import { expectVisualSnapshot, waitForPinnedFonts } from "./helpers";

/**
 * The desk as desktop Chromium and Safari show it: lit by the WebGPU lamp, by
 * day and by night. Local only (`PW_VISUAL=local`): hosted runners have no
 * GPU adapter, and GPU output differs between machines, so these compare a
 * machine only with its own reference shots.
 */
test.use({ enableLamp: true, pinVisualFonts: true });

const openLitDesk = async (page: Page, scheme: "light" | "dark") => {
  await page.addInitScript((saved) => {
    localStorage.setItem("color-scheme", JSON.stringify(saved));
  }, scheme);
  await page.goto("/");
  await waitForPinnedFonts(page);
  await waitForCanvasEntrance(page);
  const hasAdapter = await page.evaluate(
    async () => !!(await navigator.gpu?.requestAdapter())
  );
  if (!hasAdapter) {
    throw new Error(
      "WebGPU adapter unavailable: the lamp states need a GPU-backed Chromium"
    );
  }
  await expect(page.locator("html")).toHaveAttribute(
    "data-lighting",
    scheme === "dark" ? "nocturne" : "lamp"
  );
};

const expandByKeyboard = async (page: Page, name: string) => {
  const toggle = page.getByRole("button", { name, exact: true });
  await toggle.press("Enter");
  await toggle.evaluate((element) => element.blur());
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
};

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} desk`, () => {
    test("captures the lit desk", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expectVisualSnapshot(page, `lamp-${scheme}-desk.png`);
    });

    test("captures the lit GitHub stack", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expandByKeyboard(page, "Toggle GitHub");
      await expectVisualSnapshot(page, `lamp-${scheme}-github-expanded.png`);
    });

    test("captures the lit writing folder", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expandByKeyboard(page, "Toggle Thoughts folder");
      await expectVisualSnapshot(page, `lamp-${scheme}-writing-expanded.png`);
    });

    test("captures the lit swag collection", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expandByKeyboard(page, "Toggle swag collection");
      await expectVisualSnapshot(page, `lamp-${scheme}-swag-expanded.png`);
    });

    test("captures the lit focused laptop", async ({ page }) => {
      await openLitDesk(page, scheme);
      const laptop = page.getByRole("button", {
        name: "Open macbook",
        exact: true,
      });
      const restingWidth = (await laptop.boundingBox())?.width ?? 0;
      await laptop.press("Enter");
      await laptop.evaluate((element) => element.blur());
      await expect
        .poll(async () => (await laptop.boundingBox())?.width ?? 0)
        .toBeGreaterThan(restingWidth * 1.5);
      await expectVisualSnapshot(page, `lamp-${scheme}-laptop-focused.png`);
    });

    test("captures an article reader over the lit desk", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expandByKeyboard(page, "Toggle Thoughts folder");
      await page
        .getByRole("link", { exact: true, name: "Read Ephemeral Design" })
        .press("Enter");
      await expect(page.getByRole("dialog").locator("h1")).toHaveText(
        "Ephemeral Design"
      );
      await expect(page.locator("article[aria-busy]")).toHaveCount(0);
      await expectVisualSnapshot(page, `lamp-${scheme}-article-reader.png`);
    });

    test("captures the playground", async ({ page }) => {
      await openLitDesk(page, scheme);
      await page
        .getByRole("button", { name: "Open playground", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Close playground" })
      ).toBeVisible();
      await expectVisualSnapshot(page, `lamp-${scheme}-playground.png`);
    });
  });
}

// The playground's Render panel relights the whole desk; each pass is its own
// look of every lit surface, so each gets a state (by day: the passes do not
// depend on the scheme beyond the light they are keyed by).
test.describe("render passes", () => {
  const openRenderPanel = async (page: Page) => {
    await openLitDesk(page, "light");
    await page
      .getByRole("button", { name: "Open playground", exact: true })
      .click();
    await page.getByRole("radio", { name: "Render", exact: true }).click();
    await expect(
      page.getByRole("checkbox", { name: "Final", exact: true })
    ).toBeChecked();
  };

  for (const pass of ["Clay", "Normals", "Albedo", "Occlusion", "Height"]) {
    test(`captures the ${pass.toLowerCase()} pass`, async ({ page }) => {
      await openRenderPanel(page);
      const option = page.getByRole("checkbox", { name: pass, exact: true });
      await option.click();
      await expect(option).toBeChecked();
      await page.mouse.move(0, 0);
      await expectVisualSnapshot(page, `lamp-pass-${pass.toLowerCase()}.png`);
    });
  }

  // Redraws flashes each surface as it presents a frame, so it is left out.
  test("captures the shadow proxy and light rig overlays", async ({ page }) => {
    await openRenderPanel(page);
    for (const overlay of ["Shadow proxies", "Light rig"]) {
      const toggle = page.getByRole("switch", { name: overlay, exact: true });
      // biome-ignore lint/performance/noAwaitInLoops: each toggle redraws the overlay the next reads
      await toggle.click();
      await expect(toggle).toBeChecked();
    }
    await page.mouse.move(0, 0);
    await expectVisualSnapshot(page, "lamp-overlays.png");
  });
});
