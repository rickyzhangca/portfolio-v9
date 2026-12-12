export const ZIP_SEGMENTS = 40;

/** How hard the fingers pull for a peek, and to open the bag. */
export const ZIP_PEEK_PULL = 0.5;
export const ZIP_OPEN_PULL = 1;

/** Width of the fingers' pull along the zip, as a share of its length. */
export const PULL_WIDTH = 0.3;
/** A segment pops once the pull on it beats this share of its grip. */
export const GRIP = 0.16;
/** Grips vary by this much, segment to segment. */
export const GRIP_SPREAD = 0.15;
/**
 * An open neighbour passes on this share of the pull, once it has parted
 * `CRACK_GAP`: enough to beat any grip at a peek's pull.
 */
export const NEIGHBOUR_LOAD = 0.5;
export const CRACK_GAP = 0.05;
export const POP_KICK = 3.2;
/** Unlatched film springs back to a slight gape of its own. */
export const REST_GAPE = 0.16;
export const STIFFNESS = 420;
export const BEAM = 2600;
export const DAMPING = 24;
/** Closing: average fingertip speed, with a gentle start and landing. */
export const SLIDE_SPEED_OPEN = 1.7;
export const SLIDE_SPEED_PEEK = 2.6;
export const SLIDE_WIDTH = 0.06;
/** Pressed segments close this fast (1/s), whatever their neighbours do. */
export const PRESS_RATE = 45;
/** Fingers take up the pull over a moment (1/s). */
export const PULL_RATE = 6;
export const SUBSTEP = 1 / 240;
export const REST_SPEED = 0.01;

export interface Zip {
  /** The furthest any segment has parted, 0..1. */
  readonly open: number;
  /** Each segment's drop, 0 shut .. 1 the slit's full depth. */
  readonly profile: Float32Array;
  /** Where the closing fingertip is along the zip (0..1), or -1. */
  readonly slider: number;
  isActive: () => boolean;
  /** Snap to a pull at once, for reduced motion. */
  jump: (pull: number) => void;
  setPull: (pull: number) => void;
  step: (dt: number) => void;
}

/** A small deterministic PRNG, so each visit's zip has the same grips. */
export const createRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return (state - 1) / 2_147_483_646;
  };
};

/**
 * How far the front track has dropped at `t` along the zip (0..1), between
 * segment centres; shut at the welds.
 */
export const sampleZipProfile = (profile: ArrayLike<number>, t: number) => {
  const at = t * ZIP_SEGMENTS - 0.5;
  if (at <= -0.5 || at >= ZIP_SEGMENTS - 0.5) {
    return 0;
  }
  const index = Math.floor(at);
  const f = at - index;
  return (profile[index] ?? 0) * (1 - f) + (profile[index + 1] ?? 0) * f;
};

/** Position of segment `index` along the zip, 0..1. */
export const zipSegmentAt = (index: number) => (index + 0.5) / ZIP_SEGMENTS;

/**
 * How wide the zip gapes along its length under a pull: a lens across the
 * full width, a little fuller where the fingers are, shut at the welds.
 */
export const pullShape = (t: number) =>
  Math.sin(Math.PI * t) ** 0.7 *
  (0.4 + 0.6 * Math.exp(-(((t - 0.5) / PULL_WIDTH) ** 2)));

/** Per-segment state arrays, with each segment's own grip and creases. */
export const createZipArrays = () => {
  const random = createRandom(4271);
  const profile = new Float32Array(ZIP_SEGMENTS);
  const velocity = new Float32Array(ZIP_SEGMENTS);
  const latched = new Uint8Array(ZIP_SEGMENTS);
  const grip = new Float32Array(ZIP_SEGMENTS);
  const rest = new Float32Array(ZIP_SEGMENTS);
  for (let index = 0; index < ZIP_SEGMENTS; index += 1) {
    const t = zipSegmentAt(index);
    grip[index] = GRIP * (1 + (random() * 2 - 1) * GRIP_SPREAD);
    // The film remembers its own creases: an uneven gape.
    rest[index] = REST_GAPE * Math.sin(Math.PI * t) * (0.75 + random() * 0.5);
  }
  return { grip, latched, profile, rest, velocity };
};

/** The furthest any segment has parted. */
export const measureOpen = (profile: Float32Array) => {
  let max = 0;
  for (const gap of profile) {
    max = Math.max(max, gap);
  }
  return max;
};
