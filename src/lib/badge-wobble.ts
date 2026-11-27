/** Total duration of the post-flip Euler's disk landing wobble, in seconds. */
export const WOBBLE_DURATION_S = 0.85;

/** Initial rim tilt angle on impact, in radians (~10.9 deg). */
export const WOBBLE_INITIAL_TILT = 0.19;

/** Tilt below which the badge snaps cleanly flat to rest, in radians. */
export const WOBBLE_MIN_TILT = 0.0015;

/** Initial precession angular rate at impact, in rad/s. */
export const WOBBLE_OMEGA_START = 14;

/** Peak precession angular rate as the rim flattens, in rad/s. */
export const WOBBLE_OMEGA_END = 38;

/** Exponential tilt damping rate, in 1/s. */
const WOBBLE_DECAY_RATE = 3.4;

export interface BadgeWobbleSample {
  /** True while the rim tilt is still active above `WOBBLE_MIN_TILT`. */
  active: boolean;
  /** Extra center height above the desk so the lowest rim point rests on z = 0. */
  extraLift: number;
  /** Instantaneous precession angular rate d(phi)/dt, in rad/s. */
  omega: number;
  /** Precession azimuth in radians. */
  phi: number;
  /** Rim tilt angle from horizontal, in radians. */
  theta: number;
}

/**
 * Orthonormal 3x3 rotation matrix mapping badge-local vectors into world space,
 * stored by rows to match `rotX`, `rotY`, `rotZ` in `badge-shader.wgsl`.
 */
export interface BadgeRotationMatrix {
  rotX: readonly [number, number, number];
  rotY: readonly [number, number, number];
  rotZ: readonly [number, number, number];
}

export const REST_WOBBLE: BadgeWobbleSample = {
  active: false,
  extraLift: 0,
  omega: 0,
  phi: 0,
  theta: 0,
};

/**
 * Samples Euler's disk landing wobble at `ageSeconds` after impact.
 *
 * Tilt `theta(t)` decays smoothly from `WOBBLE_INITIAL_TILT` to 0 with damped
 * exponential decay and a finite-time roll-off, clamping cleanly to 0 once
 * below `WOBBLE_MIN_TILT`. Precession azimuth `phi(t)` accelerates from
 * `WOBBLE_OMEGA_START` toward `WOBBLE_OMEGA_END` as the rim flattens,
 * completing ~2.8 crisp rim-roll cycles before resting flat.
 */
export const sampleBadgeWobble = (
  ageSeconds: number,
  radius: number,
  phi0 = 0
): BadgeWobbleSample => {
  if (
    !Number.isFinite(ageSeconds) ||
    ageSeconds < 0 ||
    ageSeconds >= WOBBLE_DURATION_S
  ) {
    return REST_WOBBLE;
  }

  const u = ageSeconds / WOBBLE_DURATION_S;
  const theta =
    WOBBLE_INITIAL_TILT *
    Math.exp(-WOBBLE_DECAY_RATE * ageSeconds) *
    (1 - u ** 4);
  if (theta < WOBBLE_MIN_TILT) {
    return REST_WOBBLE;
  }

  const omegaDelta = WOBBLE_OMEGA_END - WOBBLE_OMEGA_START;
  const omega = WOBBLE_OMEGA_START + omegaDelta * u * u;
  // Exact integral of omega(t) = WOBBLE_OMEGA_START + omegaDelta * (t / T)^2.
  const phi =
    phi0 +
    WOBBLE_OMEGA_START * ageSeconds +
    (omegaDelta / 3) * ageSeconds * u * u;
  const extraLift = Math.max(0, radius) * Math.sin(theta);

  return {
    active: true,
    extraLift,
    omega,
    phi,
    theta,
  };
};

/**
 * Builds the 3x3 orthonormal rotation matrix `R = R_wobble(theta, phi) * R_y(flip)`.
 *
 * `R_wobble = R_z(phi) * R_x(theta) * R_z(-phi)` tilts the badge normal by
 * `theta` around the horizontal axis `(cos(phi), sin(phi), 0)` without introducing
 * any in-plane Z spin, keeping the portrait upright while the rim rolls. Applying
 * the wobble in world space after `R_y(flip)` also keeps the orientation seamless
 * when the card swaps faces and resets `flip` from 180 deg back to 0 deg.
 */
export const buildBadgeRotation = (
  flipAngleRad: number,
  theta = 0,
  phi = 0
): BadgeRotationMatrix => {
  const cFlip = Math.cos(flipAngleRad);
  const sFlip = Math.sin(flipAngleRad);
  if (theta === 0) {
    return {
      rotX: [cFlip, 0, sFlip],
      rotY: [0, 1, 0],
      rotZ: [sFlip === 0 ? 0 : -sFlip, 0, cFlip],
    };
  }

  const cTheta = Math.cos(theta);
  const sTheta = Math.sin(theta);
  const oneMinusC = 1 - cTheta;
  const cPhi = Math.cos(phi);
  const sPhi = Math.sin(phi);

  const w00 = 1 - oneMinusC * sPhi * sPhi;
  const w01 = oneMinusC * sPhi * cPhi;
  const w02 = sTheta * sPhi;

  const w10 = w01;
  const w11 = 1 - oneMinusC * cPhi * cPhi;
  const w12 = -sTheta * cPhi;

  const w20 = -sTheta * sPhi;
  const w21 = sTheta * cPhi;
  const w22 = cTheta;

  return {
    rotX: [w00 * cFlip - w02 * sFlip, w01, w00 * sFlip + w02 * cFlip],
    rotY: [w10 * cFlip - w12 * sFlip, w11, w10 * sFlip + w12 * cFlip],
    rotZ: [w20 * cFlip - w22 * sFlip, w21, w20 * sFlip + w22 * cFlip],
  };
};
