import type { SwagLayout } from "@/lib/canvas-layout";
import { getSwagPosition, SWAG_LAYOUT } from "@/lib/card-layout";
import type { FanConfig } from "@/lib/fan";

export const PBD_ITERATIONS = 24;
export const MAX_OFFSET_PX = 16;
export const MAX_ROTATE_OFFSET_DEG = 3.5;

const COLLISION_STIFFNESS = 0.36;
const TETHER_STIFFNESS = 0.22;
const ROTATION_TORQUE_GAIN = 0.14;
const LATERAL_ROTATE_GAIN = 0.08;
const INITIAL_JITTER_PX = 3.5;
const RADIUS_SCALE = 1.06;
const RADIUS_MIN_FACTOR = 0.93;
const RADIUS_SPAN_FACTOR = 0.14;
const MIN_COLLISION_DIST_SQ = 1e-6;

export const HOVER_RIPPLE_MAX_NEIGHBORS = 6;
export const HOVER_RIPPLE_MAX_PUSH_PX = 8;
export const HOVER_RIPPLE_INFLUENCE_RADIUS_PX = 310;
const HOVER_RIPPLE_CORE_RADIUS_PX = 190;
const HOVER_RIPPLE_MAX_ROTATE_DEG = 1.6;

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

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hashUnit = (seed: number): number => {
  const raw = Math.sin(seed * 12.9898 + 78.233) * 43_758.5453;
  return raw - Math.floor(raw);
};

interface SolverBuffers {
  anchorX: Float64Array;
  anchorY: Float64Array;
  buckets: number[][];
  cellSize: number;
  dRot: Float64Array;
  envMaxX: number;
  envMaxY: number;
  envMinX: number;
  envMinY: number;
  gridCols: number;
  gridRows: number;
  invMass: Float64Array;
  px: Float64Array;
  py: Float64Array;
  radii: Float64Array;
}

const createSolverBuffers = (
  count: number,
  coverWidth: number,
  fanConfig: FanConfig,
  swagLayout: SwagLayout
): SolverBuffers => {
  const anchorX = new Float64Array(count);
  const anchorY = new Float64Array(count);
  const px = new Float64Array(count);
  const py = new Float64Array(count);
  const dRot = new Float64Array(count);
  const radii = new Float64Array(count);
  const invMass = new Float64Array(count);

  let envMinX = Number.POSITIVE_INFINITY;
  let envMaxX = Number.NEGATIVE_INFINITY;
  let envMinY = Number.POSITIVE_INFINITY;
  let envMaxY = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < count; i += 1) {
    const base = getSwagPosition(i, coverWidth, fanConfig, swagLayout);
    anchorX[i] = base.x;
    anchorY[i] = base.y;
    envMinX = Math.min(envMinX, base.x);
    envMaxX = Math.max(envMaxX, base.x);
    envMinY = Math.min(envMinY, base.y);
    envMaxY = Math.max(envMaxY, base.y);
  }

  const colStep = swagLayout.itemSize + fanConfig.expandGapPx;
  const rowStep = swagLayout.itemSize + fanConfig.expandRowGapPx;
  const halfSpacing = Math.max(1, Math.min(colStep, rowStep) * 0.5);
  const baseRadius = halfSpacing * RADIUS_SCALE;
  const maxRadius = baseRadius * (RADIUS_MIN_FACTOR + RADIUS_SPAN_FACTOR);

  for (let i = 0; i < count; i += 1) {
    const radius =
      baseRadius *
      (RADIUS_MIN_FACTOR + hashUnit(i * 3 + 1) * RADIUS_SPAN_FACTOR);
    radii[i] = radius;
    invMass[i] = 1 / radius;

    const angle = hashUnit(i * 3 + 2) * Math.PI * 2;
    const seedMag = (0.3 + hashUnit(i * 3 + 3) * 0.7) * INITIAL_JITTER_PX;
    px[i] = clamp(anchorX[i] + Math.cos(angle) * seedMag, envMinX, envMaxX);
    py[i] = clamp(anchorY[i] + Math.sin(angle) * seedMag, envMinY, envMaxY);
  }

  const cellSize = Math.max(1, maxRadius * 2);
  const gridCols = Math.max(1, Math.floor((envMaxX - envMinX) / cellSize) + 1);
  const gridRows = Math.max(1, Math.floor((envMaxY - envMinY) / cellSize) + 1);
  const buckets = Array.from(
    { length: gridCols * gridRows },
    (): number[] => []
  );

  return {
    anchorX,
    anchorY,
    buckets,
    cellSize,
    dRot,
    envMaxX,
    envMaxY,
    envMinX,
    envMinY,
    gridCols,
    gridRows,
    invMass,
    px,
    py,
    radii,
  };
};

const stepCollisions = (buffers: SolverBuffers, count: number): void => {
  const {
    buckets,
    cellSize,
    dRot,
    envMinX,
    envMinY,
    gridCols,
    gridRows,
    invMass,
    px,
    py,
    radii,
  } = buffers;

  for (const bucket of buckets) {
    bucket.length = 0;
  }

  for (let i = 0; i < count; i += 1) {
    const cx = clamp(Math.floor((px[i] - envMinX) / cellSize), 0, gridCols - 1);
    const cy = clamp(Math.floor((py[i] - envMinY) / cellSize), 0, gridRows - 1);
    buckets[cy * gridCols + cx].push(i);
  }

  for (let i = 0; i < count; i += 1) {
    const cx = clamp(Math.floor((px[i] - envMinX) / cellSize), 0, gridCols - 1);
    const cy = clamp(Math.floor((py[i] - envMinY) / cellSize), 0, gridRows - 1);
    const minCellX = Math.max(0, cx - 1);
    const maxCellX = Math.min(gridCols - 1, cx + 1);
    const minCellY = Math.max(0, cy - 1);
    const maxCellY = Math.min(gridRows - 1, cy + 1);

    for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
      const rowOffset = cellY * gridCols;
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        const bucket = buckets[rowOffset + cellX];
        for (const j of bucket) {
          if (j <= i) {
            continue;
          }
          const dx = px[j] - px[i];
          const dy = py[j] - py[i];
          const minDist = radii[i] + radii[j];
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDist * minDist) {
            continue;
          }

          let dist = 0;
          let nx = 1;
          let ny = 0;
          if (distSq > MIN_COLLISION_DIST_SQ) {
            dist = Math.sqrt(distSq);
            nx = dx / dist;
            ny = dy / dist;
          } else {
            const fallbackAngle = hashUnit(i * 17 + j * 31 + 1) * Math.PI * 2;
            nx = Math.cos(fallbackAngle);
            ny = Math.sin(fallbackAngle);
          }

          const overlap = minDist - dist;
          const totalInvMass = invMass[i] + invMass[j];
          const shareI = invMass[i] / totalInvMass;
          const shareJ = invMass[j] / totalInvMass;
          const correction = overlap * COLLISION_STIFFNESS;

          px[i] -= nx * correction * shareI;
          py[i] -= ny * correction * shareI;
          px[j] += nx * correction * shareJ;
          py[j] += ny * correction * shareJ;

          const shear = nx * ny * correction * ROTATION_TORQUE_GAIN;
          dRot[i] -= shear * shareI;
          dRot[j] += shear * shareJ;
        }
      }
    }
  }
};

const stepTetherAndClamp = (buffers: SolverBuffers, count: number): void => {
  const { anchorX, anchorY, dRot, envMaxX, envMaxY, envMinX, envMinY, px, py } =
    buffers;

  for (let i = 0; i < count; i += 1) {
    const nextX = px[i] + (anchorX[i] - px[i]) * TETHER_STIFFNESS;
    const nextY = py[i] + (anchorY[i] - py[i]) * TETHER_STIFFNESS;
    let offX = nextX - anchorX[i];
    let offY = nextY - anchorY[i];
    const offDist = Math.hypot(offX, offY);
    if (offDist > MAX_OFFSET_PX) {
      const scale = MAX_OFFSET_PX / offDist;
      offX *= scale;
      offY *= scale;
    }

    px[i] = clamp(anchorX[i] + offX, envMinX, envMaxX);
    py[i] = clamp(anchorY[i] + offY, envMinY, envMaxY);
    dRot[i] = clamp(
      dRot[i] * (1 - TETHER_STIFFNESS),
      -MAX_ROTATE_OFFSET_DEG,
      MAX_ROTATE_OFFSET_DEG
    );
  }
};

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
