import { expect, type Page } from "@playwright/test";
import { test } from "./fixtures";

const EN_PATH = "/writing/en/ephemeral-design";
const PARAGRAPHS = ".article-prose p";
/** A paragraph well into the article, scrolled to the top of the screen. */
const ANCHOR_INDEX = 6;
const HAN = /\p{Script=Han}/u;

async function openScrolled(page: Page) {
  await page.goto(EN_PATH);
  await page.waitForLoadState("networkidle");
  const anchor = page.locator(PARAGRAPHS).nth(ANCHOR_INDEX);
  await anchor.evaluate((element) =>
    element.scrollIntoView({ block: "start" })
  );
  const top = await anchor.evaluate(
    (element) => element.getBoundingClientRect().top
  );
  return { anchor, top };
}

test("switching language translates in place and lands on the real text", async ({
  page,
}) => {
  const { anchor, top } = await openScrolled(page);
  await page.getByRole("link", { exact: true, name: "中文" }).click();
  await expect(page).toHaveURL("/writing/cn/ephemeral-design");
  // Drafted blocks play as chunks while the switch runs.
  await expect(page.locator(".translation-chunk").first()).toBeAttached();
  await expect(page.locator("article[aria-busy]")).toHaveCount(1);
  await expect(page.locator("article[aria-busy]")).toHaveCount(0, {
    timeout: 10_000,
  });
  await expect(
    page.locator(".translation-chunk, .language-morph-unsettled")
  ).toHaveCount(0);
  await expect(page.locator(`${PARAGRAPHS}[style]`)).toHaveCount(0);
  await expect(page.locator("h1")).toHaveText("瞬时设计");
  await expect(anchor).toHaveText(HAN);
  // The paragraph the reader was on stays where it was.
  const after = await anchor.evaluate(
    (element) => element.getBoundingClientRect().top
  );
  expect(Math.abs(after - top)).toBeLessThan(2);
});

test("switching back midway lands on the original text", async ({ page }) => {
  const { anchor } = await openScrolled(page);
  const original = await anchor.textContent();
  await page.getByRole("link", { exact: true, name: "中文" }).click();
  await expect(page.locator(".translation-chunk").first()).toBeAttached();
  await page.getByRole("link", { exact: true, name: "EN" }).click();
  await expect(page).toHaveURL(EN_PATH);
  await expect(page.locator("article[aria-busy]")).toHaveCount(0, {
    timeout: 10_000,
  });
  await expect(anchor).toHaveText(original ?? "");
  await expect(page.locator("h1")).toHaveText("Ephemeral Design");
});

test("reduced motion switches at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openScrolled(page);
  await page.getByRole("link", { exact: true, name: "中文" }).click();
  await expect(page.locator("h1")).toHaveText("瞬时设计");
  await expect(page.locator("article[aria-busy]")).toHaveCount(0);
  await expect(
    page.locator(".translation-chunk, .language-morph-unsettled")
  ).toHaveCount(0);
});
