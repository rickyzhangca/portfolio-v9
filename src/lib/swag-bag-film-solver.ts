import {
  FILM_CELL,
  FILM_COLS,
  FILM_ROWS,
  SEALED_PRESSURE,
} from "./swag-bag-constants";
import {
  createFreeCells,
  fillFingerField,
  fillObstacleField,
} from "./swag-bag-film";
import { measureFilmVolume, relaxFilm } from "./swag-bag-film-relax";
import { clamp } from "./swag-bag-math";
import type { BagFinger, BagSticker } from "./swag-bag-types";

/** The film and the obstacles it drapes over, solved a few sweeps a frame. */
export const createFilmSolver = (
  stickers: readonly BagSticker[],
  finger: BagFinger,
  getZipOpen: () => number,
  zipGapAt: (x: number) => number
) => {
  const count = FILM_COLS * FILM_ROWS;
  const film = new Float32Array(count);
  const lower = new Float32Array(count);
  const scratch = new Float32Array(count);
  const upper = new Float32Array(count).fill(Number.POSITIVE_INFINITY);
  const free = createFreeCells(count);
  let fill = 0;

  const fillObstacle = () => {
    fillObstacleField(lower, scratch, stickers, getZipOpen(), zipGapAt);
  };

  // The film as it rests untouched: a fingertip dents it from there.
  const restFilm = new Float32Array(count);
  const restFilmAt = (x: number, y: number) => {
    const col = clamp(Math.floor(x / FILM_CELL), 0, FILM_COLS - 1);
    const row = clamp(Math.floor(y / FILM_CELL), 0, FILM_ROWS - 1);
    return restFilm[row * FILM_COLS + col] ?? 0;
  };

  const fillFinger = () => {
    fillFingerField(upper, finger, restFilmAt);
  };

  const relax = (sweeps: number, pressure: number) =>
    relaxFilm(film, lower, upper, free, sweeps, pressure);

  const measureVolume = () => {
    const { fill: measuredFill, volume } = measureFilmVolume(film, free, count);
    fill = measuredFill;
    return volume;
  };

  const sealedPressure = (restVolume: number) => {
    // A teased zip lets little air out; an open one lets the bag go slack.
    const base = SEALED_PRESSURE * (1 - getZipOpen() * getZipOpen());
    if (finger.amount < 0.01 || restVolume <= 0) {
      return base;
    }
    // Pressing one spot squeezes the sealed air into the rest of the bag.
    const volume = measureVolume();
    return base * clamp(1 + (2 * (restVolume - volume)) / restVolume, 0.6, 1.6);
  };

  return {
    fillFinger,
    fillObstacle,
    film,
    get fill() {
      return fill;
    },
    measureVolume,
    relax,
    restFilm,
    sealedPressure,
  };
};
