import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

const ARTICLE = "/writing/en/ephemeral-design";
const TRANSLATION = "/writing/cn/ephemeral-design";
const MODALS = /\/assets\/document-modals-.*\.js$/u;
const DESKTOP = /\/assets\/app-desktop-.*\.js$/u;
const MARKDOWN = /\/assets\/markdown-renderer-.*\.js$/u;
const ONIGURUMA = /\/assets\/(?:engine-oniguruma|wasm)-[^/]+\.js$/u;
const ALT_PHOTO = /\/assets\/ricky-alt-.*\.webp$/u;
const STORYBOOK_PREVIEW = /\/assets\/storybook-preview-.*\.webp$/u;
const STORYBOOK_FULL = /\/assets\/storybook-(?!preview-).*\.webp$/u;
const GLASS = /\/assets\/glass-(?:layer|button)-.*\.js$/u;
const GOOGLE_FONTS = /fonts\.(?:googleapis|gstatic)\.com/u;

test.skip(Boolean(process.env.PW_DEV), "Measures emitted production assets");

test("the desk defers readers until the entrance ends", async ({
  page,
}, testInfo) => {
  test.skip(!["desktop", "touch"].includes(testInfo.project.name));
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.addInitScript(() => {
    const observer = new MutationObserver((mutations) => {
      if (
        mutations.some(
          (mutation) =>
            mutation.oldValue === "playing" &&
            mutation.target instanceof Element &&
            !mutation.target.hasAttribute("data-entrance")
        )
      ) {
        performance.mark("canvas-entrance-done");
        observer.disconnect();
      }
    });
    observer.observe(document, {
      attributeFilter: ["data-entrance"],
      attributeOldValue: true,
      subtree: true,
    });
  });
  const reader = page.waitForRequest(MODALS);
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const readerUrl = (await reader).url();
  await expect
    .poll(() =>
      page.evaluate((url) => {
        const [request] = performance.getEntriesByName(url, "resource");
        const [entrance] = performance.getEntriesByName("canvas-entrance-done");
        return Boolean(
          request && entrance && request.startTime >= entrance.startTime
        );
      }, readerUrl)
    )
    .toBe(true);
  expect(
    requests.some(
      (url) =>
        MARKDOWN.test(url) || GOOGLE_FONTS.test(url) || ONIGURUMA.test(url)
    )
  ).toBe(false);
  if (testInfo.project.name === "touch") {
    expect(requests.some((url) => DESKTOP.test(url))).toBe(false);
  }
});

test("tucked screenshots and the unopened badge use only their first-view images", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "touch");
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await expect
    .poll(() => requests.some((url) => STORYBOOK_PREVIEW.test(url)))
    .toBe(true);
  expect(
    requests.some((url) => ALT_PHOTO.test(url) || STORYBOOK_FULL.test(url))
  ).toBe(false);
  const photo = page.getByRole("img", { name: "Profile pic" }).first();
  const bounds = await photo.boundingBox();
  if (!bounds) {
    throw new Error("The badge must be visible to tap it");
  }
  await page.touchscreen.tap(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2
  );
  await expect(photo).toHaveAttribute("src", ALT_PHOTO);
  const full = page.waitForRequest(STORYBOOK_FULL, { timeout: 10_000 });
  const github = page.getByRole("button", {
    exact: true,
    name: "Toggle GitHub",
  });
  await github.tap();
  await expect(github).toHaveAttribute("aria-expanded", "true");
  await full;
});

test("the standalone article defers decorative glass without replacing focused links", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop");
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(ARTICLE);
  const link = page.getByRole("link", { exact: true, name: "中文" });
  await expect(link).toHaveAttribute("href", TRANSLATION);
  await page.waitForLoadState("networkidle");
  expect(
    requests.some((url) => GLASS.test(url) || GOOGLE_FONTS.test(url))
  ).toBe(false);
  const glass = page.waitForRequest(GLASS);
  await link.focus();
  await glass;
  await expect(
    page.getByRole("navigation", { name: "Article language" }).locator("canvas")
  ).toHaveCount(1);
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(TRANSLATION);
  await link.blur();
  await expect(page.locator("[data-reader-toolbar] canvas")).toHaveCount(0);
});

test.describe("prerendered article controls", () => {
  test.use({ javaScriptEnabled: false });

  test("both language links work with the keyboard without JavaScript", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    await page.goto(ARTICLE);
    await page.getByRole("link", { name: "Back to portfolio" }).focus();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { exact: true, name: "EN" })
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { exact: true, name: "中文" })
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(TRANSLATION);
    await expect(page.locator("h1")).toHaveText("瞬时设计");
  });
});
