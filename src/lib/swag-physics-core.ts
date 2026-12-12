import type { SwagLayout } from "@/lib/canvas-layout";
import type { FanConfig } from "@/lib/fan";

export const PBD_ITERATIONS = 24;
export const MAX_OFFSET_PX = 16;
export const MAX_ROTATE_OFFSET_DEG = 3.5;

export const COLLISION_STIFFNESS = 0.36;
export const TETHER_STIFFNESS = 0.22;
export const ROTATION_TORQUE_GAIN = 0.14;
export const LATERAL_ROTATE_GAIN = 0.08;
export const INITIAL_JITTER_PX = 3.5;
export const RADIUS_SCALE = 1.06;
export const RADIUS_MIN_FACTOR = 0.93;
export const RADIUS_SPAN_FACTOR = 0.14;
export const MIN_COLLISION_DIST_SQ = 1e-6;

export const HOVER_RIPPLE_MAX_NEIGHBORS = 6;
export const HOVER_RIPPLE_MAX_PUSH_PX = 8;
export const HOVER_RIPPLE_INFLUENCE_RADIUS_PX = 310;
export const HOVER_RIPPLE_CORE_RADIUS_PX = 190;
export const HOVER_RIPPLE_MAX_ROTATE_DEG = 1.6;

export interface SwagPhysicsOffset {
  dRotate: number;
  dx: number;
  dy: number;
}

export interface SwagPoint {
  x: number;
  y: number;
}

export interface SwagRelaxParams {
  count: number;
  coverWidth: number;
  fanConfig: FanConfig;
  iterations?: number;
  swagLayout?: SwagLayout;
}

export interface SwagHoverRippleOptions {
  influenceRadiusPx?: number;
  maxNeighbors?: number;
  maxPushPx?: number;
  maxRotateDeg?: number;
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const hashUnit = (seed: number): number => {
  const raw = Math.sin(seed * 12.9898 + 78.233) * 43_758.5453;
  return raw - Math.floor(raw);
};
