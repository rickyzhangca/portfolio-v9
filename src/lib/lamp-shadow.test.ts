import { describe, expect, it } from "vitest";
import {
  contactBoxShadow,
  type Linear2D,
  lampBoxShadow,
  lampShadowFilter,
  lampShadowOpacity,
  lampShadowRgb,
  projectLampShadow,
} from "./lamp-shadow";

const IDENTITY: Linear2D = { a: 1, b: 0, c: 0, d: 1 };
const LAMP_HEIGHT = 240;
const LAMP_FILTER =
  /^drop-shadow\([\d.]+px [\d.]+px [\d.]+px rgb\([\d ]+ \/ [\d.]+\)\)$/u;
const LAMP_BOX = /^4\.0px -3\.0px 12\.0px rgb\(/u;
const CONTACT_BOX = /^0 0 [\d.]+px rgb\([\d ]+ \/ [\d.]+\)$/u;

describe("projectLampShadow", () => {
  it("throws the shadow away from the lamp", () => {
    const shadow = projectLampShadow({
      center: { x: 300, y: 200 },
      lamp: { x: 100, y: 100 },
      lampHeight: LAMP_HEIGHT,
      lift: 12,
      linear: IDENTITY,
    });

    expect(shadow?.x).toBeGreaterThan(0);
    expect(shadow?.y).toBeGreaterThan(0);
    // Along the lamp-to-caster direction (2:1).
    expect((shadow?.x ?? 0) / (shadow?.y ?? 1)).toBeCloseTo(2);
  });

  it("caps the shadow length at 1.6x the caster height", () => {
    const shadow = projectLampShadow({
      center: { x: 5000, y: 0 },
      lamp: { x: 0, y: 0 },
      lampHeight: LAMP_HEIGHT,
      lift: 10,
      linear: IDENTITY,
    });

    expect(shadow?.x).toBeCloseTo(16);
    expect(shadow?.y).toBeCloseTo(0);
  });

  it("casts straight down with no offset under the lamp", () => {
    const shadow = projectLampShadow({
      center: { x: 50, y: 50 },
      lamp: { x: 50, y: 50 },
      lampHeight: LAMP_HEIGHT,
      lift: 12,
      linear: IDENTITY,
    });

    expect(shadow?.x).toBe(0);
    expect(shadow?.y).toBe(0);
    expect(shadow?.opacity).toBeCloseTo(0.24);
  });

  it("converts the offset into a rotated, scaled caster's own space", () => {
    // Rotated 90deg clockwise and scaled 2x: local +y points to screen -x.
    const rotated: Linear2D = { a: 0, b: 2, c: -2, d: 0 };
    const input = {
      center: { x: 400, y: 100 },
      lamp: { x: 100, y: 100 },
      lampHeight: LAMP_HEIGHT,
      lift: 12,
    };
    const flat = projectLampShadow({ ...input, linear: IDENTITY });
    const shadow = projectLampShadow({ ...input, linear: rotated });

    // A screen offset to the right is local -y, at half the length.
    expect(shadow?.x).toBeCloseTo(0);
    expect(shadow?.y).toBeCloseTo(-(flat?.x ?? 0) / 2);
    expect(shadow?.blur).toBeCloseTo((flat?.blur ?? 0) / 2);
  });

  it("loosens the contact shadow as the caster lifts off its rest", () => {
    const at = (lift: number) =>
      projectLampShadow({
        center: { x: 300, y: 200 },
        lamp: { x: 100, y: 100 },
        lampHeight: LAMP_HEIGHT,
        lift,
        linear: IDENTITY,
        rest: 12,
      })?.contact;
    const resting = at(12);
    const lifted = at(40);

    expect(resting?.opacity).toBeGreaterThan(lifted?.opacity ?? 1);
    expect(resting?.blur).toBeLessThan(lifted?.blur ?? 0);
  });

  it("keeps the contact shadow out of the per-frame filter", () => {
    const shadow = projectLampShadow({
      center: { x: 300, y: 200 },
      lamp: { x: 100, y: 100 },
      lampHeight: LAMP_HEIGHT,
      lift: 12,
      linear: IDENTITY,
    });
    expect(shadow ? lampShadowFilter(shadow) : "").toMatch(LAMP_FILTER);
    expect(shadow ? contactBoxShadow(shadow) : "").toMatch(CONTACT_BOX);
  });

  it("doubles the blur for the same shadow as a box-shadow", () => {
    const shadow = {
      blur: 6,
      contact: { blur: 3, opacity: 0.2 },
      opacity: 0.2,
      x: 4,
      y: -3,
    };
    expect(lampBoxShadow(shadow)).toMatch(LAMP_BOX);
    expect(lampShadowFilter({ ...shadow, blur: 12 })).toBe(
      `drop-shadow(${lampBoxShadow(shadow)})`
    );
  });

  it("skips casters collapsed to nothing", () => {
    expect(
      projectLampShadow({
        center: { x: 0, y: 0 },
        lamp: { x: 10, y: 10 },
        lampHeight: LAMP_HEIGHT,
        lift: 12,
        linear: { a: 0, b: 0, c: 0, d: 0 },
      })
    ).toBeNull();
  });

  it("stretches shadow reach, softens blur, and darkens shadow color in Nocturne mode", () => {
    const lampShadow = projectLampShadow({
      center: { x: 5000, y: 0 },
      lamp: { x: 0, y: 0 },
      lampHeight: 72,
      lift: 10,
      linear: IDENTITY,
      nocturne: 0,
    });
    const nocturneShadow = projectLampShadow({
      center: { x: 5000, y: 0 },
      lamp: { x: 0, y: 0 },
      lampHeight: 72,
      lift: 10,
      linear: IDENTITY,
      nocturne: 1,
    });

    expect(lampShadow?.x).toBeCloseTo(16);
    expect(nocturneShadow?.x).toBeCloseTo(38);
    expect(nocturneShadow?.blur).toBeGreaterThan(lampShadow?.blur ?? 0);
    expect(nocturneShadow?.opacity).toBeGreaterThan(lampShadow?.opacity ?? 0);
    expect(nocturneShadow ? lampShadowFilter(nocturneShadow) : "").toContain(
      "rgb(2 4 8 /"
    );
  });

  it("exposes shared shadow color and depth helpers and preserves Nocturne shadow strength across the desk at 64px elevation", () => {
    expect(lampShadowRgb(0)).toBe("rgb(28 36 59)");
    expect(lampShadowRgb(1)).toBe("rgb(2 4 8)");
    expect(lampShadowOpacity(0.2, 0)).toBeCloseTo(0.232, 4);
    expect(lampShadowOpacity(0.4, 1)).toBeCloseTo(0.62, 4);
    expect(lampShadowOpacity(0.9, 1)).toBeCloseTo(0.92, 4);

    // At 64px Nocturne grazing elevation, a caster 1000px from the horizon
    // still casts a deep nocturnal shadow matching DeskShadowPlane.
    const acrossDesk = projectLampShadow({
      center: { x: 1000, y: 0 },
      lamp: { x: 0, y: 0 },
      lampHeight: 64,
      lift: 12,
      linear: IDENTITY,
      nocturne: 1,
    });
    expect(acrossDesk?.x).toBeCloseTo(12 * 3.8);
    expect(acrossDesk?.opacity).toBeGreaterThan(0.35);
  });
});
