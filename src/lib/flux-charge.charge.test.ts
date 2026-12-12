import { describe, expect, it } from "vitest";
import {
  CHARGE_SECONDS,
  DISCHARGE_SECONDS,
  findEdgePoints,
  getArcRate,
  getBumperLevel,
  getMotePoint,
  getMoteRate,
  getReach,
  isCoilColor,
  MOTES,
  makeArc,
  pickArcEnds,
  stepCharge,
} from "./flux-charge";
import { sequence } from "./flux-charge-test-helpers";

describe("flux charge", () => {
  it("fills over the charge time and empties faster", () => {
    expect(stepCharge(0, true, CHARGE_SECONDS / 2)).toBeCloseTo(0.5);
    expect(stepCharge(0.9, true, 1)).toBe(1);
    expect(stepCharge(1, false, DISCHARGE_SECONDS / 2)).toBeCloseTo(0.5);
    expect(stepCharge(0.1, false, 1)).toBe(0);
  });

  it("starts arcing only once a little charged, then builds", () => {
    expect(getArcRate(0)).toBe(0);
    expect(getArcRate(0.05)).toBe(0);
    expect(getArcRate(0.5)).toBeLessThan(getArcRate(1));
    expect(getArcRate(1)).toBe(60);
  });

  it("sheds motes only once the ball ahead has formed", () => {
    expect(getMoteRate(0, false)).toBe(0);
    expect(getMoteRate(0.2, false)).toBeLessThan(getMoteRate(0.4, false));
    expect(getMoteRate(0.4, false)).toBe(MOTES.charge);
    expect(getMoteRate(0.5, true)).toBe(MOTES.drive);
  });

  it("flies motes from a conduit into the ball, bowing out and speeding up", () => {
    const from = { x: 200, y: 20 };
    const to = { x: -40, y: 60 };
    expect(getMotePoint(from, to, -12, 0)).toEqual(from);
    const end = getMotePoint(from, to, -12, 1);
    expect(end.x).toBeCloseTo(to.x);
    expect(end.y).toBeCloseTo(to.y);
    // Bowed out past the body's top edge early in the flight.
    expect(getMotePoint(from, to, -12, 0.4).y).toBeLessThan(from.y);
    // Covers more ground in its second half than its first.
    const half = getMotePoint(from, to, -12, 0.5);
    expect(from.x - half.x).toBeLessThan(half.x - end.x);
  });

  it("lights the bumper early in the charge and fully as it drives", () => {
    expect(getBumperLevel(0, false)).toBe(0);
    expect(getBumperLevel(0.4, false)).toBeGreaterThan(0.3);
    expect(getBumperLevel(1, false)).toBe(1);
    expect(getBumperLevel(0, true)).toBe(1);
  });

  it("reaches from the nose to the whole car as it charges", () => {
    expect(getReach(0)).toBeCloseTo(0.22);
    expect(getReach(0.5)).toBeCloseTo(0.72);
    expect(getReach(1)).toBe(1);
  });

  it("tells the cyan conduits from the steel and the paint", () => {
    expect(isCoilColor(120, 170, 190, 255)).toBe(true);
    expect(isCoilColor(160, 160, 165, 255)).toBe(false);
    expect(isCoilColor(200, 40, 40, 255)).toBe(false);
    expect(isCoilColor(120, 170, 190, 100)).toBe(false);
  });

  it("finds the outline of an opaque block, not its inside", () => {
    // A 6x6 image with an opaque 4x4 block at (1, 1).
    const alpha = Array.from({ length: 36 }, (_, index) => {
      const x = index % 6;
      const y = Math.floor(index / 6);
      return x >= 1 && x <= 4 && y >= 1 && y <= 4 ? 255 : 0;
    });
    const points = findEdgePoints(alpha, 6, 6, 1);
    expect(points).toHaveLength(12);
    expect(points).not.toContainEqual({ x: 2, y: 2 });
    expect(points).toContainEqual({ x: 1, y: 1 });
  });

  it("picks arc ends within the length range, or none", () => {
    const edges = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 500, y: 0 },
    ];
    const ends = pickArcEnds(edges, sequence([0, 0.5]), 10, 60);
    expect(ends).toEqual([
      { x: 0, y: 0 },
      { x: 30, y: 0 },
    ]);
    expect(pickArcEnds(edges, sequence([0, 0.9]), 10, 60)).toBeUndefined();
    expect(pickArcEnds([{ x: 0, y: 0 }], Math.random, 0, 10)).toBeUndefined();
  });

  it("bends a bolt between its ends and keeps them fixed", () => {
    const from = { x: 0, y: 0 };
    const to = { x: 64, y: 0 };
    const straight = makeArc(from, to, () => 0.5, 0.28, 3);
    expect(straight).toHaveLength(9);
    for (const point of straight) {
      expect(point.y).toBeCloseTo(0);
    }
    const bent = makeArc(from, to, () => 1, 0.28, 3);
    expect(bent[0]).toEqual(from);
    expect(bent.at(-1)).toEqual(to);
    // The first bend moves the middle sideways by roughness × length.
    expect(bent[4]?.y).toBeCloseTo(64 * 0.28);
  });
});
