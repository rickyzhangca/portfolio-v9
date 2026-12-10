import { describe, expect, it } from "vitest";
import {
  ASCII_CELL_H,
  ASCII_CELL_W,
  ASCII_GLYPH_COUNT,
  ASCII_STRAND_FLOATS,
  buildAsciiGlyphAtlas,
  deriveMeadowMapsFromRgba,
  generateMeadowStrands,
} from "./ascii-meadow";
import { DEFAULT_MOSS_FLOOR_V3 } from "./moss-floor";

describe("ascii-meadow pure helpers", () => {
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

  it("derives structure-tensor strand direction perpendicular to luminance stripes", () => {
    // Horizontal bright/dark stripes -> luminance gradient is vertical -> strands run horizontally (~0 rad).
    const w = 64;
    const h = 48;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      const val = Math.round(128 + 100 * Math.sin(y * 0.9));
      for (let x = 0; x < w; x += 1) {
        const o = (y * w + x) * 4;
        rgba[o] = val;
        rgba[o + 1] = val;
        rgba[o + 2] = val;
        rgba[o + 3] = 255;
      }
    }
    const maps = deriveMeadowMapsFromRgba(rgba, w, h);
    expect(maps.width).toBe(w);
    expect(maps.height).toBe(h);
    expect(maps.rgba.length).toBe(w * h * 4);
    expect(Math.abs(maps.dominantAngleRad)).toBeLessThan(0.15);
  });

  it("generates deterministic photo-sampled strands across the meadow", () => {
    const a = generateMeadowStrands(DEFAULT_MOSS_FLOOR_V3, 2000);
    const b = generateMeadowStrands(DEFAULT_MOSS_FLOOR_V3, 2000);
    expect(a.count).toBeGreaterThan(1000);
    expect(a.data.length).toBe(a.count * ASCII_STRAND_FLOATS);
    expect(Array.from(a.data.slice(0, 24))).toEqual(
      Array.from(b.data.slice(0, 24))
    );
  });
});
