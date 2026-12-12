import { expect } from "@playwright/test";
import { test } from "./fixtures";
import {
  EPHEMERAL_PATH,
  isCompact,
  expandWriting,
} from "./writing-paper-support";

test("inset previews preserve reader typography, scroll reachability and return geometry", async ({
  page,
}) => {
  const { first, folder } = await expandWriting(page);
  const preview = await first.evaluate((link) => {
    const surface = link.querySelector<HTMLElement>("[data-paper-surface]");
    const content = link.querySelector<HTMLElement>("[data-paper-content]");
    const paper = link.querySelector<HTMLElement>(".article-paper");
    const heading = paper?.querySelector("h2");
    if (!(surface && content && paper && heading)) {
      throw new Error("Writing card is missing a paper projection");
    }
    return {
      contentHeight: content.offsetHeight,
      contentLeft: content.offsetLeft,
      contentTop: Number.parseFloat(content.style.top),
      contentWidth: content.offsetWidth,
      fontSize: getComputedStyle(heading).fontSize,
      headingHeight: heading.clientHeight,
      height: surface.offsetHeight,
      paperWidth: paper.offsetWidth,
      width: surface.offsetWidth,
    };
  });
  // Desktop: the reader's page bleeds 8px past the card's sides (only its
  // blank margins overhang) and starts at the card's top edge. Phones inset it
  // 20px instead (COMPACT_PAPER_PREVIEW_INSET). Either way the shared box
  // keeps the paper's proportions, so the reader text lands on the preview's.
  const expectedContent = isCompact(page)
    ? { contentHeight: 300, contentLeft: 20, contentWidth: 200 }
    : { contentHeight: 384, contentLeft: -8, contentWidth: 256 };
  expect(preview).toMatchObject({
    ...expectedContent,
    contentTop: 0,
    height: 360,
    width: 240,
  });

  await first.press("Enter");
  await expect(page).toHaveURL(EPHEMERAL_PATH);
  const dialog = page.getByRole("dialog", {
    exact: true,
    name: "Ephemeral Design",
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-paper-content]")).toHaveCSS(
    "overflow",
    "visible"
  );
  const reader = await dialog.evaluate((element) => {
    const paper = element.querySelector<HTMLElement>(".article-paper");
    const heading = paper?.querySelector("h1");
    const content = element.querySelector<HTMLElement>("[data-paper-content]");
    const viewport = element.querySelector<HTMLElement>(
      "[data-reader-viewport]"
    );
    if (!(paper && heading && content && viewport)) {
      throw new Error("Reader is missing its projection or scroll viewport");
    }
    return {
      contentHeight: content.offsetHeight,
      fontSize: getComputedStyle(heading).fontSize,
      headingHeight: heading.clientHeight,
      paperWidth: paper.offsetWidth,
      scrollHeight: viewport.scrollHeight,
    };
  });
  expect(reader.paperWidth).toBe(preview.paperWidth);
  expect(reader.fontSize).toBe(preview.fontSize);
  expect(reader.headingHeight).toBe(preview.headingHeight);
  expect(reader.scrollHeight).toBeGreaterThan(reader.contentHeight);

  const bottom = await dialog
    .locator("[data-reader-viewport]")
    .evaluate((element) => {
      const paper = element.querySelector(".article-paper");
      if (!paper) {
        throw new Error("Reader article is missing");
      }
      element.scrollTop = element.scrollHeight;
      const bounds = element.getBoundingClientRect();
      const articleBounds = paper.getBoundingClientRect();
      return {
        articleBottom: articleBounds.bottom,
        scrollTop: element.scrollTop,
        viewportBottom: bounds.bottom,
        viewportTop: bounds.top,
      };
    });
  expect(bottom.scrollTop).toBeGreaterThan(0);
  expect(bottom.articleBottom).toBeLessThanOrEqual(bottom.viewportBottom);
  expect(bottom.articleBottom).toBeGreaterThan(bottom.viewportTop);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL("/");
  await expect(folder).toHaveAttribute("aria-expanded", "true");
  await expect(first).toBeFocused();
  const content = first.locator("[data-paper-content]");
  await expect(content).toHaveCSS("width", `${expectedContent.contentWidth}px`);
  await expect(content).toHaveCSS(
    "height",
    `${expectedContent.contentHeight}px`
  );
});
