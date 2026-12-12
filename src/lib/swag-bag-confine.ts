import {
  BAG_BOTTOM_SEAL,
  BAG_HEIGHT,
  BAG_POCKET,
  BAG_SIDE_SEAL,
  BAG_WIDTH,
  BAG_ZIP_BAND,
  BAG_ZIP_GAP,
  BAG_ZIP_Y,
  FILM_COLS,
  FILM_ROWS,
} from "./swag-bag-constants";
import { clamp } from "./swag-bag-math";
import type { BagSticker } from "./swag-bag-types";
import { sampleZipProfile } from "./swag-zip";

/** How far the zip has parted at `x` (0..1 of the slit's depth). */
export const zipGapAtIn = (profile: ArrayLike<number>, x: number) =>
  sampleZipProfile(
    profile,
    (x - BAG_SIDE_SEAL) / (BAG_WIDTH - 2 * BAG_SIDE_SEAL)
  );

/** Whether a film cell can lift: inside the seals, below the zip. */
export const isFreeCell = (x: number, y: number) =>
  x > BAG_SIDE_SEAL &&
  x < BAG_WIDTH - BAG_SIDE_SEAL &&
  y > BAG_ZIP_Y + BAG_ZIP_GAP + BAG_ZIP_BAND &&
  y < BAG_HEIGHT - BAG_BOTTOM_SEAL;

export const cornersOf = (sticker: BagSticker) => {
  const cos = Math.cos(sticker.angle);
  const sin = Math.sin(sticker.angle);
  const corners: { x: number; y: number }[] = [];
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const lx = sx * sticker.halfWidth;
    const ly = sy * sticker.halfHeight;
    corners.push({
      x: sticker.x + lx * cos - ly * sin,
      y: sticker.y + lx * sin + ly * cos,
    });
  }
  return corners;
};

/**
 * Keeps a sticker inside the pocket: each corner that pokes through a seal
 * pushes it back, turning it about that corner a little, and the sticker
 * loses its speed into the seal.
 */
export const confineSticker = (sticker: BagSticker, includeTop = true) => {
  let touched = false;
  for (const corner of cornersOf(sticker)) {
    let dx = 0;
    let dy = 0;
    if (corner.x < BAG_POCKET.left) {
      dx = BAG_POCKET.left - corner.x;
    } else if (corner.x > BAG_POCKET.right) {
      dx = BAG_POCKET.right - corner.x;
    }
    if (includeTop && corner.y < BAG_POCKET.top) {
      dy = BAG_POCKET.top - corner.y;
    } else if (corner.y > BAG_POCKET.bottom) {
      dy = BAG_POCKET.bottom - corner.y;
    }
    if (dx === 0 && dy === 0) {
      continue;
    }
    touched = true;
    const rx = corner.x - sticker.x;
    const ry = corner.y - sticker.y;
    const inertia = sticker.halfWidth ** 2 + sticker.halfHeight ** 2;
    sticker.x += dx * 0.6;
    sticker.y += dy * 0.6;
    sticker.angle += ((rx * dy - ry * dx) / inertia) * 0.4;
    if (dx !== 0 && Math.sign(sticker.vx) !== Math.sign(dx)) {
      sticker.vx *= -0.2;
    }
    if (dy !== 0 && Math.sign(sticker.vy) !== Math.sign(dy)) {
      sticker.vy *= -0.2;
    }
  }
  return touched;
};

export const isStickerVisible = (sticker: BagSticker) =>
  sticker.phase === "in" ||
  sticker.phase === "leaving" ||
  (sticker.phase === "entering" && sticker.delay <= 0);

/** Box blur along rows then columns, `passes` times: a cheap Gaussian. */
export const blurField = (
  field: Float32Array,
  scratch: Float32Array,
  radius: number,
  passes: number
) => {
  const columns = FILM_COLS;
  const rows = FILM_ROWS;
  const clampCell = clamp;
  const width = 2 * radius + 1;
  for (let pass = 0; pass < passes; pass += 1) {
    for (let row = 0; row < rows; row += 1) {
      const start = row * columns;
      for (let col = 0; col < columns; col += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          sum += field[start + clampCell(col + k, 0, columns - 1)] ?? 0;
        }
        scratch[start + col] = sum / width;
      }
    }
    for (let col = 0; col < columns; col += 1) {
      for (let row = 0; row < rows; row += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          sum += scratch[clampCell(row + k, 0, rows - 1) * columns + col] ?? 0;
        }
        field[row * columns + col] = sum / width;
      }
    }
  }
};
