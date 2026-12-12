import { POSE_EPSILON } from "./plane-flight-math";
import type { LocalPlanePose, Mat3 } from "./plane-flight-types";

/**
 * Exponentially eases `current` toward `target`, snapping to exact `target`
 * once within `POSE_EPSILON` so the WebGPU lamp loop sleeps cleanly at rest.
 */
export const stepLocalPlanePose = (
  current: LocalPlanePose,
  target: LocalPlanePose,
  elapsedSec: number,
  rate = 15
): LocalPlanePose => {
  const alpha = 1 - Math.exp(-rate * Math.max(0, elapsedSec));
  const ease = (a: number, b: number) =>
    Math.abs(b - a) < POSE_EPSILON ? b : a + (b - a) * alpha;
  return {
    glide: ease(current.glide, target.glide),
    lift: ease(current.lift, target.lift),
    opacity: ease(current.opacity, target.opacity),
    pitch: ease(current.pitch, target.pitch),
    roll: ease(current.roll, target.roll),
    shadowOpacity: ease(current.shadowOpacity, target.shadowOpacity),
  };
};

/**
 * Orthonormal 3x3 local-to-world rotation matrix (row-major):
 * `R = Rz(yaw) * Ry(-pitch) * Rx(roll)`.
 *   - Positive `pitch` lifts the `+x` nose toward `+z` (toward the camera).
 *   - Positive `roll` banks the `+y` right wing toward `+z` (counter-clockwise).
 *   - Positive `yaw` rotates `+x` toward `+y` (clockwise on screen).
 */
export const buildPlaneMatrix = (
  yaw: number,
  pitch: number,
  roll: number
): Mat3 => {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  // Ry(-p) * Rx(r):
  const m00 = cp;
  const m01 = -sp * sr;
  const m02 = -sp * cr;
  const m10 = 0;
  const m11 = cr;
  const m12 = -sr;
  const m20 = sp;
  const m21 = cp * sr;
  const m22 = cp * cr;

  // Rz(yaw) * M:
  return [
    cy * m00 - sy * m10,
    cy * m01 - sy * m11,
    cy * m02 - sy * m12,
    sy * m00 + cy * m10,
    sy * m01 + cy * m11,
    sy * m02 + cy * m12,
    m20,
    m21,
    m22,
  ];
};
