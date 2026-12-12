import {
  FILM_CELL,
  FILM_COLS,
  FILM_ROWS,
  OVER_RELAXATION,
} from "./swag-bag-constants";

export const relaxFilm = (
  film: Float32Array,
  lower: Float32Array,
  upper: Float32Array,
  free: Uint8Array,
  sweeps: number,
  pressure: number
) => {
  // Keep hot loops off Vite's live import getters in development and Vitest.
  const columns = FILM_COLS;
  const rows = FILM_ROWS;
  const relaxation = OVER_RELAXATION;
  const source = pressure * FILM_CELL * FILM_CELL;
  let maxDelta = 0;
  for (let sweep = 0; sweep < sweeps; sweep += 1) {
    for (let color = 0; color < 2; color += 1) {
      for (let row = 1; row < rows - 1; row += 1) {
        const rowStart = row * columns;
        for (let col = 1 + ((row + color) % 2); col < columns - 1; col += 2) {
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
            (film[index - columns] ?? 0) +
            (film[index + columns] ?? 0);
          let next =
            current + relaxation * ((neighbours + source) * 0.25 - current);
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
