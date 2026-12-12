import type { Vec2, Vec3 } from "./origami-plane-types";

export interface RawStepRecord {
  angleRad: number;
  axis: Vec3;
  is3D: boolean;
  name: string;
  origin: Vec3;
  rawZOrder: number;
  window: readonly [number, number];
}

export interface BuilderPoly {
  cur: Vec3[];
  side: -1 | 0 | 1;
  steps: RawStepRecord[];
  uv: Vec2[];
  zOrder: number;
}
