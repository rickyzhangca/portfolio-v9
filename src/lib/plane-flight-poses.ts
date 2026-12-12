import { smoothstep } from "./plane-flight-math";

import type { LocalPlanePose } from "./plane-flight-types";

/**
 * Delay (ms) after click before mounting Moss World: lets the plane launch off
 * the desk and sweep up the right edge before the camera climbs away beneath it.
 */
export const PLANE_LAUNCH_HANDOFF_MS = 620;
/** Total takeoff spiral duration (ms) before dissolving into the rising clouds. */
export const PLANE_TAKEOFF_DURATION_MS = 1950;
/** Delay (ms) after Moss World Descent begins before the plane emerges from clouds. */
export const PLANE_LANDING_DELAY_MS = 1480;
/** Total descending approach + touchdown flare + side tip-over duration (ms). */
export const PLANE_LANDING_DURATION_MS = 1820;

/**
 * Resting roll angle (radians): a real Basic Dart cannot balance upright on
 * its razor-thin keel, so it naturally leans over onto its upper wing (+29°,
 * accounting for slight gravity paper sag), resting on nose + keel + upper
 * wingtip while the lower wing rises gently toward the viewer.
 */
export const REST_ROLL_RAD = 0.5;

export const REST_LOCAL_POSE: LocalPlanePose = {
  glide: 0,
  lift: 0,
  opacity: 1,
  pitch: 0,
  roll: REST_ROLL_RAD,
  shadowOpacity: 1,
};

/**
 * Stage-1 hover readiness (reached ~0.38s after pointer enter): self-rights
 * off its resting side, lifts off the desk, and pitches nose-up.
 */
export const HOVER_LOCAL_POSE: LocalPlanePose = {
  glide: 8,
  lift: 26,
  opacity: 1,
  pitch: 0.34,
  roll: -0.1,
  shadowOpacity: 0.84,
};

/** A small pullback from the pose at pointerdown, not from each eased frame. */
export const getPressedPlanePose = (pose: LocalPlanePose): LocalPlanePose => {
  const hover = smoothstep(0, HOVER_LOCAL_POSE.lift, pose.lift);
  const ground = 1 - hover;
  return {
    glide: pose.glide - 5,
    lift: Math.max(8, pose.lift - 6),
    opacity: pose.opacity,
    pitch: 0.12 * ground + (pose.pitch - 0.045) * hover,
    roll: -0.06 * ground + pose.roll * hover,
    shadowOpacity: 0.94 * ground + pose.shadowOpacity * hover,
  };
};

/**
 * Evaluates the two-stage hover thermal levitation pose after `hoverAgeSec`
 * seconds of sustained hover (mirrors Timecar's hover-charge build-up):
 *   - 0.00..0.38s: self-rights from side-lean rest, lifts cleanly off shadow.
 *   - 0.38..1.45s+: rises smoothly into mid-air (~72px) on an invisible
 *     thermal breeze with a gentle, buoyant breathing float until clicked.
 */
export const sampleHoverChargePose = (hoverAgeSec: number): LocalPlanePose => {
  const t = Math.max(0, hoverAgeSec);
  const wake = smoothstep(0, 0.38, t);
  const charge = smoothstep(0.28, 1.45, t);
  const breeze = smoothstep(0.35, 0.95, t);
  const bob = Math.sin(t * 2.2) * 3.2 * breeze;
  const pitchBreath = Math.sin(t * 1.7 + 0.6) * 0.035 * breeze;
  const rollBreath = Math.cos(t * 1.45) * 0.055 * breeze;

  return {
    glide: 8 * wake + 9 * charge + Math.cos(t * 1.6) * 1.6 * breeze,
    lift: 26 * wake + 46 * charge + bob,
    opacity: 1,
    pitch: 0.32 * wake + 0.11 * charge + pitchBreath,
    roll: REST_ROLL_RAD * (1 - wake) - 0.1 * wake - 0.04 * charge + rollBreath,
    shadowOpacity: 1 - 0.16 * wake - 0.24 * charge,
  };
};
