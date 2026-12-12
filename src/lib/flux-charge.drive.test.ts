import { describe, expect, it } from "vitest";
import {
  ARRIVAL,
  DEPARTURE,
  DRIVE_END_MS,
  getArrivalLift,
  getArrivalOffset,
  getDriveDistance,
  getDriveOffset,
  getDriveTime,
  getFirePass,
  getFlameBlue,
  getFlameIntensity,
  getLaunchLift,
  getScorch,
  getSliceTimes,
  getSmoke,
  getTrailsOutMs,
  OPEN_MS,
} from "./flux-charge";

describe("flux charge", () => {
  it("races off faster and faster until it has covered the distance", () => {
    const { driveFromMs, driveMs, drivePower } = DEPARTURE;
    expect(getDriveOffset(0, 1000)).toBeCloseTo(0);
    expect(getDriveOffset(driveFromMs, 1000)).toBeCloseTo(0);
    expect(getDriveOffset(driveFromMs + driveMs / 2, 1000)).toBeCloseTo(
      -1000 * 0.5 ** drivePower
    );
    expect(getDriveOffset(DRIVE_END_MS, 1000)).toBe(-1000);
    expect(getDriveOffset(1e5, 1000)).toBe(-1000);
  });

  it("reaches each spot when the drive does", () => {
    const distance = 400;
    expect(getDriveTime(0, distance)).toBe(DEPARTURE.driveFromMs);
    expect(getDriveTime(distance, distance)).toBe(DRIVE_END_MS);
    const at = getDriveTime(250, distance);
    expect(getDriveOffset(at, distance)).toBeCloseTo(-250);
  });

  it("opens the slice before the nose arrives and shuts it behind the tail", () => {
    const width = 248;
    const rear = 196;
    const { goneAt, igniteAt, noseAt, opensAt } = getSliceTimes(width, rear);
    expect(opensAt).toBeLessThan(noseAt);
    expect(noseAt).toBeLessThan(igniteAt);
    expect(igniteAt).toBeLessThan(goneAt);
    const distance = getDriveDistance(width);
    expect(getDriveOffset(noseAt, distance)).toBeCloseTo(-DEPARTURE.slicePx);
    // The rear tyres are on the slice as the fire erupts.
    expect(getDriveOffset(igniteAt, distance) + rear).toBeCloseTo(
      -DEPARTURE.slicePx
    );
    // The tail is through as it shuts.
    expect(getDriveOffset(goneAt, distance) + width).toBeCloseTo(
      -DEPARTURE.slicePx
    );
  });

  it("races the fire on ahead of the slice at its speed", () => {
    expect(getFirePass(0, 600)).toBe(600);
    expect(getFirePass(DEPARTURE.fireSpeed, 600)).toBe(1600);
    expect(getFirePass(-20, 600)).toBe(600);
    expect(getTrailsOutMs(1800)).toBeGreaterThan(getTrailsOutMs(0) + 999);
  });

  it("pulls the desk back while its tracks are at full burn", () => {
    const { goneAt, igniteAt } = getSliceTimes(248, 196);
    expect(OPEN_MS - goneAt).toBeGreaterThanOrEqual(400);
    const nearAge = OPEN_MS - igniteAt;
    const farAge = OPEN_MS - getFirePass(500, igniteAt);
    expect(getFlameIntensity(nearAge)).toBe(1);
    expect(getFlameIntensity(farAge)).toBe(1);
    expect(getFlameBlue(nearAge)).toBe(0);
    // The part nearest the slice starts turning blue during the zoom.
    expect(getFlameBlue(nearAge + 350)).toBeGreaterThan(0);
  });

  it("squats on launch, then settles a little", () => {
    const { driveFromMs, launchLiftPx } = DEPARTURE;
    expect(getLaunchLift(0)).toBe(0);
    expect(getLaunchLift(driveFromMs + 110)).toBeCloseTo(launchLiftPx);
    expect(getLaunchLift(DRIVE_END_MS)).toBeLessThan(launchLiftPx);
    expect(getLaunchLift(DRIVE_END_MS)).toBeGreaterThan(
      launchLiftPx / 2 - 0.01
    );
  });

  it("dives braking in, then springs back and settles", () => {
    const { appearMs, diveLiftPx, reboundMs, slideMs } = ARRIVAL;
    expect(getArrivalLift(appearMs - 1)).toBe(0);
    expect(getArrivalLift(appearMs + slideMs / 2)).toBeCloseTo(-diveLiftPx);
    expect(
      getArrivalLift(appearMs + slideMs + reboundMs * 0.5)
    ).toBeGreaterThan(0);
    expect(getArrivalLift(appearMs + slideMs + reboundMs)).toBeCloseTo(0);
  });

  it("ignites a passed spot, lets it die down, then fades smoke and scorch", () => {
    const { flameFadeMs, flameHoldMs, igniteMs, scorchFadeMs, smokeFadeMs } =
      DEPARTURE;
    const out = flameHoldMs + flameFadeMs;
    expect(getFlameIntensity(-1)).toBe(0);
    expect(getFlameIntensity(igniteMs / 2)).toBeCloseTo(0.5);
    expect(getFlameIntensity(flameHoldMs)).toBe(1);
    expect(getFlameIntensity(flameHoldMs + flameFadeMs / 2)).toBeCloseTo(0.5);
    expect(getFlameIntensity(out)).toBe(0);
    expect(getSmoke(-1)).toBe(0);
    expect(getSmoke(out)).toBe(1);
    expect(getSmoke(out + smokeFadeMs / 2)).toBeCloseTo(0.5);
    expect(getSmoke(out + smokeFadeMs)).toBe(0);
    expect(getScorch(-1)).toBe(0);
    expect(getScorch(out)).toBe(1);
    expect(getScorch(out + scorchFadeMs / 2)).toBeCloseTo(0.5);
    expect(getScorch(1e6)).toBe(0);
  });

  it("brakes the arriving car to a stop on its spot, then rocks back", () => {
    const { appearMs, reboundMs, reboundPx, slideMs, slidePx } = ARRIVAL;
    expect(getArrivalOffset(0)).toBe(slidePx);
    expect(getArrivalOffset(appearMs)).toBe(slidePx);
    expect(getArrivalOffset(appearMs + slideMs / 2)).toBeCloseTo(slidePx / 4);
    expect(getArrivalOffset(appearMs + slideMs)).toBeCloseTo(0);
    // Past its spot on its springs, never by more than the rebound.
    const rocked = getArrivalOffset(appearMs + slideMs + reboundMs / 3);
    expect(rocked).toBeLessThan(0);
    expect(rocked).toBeGreaterThan(-reboundPx);
    expect(getArrivalOffset(appearMs + slideMs + reboundMs)).toBeCloseTo(0);
  });
});
