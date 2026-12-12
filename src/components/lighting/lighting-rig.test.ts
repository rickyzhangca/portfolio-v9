import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAMP_CONFIG,
  getNocturneHorizonAnchor,
  NOCTURNE_STRIP_HALF_LENGTH_SCALE,
} from "@/lib/lamp-config";
import type { Linear2D } from "@/lib/lamp-shadow";
import {
  computeScreenStudioRig,
  packStudioRig,
  projectStudioRigToLocal,
  STUDIO_RIG_FLOATS,
  STUDIO_SOFTBOX_DIR,
} from "./lighting-rig";

const IDENTITY: Linear2D = { a: 1, b: 0, c: 0, d: 1 };

describe("StudioRig screen computation & local affine projection", () => {
  it("constructs a stationary linear horizon strip spanning 0.48 * max(vw, vh) on each side of the anchor", () => {
    const vw = 1440;
    const vh = 900;
    const rig = computeScreenStudioRig({
      config: DEFAULT_LAMP_CONFIG,
      lamp: { x: 420, y: 260 },
      nocturne: 1,
      viewportHeight: vh,
      viewportWidth: vw,
    });
    const anchor = getNocturneHorizonAnchor(
      DEFAULT_LAMP_CONFIG.nocturneAngleDeg,
      vw,
      vh
    );
    const angleRad = (DEFAULT_LAMP_CONFIG.nocturneAngleDeg * Math.PI) / 180;
    const halfLen = Math.max(vw, vh) * NOCTURNE_STRIP_HALF_LENGTH_SCALE;
    const tx = -Math.sin(angleRad);
    const ty = Math.cos(angleRad);

    expect(rig.nocturne).toBe(1);
    expect(rig.nocturneGlow).toBe(DEFAULT_LAMP_CONFIG.nocturneGlow);
    expect(rig.lamp).toEqual({
      x: 420,
      y: 260,
      z: DEFAULT_LAMP_CONFIG.heightPx,
    });
    expect(rig.horizon.z).toBe(66);
    expect(rig.horizon.cx).toBeCloseTo(anchor.x, 5);
    expect(rig.horizon.cy).toBeCloseTo(anchor.y, 5);
    expect(rig.horizon.ax).toBeCloseTo(anchor.x - tx * halfLen, 5);
    expect(rig.horizon.ay).toBeCloseTo(anchor.y - ty * halfLen, 5);
    expect(rig.horizon.bx).toBeCloseTo(anchor.x + tx * halfLen, 5);
    expect(rig.horizon.by).toBeCloseTo(anchor.y + ty * halfLen, 5);
    // Strip tangent is perpendicular to radial vector from viewport center to anchor.
    const radialX = rig.horizon.cx - vw * 0.5;
    const radialY = rig.horizon.cy - vh * 0.5;
    const stripDx = rig.horizon.bx - rig.horizon.ax;
    const stripDy = rig.horizon.by - rig.horizon.ay;
    expect(radialX * stripDx + radialY * stripDy).toBeCloseTo(0, 4);
    // Softbox direction is normalized upper-left overhead.
    expect(
      Math.hypot(rig.softboxDir.x, rig.softboxDir.y, rig.softboxDir.z)
    ).toBeCloseTo(1, 6);
    expect(rig.softboxDir.x).toBeLessThan(0);
    expect(rig.softboxDir.y).toBeLessThan(0);
    expect(rig.softboxDir.z).toBeGreaterThan(0.7);
  });

  it("projects horizon endpoints, handheld lamp, and 3D softbox direction through rotation and scale", () => {
    const rig = computeScreenStudioRig({
      config: DEFAULT_LAMP_CONFIG,
      lamp: { x: 500, y: 200 },
      nocturne: 0.65,
      viewportHeight: 900,
      viewportWidth: 1440,
    });

    // Identity at rect center (300, 200), local size 200x100 -> local center (100, 50).
    const flat = projectStudioRigToLocal({
      height: 100,
      linear: IDENTITY,
      rectCenterX: 300,
      rectCenterY: 200,
      rig,
      width: 200,
    });
    expect(flat.pointLamp).toEqual({ x: 300, y: 50, z: 240 });
    expect(flat.softboxDir.x).toBeCloseTo(STUDIO_SOFTBOX_DIR.x, 6);
    expect(flat.softboxDir.y).toBeCloseTo(STUDIO_SOFTBOX_DIR.y, 6);
    expect(flat.softboxDir.z).toBeCloseTo(STUDIO_SOFTBOX_DIR.z, 6);
    expect(flat.scale).toBeCloseTo(1, 6);

    // Rotated 90deg clockwise and scaled 2x:
    // screen +x -> local -y / 2, screen +y -> local +x / 2, z -> z / 2.
    const rotatedScaled: Linear2D = { a: 0, b: 2, c: -2, d: 0 };
    const local = projectStudioRigToLocal({
      height: 100,
      linear: rotatedScaled,
      rectCenterX: 300,
      rectCenterY: 200,
      rig,
      width: 200,
    });
    expect(local.scale).toBeCloseTo(2, 6);
    expect(local.pointLamp.x).toBeCloseTo(100, 4);
    expect(local.pointLamp.y).toBeCloseTo(50 - 200 / 2, 4);
    expect(local.pointLamp.z).toBeCloseTo(120, 4);
    expect(local.stripA.z).toBeCloseTo(66 / 2, 4);
    expect(local.stripB.z).toBeCloseTo(66 / 2, 4);
    expect(
      Math.hypot(local.softboxDir.x, local.softboxDir.y, local.softboxDir.z)
    ).toBeCloseTo(1, 6);
    // screen (-0.34, -0.42, 0.84) under 90deg CW -> local (-0.42, +0.34, +0.84).
    expect(local.softboxDir.x).toBeCloseTo(STUDIO_SOFTBOX_DIR.y, 6);
    expect(local.softboxDir.y).toBeCloseTo(-STUDIO_SOFTBOX_DIR.x, 6);
    expect(local.softboxDir.z).toBeCloseTo(STUDIO_SOFTBOX_DIR.z, 6);
  });

  it("packs LocalStudioRig into 16 floats (4 x vec4f) at any offset with exact WGSL layout", () => {
    const rig = projectStudioRigToLocal({
      height: 120,
      linear: IDENTITY,
      rectCenterX: 400,
      rectCenterY: 300,
      rig: computeScreenStudioRig({
        config: { ...DEFAULT_LAMP_CONFIG, nocturneKelvin: 3000 },
        lamp: { x: 400, y: 300 },
        nocturne: 0.75,
        renderPass: 1,
        viewportHeight: 900,
        viewportWidth: 1440,
      }),
      width: 240,
    });

    const out = new Float32Array(4 + STUDIO_RIG_FLOATS);
    packStudioRig(rig, out, 4);

    expect(STUDIO_RIG_FLOATS).toBe(16);
    expect(out[4]).toBeCloseTo(rig.stripA.x, 3);
    expect(out[5]).toBeCloseTo(rig.stripA.y, 3);
    expect(out[6]).toBeCloseTo(rig.stripA.z, 3);
    expect(out[7]).toBeCloseTo(0.75, 5);
    expect(out[8]).toBeCloseTo(rig.stripB.x, 3);
    expect(out[9]).toBeCloseTo(rig.stripB.y, 3);
    expect(out[10]).toBeCloseTo(rig.stripB.z, 3);
    expect(out[11]).toBeCloseTo(rig.glow, 5);
    expect(out[12]).toBeCloseTo(rig.softboxDir.x, 5);
    expect(out[13]).toBeCloseTo(rig.softboxDir.y, 5);
    expect(out[14]).toBeCloseTo(rig.softboxDir.z, 5);
    expect(out[15]).toBeCloseTo(rig.scale, 5);
    // A 3000K strip is warmer than its designed 6500K: more red than blue.
    expect(out[16]).toBeGreaterThan(out[18] ?? 1);
    expect(out[16]).toBeCloseTo(rig.stripTint.x, 5);
    expect(out[17]).toBeCloseTo(rig.stripTint.y, 5);
    expect(out[18]).toBeCloseTo(rig.stripTint.z, 5);
    expect(out[19]).toBe(1);
  });

  it("leaves the strip untinted at its designed colour temperature", () => {
    const rig = computeScreenStudioRig({
      config: DEFAULT_LAMP_CONFIG,
      lamp: { x: 0, y: 0 },
      nocturne: 1,
      viewportHeight: 900,
      viewportWidth: 1440,
    });
    expect(rig.stripTint).toEqual({ x: 1, y: 1, z: 1 });
    expect(rig.renderPass).toBe(0);
  });
});
