import { describe, expect, it } from "vitest";
import {
  GLOW,
  GLOW_SMALL,
  MORPH_GLOW,
  MORPH_GLOW_SMALL,
  QUICK,
} from "@/components/liquid-glass/engine";
import { setGlassNight } from "./playground-glass";

describe("playground glass", () => {
  it("opens between the kit's two tempos and closes at the quick one", () => {
    expect(QUICK.morph.open).toBeGreaterThan(1);
    expect(QUICK.morph.open).toBeLessThan(3.4);
    expect(QUICK.morph.close).toBe(2.08);
  });

  it("softens every press and landing light at night and restores it by day", () => {
    const lights = [GLOW, GLOW_SMALL, MORPH_GLOW, MORPH_GLOW_SMALL];
    const day = lights.map((light) => light.amount);

    setGlassNight(true);
    setGlassNight(true);
    for (const [index, light] of lights.entries()) {
      expect(light.amount).toBeCloseTo((day[index] ?? 0) * 0.15);
    }

    setGlassNight(false);
    for (const [index, light] of lights.entries()) {
      expect(light.amount).toBe(day[index]);
    }
  });
});
