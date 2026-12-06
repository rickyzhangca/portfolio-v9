import { describe, expect, it } from "vitest";
import {
  APPLE_LOGO_HEIGHT_RATIO,
  APPLE_LOGO_VIEWBOX,
  getAppleLogoRect,
} from "@/lib/macbook-logo";

describe("getAppleLogoRect", () => {
  it("sizes the logo to 4.6 cm of a 21.5 cm lid, centred horizontally", () => {
    const rect = getAppleLogoRect({ height: 244, width: 345, x: 10, y: 20 });
    expect(rect.height).toBeCloseTo(244 * APPLE_LOGO_HEIGHT_RATIO);
    expect(rect.height).toBeCloseTo(52.2, 1);
    expect(rect.width / rect.height).toBeCloseTo(
      APPLE_LOGO_VIEWBOX.width / APPLE_LOGO_VIEWBOX.height
    );
    expect(rect.x + rect.width / 2).toBeCloseTo(10 + 345 / 2);
  });
});
