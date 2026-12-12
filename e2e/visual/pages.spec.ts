import { expect } from "@playwright/test";
import { test } from "../fixtures";
import { expectVisualSnapshot, waitForPinnedFonts } from "./helpers";

test.use({ pinVisualFonts: true });

// The toolbar's Liquid Glass rims mirror their surroundings and keep the
// press that switched the language, so both Chinese states mask it (the EN
// and phone article states still cover it).
const TOOLBAR = "[data-reader-toolbar]";

const ARTICLES = [
  { locale: "en", title: "Ephemeral Design" },
  { locale: "cn", title: "瞬时设计" },
] as const;

for (const { locale, title } of ARTICLES) {
  const path = `/writing/${locale}/ephemeral-design`;
  test(`captures the standalone ${locale} article page`, async ({ page }) => {
    await page.goto(path);
    await waitForPinnedFonts(page);
    await expect(page.locator("h1")).toHaveText(title);
    await expectVisualSnapshot(page, `page-article-${locale}.png`, {
      mask: locale === "cn" ? [page.locator(TOOLBAR)] : [],
    });
  });
}

// The translation animation must end on exactly the page a visitor gets by
// opening the Chinese URL: same pixels, same tree, same reference shot.
test("lands the animated language switch on the static Chinese page", async ({
  page,
}) => {
  await page.goto("/writing/en/ephemeral-design");
  await waitForPinnedFonts(page);
  const chinese = page.getByRole("link", { exact: true, name: "中文" });
  await chinese.click();
  await expect(page).toHaveURL("/writing/cn/ephemeral-design");
  await expect(page.locator("article[aria-busy]")).toHaveCount(0, {
    timeout: 10_000,
  });
  await expect(
    page.locator(".translation-chunk, .language-morph-unsettled")
  ).toHaveCount(0);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
  await page.mouse.move(0, 0);
  await expectVisualSnapshot(page, "page-article-cn.png", {
    mask: [page.locator(TOOLBAR)],
  });
});

// `vite preview` answers unknown paths with 200; Cloudflare Pages sends the
// same generated page with 404 (verify-build checks that output).
test("captures the not found page", async ({ page }) => {
  await page.goto("/no-such-page");
  await waitForPinnedFonts(page);
  await expectVisualSnapshot(page, "page-not-found.png");
});
