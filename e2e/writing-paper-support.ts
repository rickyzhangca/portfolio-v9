import { expect, type Page } from "@playwright/test";
import { waitForCanvasEntrance } from "./fixtures";

export const EPHEMERAL_PATH = "/writing/en/ephemeral-design";
export const ARTICLE_BODY_MODULE_PATTERN = /^\/assets\/(?:en|cn)-.+\.js$/u;
export const PROJECTION_ARTICLES = [
  "design-engineer-types",
  "ephemeral-design",
  "verification-asymmetry",
] as const;

// Below 640px the canvas picks its compact layout (src/lib/canvas-layout.ts).
export const isCompact = (page: Page) =>
  (page.viewportSize()?.width ?? 1440) < 640;

export async function expandWriting(page: Page) {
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

export async function recordProjection(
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
