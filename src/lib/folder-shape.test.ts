import { describe, expect, it } from "vitest";
import { getCoverFreeEdgeX } from "./folder-shape";

describe("getCoverFreeEdgeX", () => {
  it("leaves a flat cover's edge where it is", () => {
    expect(getCoverFreeEdgeX(240, 0, 2400)).toBeCloseTo(240);
  });

  it("matches where Chromium draws a lifted cover's edge", () => {
    // Measured on the 240px GitHub cover: 240.5px out at the -10° hover,
    // where nearness still outweighs foreshortening, ~226px at the -25° fling.
    expect(getCoverFreeEdgeX(240, -10, 2400)).toBeCloseTo(240.5, 0);
    expect(getCoverFreeEdgeX(240, -25, 2400)).toBeCloseTo(227.1, 0);
    expect(getCoverFreeEdgeX(240, -10, 2400)).toBeGreaterThan(
      getCoverFreeEdgeX(240, -25, 2400)
    );
  });

  it("magnifies a nearer edge, so lifting beats a turn away", () => {
    expect(getCoverFreeEdgeX(240, -20, 2400)).toBeGreaterThan(
      getCoverFreeEdgeX(240, 20, 2400)
    );
  });
});
