import {
  MAX_OFFSET_PX,
  MAX_ROTATE_OFFSET_DEG,
  COLLISION_STIFFNESS,
  TETHER_STIFFNESS,
  ROTATION_TORQUE_GAIN,
  MIN_COLLISION_DIST_SQ,
  clamp,
  hashUnit,
} from "./swag-physics-core";

import type { SolverBuffers } from "./swag-physics-buffers";

export const stepCollisions = (buffers: SolverBuffers, count: number): void => {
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

export const stepTetherAndClamp = (
  buffers: SolverBuffers,
  count: number
): void => {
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
