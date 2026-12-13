import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

const PROJECT_CONTENT = "src/assets/fun-projects/content/";

test("Moss World loads project media only for the open screen and navigation intent", async ({
  page,
}, testInfo) => {
  test.skip(Boolean(process.env.PW_DEV), "Measures emitted production assets");
  test.skip(testInfo.project.name !== "desktop");

  const manifest: Record<string, { file: string }> = JSON.parse(
    await readFile("dist/client/.vite/manifest.json", "utf8")
  );
  const mediaPaths = new Map(
    Object.entries(manifest)
      .filter(([name]) => name.startsWith(PROJECT_CONTENT))
      .map(([name, asset]) => [
        `/${asset.file}`,
        name.slice(PROJECT_CONTENT.length),
      ])
  );
  const requested = new Set<string>();
  page.on("request", (request) => {
    const media = mediaPaths.get(new URL(request.url()).pathname);
    if (media) {
      requested.add(media);
    }
  });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  expect([...requested]).toEqual([]);

  const plane = page.getByRole("button", { name: "Toggle fun projects" });
  await plane.locator("[data-paper-plane]").hover();
  await expect.poll(() => [...requested]).toContain("fpsr.webp");
  expect([...requested]).toEqual(["fpsr.webp"]);

  // The centred iPad's dock lies where the plane was: a pointer left there
  // would prefetch that dock icon's project.
  await page.mouse.move(4, 4);
  await plane.press("Enter");
  const moss = page.getByRole("dialog", { name: "Moss World" });
  await expect(
    moss.getByRole("img", { name: "FPSR — Blueprint layout renderer" })
  ).toBeVisible();
  await expect.poll(() => [...requested]).toContain("fprints.webp");
  expect([...requested]).toEqual(["fpsr.webp", "fprints.webp"]);

  await moss.getByRole("button", { name: "Mirror Actual Size" }).hover();
  await expect.poll(() => [...requested]).toContain("after-mirror.webp");
  expect([...requested]).toEqual([
    "fpsr.webp",
    "fprints.webp",
    "after-mirror.webp",
  ]);
  await expect(moss.getByRole("heading", { name: "FPSR" })).toBeVisible();

  const slides = moss.getByRole("button", { exact: true, name: "Slides" });
  await slides.focus();
  await expect.poll(() => [...requested]).toContain("slides-poster.webp");
  expect(requested.has("demo.webm")).toBe(false);
  await expect(moss.locator("video")).toHaveCount(0);
  await slides.press("Enter");
  await expect.poll(() => [...requested]).toContain("demo.webm");
  await expect(moss.locator("video")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await expect(moss).toHaveCount(0);
  await expect(plane).toBeFocused();
});
