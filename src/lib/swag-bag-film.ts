import {
  BAG_POCKET,
  BAG_STICKER_THICKNESS,
  FILM_CELL,
  FILM_COLS,
  FILM_ROWS,
  OVER_RELAXATION,
  PILE_BLUR_CELLS,
  FINGER_RADIUS,
  FINGER_REACH,
  FINGER_DEPTH,
} from "./swag-bag-constants";
import { clamp } from "./swag-bag-math";
import type { BagSticker, BagFinger } from "./swag-bag-types";
import { isFreeCell, isStickerVisible, blurField } from "./swag-bag-confine";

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

export const relaxFilm = (
  film: Float32Array,
  lower: Float32Array,
  upper: Float32Array,
  free: Uint8Array,
  sweeps: number,
  pressure: number
) => {
  const source = pressure * FILM_CELL * FILM_CELL;
  let maxDelta = 0;
  for (let sweep = 0; sweep < sweeps; sweep += 1) {
    for (let color = 0; color < 2; color += 1) {
      for (let row = 1; row < FILM_ROWS - 1; row += 1) {
        const rowStart = row * FILM_COLS;
        for (let col = 1 + ((row + color) % 2); col < FILM_COLS - 1; col += 2) {
          const index = rowStart + col;
          const current = film[index] ?? 0;
          if (!free[index]) {
            film[index] = 0;
            maxDelta = Math.max(maxDelta, Math.abs(current));
            continue;
          }
          const neighbours =
            (film[index - 1] ?? 0) +
            (film[index + 1] ?? 0) +
            (film[index - FILM_COLS] ?? 0) +
            (film[index + FILM_COLS] ?? 0);
          let next =
            current +
            OVER_RELAXATION * ((neighbours + source) * 0.25 - current);
          // A pressing fingertip shoves the loose pile aside: it wins.
          next = Math.max(next, lower[index] ?? 0);
          next = Math.min(next, upper[index] ?? next);
          film[index] = next;
          maxDelta = Math.max(maxDelta, Math.abs(next - current));
        }
      }
    }
  }
  return maxDelta;
};

/** Total film volume over the free cells, and its mean height. */
export const measureFilmVolume = (
  film: Float32Array,
  free: Uint8Array,
  count: number
) => {
  let volume = 0;
  let cells = 0;
  for (let index = 0; index < count; index += 1) {
    if (free[index]) {
      volume += film[index] ?? 0;
      cells += 1;
    }
  }
  const fill = cells > 0 ? volume / cells : 0;
  return { fill, volume };
};
