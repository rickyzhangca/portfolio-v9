import { isLampCatchingUp, type LampPosition, wakeLamp } from "./desk-lamp";
import { withGpuFrame } from "./gpu-frame";
import {
  BUDGET_GROWTH,
  BUDGET_GROWTH_NEAR_CEILING,
  CEILING_DISPROVED,
  INITIAL_PIXEL_BUDGET,
  INTERVAL_FALL,
  INTERVAL_RISE,
  LATE_AGAIN_MS,
  LATE_FRAME,
  MAX_FRAME_GAP_MS,
  MAX_PIXEL_BUDGET,
  MIN_DISPLAY_INTERVAL_MS,
  MIN_PIXEL_BUDGET,
  MOTION_REST_MS,
  MOTION_SPEED,
  NEAR_CEILING,
  SATURATED_SHARE,
} from "./lit-surface-constants";
import type { PendingDraw } from "./lit-surface-types";

const pending = new Map<object, PendingDraw>();
const sideDraws = new Map<object, () => void>();
let flushQueued = false;
let pixelBudget = INITIAL_PIXEL_BUDGET;
/** The budget the last late frame ran at. */
let ceiling = MAX_PIXEL_BUDGET;
/** Whether the last frame left surfaces waiting for budget. */
let budgetSpent = false;
/**
 * Backing pixels the last frame redrew into canvases it already had. Draws
 * that allocate theirs are budgeted but teach nothing about the limit: the
 * entrance allocates every canvas on the desk in a few frames, which ran
 * late and left the ceiling at a quarter of what the GPU then redrew on time.
 */
let pixelsDrawn = 0;
let surfacesDrawn = 0;
/** When a frame that was drawing near its budget last ran late. */
let lateAt = Number.NEGATIVE_INFINITY;
let frameTime = 0;
/** The display's frame interval: adapts smoothly, ignoring sub-vsync jitter. */
let frameInterval = 0;
/** The lamp at the last frame, to measure its speed. */
let lastLamp: LampPosition | null = null;
/** Frame time until which the lamp counts as moving fast. */
let movingUntil = 0;

/**
 * Adjusts the draw budget and the lamp's motion once per frame, from the
 * lamp's frame timestamp and position.
 */
export const paceFrame = (time: number, lamp: LampPosition) => {
  if (time === frameTime) {
    return;
  }
  const interval = time - frameTime;
  frameTime = time;
  const previous = lastLamp;
  lastLamp = { x: lamp.x, y: lamp.y };
  if (interval <= 0 || interval > MAX_FRAME_GAP_MS) {
    pixelsDrawn = 0;
    surfacesDrawn = 0;
    budgetSpent = false;
    return;
  }
  if (interval < MIN_DISPLAY_INTERVAL_MS) {
    pixelsDrawn = 0;
    surfacesDrawn = 0;
    budgetSpent = false;
    return;
  }
  // Resolution drops only when a fast lamp leaves surfaces waiting for
  // budget, and then holds until the lamp slows. Dropped on speed alone,
  // every soft surface was redrawn sharp again 150ms after any quick move of
  // the pointer, a visible snap across the desk, on GPUs that had kept up at
  // full resolution all along.
  if (
    previous &&
    !isLampCatchingUp() &&
    (Math.hypot(lamp.x - previous.x, lamp.y - previous.y) / interval) * 1000 >
      MOTION_SPEED &&
    (budgetSpent || time < movingUntil)
  ) {
    movingUntil = time + MOTION_REST_MS;
  }
  if (frameInterval === 0) {
    frameInterval = interval;
  } else if (interval < frameInterval) {
    const clamped = Math.max(interval, frameInterval * 0.8);
    frameInterval += (clamped - frameInterval) * INTERVAL_FALL;
  } else {
    frameInterval += (interval - frameInterval) * INTERVAL_RISE;
  }
  const wasLate = interval > frameInterval * LATE_FRAME;
  if (wasLate) {
    if (surfacesDrawn > 1 && pixelsDrawn >= pixelBudget * SATURATED_SHARE) {
      // One late frame is not a limit: the first frame of a quick move ran
      // late at 2.2 million pixels on a GPU that then drew as many for
      // seconds on time. A second within `LATE_AGAIN_MS` is.
      if (time - lateAt < LATE_AGAIN_MS) {
        ceiling = pixelBudget;
        pixelBudget = Math.max(MIN_PIXEL_BUDGET, pixelBudget / 2);
        lateAt = Number.NEGATIVE_INFINITY;
      } else {
        lateAt = time;
      }
    }
  } else if (budgetSpent) {
    const growth =
      pixelBudget < ceiling * NEAR_CEILING
        ? BUDGET_GROWTH
        : BUDGET_GROWTH_NEAR_CEILING;
    pixelBudget = Math.min(MAX_PIXEL_BUDGET, pixelBudget * (1 + growth));
    if (pixelBudget > ceiling * CEILING_DISPROVED) {
      ceiling = MAX_PIXEL_BUDGET;
    }
  }
  pixelsDrawn = 0;
  surfacesDrawn = 0;
  budgetSpent = false;
};

// Runs after every lamp listener of this frame has queued its redraw. The
// first surface always draws, so one larger than the budget is not stuck.
const flushDraws = () => {
  flushQueued = false;
  const queue = [...pending.entries()].sort(
    (a, b) => b[1].staleness - a[1].staleness || a[1].since - b[1].since
  );
  const extra = [...sideDraws.values()];
  sideDraws.clear();
  let spent = 0;
  let redrawn = 0;
  let drawn = 0;
  withGpuFrame(() => {
    for (const run of extra) {
      run();
    }
    for (const [owner, entry] of queue) {
      if (drawn > 0 && spent + entry.pixels > pixelBudget) {
        budgetSpent = true;
        wakeLamp();
        return;
      }
      pending.delete(owner);
      entry.draw();
      spent += entry.pixels;
      if (!entry.allocates) {
        redrawn += entry.pixels;
      }
      drawn += 1;
    }
  });
  pixelsDrawn += redrawn;
  surfacesDrawn += drawn;
};

/**
 * Joins this frame's shared `withGpuFrame` command encoder (used by
 * DeskShadowPlane so the whole desk submits once per frame).
 */
export const enqueueGpuDraw = (owner: object, draw: () => void) => {
  sideDraws.set(owner, draw);
  if (!flushQueued) {
    flushQueued = true;
    queueMicrotask(flushDraws);
  }
};

export const cancelGpuDraw = (owner: object) => {
  sideDraws.delete(owner);
};

export const requestDraw = (
  owner: object,
  draw: () => void,
  staleness: number,
  pixels: number,
  allocates: boolean
) => {
  pending.set(owner, {
    allocates,
    draw,
    pixels,
    since: pending.get(owner)?.since ?? performance.now(),
    staleness,
  });
  if (!flushQueued) {
    flushQueued = true;
    queueMicrotask(flushDraws);
  }
};

/** Drops the owner's waiting draw, if any. */
export const cancelPendingDraw = (owner: object) => {
  pending.delete(owner);
};

/** Whether the lamp, as of the last paced frame, is moving fast. */
export const isLampMovingFast = () => frameTime < movingUntil;

/** Whether the lamp counts as moving fast at the given frame time. */
export const isLampMovingFastAt = (time: number) => time < movingUntil;
