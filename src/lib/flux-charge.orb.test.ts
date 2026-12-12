import { describe, expect, it } from "vitest";
import {
  ARRIVAL,
  CAR_LIGHT,
  CAR_LIGHT_COUNT,
  CAR_LIGHT_TILES,
  CHARGE_ORB,
  DEPARTURE,
  DRIVE_END_MS,
  getArrivalOffset,
  getChargeOrb,
  getCutBlend,
  getDriveDistance,
  getDriveOffset,
  getFlameBlue,
  getFrost,
  getLightBlend,
  getOrb,
  getSliceTimes,
  getSteam,
  getVelocity,
  type LightShare,
  RETURN_MS,
  STEAM_MS,
  STEAM_SHEET,
} from "./flux-charge";

describe("flux charge", () => {
  it("measures how fast the car moves", () => {
    const travel = 1000;
    const { driveFromMs, driveMs, drivePower } = DEPARTURE;
    const drive = (at: number) => getDriveOffset(at, travel);
    expect(getVelocity(drive, 0)).toBe(0);
    // Fastest as it leaves the screen: distance over time, times the power.
    expect(getVelocity(drive, driveFromMs + driveMs - 1)).toBeCloseTo(
      (-travel * drivePower) / driveMs,
      1
    );
    expect(getVelocity(getArrivalOffset, ARRIVAL.appearMs + 1)).toBeLessThan(0);
  });

  it("lands iced over, then melts", () => {
    const { appearMs, thawFromMs, thawMs } = ARRIVAL;
    expect(getFrost(appearMs - 1)).toBe(0);
    expect(getFrost(appearMs)).toBe(1);
    expect(getFrost(thawFromMs)).toBe(1);
    expect(getFrost(thawFromMs + thawMs / 2)).toBeCloseTo(0.5);
    expect(getFrost(thawFromMs + thawMs)).toBe(0);
  });

  it("gathers a ball of light ahead of the nose that stops on the slice", () => {
    const width = 248;
    const rear = 196;
    const { opensAt } = getSliceTimes(width, rear);
    const distance = getDriveDistance(width);
    expect(getOrb(0, width, rear).size).toBe(0);
    const early = getOrb(DEPARTURE.driveFromMs + 100, width, rear);
    const later = getOrb(opensAt - 100, width, rear);
    expect(later.size).toBeGreaterThan(early.size);
    // Ahead of the nose, by its lead once grown.
    const nose = getDriveOffset(opensAt - 100, distance);
    expect(later.x).toBeCloseTo(nose - DEPARTURE.orbLeadPx);
    expect(getOrb(opensAt, width, rear)).toEqual({
      size: 1,
      x: expect.closeTo(-DEPARTURE.slicePx) as number,
    });
    expect(getOrb(DRIVE_END_MS, width, rear).x).toBe(-DEPARTURE.slicePx);
  });

  it("gathers a ball of light ahead of the parked nose as it charges", () => {
    expect(getChargeOrb(CHARGE_ORB.from)).toEqual({ lead: 0, size: 0 });
    const half = getChargeOrb(0.7);
    expect(half.size).toBeGreaterThan(0);
    expect(half.size).toBeLessThan(CHARGE_ORB.size);
    expect(getChargeOrb(1)).toEqual({
      lead: DEPARTURE.orbLeadPx * CHARGE_ORB.lead,
      size: CHARGE_ORB.size,
    });
  });

  it("carries the charged ball of light on as the car sets off", () => {
    const width = 248;
    const rear = 190;
    const charged = getChargeOrb(1);
    // No jump as it sets off: it starts where the charge left it.
    expect(getOrb(0, width, rear, charged)).toEqual({
      size: charged.size,
      x: -charged.lead,
    });
    const start = getOrb(DEPARTURE.driveFromMs, width, rear, charged);
    expect(start.size).toBe(charged.size);
    expect(start.x).toBeCloseTo(-charged.lead);
    const { opensAt } = getSliceTimes(width, rear);
    expect(getOrb(opensAt, width, rear, charged).size).toBe(1);
  });

  it("turns the flames blue as they die down", () => {
    const { flameFadeMs, flameHoldMs } = DEPARTURE;
    expect(getFlameBlue(flameHoldMs)).toBe(0);
    expect(getFlameBlue(flameHoldMs + flameFadeMs * 0.225)).toBeCloseTo(0.5);
    expect(getFlameBlue(flameHoldMs + flameFadeMs * 0.45)).toBe(1);
  });

  it("plays the steam from as the car stops, easing out at its end", () => {
    const { steamFromMs } = ARRIVAL;
    expect(getSteam(steamFromMs - 1)).toBe(0);
    expect(getSteam(steamFromMs + 1000)).toBe(1);
    expect(
      getSteam(steamFromMs + STEAM_MS - STEAM_SHEET.fadeMs / 2)
    ).toBeCloseTo(0.5);
    expect(getSteam(steamFromMs + STEAM_MS)).toBe(0);
    expect(steamFromMs + STEAM_MS).toBeLessThanOrEqual(RETURN_MS);
  });
});

describe("car light maps", () => {
  it("blends the two maps either side of a light and holds the ends", () => {
    expect(getLightBlend([0, 1, 2], -1)).toEqual([[0, 1]]);
    expect(getLightBlend([0, 1, 2], 3)).toEqual([[2, 1]]);
    const [[low, lowWeight], [high, highWeight]] = getLightBlend(
      [0, 1, 2],
      1.25
    ) as [LightShare, LightShare];
    expect([low, high]).toEqual([1, 2]);
    expect(lowWeight).toBeCloseTo(0.75);
    expect(highWeight).toBeCloseTo(0.25);
  });

  it("only uses slice maps cut where the screen already hides the car", () => {
    const stops = CAR_LIGHT.sliceAt;
    for (const cut of [0, 0.1, 0.21, 0.5, 0.95]) {
      for (const [index] of getCutBlend(stops, cut, true)) {
        expect(stops[index]).toBeLessThanOrEqual(cut);
      }
    }
    expect(getCutBlend(stops, 0.5, true)).toEqual([[2, 1]]);
  });

  it("only uses exit maps cut where the car has not come out yet", () => {
    const stops = CAR_LIGHT.exitAt;
    for (const cut of [0.05, 0.3, 0.79, 1]) {
      for (const [index] of getCutBlend(stops, cut, false)) {
        expect(stops[index]).toBeGreaterThanOrEqual(cut);
      }
    }
    expect(getCutBlend(stops, 1.2, false)).toEqual([]);
  });

  it("lays the tiles out in the bake's order", () => {
    expect(CAR_LIGHT_TILES.slice).toBe(4);
    expect(CAR_LIGHT_TILES.exit).toBe(9);
    expect(CAR_LIGHT_COUNT).toBe(16);
  });
});
