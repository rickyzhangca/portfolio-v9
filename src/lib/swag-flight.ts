/**
 * The path a sticker flies out of the swag bag to its place (and back in):
 * up out of the zip, a smooth arc over the top, and down onto its place.
 * The arc reaches the target's column before it comes down, so a sticker
 * never crosses the bag's face on the way.
 *
 * Sampled into keyframes for Motion, which interpolates each segment
 * linearly: enough samples read as a curve. The ease along the path is
 * baked into where the samples fall, so the keyframes' times stay even.
 * Pure and DOM-free; lengths are the stack's local px, the bag's top-left
 * at the origin.
 */

export interface SwagFlightPose {
  rotate: number;
  scale: number;
  x: number;
  y: number;
}

export interface SwagFlight {
  rotate: number[];
  scale: number[];
  /** Keyframe time (0..1) from which the sticker is clear above the bag. */
  clearFrom: number;
  /** Keyframe time (0..1) until which it is still clear above the bag. */
  clearUntil: number;
  times: number[];
  x: number[];
  y: number[];
}

export interface SwagFlightOptions {
  /** Height of the sticker's image box at scale 1. */
  imageHeight: number;
  /** Scale as it clears the zip: it swells a little as it is lifted. */
  liftScale: number;
}

const SAMPLES = 18;
/** Room above the higher of the bag's top and the target. */
const CREST_LIFT = 50;
/** Wider flights arc higher. */
const CREST_PER_PX = 0.05;
/** The share of the path by which it has risen clear and swelled. */
const LIFT_SHARE = 0.22;
/** Shares of the path: rising to the crest, swinging across, coming down. */
const RISE_TO = 0.45;
const ACROSS_FROM = 0.04;
const ACROSS_TO = 0.56;
const FALL_FROM = 0.48;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Sets off briskly, lands softly. */
const easeAlong = (u: number) =>
  0.4 * smoothstep(0, 1, u) + 0.6 * (1 - (1 - u) ** 3);

/**
 * The pose `s` (0 inside .. 1 in place) along the path from `from` to `to`.
 * Up out of the zip to the crest while it gathers speed sideways; across,
 * easing out over its place; down onto it. It only comes down once it has
 * swung past the bag, so the first column never drops across its face.
 */
const poseAt = (
  from: SwagFlightPose,
  to: SwagFlightPose,
  crest: number,
  liftScale: number,
  s: number
): SwagFlightPose => {
  const across = smoothstep(ACROSS_FROM, ACROSS_TO, s);
  const up = 1 - (1 - Math.min(s / RISE_TO, 1)) ** 2;
  const down = smoothstep(FALL_FROM, 1, s);
  return {
    rotate: lerp(from.rotate, to.rotate, smoothstep(0.12, 0.95, s)),
    scale:
      s < LIFT_SHARE
        ? lerp(from.scale, liftScale, s / LIFT_SHARE)
        : lerp(liftScale, to.scale, smoothstep(LIFT_SHARE, 0.9, s)),
    x: lerp(from.x, to.x, across),
    y: from.y + (crest - from.y) * up + (to.y - crest) * down,
  };
};

/**
 * Keyframes out of the bag (`direction` "out") or back into it ("in"),
 * between the pose inside the bag and the pose in place.
 */
export const getSwagFlight = (
  inside: SwagFlightPose,
  placed: SwagFlightPose,
  direction: "in" | "out",
  { imageHeight, liftScale }: SwagFlightOptions
): SwagFlight => {
  const above = -imageHeight * liftScale;
  const crest =
    Math.min(above, placed.y) -
    CREST_LIFT -
    Math.abs(placed.x - inside.x) * CREST_PER_PX;
  const flight: SwagFlight = {
    clearFrom: 1,
    clearUntil: 0,
    rotate: [],
    scale: [],
    times: [],
    x: [],
    y: [],
  };
  for (let index = 0; index <= SAMPLES; index += 1) {
    const time = index / SAMPLES;
    // Back in is the way out played backwards.
    const s = easeAlong(direction === "out" ? time : 1 - time);
    const pose = poseAt(inside, placed, crest, liftScale, s);
    flight.times.push(time);
    flight.rotate.push(pose.rotate);
    flight.scale.push(pose.scale);
    flight.x.push(pose.x);
    flight.y.push(pose.y);
    if (pose.y + imageHeight * pose.scale < 0) {
      flight.clearFrom = Math.min(flight.clearFrom, time);
      flight.clearUntil = Math.max(flight.clearUntil, time);
    }
  }
  return flight;
};
