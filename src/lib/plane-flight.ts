/**
 * Pure 3D aerodynamic spline trajectories for the paper airplane's cinematic
 * takeoff spiral (matching the full-viewport climbing loop into Moss World)
 * and descending final-approach landing back onto the desk.
 */

import { PLANE_REST_ROTATE_DEG } from "./origami-plane";

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface ViewportSize {
  readonly height: number;
  readonly width: number;
}

/** Full 3D pose in viewport screen space (origin top-left, +z toward camera). */
export interface FlightFramePose {
  /** Body opacity (0..1); fades softly into/out of cloud mist. */
  readonly opacity: number;
  /** Nose-up pitch in radians around local Y. */
  readonly pitch: number;
  /** Aerodynamic bank in radians around local X (positive banks right wing down). */
  readonly roll: number;
  /** Desk shadow opacity multiplier (0..1) while near the desk. */
  readonly shadowOpacity: number;
  /** Screen X (CSS px) of the plane's center. */
  readonly x: number;
  /** Screen Y (CSS px) of the plane's center. */
  readonly y: number;
  /** Heading angle in radians in screen XY (0 = +x right, negative = up-right). */
  readonly yaw: number;
  /** Altitude above the z = 0 desk in CSS px (+z approaches the camera). */
  readonly z: number;
}

/** Resting / hover / press pose in the plane's own local card frame. */
export interface LocalPlanePose {
  readonly glide: number;
  readonly lift: number;
  readonly opacity: number;
  readonly pitch: number;
  readonly roll: number;
  readonly shadowOpacity: number;
}

export type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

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

const DEG = Math.PI / 180;
const REST_YAW_RAD = PLANE_REST_ROTATE_DEG * DEG;
const POSE_EPSILON = 1e-4;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

interface Waypoint3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Evaluates a uniform Catmull-Rom 3D spline + 1st & 2nd derivatives at `u ∈ [0, 1]`. */
const evalCatmullRom = (
  points: readonly Waypoint3D[],
  u: number
): { acc: Waypoint3D; pos: Waypoint3D; vel: Waypoint3D } => {
  const n = points.length - 1;
  const scaled = clamp(u, 0, 1) * n;
  const seg = Math.min(n - 1, Math.floor(scaled));
  const t = scaled - seg;
  const t2 = t * t;
  const t3 = t2 * t;

  const p0 = points[Math.max(0, seg - 1)];
  const p1 = points[seg];
  const p2 = points[Math.min(n, seg + 1)];
  const p3 = points[Math.min(n, seg + 2)];

  const evalAxis = (a: number, b: number, c: number, d: number) => {
    const pos =
      0.5 *
      (2 * b +
        (-a + c) * t +
        (2 * a - 5 * b + 4 * c - d) * t2 +
        (-a + 3 * b - 3 * c + d) * t3);
    const vel =
      0.5 *
      (-a +
        c +
        2 * (2 * a - 5 * b + 4 * c - d) * t +
        3 * (-a + 3 * b - 3 * c + d) * t2) *
      n;
    const acc =
      0.5 *
      (2 * (2 * a - 5 * b + 4 * c - d) + 6 * (-a + 3 * b - 3 * c + d) * t) *
      n *
      n;
    return { acc, pos, vel };
  };

  const rx = evalAxis(p0.x, p1.x, p2.x, p3.x);
  const ry = evalAxis(p0.y, p1.y, p2.y, p3.y);
  const rz = evalAxis(p0.z, p1.z, p2.z, p3.z);

  return {
    acc: { x: rx.acc, y: ry.acc, z: rz.acc },
    pos: { x: rx.pos, y: ry.pos, z: rz.pos },
    vel: { x: rx.vel, y: ry.vel, z: rz.vel },
  };
};

/** Shortest angular difference `b - a` wrapped into `[-π, π]`. */
const angleDelta = (a: number, b: number): number => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) {
    d -= Math.PI * 2;
  } else if (d < -Math.PI) {
    d += Math.PI * 2;
  }
  return d;
};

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

/**
 * Evaluates the graceful descending landing approach from the parting clouds
 * back onto the plane's exact resting position and `-14°` heading on the desk,
 * complete with a gentle pre-touchdown flare and rising desk shadow.
 */
export const sampleLandingFlight = (
  elapsedMs: number,
  target: ScreenPoint,
  viewport: ViewportSize
): FlightFramePose => {
  const rawT = clamp(elapsedMs / PLANE_LANDING_DURATION_MS, 0, 1);
  // First 80%: sweeping glide-in & touchdown on keel (z -> 0, roll -> 0).
  // Final 20% (~360ms): plane physically tips over onto its resting lower
  // wing (`roll: 0 -> REST_ROLL_RAD`) with a delicate damped paper settle.
  const TOUCHDOWN_T = 0.8;
  const glideT = clamp(rawT / TOUCHDOWN_T, 0, 1);
  const u = 1 - (1 - glideT) * (1 - glideT) * (1 - 0.18 * glideT);

  const vw = Math.max(viewport.width, 320);
  const vh = Math.max(viewport.height, 320);
  const dirX = Math.cos(REST_YAW_RAD);
  const dirY = Math.sin(REST_YAW_RAD);

  // Approach runway point directly behind `target` along `-REST_YAW_RAD` so
  // the plane lines up squarely onto its resting angle before touching down.
  const PERSPECTIVE = 1000;
  const fromScreen = (sx: number, sy: number, z: number): Waypoint3D => {
    const invMag = Math.max(PERSPECTIVE - z, 120) / PERSPECTIVE;
    return {
      x: vw * 0.5 + (sx - vw * 0.5) * invMag,
      y: vh * 0.5 + (sy - vh * 0.5) * invMag,
      z,
    };
  };
  const runwayDist = Math.min(vw * 0.2, 210);
  const waypoints: Waypoint3D[] = [
    fromScreen(vw * 0.22, vh * 0.16, 410),
    fromScreen(vw * 0.18, vh * 0.5, 265),
    fromScreen(
      Math.min(target.x - runwayDist * 1.45, vw * 0.3),
      Math.max(target.y + vh * 0.1, vh * 0.76),
      115
    ),
    fromScreen(target.x - runwayDist * dirX, target.y - runwayDist * dirY, 34),
    {
      x: target.x,
      y: target.y,
      z: 0,
    },
  ];

  const { acc, pos, vel } = evalCatmullRom(waypoints, u);
  const speed2D = Math.hypot(vel.x, vel.y);
  const pathYaw = speed2D > 1e-3 ? Math.atan2(vel.y, vel.x) : REST_YAW_RAD;
  const lockYaw = smoothstep(0.72, 0.98, glideT);
  const yaw = pathYaw + angleDelta(pathYaw, REST_YAW_RAD) * lockYaw;

  // Nose gently dips during descent, then performs a realistic aerodynamic
  // flare (+7°) right before kissing the desk at glideT = 1.
  const descentPitch = clamp(
    Math.atan2(vel.z, Math.max(speed2D * 0.85, 160)),
    -0.28,
    0.15
  );
  const flare = Math.sin(clamp((glideT - 0.66) / 0.34, 0, 1) * Math.PI) * 0.12;
  const levelOut = smoothstep(0.72, 1.0, glideT);
  const pitch =
    rawT >= TOUCHDOWN_T
      ? 0
      : descentPitch * (1 - levelOut) +
        flare * (1 - smoothstep(0.92, 1.0, glideT));

  // Bank naturally into the sweeping approach turn, level wings for keel
  // touchdown, then tip naturally over onto the lower wing with micro-bounce.
  const signedCurvature =
    speed2D > 10 ? (vel.x * acc.y - vel.y * acc.x) / speed2D ** 3 : 0;
  const approachRoll =
    clamp(signedCurvature * 400, -0.72, 0.72) *
    (1 - smoothstep(0.64, 0.94, glideT));

  let roll = approachRoll;
  if (rawT > TOUCHDOWN_T) {
    const tipT = clamp((rawT - TOUCHDOWN_T) / (1 - TOUCHDOWN_T), 0, 1);
    const tipProgress = smoothstep(0, 0.78, tipT);
    const bounce =
      tipT > 0.65
        ? Math.sin(((tipT - 0.65) / 0.35) * Math.PI) * 0.045 * (1 - tipT) * 3
        : 0;
    roll = REST_ROLL_RAD * (tipProgress + bounce);
  }

  const opacity = smoothstep(0.0, 0.22, glideT);
  const shadowOpacity = smoothstep(0.42, 0.9, glideT);

  if (rawT >= 1) {
    return {
      opacity: 1,
      pitch: 0,
      roll: REST_ROLL_RAD,
      shadowOpacity: 1,
      x: target.x,
      y: target.y,
      yaw: REST_YAW_RAD,
      z: 0,
    };
  }

  return {
    opacity,
    pitch,
    roll,
    shadowOpacity,
    x: rawT >= TOUCHDOWN_T ? target.x : pos.x,
    y: rawT >= TOUCHDOWN_T ? target.y : pos.y,
    yaw: rawT >= TOUCHDOWN_T ? REST_YAW_RAD : yaw,
    z: rawT >= TOUCHDOWN_T ? 0 : Math.max(0, pos.z),
  };
};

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
