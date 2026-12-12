/**
 * Pure 3D aerodynamic spline trajectories for the paper airplane's cinematic
 * takeoff spiral (matching the full-viewport climbing loop into Moss World)
 * and descending final-approach landing back onto the desk.
 */
export { sampleLandingFlight } from "./plane-flight-landing";
export {
  buildPlaneMatrix,
  stepLocalPlanePose,
} from "./plane-flight-pose-step";
export {
  getPressedPlanePose,
  HOVER_LOCAL_POSE,
  PLANE_LANDING_DELAY_MS,
  PLANE_LANDING_DURATION_MS,
  PLANE_LAUNCH_HANDOFF_MS,
  PLANE_TAKEOFF_DURATION_MS,
  REST_LOCAL_POSE,
  REST_ROLL_RAD,
  sampleHoverChargePose,
} from "./plane-flight-poses";
export { sampleTakeoffFlight } from "./plane-flight-takeoff";
export type {
  FlightFramePose,
  LocalPlanePose,
  Mat3,
  ScreenPoint,
  ViewportSize,
} from "./plane-flight-types";
