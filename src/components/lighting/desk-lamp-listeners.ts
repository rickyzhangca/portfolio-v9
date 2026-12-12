import { createTransformCache } from "./lamp-shadows";

/** Lamp position in client px. It trails the pointer like a hand-held lamp. */
export interface LampPosition {
  x: number;
  y: number;
}

/**
 * Listeners read layout first and return writes, which run once every listener
 * has read, to avoid forcing style recalculation between reads.
 */
export type LampListener = (
  lamp: LampPosition,
  time: number,
  elapsed: number
) => (() => void) | undefined;

/** Early gathers proxies, normal draws surfaces, and late draws the plane. */
export type LampPhase = "early" | "late" | "normal";

const earlyListeners = new Set<LampListener>();
const listeners = new Set<LampListener>();
const lateListeners = new Set<LampListener>();
let ticking = false;
let transformCache = createTransformCache();

export const hasListeners = () =>
  earlyListeners.size > 0 || listeners.size > 0 || lateListeners.size > 0;

export const bucketFor = (phase: LampPhase) => {
  if (phase === "early") {
    return earlyListeners;
  }
  if (phase === "late") {
    return lateListeners;
  }
  return listeners;
};

/** Transforms measured during the current lamp frame. */
export const getFrameTransformCache = () => transformCache;
export const isTicking = () => ticking;

export const runListeners = (
  lamp: LampPosition,
  time: number,
  elapsed: number,
  syncOnly = false
) => {
  const buckets = syncOnly
    ? [earlyListeners, lateListeners]
    : [earlyListeners, listeners, lateListeners];
  transformCache = createTransformCache();
  ticking = true;
  try {
    const writes: (() => void)[] = [];
    for (const bucket of buckets) {
      for (const listener of bucket) {
        const write = listener(lamp, time, elapsed);
        if (write) {
          writes.push(write);
        }
      }
    }
    for (const write of writes) {
      write();
    }
  } finally {
    ticking = false;
  }
};
