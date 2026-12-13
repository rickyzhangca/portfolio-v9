import { describe, expect, it } from "vitest";
import {
  getMossMediaBox,
  isInMossMedia,
  MOSS_INFO_GAP_PX,
  MOSS_INFO_HEIGHT_PX,
  MOSS_SCREEN_HEIGHT,
  MOSS_SCREEN_PAD_PX,
  MOSS_SCREEN_WIDTH,
} from "./moss-screen-layout";

describe("moss media box", () => {
  it("insets the screenshot 20 CSS px at rest and leaves the strip below", () => {
    for (const scale of [0.83, 1, 1.25, 2]) {
      const box = getMossMediaBox(scale);
      expect(box.x * scale).toBeCloseTo(MOSS_SCREEN_PAD_PX);
      expect(box.y * scale).toBeCloseTo(MOSS_SCREEN_PAD_PX);
      expect((MOSS_SCREEN_WIDTH - box.x - box.width) * scale).toBeCloseTo(
        MOSS_SCREEN_PAD_PX
      );
      const below = (MOSS_SCREEN_HEIGHT - box.y - box.height) * scale;
      expect(below).toBeCloseTo(
        MOSS_SCREEN_PAD_PX + MOSS_INFO_GAP_PX + MOSS_INFO_HEIGHT_PX
      );
    }
  });

  it("hit-tests screen uvs against the box", () => {
    const box = getMossMediaBox(1.25);
    expect(isInMossMedia(0.5, 0.4, box)).toBe(true);
    expect(isInMossMedia(0.5, 0.99, box)).toBe(false);
    expect(isInMossMedia(0.005, 0.4, box)).toBe(false);
  });
});
