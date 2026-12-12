import { describe, expect, it } from "vitest";
import { tintFolderPrint } from "./folder-print-tint";

describe("folder print tint", () => {
  it.each([
    {
      expected: [61, 69, 74, 0, 42, 60, 50, 128, 83, 89, 94, 255],
      pixels: [198, 208, 221, 0, 70, 221, 34, 128, 255, 255, 255, 255],
    },
    {
      expected: [8, 14, 18, 12, 12, 18, 22, 193, 17, 22, 36, 255],
      pixels: [0, 0, 0, 12, 43, 36, 46, 193, 68, 46, 255, 255],
    },
  ])("keeps the original print colors and alpha", ({ expected, pixels }) => {
    const data = new Uint8ClampedArray(pixels);
    tintFolderPrint(data);
    expect([...data]).toEqual(expected);
  });
});
