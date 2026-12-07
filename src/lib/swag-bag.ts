/**
 * The silver zip pouch that holds the swag collection: its die-cut outline,
 * the stickers lying loose inside and the front film puffed over them.
 *
 * The bag is sealed with air in it, not vacuum packed: the front is a stiff
 * membrane welded to the back along the seals and the zip, puffed into a
 * pillow that floats over the pile. A hundred stickers spread over the back
 * make a layer about a millimetre thick, a px or two at this size, so the
 * pile barely lifts the film and never prints through it. It is solved as
 * an obstacle problem, projected successive over-relaxation of
 * `-Δh = pressure` with `pile <= h <= fingertip`. Stickers are 2D rigid
 * cards that slide on the back panel: thrown about when the bag is flung,
 * and poured out of (and back into) the zip.
 *
 * All lengths are the bag's local CSS px. Pure and DOM-free: the WebGL
 * renderer and `SwagGroup` both read it.
 */

import {
  createZip,
  sampleZipProfile,
  ZIP_OPEN_PULL,
  ZIP_PEEK_PULL,
} from "./swag-zip";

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
const TOP_LAYER_COLUMNS = 4;
const TOP_LAYER_ROWS = 3;
/** Lower stickers spread this far past the window, under the foil. */
const LOWER_MARGIN = 10;

/** Film grid: one cell every 3px. */
export const FILM_CELL = 3;
export const FILM_COLS = BAG_WIDTH / FILM_CELL;
export const FILM_ROWS = BAG_HEIGHT / FILM_CELL;

/** Air sealed in a closed bag, as `-Δh` in 1/px: an ~11px pillow. */
const SEALED_PRESSURE = 0.0044;
const OVER_RELAXATION = 1.85;
const RELAX_SWEEPS = 10;
/** Sweeps that settle the film before the first frame. */
const SETTLE_SWEEPS = 700;
/** Cells the pile is blurred by: how far the stiff film bridges an edge. */
const PILE_BLUR_CELLS = 2;
/** A fingertip pressing through stiff film is a broad, soft dome. */
const FINGER_RADIUS = 40;
const FINGER_REACH = 56;
/** A press pushes the film this share of the way down to the back. */
const FINGER_DEPTH = 0.45;
const FINGER_RATE = 14;

const SLIDE_FRICTION = 5;
const SPIN_FRICTION = 7;
/** Packed stickers drift home slowly: the taut film herds them back. */
const HOME_STIFFNESS = 4;
const ENTER_STIFFNESS = 150;
const ENTER_DAMPING = 13;
const LEAVE_ACCELERATION = 3400;
/** Flings below this (px/s²) leave the stickers where they lie: static friction. */
const STATIC_FRICTION_ACCELERATION = 900;
const INERTIA_COUPLING = 0.8;
/** The whole pile leaves (or drops back in) over this many seconds. */
const LEAVE_SPREAD_S = 0.4;
const ENTER_SPREAD_S = 0.45;
/** Closing waits for the loose stickers to fly back over the mouth. */
const ENTER_DELAY_S = 0.55;
/**
 * Closing, the zip stays open until the last sticker has dropped back in
 * (here and in the DOM, ~1s), then a fingertip presses it shut.
 */
const ZIP_CLOSE_HOLD_S = 1.05;

/** Settled when nothing moves more than this per frame. */
const REST_FILM_DELTA = 0.002;
const REST_SPEED = 0.8;

export type BagStickerPhase = "entering" | "in" | "leaving" | "out";

/**
 * Hovering the closed bag draws the whole pile up toward the parted zip, as
 * one, the upper layers further and sooner: every sticker rises at least
 * `PILE_LIFT_BOTTOM` px; from `PILE_REACH_FROM` up a layer covers more of
 * the way to the zip's mouth, reaching it at `PILE_PEEK_FROM`; above that
 * it comes out of the zip, the topmost showing `PILE_PEEK_OUT` of its
 * height. What is out is drawn over the back canvas (`BAG_BACK_OVERHANG`).
 */
const PILE_LIFT_BOTTOM = 4;
const PILE_REACH_FROM = 0.4;
const PILE_PEEK_FROM = 0.7;
const PILE_PEEK_OUT = 0.55;
const PILE_LIFT_LAG = 0.3;
const PILE_LIFT_RATE = 6;
const PILE_LIFT_STIFFNESS = 120;
const PILE_LIFT_DAMPING = 20;
/** The front lip's middle while the zip is parted for a hover. */
const PEEK_MOUTH = BAG_ZIP_SPLIT + BAG_SLIT_DEPTH * BAG_PEEK_OPEN;
/** Room above the bag's top edge for stickers that come out of the zip. */
export const BAG_BACK_OVERHANG = 40;

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * How far a pile sticker (its top `top` px down the bag, `height` tall, at
 * `layer` 0 bottom .. 1 top) rises while the bag is hovered.
 */
export const getPileLift = (top: number, height: number, layer: number) => {
  const toMouth = Math.max(0, top - PEEK_MOUTH);
  const reach = smoothstep(PILE_REACH_FROM, PILE_PEEK_FROM, layer);
  const out =
    clamp((layer - PILE_PEEK_FROM) / (1 - PILE_PEEK_FROM), 0, 1) *
    PILE_PEEK_OUT *
    height;
  return Math.max(PILE_LIFT_BOTTOM, toMouth * reach) + out;
};

export interface BagSticker {
  angle: number;
  /** Seconds before it starts leaving or entering. */
  delay: number;
  halfHeight: number;
  halfWidth: number;
  home: { angle: number; x: number; y: number };
  /** Which sticker picture it shows: pile copies repeat the pictures. */
  image: number;
  phase: BagStickerPhase;
  va: number;
  vx: number;
  vy: number;
  x: number;
  y: number;
}

export interface BagFinger {
  /** 0 lifted, ~0.5 hovering, 1 pressed. */
  amount: number;
  x: number;
  y: number;
}

export interface BagPileSlot {
  angle: number;
  /** Sticker height in px; widths follow each picture. */
  height: number;
  x: number;
  y: number;
}

/** Seal pushes per step, until no corner pokes through. */
const CONFINE_PASSES = 6;

const degrees = (value: number) => (value * Math.PI) / 180;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** A small deterministic PRNG, so the pile packs the same way every visit. */
const createRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return (state - 1) / 2_147_483_646;
  };
};

/**
 * Where the pile's stickers lie, bottom first: one of each picture, never a
 * repeat. The top layer covers the window in a loose grid; the rest lie
 * scattered under it, some reaching under the foil.
 */
const createPileSlots = (count: number) => {
  const random = createRandom(20_251_206);
  const topCount = Math.min(count, TOP_LAYER_COLUMNS * TOP_LAYER_ROWS);
  const lowerCount = count - topCount;
  const lower: BagPileSlot[] = [];
  const left = BAG_WINDOW.x - LOWER_MARGIN;
  const top = BAG_WINDOW.y - LOWER_MARGIN;
  for (let index = 0; index < lowerCount; index += 1) {
    lower.push({
      angle: (random() * 2 - 1) * 34,
      height: 48 + random() * 12,
      x: left + random() * (BAG_WINDOW.width + LOWER_MARGIN * 2),
      y: top + random() * (BAG_WINDOW.height + LOWER_MARGIN * 2),
    });
  }
  const upper: BagPileSlot[] = [];
  const cellWidth = BAG_WINDOW.width / TOP_LAYER_COLUMNS;
  const cellHeight = BAG_WINDOW.height / TOP_LAYER_ROWS;
  for (let cell = 0; cell < TOP_LAYER_COLUMNS * TOP_LAYER_ROWS; cell += 1) {
    const col = cell % TOP_LAYER_COLUMNS;
    const row = Math.floor(cell / TOP_LAYER_COLUMNS);
    upper.push({
      angle: (random() * 2 - 1) * 24,
      height: 50 + random() * 10,
      x: BAG_WINDOW.x + (col + 0.5 + (random() - 0.5) * 0.45) * cellWidth,
      y: BAG_WINDOW.y + (row + 0.5 + (random() - 0.5) * 0.4) * cellHeight,
    });
  }
  // Shuffle the top layer, so overlaps run every which way.
  for (let index = upper.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    const swap = upper[index];
    const with_ = upper[other];
    if (swap && with_) {
      upper[index] = with_;
      upper[other] = swap;
    }
  }
  return [...lower, ...upper.slice(0, topCount)];
};

const pileSlots = new Map<number, BagPileSlot[]>();

/** Where each of `count` pile stickers lies when packed, bottom first. */
export const getBagPileSlots = (count: number): readonly BagPileSlot[] => {
  let slots = pileSlots.get(count);
  if (!slots) {
    slots = createPileSlots(count);
    pileSlots.set(count, slots);
  }
  return slots;
};

/**
 * Where a loose sticker crosses the mouth on its way out of the bag (or back
 * in): its centre along the zip, kept clear of the seals, and a slight turn.
 */
export const getBagMouthPose = (index: number) => {
  const random = createRandom(7919 * (index + 1));
  random();
  return {
    angle: (random() * 2 - 1) * 9,
    x: BAG_WIDTH / 2 + (random() * 2 - 1) * 28,
  };
};

/** How far the zip has parted at `x` (0..1 of the slit's depth). */
const zipGapAtIn = (profile: ArrayLike<number>, x: number) =>
  sampleZipProfile(
    profile,
    (x - BAG_SIDE_SEAL) / (BAG_WIDTH - 2 * BAG_SIDE_SEAL)
  );

/** Whether a film cell can lift: inside the seals, below the zip. */
const isFreeCell = (x: number, y: number) =>
  x > BAG_SIDE_SEAL &&
  x < BAG_WIDTH - BAG_SIDE_SEAL &&
  y > BAG_ZIP_Y + BAG_ZIP_GAP + BAG_ZIP_BAND &&
  y < BAG_HEIGHT - BAG_BOTTOM_SEAL;

const cornersOf = (sticker: BagSticker) => {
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

const isStickerVisible = (sticker: BagSticker) =>
  sticker.phase === "in" ||
  sticker.phase === "leaving" ||
  (sticker.phase === "entering" && sticker.delay <= 0);

/** Box blur along rows then columns, `passes` times: a cheap Gaussian. */
const blurField = (
  field: Float32Array,
  scratch: Float32Array,
  radius: number,
  passes: number
) => {
  const width = 2 * radius + 1;
  for (let pass = 0; pass < passes; pass += 1) {
    for (let row = 0; row < FILM_ROWS; row += 1) {
      const start = row * FILM_COLS;
      for (let col = 0; col < FILM_COLS; col += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          sum += field[start + clamp(col + k, 0, FILM_COLS - 1)] ?? 0;
        }
        scratch[start + col] = sum / width;
      }
    }
    for (let col = 0; col < FILM_COLS; col += 1) {
      for (let row = 0; row < FILM_ROWS; row += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          sum +=
            scratch[clamp(row + k, 0, FILM_ROWS - 1) * FILM_COLS + col] ?? 0;
        }
        field[row * FILM_COLS + col] = sum / width;
      }
    }
  }
};

export interface BagSimulation {
  /** Film height per cell, row-major from the top-left, in px. */
  readonly film: Float32Array;
  /** Mean film height over the pocket: how full the bag looks. */
  readonly fill: number;
  readonly finger: BagFinger;
  /** Whether anything still moves; the caller may sleep when it is false. */
  isActive: () => boolean;
  /** The bag's own acceleration on the desk, local px/s², for one step. */
  setAcceleration: (ax: number, ay: number) => void;
  setFinger: (x: number, y: number, target: number) => void;
  /** Pours the stickers out of the zip (true) or back in (false). */
  setOpen: (open: boolean, options?: { immediate?: boolean }) => void;
  /** Parts the closed zip a little, as a hovering pointer teases it open. */
  setPeek: (peek: boolean) => void;
  step: (dt: number) => void;
  readonly stickers: readonly BagSticker[];
  /** Bumps whenever a sticker moves, so the renderer redraws its pile. */
  readonly stickersVersion: number;
  /** The furthest the zip has parted: 0 zipped shut, 1 wide open. */
  readonly zipOpen: number;
  /** How far each zip segment has parted, end to end (see `swag-zip`). */
  readonly zipProfile: Float32Array;
  /** Where the closing fingertip is along the zip (0..1), or -1. */
  readonly zipSlider: number;
}

/**
 * Builds the bag's pile, one sticker per aspect ratio (width / height) given,
 * each picture once, and settles the film over it.
 */
export const createBagSimulation = (
  aspects: readonly number[],
  { open = false }: { open?: boolean } = {}
): BagSimulation => {
  const count = FILM_COLS * FILM_ROWS;
  const film = new Float32Array(count);
  const lower = new Float32Array(count);
  const scratch = new Float32Array(count);
  const upper = new Float32Array(count).fill(Number.POSITIVE_INFINITY);
  const free = new Uint8Array(count);
  for (let row = 0; row < FILM_ROWS; row += 1) {
    for (let col = 0; col < FILM_COLS; col += 1) {
      const x = (col + 0.5) * FILM_CELL;
      const y = (row + 0.5) * FILM_CELL;
      free[row * FILM_COLS + col] = isFreeCell(x, y) ? 1 : 0;
    }
  }

  const slots = getBagPileSlots(aspects.length);
  const stickers: BagSticker[] = slots.map((slot, image) => {
    const aspect = aspects[image] ?? 1;
    const halfHeight = slot.height / 2;
    const halfWidth = (slot.height * clamp(aspect, 0.6, 1.6)) / 2;
    const sticker: BagSticker = {
      angle: degrees(slot.angle),
      delay: 0,
      halfHeight,
      halfWidth,
      home: { angle: degrees(slot.angle), x: slot.x, y: slot.y },
      image,
      phase: open ? "out" : "in",
      va: 0,
      vx: 0,
      vy: 0,
      x: slot.x,
      y: slot.y,
    };
    for (let pass = 0; pass < 24; pass += 1) {
      if (!confineSticker(sticker)) {
        break;
      }
    }
    sticker.home = { angle: sticker.angle, x: sticker.x, y: sticker.y };
    return sticker;
  });

  const finger: BagFinger = { amount: 0, x: 0, y: 0 };
  let fingerTarget = 0;
  let isOpen = open;
  let isPeeking = false;
  /** How far the pile is drawn up toward the zip, 0..1, and its target. */
  let pileLift = 0;
  let pileLiftTarget = 0;
  const lastImage = Math.max(stickers.length - 1, 1);
  /** Where a packed sticker rests now: home, drawn up while hovered. */
  const restYOf = (sticker: BagSticker) => {
    if (pileLift <= 0) {
      return sticker.home.y;
    }
    const layer = sticker.image / lastImage;
    const share = clamp(
      (pileLift - (1 - layer) * PILE_LIFT_LAG) / (1 - PILE_LIFT_LAG),
      0,
      1
    );
    const lift = getPileLift(
      sticker.home.y - sticker.halfHeight,
      sticker.halfHeight * 2,
      layer
    );
    return sticker.home.y - lift * share * share * (3 - 2 * share);
  };
  const zip = createZip(open ? ZIP_OPEN_PULL : 0);
  let zipOpen = zip.open;
  const zipGapAt = (x: number) => zipGapAtIn(zip.profile, x);
  let accelerationX = 0;
  let accelerationY = 0;
  let stickersVersion = 0;
  let filmDelta = Number.POSITIVE_INFINITY;
  let restVolume = -1;
  let fill = 0;
  let isSettled = false;

  const fillObstacle = () => {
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

  // The film as it rests untouched: a fingertip dents it from there.
  const restFilm = new Float32Array(count);
  const restFilmAt = (x: number, y: number) => {
    const col = clamp(Math.floor(x / FILM_CELL), 0, FILM_COLS - 1);
    const row = clamp(Math.floor(y / FILM_CELL), 0, FILM_ROWS - 1);
    return restFilm[row * FILM_COLS + col] ?? 0;
  };

  const fillFinger = () => {
    upper.fill(Number.POSITIVE_INFINITY);
    if (finger.amount < 0.01) {
      return;
    }
    // A press pushes the film part of the way down into the pillow.
    const rest = restFilmAt(finger.x, finger.y);
    const fingerFloor = rest * (1 - finger.amount * FINGER_DEPTH);
    const minCol = Math.max(
      0,
      Math.floor((finger.x - FINGER_REACH) / FILM_CELL)
    );
    const maxCol = Math.min(
      FILM_COLS - 1,
      Math.ceil((finger.x + FINGER_REACH) / FILM_CELL)
    );
    const minRow = Math.max(
      0,
      Math.floor((finger.y - FINGER_REACH) / FILM_CELL)
    );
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

  const relax = (sweeps: number, pressure: number) => {
    const source = pressure * FILM_CELL * FILM_CELL;
    let maxDelta = 0;
    for (let sweep = 0; sweep < sweeps; sweep += 1) {
      for (let color = 0; color < 2; color += 1) {
        for (let row = 1; row < FILM_ROWS - 1; row += 1) {
          const rowStart = row * FILM_COLS;
          for (
            let col = 1 + ((row + color) % 2);
            col < FILM_COLS - 1;
            col += 2
          ) {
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

  const measureVolume = () => {
    let volume = 0;
    let cells = 0;
    for (let index = 0; index < count; index += 1) {
      if (free[index]) {
        volume += film[index] ?? 0;
        cells += 1;
      }
    }
    fill = cells > 0 ? volume / cells : 0;
    return volume;
  };

  const sealedPressure = () => {
    // A teased zip lets little air out; an open one lets the bag go slack.
    const base = SEALED_PRESSURE * (1 - zipOpen * zipOpen);
    if (finger.amount < 0.01 || restVolume <= 0) {
      return base;
    }
    // Pressing one spot squeezes the sealed air into the rest of the bag.
    const volume = measureVolume();
    return base * clamp(1 + (2 * (restVolume - volume)) / restVolume, 0.6, 1.6);
  };

  const stepSticker = (sticker: BagSticker, dt: number) => {
    if (sticker.phase === "out") {
      return false;
    }
    if (sticker.delay > 0) {
      sticker.delay = Math.max(0, sticker.delay - dt);
      return sticker.phase === "entering" && sticker.delay === 0;
    }
    const before = sticker.x + sticker.y + sticker.angle * 40;
    if (sticker.phase === "leaving") {
      sticker.vy -= LEAVE_ACCELERATION * dt;
      // Out through the zip, toward the middle.
      sticker.vx += (BAG_WIDTH / 2 - sticker.x) * 6 * dt;
      sticker.va *= Math.exp(-dt * SPIN_FRICTION);
      sticker.x += sticker.vx * dt;
      sticker.y += sticker.vy * dt;
      sticker.angle += sticker.va * dt;
      // Gone under the foil above the window, on its way out of the zip.
      if (sticker.y + sticker.halfHeight < BAG_POCKET.top) {
        sticker.phase = "out";
        sticker.vx = 0;
        sticker.vy = 0;
        sticker.va = 0;
      }
      return true;
    }
    const isLifting =
      sticker.phase === "in" && (pileLift > 0 || pileLiftTarget > 0);
    let stiffness = HOME_STIFFNESS;
    let friction = SLIDE_FRICTION;
    if (sticker.phase === "entering") {
      stiffness = ENTER_STIFFNESS;
      friction = ENTER_DAMPING;
    } else if (isLifting) {
      stiffness = PILE_LIFT_STIFFNESS;
      friction = PILE_LIFT_DAMPING;
    }
    const restY = sticker.phase === "in" ? restYOf(sticker) : sticker.home.y;
    let ax = (sticker.home.x - sticker.x) * stiffness;
    let ay = (restY - sticker.y) * stiffness;
    if (sticker.phase === "in") {
      // A flung bag slides the pile once it beats the stickers' grip.
      const magnitude = Math.hypot(accelerationX, accelerationY);
      if (magnitude > STATIC_FRICTION_ACCELERATION) {
        const scale =
          ((magnitude - STATIC_FRICTION_ACCELERATION) / magnitude) *
          INERTIA_COUPLING;
        ax -= accelerationX * scale;
        ay -= accelerationY * scale;
      }
    }
    sticker.vx = (sticker.vx + ax * dt) * Math.exp(-dt * friction);
    sticker.vy = (sticker.vy + ay * dt) * Math.exp(-dt * friction);
    sticker.va =
      (sticker.va + (sticker.home.angle - sticker.angle) * stiffness * dt) *
      Math.exp(-dt * (friction + SPIN_FRICTION));
    sticker.x += sticker.vx * dt;
    sticker.y += sticker.vy * dt;
    sticker.angle += sticker.va * dt;
    const isBelowMouth = sticker.y - sticker.halfHeight > BAG_POCKET.top;
    // A packed sticker keeps below the zip, unless it is drawn out of it or
    // on its way back in.
    const keepsInside =
      sticker.phase === "in" &&
      restY - sticker.halfHeight * 1.2 > BAG_POCKET.top &&
      Math.min(...cornersOf(sticker).map((corner) => corner.y)) >
        BAG_POCKET.top - 0.5;
    // A few passes: a hard fling can push a corner well into a seal.
    for (let pass = 0; pass < CONFINE_PASSES; pass += 1) {
      if (
        !confineSticker(
          sticker,
          sticker.phase === "in" ? keepsInside : isBelowMouth
        )
      ) {
        break;
      }
    }
    if (
      sticker.phase === "entering" &&
      Math.hypot(sticker.x - sticker.home.x, sticker.y - sticker.home.y) <
        0.6 &&
      Math.hypot(sticker.vx, sticker.vy) < 6
    ) {
      sticker.phase = "in";
    }
    if (
      Math.hypot(sticker.vx, sticker.vy) < REST_SPEED &&
      Math.abs(sticker.va) < 0.01 &&
      Math.abs(sticker.home.x - sticker.x) < 0.05 &&
      Math.abs(restY - sticker.y) < 0.05
    ) {
      sticker.vx = 0;
      sticker.vy = 0;
      sticker.va = 0;
    }
    return Math.abs(sticker.x + sticker.y + sticker.angle * 40 - before) > 1e-3;
  };

  const isStickerMoving = (sticker: BagSticker) =>
    sticker.phase === "leaving" ||
    sticker.phase === "entering" ||
    Math.hypot(sticker.vx, sticker.vy) >= REST_SPEED ||
    Math.abs(sticker.va) >= 0.01 ||
    (sticker.phase === "in" &&
      Math.hypot(sticker.home.x - sticker.x, restYOf(sticker) - sticker.y) >
        0.05);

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
      return fill;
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
      const total = Math.max(stickers.length - 1, 1);
      stickers.forEach((sticker, index) => {
        // The top of the pile leaves first, the bottom comes back first.
        const order = index / total;
        if (next && sticker.phase !== "out") {
          sticker.phase = immediate ? "out" : "leaving";
          sticker.delay = immediate ? 0 : (1 - order) * LEAVE_SPREAD_S;
          sticker.vy = Math.min(sticker.vy, -60);
        } else if (!next && sticker.phase !== "in") {
          if (immediate) {
            sticker.phase = "in";
            sticker.x = sticker.home.x;
            sticker.y = sticker.home.y;
            sticker.angle = sticker.home.angle;
            sticker.vx = 0;
            sticker.vy = 0;
            sticker.va = 0;
            sticker.delay = 0;
            return;
          }
          // Back in through the zip, sliding down under the foil into view.
          sticker.phase = "entering";
          sticker.delay = ENTER_DELAY_S + order * ENTER_SPREAD_S;
          sticker.x = sticker.home.x + (BAG_WIDTH / 2 - sticker.home.x) * 0.35;
          sticker.y = BAG_POCKET.top - sticker.halfHeight * 0.4;
          sticker.angle = sticker.home.angle * 0.4;
          sticker.vx = 0;
          sticker.vy = 260;
          sticker.va = 0;
        }
      });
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
        zipHold -= dt;
        if (zipHold <= 0) {
          zipHold = 0;
          updateZipTarget();
        }
      }
      zip.step(dt);
      zipOpen = zip.open;
      let moved = false;
      for (const sticker of stickers) {
        moved = stepSticker(sticker, dt) || moved;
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

/** Stickers that show in the bag right now, bottom of the pile first. */
export const getVisibleBagStickers = (stickers: readonly BagSticker[]) =>
  stickers.filter(isStickerVisible);
