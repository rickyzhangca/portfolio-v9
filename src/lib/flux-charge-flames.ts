import { DEPARTURE, DRIVE_END_MS } from "./flux-charge-departure";

/**
 * How far the departing car's nose is lifted, local px: it squats on its
 * rear springs as it launches, settling a little as it gathers speed.
 */
export const getLaunchLift = (elapsed: number) => {
  const { driveFromMs, launchLiftPx } = DEPARTURE;
  const squat = Math.min(1, Math.max(0, (elapsed - driveFromMs) / 110));
  const settle = Math.min(
    1,
    Math.max(0, (elapsed - driveFromMs - 110) / (DRIVE_END_MS - driveFromMs))
  );
  return launchLiftPx * Math.sin((squat * Math.PI) / 2) * (1 - 0.5 * settle);
};

/**
 * How high a spot of the trails burns, 0 to 1, `age` ms after the fire
 * reached it. The trip shader mirrors this, getSmoke and getScorch.
 */
export const getFlameIntensity = (age: number) => {
  const { flameFadeMs, flameHoldMs, igniteMs } = DEPARTURE;
  if (age < 0) {
    return 0;
  }
  if (age <= flameHoldMs) {
    return Math.min(1, age / igniteMs);
  }
  return Math.max(0, 1 - (age - flameHoldMs) / flameFadeMs);
};

/**
 * How far a spot's flames have turned from orange to blue, 0 to 1: through
 * the first part of dying down.
 */
export const getFlameBlue = (age: number) => {
  const { flameFadeMs, flameHoldMs } = DEPARTURE;
  const share = Math.min(
    1,
    Math.max(0, (age - flameHoldMs) / (flameFadeMs * 0.45))
  );
  return share * share * (3 - 2 * share);
};

/** How thick the smoke over a spot of the trails is, 0 to 1. */
export const getSmoke = (age: number) => {
  const { flameFadeMs, flameHoldMs, smokeFadeMs } = DEPARTURE;
  if (age < 0) {
    return 0;
  }
  const out = flameHoldMs + flameFadeMs;
  const rising = Math.min(1, age / 500);
  return rising * Math.max(0, 1 - Math.max(0, age - out) / smokeFadeMs);
};

/** How dark a spot's scorch mark is, 0 to 1. */
export const getScorch = (age: number) => {
  const { flameFadeMs, flameHoldMs, scorchFadeMs } = DEPARTURE;
  if (age < 0) {
    return 0;
  }
  const out = flameHoldMs + flameFadeMs;
  if (age <= out) {
    return 1;
  }
  return Math.max(0, 1 - (age - out) / scorchFadeMs);
};

/**
 * The return, in ms from when the time machine lands, after the film: three
 * flashes, each bigger, at one spot ahead of where the car parks, and out of
 * the third the car bursts, nose first, already at speed; it brakes hard to
 * a stop on its spot, diving on its front springs, iced over, its vents
 * pouring white steam and cold vapour rolling off it, and slowly thaws.
 */
export const ARRIVAL = {
  /** The nose comes through just after the last flash goes off. */
  appearMs: 390,
  /** Braking, the nose dips this far, local px. */
  diveLiftPx: 1.6,
  /** The flashes, one after another, each bigger. */
  flashesMs: [0, 190, 380],
  /** It settles back over this long, ms. */
  reboundMs: 340,
  /** Stopping, the body pitches forward this far on its springs, px. */
  reboundPx: 1.6,
  /** It brakes to a stop over this long, ms. */
  slideMs: 620,
  /**
   * It comes through this far from its spot (from the right, heading
   * left), local px: the exit is here, where its nose is as it appears.
   */
  slidePx: 300,
  /** The vents start as the car comes to a stop, ms. */
  steamFromMs: 900,
  /**
   * Its ice starts melting this long after it lands, ms: at its warm edges
   * first, while the panels hold (in the shader). Holding it all white for
   * longer left the hood frozen for most of the return.
   */
  thawFromMs: 1000,
  /** It is gone after this long, ms: slow enough to watch it go. */
  thawMs: 7300,
} as const;

/** The whole return. */
export const RETURN_MS = ARRIVAL.thawFromMs + ARRIVAL.thawMs;

/**
 * The returning car's offset along the desk: braking evenly to a stop, as a
 * car does, then rocking forward on its springs and back.
 */
export const getArrivalOffset = (sinceReturn: number) => {
  const { appearMs, reboundMs, reboundPx, slideMs, slidePx } = ARRIVAL;
  const since = sinceReturn - appearMs;
  const progress = Math.min(1, Math.max(0, since / slideMs));
  const settle = Math.min(1, Math.max(0, (since - slideMs) / reboundMs));
  return (
    slidePx * (1 - progress) ** 2 -
    reboundPx * Math.sin(Math.PI * settle) * (1 - settle)
  );
};

/**
 * How far the arriving car's nose is lifted, local px: it dives while it
 * brakes, then springs back up past level once stopped and settles.
 */
export const getArrivalLift = (sinceReturn: number) => {
  const { appearMs, diveLiftPx, reboundMs, slideMs } = ARRIVAL;
  const since = sinceReturn - appearMs;
  if (since < 0) {
    return 0;
  }
  const dive = Math.min(1, since / 80) * (since < slideMs ? 1 : 0);
  const settle = Math.min(1, Math.max(0, (since - slideMs) / reboundMs));
  const rebound =
    since >= slideMs ? Math.cos(Math.PI * settle * 1.5) * (1 - settle) : 0;
  return -diveLiftPx * (dive + rebound);
};

/**
 * How fast an offset curve moves at `at` ms, px per ms: for the motion blur
 * of a car that covers tens of px a frame.
 */
export const getVelocity = (offset: (at: number) => number, at: number) =>
  offset(at + 0.5) - offset(at - 0.5);

/**
 * How iced over the returned car is: 1 when it lands, melting to 0 at an
 * even pace, so the ice is seen receding throughout.
 */
export const getFrost = (sinceReturn: number) => {
  const { appearMs, thawFromMs, thawMs } = ARRIVAL;
  if (sinceReturn < appearMs) {
    return 0;
  }
  return Math.min(1, Math.max(0, 1 - (sinceReturn - thawFromMs) / thawMs));
};
