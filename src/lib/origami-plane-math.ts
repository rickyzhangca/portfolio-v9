import type { Vec3 } from "./origami-plane-types";

export const DEG = Math.PI / 180;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

export const sub3 = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const dot3 = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const normalize3 = (v: Vec3): Vec3 => {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) {
    return [0, 0, 1];
  }
  return [v[0] / len, v[1] / len, v[2] / len];
};

/** Rodrigues' 3D rotation of point `p` around `(origin, unitAxis)` by `angle`. */
export const rotatePointAroundAxis = (
  p: Vec3,
  origin: Vec3,
  axis: Vec3,
  angle: number
): Vec3 => {
  if (Math.abs(angle) < 1e-8) {
    return p;
  }
  const rel = sub3(p, origin);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const axRel = cross3(axis, rel);
  const adRel = dot3(axis, rel);
  return [
    origin[0] + rel[0] * c + axRel[0] * s + axis[0] * adRel * (1 - c),
    origin[1] + rel[1] * c + axRel[1] * s + axis[1] * adRel * (1 - c),
    origin[2] + rel[2] * c + axRel[2] * s + axis[2] * adRel * (1 - c),
  ];
};

/** Rodrigues' 3D rotation of direction vector `v` around `unitAxis` by `angle`. */
export const rotateVecAroundAxis = (
  v: Vec3,
  axis: Vec3,
  angle: number
): Vec3 => {
  if (Math.abs(angle) < 1e-8) {
    return v;
  }
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const axV = cross3(axis, v);
  const adV = dot3(axis, v);
  return [
    v[0] * c + axV[0] * s + axis[0] * adV * (1 - c),
    v[1] * c + axV[1] * s + axis[1] * adV * (1 - c),
    v[2] * c + axV[2] * s + axis[2] * adV * (1 - c),
  ];
};
