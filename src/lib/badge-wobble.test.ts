import { describe, expect, it } from "vitest";
import {
  type BadgeRotationMatrix,
  buildBadgeRotation,
  REST_WOBBLE,
  sampleBadgeWobble,
  WOBBLE_DURATION_S,
  WOBBLE_INITIAL_TILT,
  WOBBLE_MIN_TILT,
  WOBBLE_OMEGA_END,
  WOBBLE_OMEGA_START,
} from "./badge-wobble";

const rowsOf = (m: BadgeRotationMatrix) => [m.rotX, m.rotY, m.rotZ] as const;

const mulVec = (
  m: BadgeRotationMatrix,
  v: readonly [number, number, number]
): [number, number, number] => [
  m.rotX[0] * v[0] + m.rotX[1] * v[1] + m.rotX[2] * v[2],
  m.rotY[0] * v[0] + m.rotY[1] * v[1] + m.rotY[2] * v[2],
  m.rotZ[0] * v[0] + m.rotZ[1] * v[1] + m.rotZ[2] * v[2],
];

const determinant = (m: BadgeRotationMatrix) => {
  const [a, b, c] = rowsOf(m);
  return (
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0])
  );
};

const expectOrthonormal = (m: BadgeRotationMatrix) => {
  const rows = rowsOf(m);
  // Check R^T * R = I.
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      const dot =
        rows[0][i] * rows[0][j] +
        rows[1][i] * rows[1][j] +
        rows[2][i] * rows[2][j];
      expect(dot).toBeCloseTo(i === j ? 1 : 0, 10);
    }
  }
  expect(determinant(m)).toBeCloseTo(1, 10);
};

describe("sampleBadgeWobble", () => {
  it("decays tilt smoothly from initial impact and clamps cleanly to rest", () => {
    const radius = 50;
    const start = sampleBadgeWobble(0, radius, 0.5);
    expect(start.active).toBe(true);
    expect(start.theta).toBeCloseTo(WOBBLE_INITIAL_TILT, 8);
    expect(start.extraLift).toBeCloseTo(
      radius * Math.sin(WOBBLE_INITIAL_TILT),
      8
    );

    let prevTheta = start.theta;
    for (const t of [0.1, 0.25, 0.45, 0.65, 0.78]) {
      const sample = sampleBadgeWobble(t, radius, 0.5);
      expect(sample.active).toBe(true);
      expect(sample.theta).toBeGreaterThanOrEqual(WOBBLE_MIN_TILT);
      expect(sample.theta).toBeLessThan(prevTheta);
      expect(sample.extraLift).toBeCloseTo(radius * Math.sin(sample.theta), 8);
      prevTheta = sample.theta;
    }

    expect(sampleBadgeWobble(WOBBLE_DURATION_S, radius, 0.5)).toEqual(
      REST_WOBBLE
    );
    expect(sampleBadgeWobble(WOBBLE_DURATION_S + 0.5, radius, 0.5)).toEqual(
      REST_WOBBLE
    );
    expect(sampleBadgeWobble(-0.1, radius, 0.5)).toEqual(REST_WOBBLE);
    expect(sampleBadgeWobble(Number.NaN, radius, 0.5)).toEqual(REST_WOBBLE);
  });

  it("accelerates precession rate as the rim flattens and completes ~2.5-3 cycles", () => {
    const phi0 = 0.7;
    const t0 = sampleBadgeWobble(0, 50, phi0);
    const tMid = sampleBadgeWobble(0.4, 50, phi0);
    const tLate = sampleBadgeWobble(0.75, 50, phi0);
    const tNearEnd = sampleBadgeWobble(0.82, 50, phi0);

    expect(t0.omega).toBeCloseTo(WOBBLE_OMEGA_START, 6);
    expect(tMid.omega).toBeGreaterThan(t0.omega);
    expect(tLate.omega).toBeGreaterThan(tMid.omega);
    expect(tNearEnd.omega).toBeGreaterThan(tLate.omega);
    expect(tNearEnd.omega).toBeLessThanOrEqual(WOBBLE_OMEGA_END);

    // Finite-difference derivative of phi(t) matches instantaneous omega(t).
    const dt = 1e-4;
    const before = sampleBadgeWobble(0.5 - dt, 50, phi0);
    const after = sampleBadgeWobble(0.5 + dt, 50, phi0);
    const mid = sampleBadgeWobble(0.5, 50, phi0);
    expect((after.phi - before.phi) / (2 * dt)).toBeCloseTo(mid.omega, 4);

    // Completes between 2.5 and 3.1 rim-roll cycles before resting flat.
    const cycles = (tNearEnd.phi - phi0) / (Math.PI * 2);
    expect(cycles).toBeGreaterThanOrEqual(2.5);
    expect(cycles).toBeLessThanOrEqual(3.1);
  });
});

describe("buildBadgeRotation", () => {
  it("is orthonormal with determinant +1 across arbitrary flip and wobble angles", () => {
    const cases: [number, number, number][] = [
      [0, 0, 0],
      [Math.PI / 3, 0, 1.2],
      [0, 0.19, 0],
      [0, 0.19, 2.3],
      [Math.PI, 0.15, 4.1],
      [1.1, 0.12, 5.4],
    ];
    for (const [flip, theta, phi] of cases) {
      expectOrthonormal(buildBadgeRotation(flip, theta, phi));
    }
  });

  it("matches CSS rotateY exactly and has zero in-plane spin when theta = 0", () => {
    const identity = buildBadgeRotation(0, 0, 2.7);
    expect(identity.rotX).toEqual([1, 0, 0]);
    expect(identity.rotY).toEqual([0, 1, 0]);
    expect(identity.rotZ).toEqual([0, 0, 1]);

    const angle = 0.85;
    const rot = buildBadgeRotation(angle, 0, 4.2);
    const p: [number, number, number] = [3, -5, 7];
    const [wx, wy, wz] = mulVec(rot, p);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    expect(wx).toBeCloseTo(p[0] * c + p[2] * s, 10);
    expect(wy).toBeCloseTo(p[1], 10);
    expect(wz).toBeCloseTo(-p[0] * s + p[2] * c, 10);
  });

  it("tilts the normal by theta without spinning the badge in-plane and keeps rim above desk", () => {
    const theta = 0.19;
    const phi = 1.1;
    const radius = 50;
    const rot = buildBadgeRotation(0, theta, phi);

    // Normal tilts away from +z by exactly theta.
    const normal = mulVec(rot, [0, 0, 1]);
    expect(normal[2]).toBeCloseTo(Math.cos(theta), 10);
    expect(Math.hypot(normal[0], normal[1])).toBeCloseTo(Math.sin(theta), 10);

    // The tilt axis (cos(phi), sin(phi), 0) stays fixed (pure tilt, no Z spin).
    const axis: [number, number, number] = [Math.cos(phi), Math.sin(phi), 0];
    const mappedAxis = mulVec(rot, axis);
    expect(mappedAxis[0]).toBeCloseTo(axis[0], 10);
    expect(mappedAxis[1]).toBeCloseTo(axis[1], 10);
    expect(mappedAxis[2]).toBeCloseTo(0, 10);

    // Lowest rim point is exactly -radius * sin(theta), cancelled by extraLift.
    const sample = sampleBadgeWobble(0, radius, phi);
    let minZ = Number.POSITIVE_INFINITY;
    for (let step = 0; step < 360; step += 1) {
      const a = (step * Math.PI) / 180;
      const [, , z] = mulVec(rot, [
        radius * Math.cos(a),
        radius * Math.sin(a),
        0,
      ]);
      if (z < minZ) {
        minZ = z;
      }
    }
    expect(minZ + sample.extraLift).toBeCloseTo(0, 4);
  });

  it("stays seamless across the 180 deg to 0 deg face swap while wobbling", () => {
    const theta = 0.14;
    const phi = 2.4;
    const atZero = buildBadgeRotation(0, theta, phi);
    const atPi = buildBadgeRotation(Math.PI, theta, phi);

    // Visible face normal: front (+z) at 0 deg matches back (-z) at 180 deg.
    const nZero = mulVec(atZero, [0, 0, 1]);
    const nPi = mulVec(atPi, [0, 0, -1]);
    expect(nPi[0]).toBeCloseTo(nZero[0], 10);
    expect(nPi[1]).toBeCloseTo(nZero[1], 10);
    expect(nPi[2]).toBeCloseTo(nZero[2], 10);
  });

  it("returns exact identity when sampled at or after WOBBLE_DURATION_S", () => {
    const settled = sampleBadgeWobble(WOBBLE_DURATION_S, 50, 1.8);
    const rot = buildBadgeRotation(0, settled.theta, settled.phi);
    expect(rot.rotX).toEqual([1, 0, 0]);
    expect(rot.rotY).toEqual([0, 1, 0]);
    expect(rot.rotZ).toEqual([0, 0, 1]);
  });
});
