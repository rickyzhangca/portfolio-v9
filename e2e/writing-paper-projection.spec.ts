import { expect } from "@playwright/test";
import { test } from "./fixtures";
import {
  PROJECTION_ARTICLES,
  isCompact,
  expandWriting,
  recordProjection,
} from "./writing-paper-support";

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
