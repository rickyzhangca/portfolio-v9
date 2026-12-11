/**
 * The swag bag's press-to-close zip, as a row of interlock segments along
 * the track between the side seals.
 *
 * Pulling the panels apart loads each segment; it holds until the load
 * beats its own (slightly uneven) grip, then pops open with a kick. An open
 * neighbour puts the whole pull on the next one, as the tip of a crack
 * does, so even a gentle pull unzips the full width: outward from the
 * fingers in a quick run of pops, never all at once, out to the welds. A
 * harder pull only parts it wider. The parted track bends like a strip, so
 * neighbours pull on each other.
 * Let go and the film eases back to a slight gape of its own, until a
 * fingertip presses the zip shut, sliding from one end to the other; each
 * segment snaps closed as it passes.
 *
 * `profile` is how far each segment's front track has dropped, as a share
 * of the slit's depth. Pure and DOM-free.
 */

export const ZIP_SEGMENTS = 40;

/** How hard the fingers pull for a peek, and to open the bag. */
export const ZIP_PEEK_PULL = 0.5;
export const ZIP_OPEN_PULL = 1;

/** Width of the fingers' pull along the zip, as a share of its length. */
const PULL_WIDTH = 0.3;
/** A segment pops once the pull on it beats this share of its grip. */
const GRIP = 0.16;
/** Grips vary by this much, segment to segment. */
const GRIP_SPREAD = 0.15;
/**
 * An open neighbour passes on this share of the pull, once it has parted
 * `CRACK_GAP`: enough to beat any grip at a peek's pull.
 */
const NEIGHBOUR_LOAD = 0.5;
const CRACK_GAP = 0.05;
const POP_KICK = 3.2;
/** Unlatched film springs back to a slight gape of its own. */
const REST_GAPE = 0.16;
const STIFFNESS = 420;
const BEAM = 2600;
const DAMPING = 24;
/** Closing: average fingertip speed, with a gentle start and landing. */
const SLIDE_SPEED_OPEN = 1.7;
const SLIDE_SPEED_PEEK = 2.6;
const SLIDE_WIDTH = 0.06;
/** Pressed segments close this fast (1/s), whatever their neighbours do. */
const PRESS_RATE = 45;
/** Fingers take up the pull over a moment (1/s). */
const PULL_RATE = 6;
const SUBSTEP = 1 / 240;
const REST_SPEED = 0.01;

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
const createRandom = (seed: number) => {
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
const pullShape = (t: number) =>
  Math.sin(Math.PI * t) ** 0.7 *
  (0.4 + 0.6 * Math.exp(-(((t - 0.5) / PULL_WIDTH) ** 2)));

export const createZip = (open = 0): Zip => {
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
  let pull = 0;
  /** The pull the fingers have taken up so far. */
  let load = 0;
  let isSliding = false;
  let slider = -1;
  let slideSpeed = SLIDE_SPEED_OPEN;
  let slideProgress = 0;
  let peakPull = 0;
  let active = false;
  let open_ = 0;

  const measure = () => {
    let max = 0;
    for (const gap of profile) {
      max = Math.max(max, gap);
    }
    open_ = max;
  };

  const jump = (next: number) => {
    pull = next;
    load = next;
    peakPull = next;
    slider = -1;
    isSliding = false;
    slideProgress = 0;
    for (let index = 0; index < ZIP_SEGMENTS; index += 1) {
      const target = next * pullShape(zipSegmentAt(index));
      const pops = next >= ZIP_PEEK_PULL || target > (grip[index] ?? 0);
      latched[index] = pops ? 0 : 1;
      profile[index] = pops ? Math.max(target, rest[index] ?? 0) : 0;
      velocity[index] = 0;
    }
    measure();
    active = false;
  };

  const substep = (dt: number) => {
    if (isSliding) {
      const travel = 1 + 2 * SLIDE_WIDTH;
      slideProgress = Math.min(1, slideProgress + (slideSpeed * dt) / travel);
      const eased = slideProgress * slideProgress * (3 - 2 * slideProgress);
      slider = -SLIDE_WIDTH + travel * eased;
    }
    load =
      pull < load
        ? pull
        : load + (pull - load) * (1 - Math.exp(-dt * PULL_RATE));
    let moving = isSliding || Math.abs(pull - load) > 0.002;
    for (let index = 0; index < ZIP_SEGMENTS; index += 1) {
      const t = zipSegmentAt(index);
      const gap = profile[index] ?? 0;
      if (latched[index]) {
        const neighbour = Math.max(
          latched[index - 1] === 0 ? (profile[index - 1] ?? 0) : 0,
          latched[index + 1] === 0 ? (profile[index + 1] ?? 0) : 0
        );
        const strain =
          load * pullShape(t) +
          NEIGHBOUR_LOAD * load * Math.min(1, neighbour / CRACK_GAP);
        if (load > 0 && strain > (grip[index] ?? 0)) {
          latched[index] = 0;
          velocity[index] = POP_KICK * load;
          moving = true;
        }
        continue;
      }
      const target = Math.max(rest[index] ?? 0, load * pullShape(t));
      const left = profile[index - 1] ?? 0;
      const right = profile[index + 1] ?? 0;
      const force =
        STIFFNESS * (target - gap) +
        BEAM * (left + right - 2 * gap) -
        DAMPING * (velocity[index] ?? 0);
      velocity[index] = (velocity[index] ?? 0) + force * dt;
    }
    for (let index = 0; index < ZIP_SEGMENTS; index += 1) {
      if (latched[index]) {
        continue;
      }
      let gap = (profile[index] ?? 0) + (velocity[index] ?? 0) * dt;
      const t = zipSegmentAt(index);
      if (gap <= 0) {
        gap = 0;
        velocity[index] = 0;
      }
      // Under the fingertip the press wins: the tracks meet and snap home.
      const press = isSliding
        ? Math.min(1, Math.max(0, (slider + SLIDE_WIDTH - t) / SLIDE_WIDTH))
        : 0;
      if (press > 0) {
        gap *= Math.exp(-dt * PRESS_RATE * press);
        velocity[index] = Math.min(velocity[index] ?? 0, 0);
      }
      if (isSliding && t < slider && gap < 0.02) {
        gap = 0;
        velocity[index] = 0;
        latched[index] = 1;
      }
      profile[index] = gap;
      if (Math.abs(velocity[index] ?? 0) > REST_SPEED) {
        moving = true;
      }
    }
    if (isSliding && slideProgress === 1) {
      isSliding = false;
      slider = -1;
      for (let index = 0; index < ZIP_SEGMENTS; index += 1) {
        latched[index] = 1;
        profile[index] = 0;
        velocity[index] = 0;
      }
    }
    active = moving;
  };

  jump(open);

  return {
    get open() {
      return open_;
    },
    profile,
    get slider() {
      return isSliding ? Math.max(0, slider) : -1;
    },
    isActive: () => active,
    jump,
    setPull: (next) => {
      if (next === pull) {
        return;
      }
      if (next < pull && next === 0) {
        // Let go: a fingertip presses it shut, end to end.
        slideSpeed =
          peakPull > ZIP_PEEK_PULL ? SLIDE_SPEED_OPEN : SLIDE_SPEED_PEEK;
        slider = -SLIDE_WIDTH;
        slideProgress = 0;
        isSliding = true;
        peakPull = 0;
      } else if (next > 0) {
        slider = -1;
        isSliding = false;
        peakPull = Math.max(peakPull, next);
      }
      pull = next;
      active = true;
    },
    step: (dt) => {
      if (!active) {
        return;
      }
      let remaining = Math.min(dt, 1 / 20);
      while (remaining > 1e-6) {
        const h = Math.min(SUBSTEP, remaining);
        substep(h);
        remaining -= h;
      }
      measure();
    },
  };
};
