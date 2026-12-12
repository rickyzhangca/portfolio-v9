import {
  RELAX_SWEEPS,
  SETTLE_SWEEPS,
  FINGER_RATE,
  STATIC_FRICTION_ACCELERATION,
  ZIP_CLOSE_HOLD_S,
  REST_FILM_DELTA,
  PILE_LIFT_RATE,
} from "./swag-bag-constants";
import { clamp } from "./swag-bag-math";
import type { BagSticker, BagFinger, BagSimulation } from "./swag-bag-types";
import { zipGapAtIn } from "./swag-bag-confine";
import { createFilmSolver } from "./swag-bag-film-solver";
import {
  createBagStickers,
  getStickerRestY,
  isBagStickerMoving,
  setStickersOpen,
} from "./swag-bag-stickers";
import { stepBagSticker, toRealStep } from "./swag-bag-sticker-step";
import { createZip, ZIP_OPEN_PULL, ZIP_PEEK_PULL } from "./swag-zip";

/**
 * Builds the bag's pile, one sticker per aspect ratio (width / height) given,
 * each picture once, and settles the film over it.
 */
export const createBagSimulation = (
  aspects: readonly number[],
  { open = false }: { open?: boolean } = {}
): BagSimulation => {
  const stickers = createBagStickers(aspects, open);

  const finger: BagFinger = { amount: 0, x: 0, y: 0 };
  let fingerTarget = 0;
  let isOpen = open;
  let isPeeking = false;
  /** How far the pile is drawn up toward the zip, 0..1, and its target. */
  let pileLift = 0;
  let pileLiftTarget = 0;
  const lastImage = Math.max(stickers.length - 1, 1);
  const restYOf = (sticker: BagSticker) =>
    getStickerRestY(sticker, pileLift, lastImage);
  const zip = createZip(open ? ZIP_OPEN_PULL : 0);
  let zipOpen = zip.open;
  const zipGapAt = (x: number) => zipGapAtIn(zip.profile, x);
  let accelerationX = 0;
  let accelerationY = 0;
  let stickersVersion = 0;
  let filmDelta = Number.POSITIVE_INFINITY;
  let restVolume = -1;
  let isSettled = false;

  const solver = createFilmSolver(stickers, finger, () => zipOpen, zipGapAt);
  const { fillFinger, fillObstacle, film, measureVolume, relax, restFilm } =
    solver;

  const sealedPressure = () => solver.sealedPressure(restVolume);

  const stepSticker = (sticker: BagSticker, dt: number, realDt: number) =>
    stepBagSticker(
      sticker,
      dt,
      accelerationX,
      accelerationY,
      pileLift,
      pileLiftTarget,
      restYOf,
      realDt
    );

  const isStickerMoving = (sticker: BagSticker) =>
    isBagStickerMoving(sticker, restYOf);

  let zipHold = 0;
  const updateZipTarget = () => {
    if (isOpen || zipHold > 0) {
      zip.setPull(ZIP_OPEN_PULL);
    } else {
      zip.setPull(isPeeking ? ZIP_PEEK_PULL : 0);
    }
  };

  const simulation: BagSimulation = {
    film,
    get fill() {
      return solver.fill;
    },
    finger,
    isActive: () => !isSettled,
    setAcceleration: (ax, ay) => {
      accelerationX = ax;
      accelerationY = ay;
      if (Math.hypot(ax, ay) > STATIC_FRICTION_ACCELERATION) {
        isSettled = false;
      }
    },
    setFinger: (x, y, target) => {
      finger.x = x;
      finger.y = y;
      fingerTarget = target;
      isSettled = false;
    },
    setOpen: (next, { immediate = false } = {}) => {
      if (next) {
        pileLiftTarget = 0;
      }
      zipHold = !next && isOpen && !immediate ? ZIP_CLOSE_HOLD_S : 0;
      isOpen = next;
      updateZipTarget();
      setStickersOpen(stickers, next, immediate);
      if (immediate) {
        zip.jump(next ? ZIP_OPEN_PULL : 0);
        zipOpen = zip.open;
        fillObstacle();
        relax(SETTLE_SWEEPS, sealedPressure());
        measureVolume();
        stickersVersion += 1;
      }
      isSettled = false;
    },
    setPeek: (peek) => {
      if (peek === isPeeking) {
        return;
      }
      isPeeking = peek;
      updateZipTarget();
      pileLiftTarget = peek && !isOpen ? 1 : 0;
      isSettled = false;
    },
    step: (rawDt) => {
      const dt = clamp(rawDt, 0, 1 / 30);
      if (dt <= 0) {
        return;
      }
      finger.amount +=
        (fingerTarget - finger.amount) * (1 - Math.exp(-dt * FINGER_RATE));
      if (Math.abs(fingerTarget - finger.amount) < 0.002) {
        finger.amount = fingerTarget;
      }
      if (pileLift !== pileLiftTarget) {
        pileLift +=
          (pileLiftTarget - pileLift) * (1 - Math.exp(-dt * PILE_LIFT_RATE));
        if (Math.abs(pileLiftTarget - pileLift) < 0.002) {
          pileLift = pileLiftTarget;
        }
      }
      if (zipHold > 0) {
        zipHold -= toRealStep(rawDt, dt);
        if (zipHold <= 0) {
          zipHold = 0;
          updateZipTarget();
        }
      }
      zip.step(dt);
      zipOpen = zip.open;
      let moved = false;
      for (const sticker of stickers) {
        moved = stepSticker(sticker, dt, rawDt) || moved;
      }
      accelerationX = 0;
      accelerationY = 0;
      if (moved) {
        stickersVersion += 1;
      }
      fillObstacle();
      fillFinger();
      filmDelta = relax(RELAX_SWEEPS, sealedPressure());
      const volume = measureVolume();
      if (finger.amount < 0.01) {
        restVolume = volume;
        restFilm.set(film);
      }
      isSettled =
        filmDelta < REST_FILM_DELTA &&
        !moved &&
        !stickers.some(isStickerMoving) &&
        finger.amount === fingerTarget &&
        !zip.isActive() &&
        zipHold === 0 &&
        pileLift === pileLiftTarget;
    },
    stickers,
    get stickersVersion() {
      return stickersVersion;
    },
    get zipOpen() {
      return zipOpen;
    },
    zipProfile: zip.profile,
    get zipSlider() {
      return zip.slider;
    },
  };

  fillObstacle();
  relax(SETTLE_SWEEPS, sealedPressure());
  restVolume = measureVolume();
  restFilm.set(film);
  return simulation;
};
