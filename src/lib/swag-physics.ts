import {
  PBD_ITERATIONS,
  MAX_ROTATE_OFFSET_DEG,
  LATERAL_ROTATE_GAIN,
  MIN_COLLISION_DIST_SQ,
  HOVER_RIPPLE_MAX_NEIGHBORS,
  HOVER_RIPPLE_MAX_PUSH_PX,
  HOVER_RIPPLE_INFLUENCE_RADIUS_PX,
  HOVER_RIPPLE_CORE_RADIUS_PX,
  HOVER_RIPPLE_MAX_ROTATE_DEG,
  clamp,
} from "./swag-physics-core";
import type {
  SwagPhysicsOffset,
  SwagPoint,
  SwagRelaxParams,
  SwagHoverRippleOptions,
} from "./swag-physics-core";
import { SWAG_LAYOUT } from "@/lib/card-layout";
import { createSolverBuffers } from "./swag-physics-buffers";
import { stepCollisions, stepTetherAndClamp } from "./swag-physics-steps";

export {
  HOVER_RIPPLE_INFLUENCE_RADIUS_PX,
  HOVER_RIPPLE_MAX_NEIGHBORS,
  HOVER_RIPPLE_MAX_PUSH_PX,
  MAX_OFFSET_PX,
  MAX_ROTATE_OFFSET_DEG,
  PBD_ITERATIONS,
} from "./swag-physics-core";
export type {
  SwagHoverRippleOptions,
  SwagPhysicsOffset,
  SwagPoint,
  SwagRelaxParams,
} from "./swag-physics-core";

/**
 * Runs 2D PBD soft-circle separation with an elastic anchor tether so swag
 * stickers nestle organically while staying strictly within the grid envelope
 * and max displacement bounds.
 */
export const relaxSwagLayout = ({
  count,
  coverWidth,
  fanConfig,
  iterations = PBD_ITERATIONS,
  swagLayout = SWAG_LAYOUT,
}: SwagRelaxParams): SwagPhysicsOffset[] => {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [{ dRotate: 0, dx: 0, dy: 0 }];
  }

  const buffers = createSolverBuffers(count, coverWidth, fanConfig, swagLayout);
  const totalIterations = Math.max(0, Math.floor(iterations));

  for (let iter = 0; iter < totalIterations; iter += 1) {
    stepCollisions(buffers, count);
    stepTetherAndClamp(buffers, count);
  }

  const offsets: SwagPhysicsOffset[] = [];
  for (let i = 0; i < count; i += 1) {
    const dx = buffers.px[i] - buffers.anchorX[i];
    const dy = buffers.py[i] - buffers.anchorY[i];
    const dRotate = clamp(
      buffers.dRot[i] + dx * LATERAL_ROTATE_GAIN,
      -MAX_ROTATE_OFFSET_DEG,
      MAX_ROTATE_OFFSET_DEG
    );
    offsets.push({ dRotate, dx, dy });
  }
  return offsets;
};

/**
 * Pure 1-step radial PBD nudge pushing the nearest neighbor stickers gently
 * away from the hovered sticker.
 */
export const computeHoverRipple = (
  positions: readonly SwagPoint[],
  hoveredIndex: number | null,
  options: SwagHoverRippleOptions = {}
): Map<number, SwagPhysicsOffset> => {
  const result = new Map<number, SwagPhysicsOffset>();
  if (
    hoveredIndex === null ||
    !Number.isInteger(hoveredIndex) ||
    hoveredIndex < 0 ||
    hoveredIndex >= positions.length
  ) {
    return result;
  }

  const origin = positions[hoveredIndex];
  const maxNeighbors = options.maxNeighbors ?? HOVER_RIPPLE_MAX_NEIGHBORS;
  const maxPushPx = options.maxPushPx ?? HOVER_RIPPLE_MAX_PUSH_PX;
  const influenceRadiusPx =
    options.influenceRadiusPx ?? HOVER_RIPPLE_INFLUENCE_RADIUS_PX;
  const maxRotateDeg = options.maxRotateDeg ?? HOVER_RIPPLE_MAX_ROTATE_DEG;
  if (maxNeighbors <= 0 || maxPushPx <= 0 || influenceRadiusPx <= 0) {
    return result;
  }

  const maxDistSq = influenceRadiusPx * influenceRadiusPx;
  const candidates: Array<{
    dist: number;
    dx: number;
    dy: number;
    index: number;
  }> = [];

  for (let index = 0; index < positions.length; index += 1) {
    if (index === hoveredIndex) {
      continue;
    }
    const point = positions[index];
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const distSq = dx * dx + dy * dy;
    if (distSq > MIN_COLLISION_DIST_SQ && distSq < maxDistSq) {
      candidates.push({ dist: Math.sqrt(distSq), dx, dy, index });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist);
  const neighborCount = Math.min(maxNeighbors, candidates.length);
  const coreRadius = Math.min(
    HOVER_RIPPLE_CORE_RADIUS_PX,
    influenceRadiusPx * 0.65
  );
  const falloffSpan = Math.max(1, influenceRadiusPx - coreRadius);

  for (let i = 0; i < neighborCount; i += 1) {
    const candidate = candidates[i];
    const nx = candidate.dx / candidate.dist;
    const ny = candidate.dy / candidate.dist;
    const norm = clamp(
      (influenceRadiusPx - candidate.dist) / falloffSpan,
      0,
      1
    );
    const strength = maxPushPx * (0.25 + 0.75 * norm);
    const dRotate = clamp(
      nx * maxRotateDeg * (0.3 + 0.7 * norm),
      -maxRotateDeg,
      maxRotateDeg
    );
    result.set(candidate.index, {
      dRotate,
      dx: nx * strength,
      dy: ny * strength,
    });
  }

  return result;
};
