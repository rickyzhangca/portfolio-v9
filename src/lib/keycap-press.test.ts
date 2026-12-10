import { describe, expect, it } from "vitest";
import {
  applyKeycapPress,
  createKeycapPressState,
  KEYCAP_LIFT_COMPRESS,
  KEYCAP_PRESS_DURATION_S,
  KEYCAP_PRESS_TRAVEL_PX,
  KEYCAP_RELEASE_DURATION_S,
  sampleReleaseCurve,
  sampleTactilePressCurve,
  stepKeycapPress,
} from "./keycap-press";

describe("keycap-press", () => {
  it("models a tactile resistance shelf around ~30% stroke before snappy bottom-out", () => {
    expect(sampleTactilePressCurve(0)).toBe(0);
    expect(sampleTactilePressCurve(1)).toBe(1);

    const preTravelDelta =
      sampleTactilePressCurve(0.26) - sampleTactilePressCurve(0.06);
    const shelfStart = sampleTactilePressCurve(0.26);
    const shelfEnd = sampleTactilePressCurve(0.46);
    const shelfDelta = shelfEnd - shelfStart;
    const postBumpDelta =
      sampleTactilePressCurve(0.66) - sampleTactilePressCurve(0.46);

    // Shelf sits right around ~30% travel and moves noticeably slower than pre-travel and post-bump snap.
    expect(shelfStart).toBeGreaterThanOrEqual(0.25);
    expect(shelfEnd).toBeLessThanOrEqual(0.36);
    expect(shelfDelta).toBeLessThan(preTravelDelta * 0.5);
    expect(postBumpDelta).toBeGreaterThan(shelfDelta * 4);

    // Monotonically non-decreasing across the entire press stroke.
    let previous = 0;
    for (let step = 1; step <= 40; step += 1) {
      const value = sampleTactilePressCurve(step / 40);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("reaches settled bottom-out within ~55ms and returns the same settled state", () => {
    let state = createKeycapPressState();
    const dt = 0.005;

    for (let step = 1; step < 11; step += 1) {
      state = stepKeycapPress(state, true, dt);
      expect(state.settled).toBe(false);
      expect(state.travel).toBeGreaterThan(0);
      expect(state.travel).toBeLessThan(1);
    }

    state = stepKeycapPress(state, true, dt);
    expect(state.settled).toBe(true);
    expect(state.travel).toBe(1);

    // Subsequent settled ticks are exact no-ops.
    const next = stepKeycapPress(state, true, 0.016);
    expect(next).toBe(state);
  });

  it("springs back on release with one tiny damped micro-rebound and snaps to exact 0", () => {
    let state = stepKeycapPress(
      createKeycapPressState(),
      true,
      KEYCAP_PRESS_DURATION_S
    );
    expect(state.travel).toBe(1);

    let minTravel = 1;
    let settledAt = -1;
    const dt = 0.005;
    for (let step = 1; step <= 40; step += 1) {
      state = stepKeycapPress(state, false, dt);
      minTravel = Math.min(minTravel, state.travel);
      if (state.settled && settledAt < 0) {
        settledAt = step * dt;
      }
    }

    // One tiny negative micro-rebound (~-5%) before settling cleanly to exact 0.
    expect(minTravel).toBeLessThan(-0.02);
    expect(minTravel).toBeGreaterThan(-0.12);
    expect(settledAt).toBeGreaterThan(0.08);
    expect(settledAt).toBeLessThanOrEqual(KEYCAP_RELEASE_DURATION_S + dt);
    expect(state.settled).toBe(true);
    expect(state.travel).toBe(0);
    expect(sampleReleaseCurve(KEYCAP_RELEASE_DURATION_S)).toBe(0);

    // Settled idle state returns the same reference so wakeLamp() stops immediately.
    const idleNext = stepKeycapPress(state, false, 0.016);
    expect(idleNext).toBe(state);
  });

  it("handles mid-stroke release and re-press smoothly without discontinuities", () => {
    let state = stepKeycapPress(createKeycapPressState(), true, 0.02);
    const midTravel = state.travel;
    expect(midTravel).toBeGreaterThan(0.2);
    expect(midTravel).toBeLessThan(0.4);

    // Release mid-stroke starts from current travel and settles to exact 0.
    state = stepKeycapPress(state, false, 0.001);
    expect(state.travel).toBeLessThanOrEqual(midTravel);
    expect(state.settled).toBe(false);

    // Re-pressing mid-release resumes toward 1 without jumping back to 0.
    const beforeRePress = state.travel;
    state = stepKeycapPress(state, true, 0.005);
    expect(state.travel).toBeGreaterThan(beforeRePress);
    state = stepKeycapPress(state, true, KEYCAP_PRESS_DURATION_S);
    expect(state.travel).toBe(1);
    expect(state.settled).toBe(true);
  });

  it("compresses lift to desk, sinks topY, and anchors footprint in applyKeycapPress", () => {
    const rest = applyKeycapPress(10, 13.2, 20, 1, 0);
    expect(rest).toEqual({ lift: 20, press: 0, thickness: 13.2, topY: 10 });

    const bottomOut = applyKeycapPress(10, 13.2, 20, 1, 1);
    expect(bottomOut.lift).toBeCloseTo(20 * (1 - KEYCAP_LIFT_COMPRESS), 5);
    expect(bottomOut.press).toBe(1);
    expect(bottomOut.topY).toBeCloseTo(10 + KEYCAP_PRESS_TRAVEL_PX, 5);
    expect(bottomOut.thickness).toBeCloseTo(13.2 - KEYCAP_PRESS_TRAVEL_PX, 5);
    // Footprint bottom on the desk (topY + thickness) stays anchored.
    expect(bottomOut.topY + bottomOut.thickness).toBeCloseTo(10 + 13.2, 5);

    // Tiny negative rebound gives a slight upward lift bounce without altering thickness.
    const rebound = applyKeycapPress(10, 13.2, 0, 1, -0.05);
    expect(rebound.press).toBe(0);
    expect(rebound.lift).toBeGreaterThan(0);
    expect(rebound.thickness).toBe(13.2);
    expect(rebound.topY).toBe(10);
  });
});
