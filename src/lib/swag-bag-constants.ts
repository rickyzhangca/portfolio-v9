import { ZIP_PEEK_PULL } from "./swag-zip";

export const BAG_WIDTH = 180;
export const BAG_HEIGHT = 240;
export const BAG_RADIUS = 7;
/** Welded side seals, crimped. */
export const BAG_SIDE_SEAL = 8;
export const BAG_BOTTOM_SEAL = 10;
/** The knurled weld along the top edge, above the header. */
export const BAG_TOP_SEAL = 7;
/**
 * The press-to-close zip: a back track at `BAG_ZIP_Y` and a front track
 * `BAG_ZIP_GAP` below it, on a welded band `BAG_ZIP_BAND` px either side,
 * under a strip of loose header film.
 */
export const BAG_ZIP_Y = 19;
export const BAG_ZIP_GAP = 4;
export const BAG_ZIP_BAND = 2.5;
/** How far the front track parts from the back one when the zip is open. */
export const BAG_SLIT_DEPTH = 9;
/**
 * The strip above the parted front track at its widest: it is drawn under
 * the loose stickers, the rest of the bag over them.
 */
export const BAG_BACK_STRIP =
  BAG_ZIP_Y + BAG_ZIP_GAP + BAG_SLIT_DEPTH + BAG_ZIP_BAND + 2;
/** Where the zip's two halves meet, and the slit opens. */
export const BAG_ZIP_SPLIT = BAG_ZIP_Y + BAG_ZIP_GAP / 2;
/** The zip parts about this far in the middle while a pointer hovers. */
export const BAG_PEEK_OPEN = ZIP_PEEK_PULL;
/** The clear window in the metallised front. */
export const BAG_WINDOW = {
  height: 124,
  radius: 12,
  width: 148,
  x: 16,
  y: 72,
} as const;
/** A bold title on one line between the zip and the window, shrunk to fit. */
export const BAG_TITLE_SIZE = 15;
export const BAG_TITLE_BASELINE = 53;
/** Where stickers can lie: inside the seals and below the zip. */
export const BAG_POCKET = {
  bottom: BAG_HEIGHT - BAG_BOTTOM_SEAL - 1,
  left: BAG_SIDE_SEAL + 1,
  right: BAG_WIDTH - BAG_SIDE_SEAL - 1,
  top: BAG_ZIP_Y + BAG_ZIP_GAP + BAG_ZIP_BAND + 1,
} as const;

/**
 * Thick die-cut vinyl, exaggerated: a real sticker is ~0.5px, which would
 * not lift the film enough to read.
 */
export const BAG_STICKER_THICKNESS = 0.3;
/** Pile stickers on top, a jittered grid over the window; the rest lie under. */
export const TOP_LAYER_COLUMNS = 4;
export const TOP_LAYER_ROWS = 3;
/** Lower stickers spread this far past the window, under the foil. */
export const LOWER_MARGIN = 10;

/** Film grid: one cell every 3px. */
export const FILM_CELL = 3;
export const FILM_COLS = BAG_WIDTH / FILM_CELL;
export const FILM_ROWS = BAG_HEIGHT / FILM_CELL;

/** Air sealed in a closed bag, as `-Δh` in 1/px: an ~11px pillow. */
export const SEALED_PRESSURE = 0.0044;
export const OVER_RELAXATION = 1.85;
export const RELAX_SWEEPS = 10;
/** Sweeps that settle the film before the first frame. */
export const SETTLE_SWEEPS = 700;
/** Cells the pile is blurred by: how far the stiff film bridges an edge. */
export const PILE_BLUR_CELLS = 2;
/** A fingertip pressing through stiff film is a broad, soft dome. */
export const FINGER_RADIUS = 40;
export const FINGER_REACH = 56;
/** A press pushes the film this share of the way down to the back. */
export const FINGER_DEPTH = 0.45;
export const FINGER_RATE = 14;

export const SLIDE_FRICTION = 5;
export const SPIN_FRICTION = 7;
/** Packed stickers drift home slowly: the taut film herds them back. */
export const HOME_STIFFNESS = 4;
export const ENTER_STIFFNESS = 150;
export const ENTER_DAMPING = 13;
/**
 * Opening, the pile shoots up out of the window: thrown at `LEAVE_SPEED`
 * and pulled on by `LEAVE_ACCELERATION`, it empties in ~0.3s, before the
 * first DOM stickers land (they fly 0.62s), so the window does not still
 * pour while the collection lies spread on the desk.
 */
export const LEAVE_ACCELERATION = 9000;
export const LEAVE_SPEED = 420;
/**
 * The pile's delays and its flight out follow real time up to this step:
 * the bag's frames run late while a hundred DOM stickers mount or fly, and
 * at the solver's 1/30s cap the pile fell behind the DOM stickers, which
 * keep wall-clock time.
 */
export const REAL_TIME_MAX_STEP_S = 0.1;
/** Flings below this (px/s²) leave the stickers where they lie: static friction. */
export const STATIC_FRICTION_ACCELERATION = 900;
export const INERTIA_COUPLING = 0.8;
/** The whole pile sets off over this many seconds. */
export const LEAVE_SPREAD_S = 0.12;
/**
 * Closing, the window refills as the DOM stickers drop into the bag: each
 * sinks behind the front lip ~0.5s after it sets off (a 0.6s flight), and
 * they set off over ~0.25s (`swag-group-flight.ts`), so the pile slides
 * back in from 0.48s to 0.78s. Fixed at 0.55s to 1s, it was full while
 * most stickers were still in the air.
 */
export const ENTER_SPREAD_S = 0.3;
export const ENTER_DELAY_S = 0.48;
/**
 * Closing, the zip stays open until the last sticker has dropped back in
 * (here and in the DOM, ~0.85s), then a fingertip presses it shut.
 */
export const ZIP_CLOSE_HOLD_S = 0.95;

/** Settled when nothing moves more than this per frame. */
export const REST_FILM_DELTA = 0.002;
export const REST_SPEED = 0.8;

/**
 * Hovering the closed bag draws the whole pile up toward the parted zip, as
 * one, the upper layers further and sooner: every sticker rises at least
 * `PILE_LIFT_BOTTOM` px; from `PILE_REACH_FROM` up a layer covers more of
 * the way to the zip's mouth, reaching it at `PILE_PEEK_FROM`; above that
 * it comes out of the zip, the topmost showing `PILE_PEEK_OUT` of its
 * height. What is out is drawn over the back canvas (`BAG_BACK_OVERHANG`).
 */
export const PILE_LIFT_BOTTOM = 4;
export const PILE_REACH_FROM = 0.4;
export const PILE_PEEK_FROM = 0.7;
export const PILE_PEEK_OUT = 0.55;
export const PILE_LIFT_LAG = 0.3;
export const PILE_LIFT_RATE = 6;
export const PILE_LIFT_STIFFNESS = 120;
export const PILE_LIFT_DAMPING = 20;
/** The front lip's middle while the zip is parted for a hover. */
export const PEEK_MOUTH = BAG_ZIP_SPLIT + BAG_SLIT_DEPTH * BAG_PEEK_OPEN;
/** Room above the bag's top edge for stickers that come out of the zip. */
export const BAG_BACK_OVERHANG = 40;

/** Seal pushes per step, until no corner pokes through. */
export const CONFINE_PASSES = 6;
