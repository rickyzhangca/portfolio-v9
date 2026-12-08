import { describe, expect, it } from "vitest";
import {
  getKnobAngle,
  getSliderValue,
  getSliderX,
  getSv1Kelvin,
  getSv1Magnification,
  SV1_BRIGHTNESS_TRACK,
  SV1_KELVIN,
  SV1_KNOB_SWEEP,
  SV1_MAX_ZOOM,
  SV1_MODULE,
  SV1_SCREEN,
  SLIDE_SIZE,
  SV1_SIZE,
  SV1_SLOT,
  SV1_THUMB_INSET,
} from "./sv1";

describe("sv1", () => {
  it("stands only a little taller than a slide, its slot clearing one", () => {
    expect(SV1_SIZE.width / SV1_SIZE.height).toBe(2);
    expect(SV1_SLOT.y1 - SV1_SLOT.y0).toBeGreaterThan(SLIDE_SIZE);
    expect(SV1_SIZE.height).toBeLessThan(SLIDE_SIZE * 1.25);
    // The display lies under the glass panel, left of the controls.
    expect(SV1_SCREEN.x + SV1_SCREEN.width).toBeLessThan(SV1_MODULE.width);
    expect(SV1_SCREEN.y + SV1_SCREEN.height).toBeLessThan(SV1_SIZE.height);
  });

  it("rides a slider bead inside its rounded track ends", () => {
    const track = SV1_BRIGHTNESS_TRACK;
    expect(getSliderX(track, 0)).toBeCloseTo(track.x0 + SV1_THUMB_INSET);
    expect(getSliderX(track, 1)).toBeCloseTo(track.x1 - SV1_THUMB_INSET);
    expect(getSliderX(track, 2)).toBe(getSliderX(track, 1));
    expect(getSliderValue(track, getSliderX(track, 0.3))).toBeCloseTo(0.3);
    expect(getSliderValue(track, track.x0 - 40)).toBe(0);
    expect(getSliderValue(track, track.x1 + 40)).toBe(1);
  });

  it("maps controls to kelvin, magnification and knob angles", () => {
    expect(getSv1Kelvin(0)).toBe(SV1_KELVIN.warm);
    expect(getSv1Kelvin(1)).toBe(SV1_KELVIN.cool);
    expect(getSv1Magnification(0)).toBe(1);
    expect(getSv1Magnification(1)).toBe(SV1_MAX_ZOOM);
    expect(getSv1Magnification(3)).toBe(SV1_MAX_ZOOM);
    expect(getKnobAngle(0, 0, 1)).toBe(-SV1_KNOB_SWEEP / 2);
    expect(getKnobAngle(0, -1, 1)).toBe(0);
    expect(getKnobAngle(1, -1, 1)).toBe(SV1_KNOB_SWEEP / 2);
  });
});
