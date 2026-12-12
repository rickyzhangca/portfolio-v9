import {
  INITIAL_JITTER_PX,
  RADIUS_SCALE,
  RADIUS_MIN_FACTOR,
  RADIUS_SPAN_FACTOR,
  clamp,
  hashUnit,
} from "./swag-physics-core";

import type { SwagLayout } from "@/lib/canvas-layout";
import { getSwagPosition } from "@/lib/card-layout";
import type { FanConfig } from "@/lib/fan";

export interface SolverBuffers {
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

export const createSolverBuffers = (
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
