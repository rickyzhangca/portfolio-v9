import { PLANE_REST_ROTATE_DEG } from "./origami-plane";

export const DEG = Math.PI / 180;
export const REST_YAW_RAD = PLANE_REST_ROTATE_DEG * DEG;
export const POSE_EPSILON = 1e-4;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface Waypoint3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Evaluates a uniform Catmull-Rom 3D spline + 1st & 2nd derivatives at `u ∈ [0, 1]`. */
export const evalCatmullRom = (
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
export const angleDelta = (a: number, b: number): number => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) {
    d -= Math.PI * 2;
  } else if (d < -Math.PI) {
    d += Math.PI * 2;
  }
  return d;
};
