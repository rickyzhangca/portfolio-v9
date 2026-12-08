import { describe, expect, it } from "vitest";
import { DEFAULT_LAMP_CONFIG } from "./lamp-config";
import {
  getKelvinScaleStops,
  getKelvinTint,
  kelvinToRgb,
} from "./color-temperature";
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

describe("colour temperature", () => {
  it("follows the black body from warm to cool", () => {
    const [warmRed, , warmBlue] = kelvinToRgb(2700);
    const [coolRed, , coolBlue] = kelvinToRgb(9000);
    expect(warmRed).toBe(255);
    expect(warmBlue).toBeLessThan(120);
    expect(coolBlue).toBe(255);
    expect(coolRed).toBeLessThan(255);
  });

  it("leaves the designed tone alone at the neutral temperature", () => {
    expect(
      getKelvinTint(DEFAULT_LAMP_CONFIG.kelvin, DEFAULT_LAMP_CONFIG.kelvin)
    ).toEqual([1, 1, 1]);
    expect(
      getRoomGradientStops({ ...DEFAULT_LAMP_CONFIG, kelvin: undefined })
    ).toEqual(getRoomGradientStops(DEFAULT_LAMP_CONFIG));
  });

  it("warms the pool most under the lamp", () => {
    const neutral = getRoomGradientStops(DEFAULT_LAMP_CONFIG);
    const warm = getRoomGradientStops({ ...DEFAULT_LAMP_CONFIG, kelvin: 2700 });
    expect(warm[0]?.color).not.toBe(neutral[0]?.color);
    const [red, , blue] = getKelvinTint(2700, DEFAULT_LAMP_CONFIG.kelvin);
    expect(red).toBe(1);
    expect(blue).toBeLessThan(0.6);
  });
});

const DIGITS = /\d+/gu;

describe("getKelvinScaleStops", () => {
  it("runs amber to cream at the neutral temperature to blue", () => {
    const stops = getKelvinScaleStops(2700, 10_000, 6500);
    expect(stops[0]).toEqual({ color: "rgb(255, 172, 56)", offset: 0 });
    expect(stops.at(-1)).toEqual({ color: "rgb(104, 156, 255)", offset: 1 });
    // 6500K sits just past the middle of 2700-10000K: the middle stop is
    // warmer than cream, never blue.
    const middle = stops[4]?.color ?? "";
    const [red, , blue] = middle.match(DIGITS)?.map(Number) ?? [];
    expect(red).toBe(255);
    expect(blue).toBeLessThan(220);
  });
});
