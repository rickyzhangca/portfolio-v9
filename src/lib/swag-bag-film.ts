import { blurField, isFreeCell, isStickerVisible } from "./swag-bag-confine";
import {
  BAG_POCKET,
  BAG_STICKER_THICKNESS,
  FILM_CELL,
  FILM_COLS,
  FILM_ROWS,
  FINGER_DEPTH,
  FINGER_RADIUS,
  FINGER_REACH,
  PILE_BLUR_CELLS,
} from "./swag-bag-constants";
import { clamp } from "./swag-bag-math";
import type { BagFinger, BagSticker } from "./swag-bag-types";

/** Which film cells can lift: inside the seals, below the zip. */
export const createFreeCells = (count: number) => {
  const free = new Uint8Array(count);
  for (let row = 0; row < FILM_ROWS; row += 1) {
    for (let col = 0; col < FILM_COLS; col += 1) {
      const x = (col + 0.5) * FILM_CELL;
      const y = (row + 0.5) * FILM_CELL;
      free[row * FILM_COLS + col] = isFreeCell(x, y) ? 1 : 0;
    }
  }
  return free;
};

export const fillObstacleField = (
  lower: Float32Array,
  scratch: Float32Array,
  stickers: readonly BagSticker[],
  zipOpen: number,
  zipGapAt: (x: number) => number
) => {
  lower.fill(0);
  for (const sticker of stickers) {
    if (!isStickerVisible(sticker)) {
      continue;
    }
    const cos = Math.cos(sticker.angle);
    const sin = Math.sin(sticker.angle);
    const reach = Math.hypot(sticker.halfWidth, sticker.halfHeight);
    const minCol = Math.max(0, Math.floor((sticker.x - reach) / FILM_CELL));
    const maxCol = Math.min(
      FILM_COLS - 1,
      Math.ceil((sticker.x + reach) / FILM_CELL)
    );
    const minRow = Math.max(0, Math.floor((sticker.y - reach) / FILM_CELL));
    const maxRow = Math.min(
      FILM_ROWS - 1,
      Math.ceil((sticker.y + reach) / FILM_CELL)
    );
    for (let row = minRow; row <= maxRow; row += 1) {
      const dy = (row + 0.5) * FILM_CELL - sticker.y;
      for (let col = minCol; col <= maxCol; col += 1) {
        const dx = (col + 0.5) * FILM_CELL - sticker.x;
        const lx = Math.abs(dx * cos + dy * sin);
        const ly = Math.abs(-dx * sin + dy * cos);
        // Soft coverage over one cell, so a sliding sticker drags the film
        // smoothly instead of stepping a cell at a time.
        const cover =
          clamp((sticker.halfWidth * 0.94 - lx) / FILM_CELL + 0.5, 0, 1) *
          clamp((sticker.halfHeight * 0.94 - ly) / FILM_CELL + 0.5, 0, 1);
        if (cover > 0) {
          lower[row * FILM_COLS + col] += cover * BAG_STICKER_THICKNESS;
        }
      }
    }
  }
  blurField(lower, scratch, PILE_BLUR_CELLS, 2);
  if (zipOpen > 0.001) {
    // Where the zip has parted, the mouth gapes: the film lifts off the
    // back below it.
    for (let row = 0; row < FILM_ROWS; row += 1) {
      const y = (row + 0.5) * FILM_CELL;
      const along = Math.exp(-(((y - BAG_POCKET.top - 4) / 10) ** 2));
      if (along < 0.01) {
        continue;
      }
      for (let col = 0; col < FILM_COLS; col += 1) {
        const gap = zipGapAt((col + 0.5) * FILM_CELL);
        if (gap <= 0) {
          continue;
        }
        const index = row * FILM_COLS + col;
        lower[index] = Math.max(lower[index] ?? 0, 6 * gap * along);
      }
    }
  }
};

export const fillFingerField = (
  upper: Float32Array,
  finger: BagFinger,
  restFilmAt: (x: number, y: number) => number
) => {
  upper.fill(Number.POSITIVE_INFINITY);
  if (finger.amount < 0.01) {
    return;
  }
  // A press pushes the film part of the way down into the pillow.
  const rest = restFilmAt(finger.x, finger.y);
  const fingerFloor = rest * (1 - finger.amount * FINGER_DEPTH);
  const minCol = Math.max(0, Math.floor((finger.x - FINGER_REACH) / FILM_CELL));
  const maxCol = Math.min(
    FILM_COLS - 1,
    Math.ceil((finger.x + FINGER_REACH) / FILM_CELL)
  );
  const minRow = Math.max(0, Math.floor((finger.y - FINGER_REACH) / FILM_CELL));
  const maxRow = Math.min(
    FILM_ROWS - 1,
    Math.ceil((finger.y + FINGER_REACH) / FILM_CELL)
  );
  for (let row = minRow; row <= maxRow; row += 1) {
    const dy = (row + 0.5) * FILM_CELL - finger.y;
    for (let col = minCol; col <= maxCol; col += 1) {
      const dx = (col + 0.5) * FILM_CELL - finger.x;
      upper[row * FILM_COLS + col] =
        fingerFloor + (dx * dx + dy * dy) / (2 * FINGER_RADIUS);
    }
  }
};
