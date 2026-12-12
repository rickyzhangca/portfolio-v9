/**
 * A folded street map: one sheet of 8 x 2 panels, folded as an accordion
 * along its vertical creases and then once across the middle. This module
 * turns a moment of the open or close motion into a matrix per panel; the
 * streetmap card writes them as CSS `matrix3d` transforms.
 *
 * Coordinates are CSS px: +x right, +y down, +z toward the viewer. Matrices
 * are column-major, like `matrix3d`.
 */

export const FOLD_COLUMNS = 8;
export const FOLD_ROWS = 2;
export const PANEL_WIDTH = 120;
export const PANEL_HEIGHT = 272;
export const SHEET_WIDTH = FOLD_COLUMNS * PANEL_WIDTH;
export const SHEET_HEIGHT = FOLD_ROWS * PANEL_HEIGHT;
export const CREASES = FOLD_COLUMNS - 1;

/** Timing and geometry of the fold, tuned so each physical stage reads clearly. */
export const FOLD_PARAMS = {
  /** The cross fold opens after the booklet begins lifting (s), on its own spring. */
  crossStart: 0.12,
  crossResponse: 0.62,
  crossBounce: 0.06,
  /**
   * One continuous pull opens the accordion once the cross fold is clearly
   * readable: a half-open target in between made the creases hitch.
   */
  pullStart: 0.36,
  pullResponse: 0.68,
  pullBounce: 0.05,
  /** The creases ripple open from the top of the stack down, this far apart (s). */
  stagger: 0.045,
  /** Closing stagger keeps all creases tucked before the cross fold flips over. */
  closeStagger: 0.03,
  /** Angle (deg) an opened crease keeps: the paper remembers its folds. */
  residual: 6,
  liftResponse: 0.5,
  /** How high the sheet is held above the desk, in sheet px. */
  liftZ: 70,
  /** On a phone the booklet lies turned by this much (deg); square on a desk. */
  restTilt: -5,
  closeFoldDuration: 0.36,
  /**
   * The cross fold swings a whole row, 272 px, over: its edge travels more
   * than twice as far as an accordion panel's, so it takes longer and eases
   * gently, or it reads as a snap next to the creases.
   */
  closeCrossStart: 0.4,
  closeCrossDuration: 0.52,
  dropStart: 0.72,
  dropDuration: 0.38,
  /** The booklet hops this much of its lift as it lands. */
  dropBounce: 0.05,
  /** How quickly a half-open accordion turns toward its mean plane. */
  levelPower: 0.6,
  /** Paper thickness: folded layers stack this far apart (px). */
  thickness: 0.8,
  perspective: 2000,
} as const;

/**
 * A moment of the fold, as progress values: 0 is the folded booklet resting
 * on the desk, 1 the sheet held open. Springs can overshoot past 1.
 */
export interface FoldPose {
  /** Each crease's opening; crease i joins column i and i + 1. */
  creases: readonly number[];
  /** The cross fold's opening. */
  cross: number;
  /** How far the sheet has grown to its focused size. */
  grow: number;
  /** Height above the desk. */
  lift: number;
}

export type Matrix = readonly number[];

export const CLOSED_POSE: FoldPose = Object.freeze({
  creases: Object.freeze(new Array<number>(CREASES).fill(0)),
  cross: 0,
  grow: 0,
  lift: 0,
});

export const OPEN_POSE: FoldPose = Object.freeze({
  creases: Object.freeze(new Array<number>(CREASES).fill(1)),
  cross: 1,
  grow: 1,
  lift: 1,
});
