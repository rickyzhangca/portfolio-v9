import { describe, expect, it } from "vitest";
import { DEFAULT_LAMP_CONFIG } from "./lamp-config";
import { getRoomGradient, getRoomGradientStops } from "./room-gradient";

describe("getRoomGradient", () => {
  it("keeps the designed room at the default settings", () => {
    expect(getRoomGradient(DEFAULT_LAMP_CONFIG, "10px 20px")).toBe(
      "radial-gradient(circle 900px at 10px 20px, rgba(128, 51, 0, 0.013) 0%, rgba(51, 32, 0, 0.026) 35%, rgba(0, 2, 16, 0.107) 75%, rgba(0, 1, 10, 0.166) 100%)"
    );
  });

  it("scales the dimming from white and clamps it at black", () => {
    expect(
      getRoomGradient({ poolRadiusPx: 400, roomDim: 0 }, "center")
    ).toContain("rgba(0, 0, 0, 0) 100%");
    // Tone 167 171 177: darkened to 170.3, cool ambient tint added back.
    expect(
      getRoomGradient({ poolRadiusPx: 400, roomDim: 2 }, "center")
    ).toContain("rgba(0, 1, 10, 0.332) 100%");
    expect(
      getRoomGradient({ poolRadiusPx: 400, roomDim: 10 }, "center")
    ).toContain("rgba(0, 0, 0, 1.000) 100%");
  });

  it("lays the tone over the desk within two levels of multiplying it", () => {
    const gradient = getRoomGradient({ poolRadiusPx: 900, roomDim: 1 }, "0 0");
    const overlays = [
      ...gradient.matchAll(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/gu),
    ].map((match) => match.slice(1).map(Number));
    const tones = [
      [255, 253, 250],
      [251, 250, 247],
      [226, 228, 231],
      [211, 213, 216],
    ];
    for (const [index, tone] of tones.entries()) {
      const [red = 0, green = 0, blue = 0, alpha = 0] = overlays[index] ?? [];
      for (const desk of [0, 0.25, 0.5, 0.75, 1]) {
        for (const [channel, color] of [red, green, blue].entries()) {
          const multiplied = (tone[channel] ?? 0) * desk;
          const laid = desk * 255 * (1 - alpha) + color * alpha;
          expect(Math.abs(laid - multiplied)).toBeLessThan(2);
        }
      }
    }
  });
});

describe("getRoomGradientStops", () => {
  it("returns normalized stops matching the CSS gradient", () => {
    expect(getRoomGradientStops(DEFAULT_LAMP_CONFIG)).toEqual([
      { color: "rgba(128, 51, 0, 0.013)", offset: 0 },
      { color: "rgba(51, 32, 0, 0.026)", offset: 0.35 },
      { color: "rgba(0, 2, 16, 0.107)", offset: 0.75 },
      { color: "rgba(0, 1, 10, 0.166)", offset: 1 },
    ]);
  });

  it("scales stop colors with roomDim", () => {
    expect(
      getRoomGradientStops({ poolRadiusPx: 400, roomDim: 0 }).at(-1)
    ).toEqual({ color: "rgba(0, 0, 0, 0)", offset: 1 });
    expect(
      getRoomGradientStops({ poolRadiusPx: 400, roomDim: 10 }).at(-1)
    ).toEqual({ color: "rgba(0, 0, 0, 1.000)", offset: 1 });
  });
});
