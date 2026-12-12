import {
  angleDelta,
  clamp,
  evalCatmullRom,
  REST_YAW_RAD,
  smoothstep,
} from "./plane-flight-math";
import type { Waypoint3D } from "./plane-flight-math";
import {
  HOVER_LOCAL_POSE,
  PLANE_TAKEOFF_DURATION_MS,
} from "./plane-flight-poses";
import type {
  FlightFramePose,
  LocalPlanePose,
  ScreenPoint,
  ViewportSize,
} from "./plane-flight-types";

/**
 * Evaluates the sweeping counter-clockwise climbing takeoff loop across the
 * full viewport: launches right/up-right off the desk, arcs up the right edge,
 * sweeps across the top and down the left edge while climbing toward the
 * camera, and dissolves smoothly into the rising clouds.
 */
export const sampleTakeoffFlight = (
  elapsedMs: number,
  start: ScreenPoint,
  viewport: ViewportSize,
  initialPose: LocalPlanePose = HOVER_LOCAL_POSE,
  scale = 1
): FlightFramePose => {
  const rawT = clamp(elapsedMs / PLANE_TAKEOFF_DURATION_MS, 0, 1);
  // Brisk aerodynamic throw: snappy immediate launch that glides steadily
  // through the entire grand counter-clockwise spiral without stalling.
  const u = clamp(
    rawT + 0.14 * Math.sin(rawT * Math.PI) * (1 - rawT * 0.5),
    0,
    1
  );

  const vw = Math.max(viewport.width, 320);
  const vh = Math.max(viewport.height, 320);
  const dirX = Math.cos(REST_YAW_RAD);
  const dirY = Math.sin(REST_YAW_RAD);

  // Convert desired projected screen coordinates `(sx, sy)` at altitude `z`
  // into 3D world `(x, y)` so perspective magnification never pushes the high-
  // altitude arc outside the viewport bounds!
  const PERSPECTIVE = 1000;
  const fromScreen = (sx: number, sy: number, z: number): Waypoint3D => {
    const invMag = Math.max(PERSPECTIVE - z, 120) / PERSPECTIVE;
    return {
      x: vw * 0.5 + (sx - vw * 0.5) * invMag,
      y: vh * 0.5 + (sy - vh * 0.5) * invMag,
      z,
    };
  };

  // Waypoints trace the sweeping counter-clockwise climbing loop cleanly
  // inside the viewport while approaching the lens (z: 24 -> 430px, ~1.75x).
  const leadDist = Math.min(vw * 0.2, 230);
  const startGlide = initialPose.glide * scale;
  const startLift = Math.max(0, initialPose.lift * scale);
  const waypoints: Waypoint3D[] = [
    {
      x: start.x + startGlide * dirX,
      y: start.y + startGlide * dirY,
      z: startLift,
    },
    fromScreen(
      Math.min(vw * 0.82, start.x + leadDist * dirX),
      Math.max(vh * 0.56, start.y + leadDist * dirY),
      88
    ),
    fromScreen(vw * 0.86, vh * 0.34, 165),
    fromScreen(vw * 0.62, vh * 0.14, 245),
    fromScreen(vw * 0.2, vh * 0.22, 320),
    fromScreen(vw * 0.18, vh * 0.64, 380),
    fromScreen(vw * 0.42, vh * 0.84, 430),
  ];

  const { acc, pos, vel } = evalCatmullRom(waypoints, u);
  const speed2D = Math.hypot(vel.x, vel.y);
  const pathYaw = speed2D > 1e-3 ? Math.atan2(vel.y, vel.x) : REST_YAW_RAD;
  // Blend seamlessly from exact resting heading over the first 10% of flight.
  const yawBlend = smoothstep(0, 0.1, rawT);
  const yaw = REST_YAW_RAD + angleDelta(REST_YAW_RAD, pathYaw) * yawBlend;

  // Nose-up pitch tracks vertical climb angle smoothly from initial hover pitch.
  const climbPitch = clamp(
    Math.atan2(vel.z, Math.max(speed2D * 0.72, 120)),
    -0.25,
    0.48
  );
  const pitch =
    initialPose.pitch * (1 - smoothstep(0, 0.14, rawT)) +
    climbPitch * smoothstep(0, 0.14, rawT);

  // Aerodynamic banking proportional to signed 2D path curvature: leans inward
  // into the sweeping counter-clockwise left turn!
  const signedCurvature =
    speed2D > 10 ? (vel.x * acc.y - vel.y * acc.x) / speed2D ** 3 : 0;
  const targetRoll = clamp(signedCurvature * 460, -0.82, 0.82);
  const rollBlend = smoothstep(0, 0.18, rawT);
  const roll = initialPose.roll * (1 - rollBlend) + targetRoll * rollBlend;

  // Shadow stays visible during the initial low-altitude launch over the desk,
  // then dissolves cleanly as the plane climbs high and Moss World takes over.
  const shadowOpacity =
    initialPose.shadowOpacity * (1 - smoothstep(0.14, 0.42, rawT));

  // Plane glides close past the camera and softly dissolves into rising clouds.
  const opacity = 1 - smoothstep(0.76, 0.98, rawT);

  return {
    opacity,
    pitch,
    roll,
    shadowOpacity,
    x: pos.x,
    y: pos.y,
    yaw,
    z: pos.z,
  };
};
