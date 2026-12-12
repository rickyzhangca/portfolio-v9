import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

const EPHEMERAL_PATH = "/writing/en/ephemeral-design";
const ARTICLE_BODY_MODULE_PATTERN = /^\/assets\/(?:en|cn)-.+\.js$/u;
const PROJECTION_ARTICLES = [
  "design-engineer-types",
  "ephemeral-design",
  "verification-asymmetry",
] as const;

// Below 640px the canvas picks its compact layout (src/lib/canvas-layout.ts).
const isCompact = (page: Page) => (page.viewportSize()?.width ?? 1440) < 640;

async function expandWriting(page: Page) {
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const folder = page.getByRole("button", { name: "Toggle Thoughts folder" });
  await folder.press("Enter");
  await expect(folder).toHaveAttribute("aria-expanded", "true");
  const first = page.getByRole("link", {
    exact: true,
    name: "Read Ephemeral Design",
  });
  await expect(first).toBeVisible();
  return { first, folder };
}

for (const kind of ["about", "resume", "writing"] as const) {
  test(`${kind} stays open when text selection ends outside the paper`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Requires a mouse text-selection gesture");
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (kind === "writing") {
      const { first } = await expandWriting(page);
      await first.press("Enter");
    } else {
      await page.goto("/");
      await waitForCanvasEntrance(page);
      await page
        .getByRole("button", { exact: true, name: `Open ${kind}` })
        .press("Enter");
    }
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const start = await dialog
      .locator("article p")
      .first()
      .evaluate((paragraph) => {
        const walker = document.createTreeWalker(
          paragraph,
          NodeFilter.SHOW_TEXT
        );
        const text = walker.nextNode();
        if (!text || (text.textContent?.length ?? 0) < 3) {
          throw new Error("Reader paragraph has no selectable text");
        }
        const range = document.createRange();
        range.setStart(text, 2);
        range.setEnd(text, 3);
        const bounds = range.getBoundingClientRect();
        return { x: bounds.x, y: bounds.y + bounds.height / 2 };
      });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(5, start.y, { steps: 10 });
    await page.mouse.up();

    await expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      await page.evaluate(() => window.getSelection()?.toString().length ?? 0)
    ).toBeGreaterThan(0);

    await page.mouse.click(5, start.y);
    await expect(dialog).toHaveCount(0);
    if (kind === "writing") {
      await expect(page).toHaveURL("/");
    }
  });
}

test("bounded previews stay on the card without loading full MDX", async ({
  page,
}) => {
  const requests: { type: string; pathname: string }[] = [];
  page.on("request", (request) => {
    requests.push({
      pathname: new URL(request.url()).pathname,
      type: request.resourceType(),
    });
  });
  await expandWriting(page);
  const card = page.locator('a[href="/writing/en/verification-asymmetry"]');
  await expect(card).toBeVisible();
  await expect(card).toContainText("My first job was designing the UI");
  expect(
    requests.filter(
      (request) =>
        request.type === "script" &&
        ARTICLE_BODY_MODULE_PATTERN.test(request.pathname)
    )
  ).toHaveLength(0);
});

interface ProjectionFrame {
  backdropOpacity: number;
  contentOpacity: number;
  contentWidth: number;
  dialogOpacity: number;
  elapsed: number;
  headingHeight: number;
  headingWidth: number;
  insetX: number;
  insetY: number;
  scaleX: number;
  scaleY: number;
  sourceContentSideBleed: number;
  sourceFrameClipsProjection: boolean;
  sourceFrameWidth: number;
  sourceSurfaceOpacity: number;
  sourceSurfaceWidth: number;
  surfaceOpacity: number;
  surfaceWidth: number;
}

async function recordProjection(
  page: Page,
  action: "open" | "close",
  articlePath = EPHEMERAL_PATH
) {
  return await page.evaluate(
    async ({ direction, path }) => {
      const source = document.querySelector(`a[href="${path}"]`);
      const sourceFrame =
        source?.querySelector<HTMLElement>("[data-paper-frame]");
      const sourceSurface = source?.querySelector<HTMLElement>(
        "[data-paper-surface]"
      );
      const sourceContent = source?.querySelector<HTMLElement>(
        "[data-paper-content]"
      );
      if (!(sourceFrame && sourceSurface && sourceContent)) {
        throw new Error("Missing source paper projection");
      }
      const sourceProjection = {
        content: sourceContent,
        frame: sourceFrame,
        surface: sourceSurface,
      };
      const control =
        direction === "open"
          ? source
          : document.querySelector(
              '[role="dialog"] button[aria-label="Close reader"]'
            );
      if (!(control instanceof HTMLElement)) {
        throw new Error(`Missing projection ${direction} control`);
      }
      const frames: ProjectionFrame[] = [];
      const start = performance.now();
      control.click();
      return await new Promise<ProjectionFrame[]>((resolve, reject) => {
        function record() {
          const dialog = document.querySelector('[role="dialog"]');
          const surface = dialog?.querySelector<HTMLElement>(
            "[data-paper-surface]"
          );
          const content = dialog?.querySelector<HTMLElement>(
            "[data-paper-content]"
          );
          const heading = dialog?.querySelector("h1");
          if (surface && content && heading) {
            const surfaceBounds = surface.getBoundingClientRect();
            const contentBounds = content.getBoundingClientRect();
            const headingBounds = heading.getBoundingClientRect();
            const sourceSurfaceBounds =
              sourceProjection.surface.getBoundingClientRect();
            const sourceContentBounds =
              sourceProjection.content.getBoundingClientRect();
            const sourceFrameStyle = getComputedStyle(sourceProjection.frame);
            const dialogOpacity = dialog
              ? Number(getComputedStyle(dialog).opacity)
              : 0;
            const backdrop = dialog?.querySelector("[data-reader-backdrop]");
            frames.push({
              backdropOpacity:
                dialogOpacity *
                (backdrop ? Number(getComputedStyle(backdrop).opacity) : 1),
              contentOpacity: Number(getComputedStyle(content).opacity),
              contentWidth: contentBounds.width,
              dialogOpacity,
              elapsed: performance.now() - start,
              headingHeight: heading.offsetHeight,
              headingWidth: heading.offsetWidth,
              insetX: contentBounds.left - surfaceBounds.left,
              insetY: contentBounds.top - surfaceBounds.top,
              scaleX: headingBounds.width / heading.offsetWidth,
              scaleY: headingBounds.height / heading.offsetHeight,
              // Sideways only: the content box keeps the paper's proportions
              // and runs past the card's foot, where the preview fades out.
              sourceContentSideBleed:
                Math.max(
                  sourceSurfaceBounds.left - sourceContentBounds.left,
                  sourceContentBounds.right - sourceSurfaceBounds.right
                ) / sourceSurfaceBounds.width,
              sourceFrameClipsProjection:
                ["hidden", "clip"].includes(sourceFrameStyle.overflowX) ||
                ["hidden", "clip"].includes(sourceFrameStyle.overflowY),
              sourceFrameWidth:
                sourceProjection.frame.getBoundingClientRect().width,
              sourceSurfaceOpacity: Number(
                getComputedStyle(sourceProjection.surface).opacity
              ),
              sourceSurfaceWidth: sourceSurfaceBounds.width,
              surfaceOpacity: Number(getComputedStyle(surface).opacity),
              surfaceWidth: surfaceBounds.width,
            });
            if (
              direction === "open" &&
              frames.length > 2 &&
              getComputedStyle(content).overflow === "visible" &&
              surface.style.transform === "none" &&
              content.style.transform === "none"
            ) {
              resolve(frames);
              return;
            }
          } else if (direction === "close" && frames.length > 0) {
            // The dialog is gone. A slow runner may have sampled only a few
            // frames; the caller asserts on how many it got.
            resolve(frames);
            return;
          }
          if (performance.now() - start > 4000) {
            reject(new Error(`Paper ${direction} projection did not settle`));
            return;
          }
          requestAnimationFrame(record);
        }
        requestAnimationFrame(record);
      });
    },
    { direction: action, path: articlePath }
  );
}

for (const slug of PROJECTION_ARTICLES) {
  test(`opening and closing interpolate ${slug} without stretching or reflowing text`, async ({
    browserName,
    page,
  }, testInfo) => {
    // Hosted WebKit and Firefox draw a few frames per projection (~250ms
    // apart), so only Chromium can observe mid-motion choreography. The
    // geometry below must hold in every sampled frame, in every browser.
    const samplesMotion = browserName === "chromium";
    await expandWriting(page);
    const articlePath = `/writing/en/${slug}`;
    const opening = await recordProjection(page, "open", articlePath);
    const closing = await recordProjection(page, "close", articlePath);
    await testInfo.attach("paper-projection-frames", {
      body: JSON.stringify({ closing, opening }),
      contentType: "application/json",
    });
    const frames = [...opening, ...closing];
    expect(opening.length).toBeGreaterThan(2);
    expect(closing.length).toBeGreaterThan(2);
    expect(
      Math.max(...frames.map((frame) => Math.abs(frame.scaleX - frame.scaleY)))
    ).toBeLessThan(0.005);
    expect(new Set(frames.map((frame) => frame.headingWidth)).size).toBe(1);
    expect(new Set(frames.map((frame) => frame.headingHeight)).size).toBe(1);
    // Motion 14.7+ re-measures the reader's content box once as the shared
    // layout hands off, after it has faded out completely, so only frames where
    // the content can be seen constrain its inset.
    const seen = frames.filter((frame) => frame.contentOpacity > 0.01);
    const maxInsetX = Math.max(...seen.map((frame) => frame.insetX));
    const minInsetX = Math.min(...seen.map((frame) => frame.insetX));
    if (isCompact(page)) {
      // Phones inset the page inside the card (COMPACT_PAPER_PREVIEW_INSET),
      // and the projection carries that inset into the reader and back.
      expect(minInsetX).toBeGreaterThan(-0.5);
      expect(maxInsetX).toBeGreaterThan(8);
      expect(maxInsetX).toBeLessThan(20.5);
    } else {
      // Desktop cards bleed the page 8px past their sides; the shared content
      // box moves from there to flush with the reader's paper, never further.
      expect(minInsetX).toBeGreaterThan(-8.5);
      expect(maxInsetX).toBeLessThan(0.5);
    }
    expect(Math.max(...seen.map((frame) => frame.insetY))).toBeLessThan(24.5);
    expect(Math.min(...seen.map((frame) => frame.insetY))).toBeGreaterThan(
      -0.5
    );

    const readerWidth = Math.max(...closing.map((frame) => frame.surfaceWidth));
    const surfaceTravel =
      readerWidth - Math.min(...closing.map((frame) => frame.surfaceWidth));
    const contentTravel =
      readerWidth - Math.min(...closing.map((frame) => frame.contentWidth));
    expect(
      Math.max(
        ...closing.map((frame) =>
          Math.abs(
            (readerWidth - frame.surfaceWidth) / surfaceTravel -
              (readerWidth - frame.contentWidth) / contentTravel
          )
        )
      )
    ).toBeLessThan(0.025);
    const returningPaper = closing.filter(
      (frame) =>
        frame.sourceSurfaceWidth > frame.sourceFrameWidth * 1.1 &&
        frame.sourceSurfaceOpacity > 0.8
    );
    expect(
      returningPaper.every(
        (frame) =>
          !frame.sourceFrameClipsProjection &&
          // Desktop cards bleed the page's blank margins 8px past each side
          // of a 240px card, and the bleed scales with the paper.
          frame.sourceContentSideBleed < (isCompact(page) ? 0.002 : 8.5 / 240)
      )
    ).toBe(true);

    if (samplesMotion) {
      expect(
        frames.some((frame) => frame.scaleX > 0.35 && frame.scaleX < 0.9)
      ).toBe(true);
      // The backdrop starts fading while the paper is still mostly
      // reader-sized; don't require a frame in a narrow width band.
      expect(
        closing.some(
          (frame) =>
            frame.surfaceWidth > readerWidth * 0.75 &&
            frame.backdropOpacity < 0.9
        )
      ).toBe(true);
      expect(returningPaper.length).toBeGreaterThan(0);
    }
  });
}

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

test("closing and immediately opening a sibling keeps both projections and the folder usable", async ({
  browserName,
  page,
  isMobile,
}) => {
  const { first, folder } = await expandWriting(page);
  await first.press("Enter");
  const firstDialog = page.getByRole("dialog", {
    exact: true,
    name: "Ephemeral Design",
  });
  await expect(firstDialog.locator("[data-paper-content]")).toHaveCSS(
    "overflow",
    "visible"
  );
  await firstDialog.getByRole("button", { name: "Close reader" }).click();
  await expect(page).toHaveURL("/");
  const next = page.getByRole("link", {
    exact: true,
    name: "Read Verification asymmetry",
  });
  // Hosted WebKit and Firefox move the card several pixels per frame, so a
  // click aimed at it can land on the canvas and collapse the folder.
  if (isMobile || browserName !== "chromium") {
    await next.press("Enter");
  } else {
    // Wait for the returning card to enter the viewport, not for it to settle.
    await expect(next).toBeInViewport();
    const exitingDialog = page.locator('[role="dialog"]');
    await expect(exitingDialog).toHaveCount(1);
    await expect(exitingDialog).toHaveCSS("pointer-events", "none");
    // Bypass only the stability wait, exercising a pointer during the old exit.
    await next.click({ force: true });
  }
  const nextDialog = page.getByRole("dialog", {
    exact: true,
    name: "Verification asymmetry",
  });
  await expect(nextDialog).toBeVisible();
  await expect(nextDialog.locator("[data-paper-content]")).toHaveCSS(
    "overflow",
    "visible"
  );
  await expect(nextDialog.locator("[data-paper-content]")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(nextDialog).toHaveCount(0);
  await expect(folder).toHaveAttribute("aria-expanded", "true");
  await expect(next).toBeFocused();
});

test("reduced motion keeps the inset without trapping or clipping the reader", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { first, folder } = await expandWriting(page);
  await first.press("Enter");
  const dialog = page.getByRole("dialog", {
    exact: true,
    name: "Ephemeral Design",
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-paper-surface]")).toHaveCSS(
    "transform",
    "none"
  );
  await expect(dialog.locator("[data-paper-content]")).toHaveCSS(
    "transform",
    "none"
  );
  await expect(dialog.locator("[data-reader-viewport]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(folder).toHaveAttribute("aria-expanded", "true");
  await expect(first).toBeFocused();
});
