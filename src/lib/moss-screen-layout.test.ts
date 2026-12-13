import { describe, expect, it } from "vitest";
import {
  getMossInfoPadding,
  isInMossMedia,
  MOSS_INFO_STRIP,
  MOSS_MEDIA_ASPECT,
  MOSS_MEDIA_BOX,
  MOSS_SCREEN_HEIGHT,
  MOSS_SCREEN_WIDTH,
} from "./moss-screen-layout";

describe("moss media box", () => {
  it("fills the screen's top edge to edge at the capture ratio", () => {
    expect(MOSS_MEDIA_BOX).toMatchObject({
      width: MOSS_SCREEN_WIDTH,
      x: 0,
      y: 0,
    });
    expect(MOSS_MEDIA_BOX.width / MOSS_MEDIA_BOX.height).toBeCloseTo(
      MOSS_MEDIA_ASPECT
    );
    expect(MOSS_MEDIA_BOX.height + MOSS_INFO_STRIP).toBe(MOSS_SCREEN_HEIGHT);
  });

  it("pads the strip by what the line leaves, 20px at 1440 x 900", () => {
    expect(getMossInfoPadding(1.25)).toBeCloseTo(20, 0);
    expect(getMossInfoPadding(1)).toBeGreaterThan(10);
    expect(getMossInfoPadding(2)).toBeGreaterThan(getMossInfoPadding(1.25));
  });

  it("hit-tests screen uvs against the box", () => {
    expect(isInMossMedia(0.5, 0.4, MOSS_MEDIA_BOX)).toBe(true);
    expect(isInMossMedia(0.5, 0.99, MOSS_MEDIA_BOX)).toBe(false);
    expect(isInMossMedia(0.005, 0.4, MOSS_MEDIA_BOX)).toBe(true);
  });
});
