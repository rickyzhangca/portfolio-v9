import { describe, expect, it } from "vitest";
import { getMossFlightPose, getMossFlightProgress } from "./moss-flight";

const travel = (start: number, end: number) =>
  getMossFlightPose(end, "ascent").height -
  getMossFlightPose(start, "ascent").height;

describe("moss flight curve", () => {
  it("answers a departure at once, then builds speed", () => {
    const step = 0.005;
    const cruise = travel(0.5, 0.5 + step);
    expect(travel(0, step)).toBeGreaterThan(0);
    expect(travel(0, step)).toBeLessThan(cruise / 4);
    // Most of the cruise speed is reached within the first ~10% of the trip.
    expect(travel(0.1, 0.1 + step)).toBeGreaterThan(cruise * 0.75);
  });

  it("settles into the destination more gently than it leaves", () => {
    const step = 0.005;
    const cruise = travel(0.5, 0.5 + step);
    expect(travel(1 - step, 1)).toBeGreaterThan(0);
    expect(travel(1 - step, 1)).toBeLessThan(travel(0, step));
    expect(travel(0.9, 0.9 + step)).toBeLessThan(cruise * 0.75);
  });

  it("never holds a constant cruise speed", () => {
    expect(travel(0.45, 0.55)).toBeGreaterThan(travel(0.2, 0.3) * 1.05);
  });

  it("leaves the sky quickly and lands on the desk softly", () => {
    const descend = (start: number, end: number) =>
      getMossFlightPose(start, "descent").height -
      getMossFlightPose(end, "descent").height;
    expect(descend(0, 0.05)).toBeCloseTo(travel(0, 0.05));
    expect(descend(0.95, 1)).toBeCloseTo(travel(0.95, 1));
  });

  it("finds where either direction passes a height, so a reversal does not jump", () => {
    for (const progress of [0, 0.07, 0.31, 0.5, 0.88, 1]) {
      const { height } = getMossFlightPose(progress, "ascent");
      const back = getMossFlightProgress(height, "descent");
      expect(getMossFlightPose(back, "descent").height).toBeCloseTo(height, 9);
    }
  });
});
