import { describe, expect, it } from "vitest";
import {
  computeMagneticLift,
  DEFAULT_MAGNETIC_LIFT_CONFIG,
} from "./magnetic-lift";
import { createMockRect } from "./magnetic-lift-test-helpers";

describe("computeMagneticLift", () => {
  it("returns empty map when iconRects is empty", () => {
    const result = computeMagneticLift(100, 100, new Map());
    expect(result.size).toBe(0);
  });

  it("computes max lift when pointer is at icon center", () => {
    const iconRects = new Map([[0, createMockRect(75, 75, 50, 50)]]);
    const result = computeMagneticLift(100, 100, iconRects);
    const effect = result.get(0);

    expect(effect).toBeDefined();
    expect(effect?.y).toBe(-DEFAULT_MAGNETIC_LIFT_CONFIG.maxLiftPx);
    expect(effect?.shadowIntensity).toBe(
      DEFAULT_MAGNETIC_LIFT_CONFIG.shadowIntensity
    );
  });

  it("computes zero lift when icon is at radius edge", () => {
    const radius = DEFAULT_MAGNETIC_LIFT_CONFIG.radiusPx;
    // Icon center is exactly radius away from pointer
    // Pointer at (100, 100), so icon center should be at (100 + radius, 100)
    // Icon with width 50 has center at left + 25, so left = 100 + radius - 25
    const iconRects = new Map([
      [0, createMockRect(100 + radius - 25, 75, 50, 50)],
    ]);
    const result = computeMagneticLift(100, 100, iconRects);
    const effect = result.get(0);

    expect(effect).toBeDefined();
    expect(effect?.y).toBeCloseTo(0, 5);
    expect(effect?.shadowIntensity).toBe(0);
  });

  it("computes zero lift when icon is beyond radius", () => {
    const radius = DEFAULT_MAGNETIC_LIFT_CONFIG.radiusPx;
    // Icon center is beyond radius
    const iconRects = new Map([
      [0, createMockRect(100 + radius + 100, 75, 50, 50)],
    ]);
    const result = computeMagneticLift(100, 100, iconRects);
    const effect = result.get(0);

    expect(effect).toBeDefined();
    expect(effect?.y).toBeCloseTo(0, 5);
    expect(effect?.shadowIntensity).toBe(0);
  });

  it("computes partial lift for icon at halfway point", () => {
    const radius = DEFAULT_MAGNETIC_LIFT_CONFIG.radiusPx;
    const maxLift = DEFAULT_MAGNETIC_LIFT_CONFIG.maxLiftPx;
    const maxShadow = DEFAULT_MAGNETIC_LIFT_CONFIG.shadowIntensity;

    // Icon center is at half radius distance
    const iconRects = new Map([
      [0, createMockRect(100 + radius / 2 - 25, 75, 50, 50)],
    ]);
    const result = computeMagneticLift(100, 100, iconRects);
    const effect = result.get(0);

    expect(effect).toBeDefined();
    expect(effect?.y).toBe(-maxLift / 2);
    expect(effect?.shadowIntensity).toBe(maxShadow / 2);
  });

  it("computes lift for multiple icons at different distances", () => {
    const radius = DEFAULT_MAGNETIC_LIFT_CONFIG.radiusPx;
    const maxLift = DEFAULT_MAGNETIC_LIFT_CONFIG.maxLiftPx;

    const iconRects = new Map([
      [0, createMockRect(75, 75, 50, 50)], // At pointer (max lift)
      [1, createMockRect(100 + radius / 2 - 25, 75, 50, 50)], // Halfway (half lift)
      [2, createMockRect(100 + radius + 100, 75, 50, 50)], // Beyond radius (no lift)
    ]);

    const result = computeMagneticLift(100, 100, iconRects);

    expect(result.get(0)?.y).toBe(-maxLift);
    expect(result.get(1)?.y).toBe(-maxLift / 2);
    expect(result.get(2)?.y).toBeCloseTo(0, 5);
  });

  it("uses custom radius from config", () => {
    const customRadius = 100;
    // Pointer at (100, 100), icon center at (200, 100) = exactly customRadius away
    // Icon left edge: 200 - 25 = 175
    const iconRects = new Map([[0, createMockRect(175, 75, 50, 50)]]);

    const result = computeMagneticLift(100, 100, iconRects, {
      radiusPx: customRadius,
    });

    // At exactly the custom radius, lift should be 0
    expect(result.get(0)?.y).toBeCloseTo(0, 5);
  });

  it("uses custom maxLift from config", () => {
    const customMaxLift = 50;
    const iconRects = new Map([[0, createMockRect(75, 75, 50, 50)]]);

    const result = computeMagneticLift(100, 100, iconRects, {
      maxLiftPx: customMaxLift,
    });

    expect(result.get(0)?.y).toBe(-customMaxLift);
  });

  it("uses custom shadowIntensity from config", () => {
    const customShadowIntensity = 2.0;
    const iconRects = new Map([[0, createMockRect(75, 75, 50, 50)]]);

    const result = computeMagneticLift(100, 100, iconRects, {
      shadowIntensity: customShadowIntensity,
    });

    expect(result.get(0)?.shadowIntensity).toBe(customShadowIntensity);
  });
});
