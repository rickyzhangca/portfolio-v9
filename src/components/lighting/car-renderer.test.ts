import { describe, expect, it } from "vitest";
import { packPrtStrip } from "./car-renderer";

describe("packPrtStrip", () => {
  it("packs 8 grayscale tiles across multiple rows into two RGBA layers", () => {
    const tileWidth = 2;
    const tileHeight = 2;
    const stripWidth = tileWidth * 8;
    const source = new Uint8ClampedArray(stripWidth * tileHeight * 4);

    // Give each (tile, x, y) a distinct value so row stride and tile offsets are both verified.
    for (let y = 0; y < tileHeight; y += 1) {
      for (let tile = 0; tile < 8; tile += 1) {
        for (let x = 0; x < tileWidth; x += 1) {
          const offset = (y * stripWidth + tile * tileWidth + x) * 4;
          const value = tile * 16 + y * 4 + x + 1;
          source[offset] = value;
          source[offset + 1] = value;
          source[offset + 2] = value;
          source[offset + 3] = 255;
        }
      }
    }

    const { packed, tileWidth: outWidth } = packPrtStrip(
      source,
      stripWidth,
      tileHeight
    );

    expect(outWidth).toBe(tileWidth);
    const layerBytes = tileWidth * tileHeight * 4;
    expect(packed).toHaveLength(layerBytes * 2);

    // Pixel (x=1, y=1): y * 4 + x + 1 = 6; layer 0 holds tiles 0..3, layer 1 holds tiles 4..7.
    const pixelOffset = (1 * tileWidth + 1) * 4;
    expect([...packed.slice(pixelOffset, pixelOffset + 4)]).toEqual([
      0 * 16 + 6,
      1 * 16 + 6,
      2 * 16 + 6,
      3 * 16 + 6,
    ]);
    expect([
      ...packed.slice(layerBytes + pixelOffset, layerBytes + pixelOffset + 4),
    ]).toEqual([4 * 16 + 6, 5 * 16 + 6, 6 * 16 + 6, 7 * 16 + 6]);
  });
});
