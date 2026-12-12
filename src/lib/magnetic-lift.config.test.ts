import { describe, expect, it } from "vitest";
import {
  computeMagneticLift,
  DEFAULT_MAGNETIC_LIFT_CONFIG,
} from "./magnetic-lift";
import { createMockRect } from "./magnetic-lift-test-helpers";

describe("computeMagneticLift", () => {
  it("uses partial custom config with defaults for unspecified values", () => {
    const customMaxLift = 50;
    const iconRects = new Map([[0, createMockRect(75, 75, 50, 50)]]);

    const result = computeMagneticLift(100, 100, iconRects, {
      maxLiftPx: customMaxLift,
      // radiusPx and shadowIntensity should use defaults
    });

    const effect = result.get(0);
    expect(effect?.y).toBe(-customMaxLift);
    expect(effect?.shadowIntensity).toBe(
      DEFAULT_MAGNETIC_LIFT_CONFIG.shadowIntensity
    );
  });

  it("returns negative Y values (lift up)", () => {
    const iconRects = new Map([[0, createMockRect(75, 75, 50, 50)]]);
    const result = computeMagneticLift(100, 100, iconRects);

    const effect = result.get(0);
    expect(effect?.y).toBeLessThan(0);
  });

  it("handles icon with different sizes", () => {
    const iconRects = new Map([
      [0, createMockRect(50, 50, 100, 100)], // Center at (100, 100)
    ]);

    const result = computeMagneticLift(100, 100, iconRects);
    const effect = result.get(0);

    expect(effect?.y).toBe(-DEFAULT_MAGNETIC_LIFT_CONFIG.maxLiftPx);
  });

  it("computes diagonal distance correctly", () => {
    const radius = DEFAULT_MAGNETIC_LIFT_CONFIG.radiusPx;
    const maxLift = DEFAULT_MAGNETIC_LIFT_CONFIG.maxLiftPx;

    // Icon at 45 degrees, distance = radius / 2
    const distance = radius / 2;
    const offset = distance / Math.sqrt(2);

    const iconRects = new Map([
      [0, createMockRect(100 + offset - 25, 100 + offset - 25, 50, 50)],
    ]);

    const result = computeMagneticLift(100, 100, iconRects);
    const effect = result.get(0);

    // Should be at t=0.5, so half lift
    expect(effect?.y).toBeCloseTo(-maxLift / 2, 0);
  });

  it("preserves icon indices in result map", () => {
    const iconRects = new Map([
      [5, createMockRect(75, 75, 50, 50)],
      [10, createMockRect(200, 200, 50, 50)],
      [99, createMockRect(300, 300, 50, 50)],
    ]);

    const result = computeMagneticLift(100, 100, iconRects);

    expect(result.has(5)).toBe(true);
    expect(result.has(10)).toBe(true);
    expect(result.has(99)).toBe(true);
    expect(result.size).toBe(3);
  });
});

describe("DEFAULT_MAGNETIC_LIFT_CONFIG", () => {
  it("has expected default values", () => {
    expect(DEFAULT_MAGNETIC_LIFT_CONFIG.radiusPx).toBe(180);
    expect(DEFAULT_MAGNETIC_LIFT_CONFIG.maxLiftPx).toBe(32);
    expect(DEFAULT_MAGNETIC_LIFT_CONFIG.shadowIntensity).toBe(1.5);
  });
});
