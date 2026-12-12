import { describe, expect, it } from "vitest";
import {
  ASCII_CELL_H,
  ASCII_CELL_W,
  ASCII_GLYPH_COUNT,
  buildAsciiGlyphAtlas,
} from "./ascii-meadow";

describe("ascii glyph atlas", () => {
  it("builds a crisp 42-glyph 5x7 directional stroke atlas with balanced coverages", () => {
    const atlas = buildAsciiGlyphAtlas();
    expect(atlas.glyphCount).toBe(ASCII_GLYPH_COUNT);
    expect(atlas.width).toBe(ASCII_GLYPH_COUNT * ASCII_CELL_W);
    expect(atlas.height).toBe(ASCII_CELL_H);
    expect(atlas.rgba.length).toBe(atlas.width * atlas.height * 4);
    // Space glyph has 0 coverage; heavier stroke weights cover progressively more pixels.
    expect(atlas.covers[0]).toBe(0);
    expect(atlas.covers[atlas.rampCount + 24]).toBeGreaterThan(
      atlas.covers[atlas.rampCount]
    );
  });
});
