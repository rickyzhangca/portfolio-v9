import {
  CLOSED_POSE,
  CREASES,
  FOLD_PARAMS,
  type FoldPose,
  OPEN_POSE,
} from "./map-fold-params";

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const radians = (degrees: number) => (degrees * Math.PI) / 180;
export const easeIn2 = (p: number) => p * p;
/** Peaks at about 1.6 times its mean speed, against 3 for the cubic. */
export const easeInOutSine = (p: number) => (1 - Math.cos(Math.PI * p)) / 2;
export const easeInOut3 = (p: number) =>
  p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;

export const MAX_DELAY = (CREASES - 1) * FOLD_PARAMS.stagger;

export interface Pull {
  at: number;
  bounce: number;
  from: number;
  response: number;
  to: number;
}

/**
 * A damped spring from `from` at rest, pulled toward `to` from `at`
 * seconds; `response` is its undamped period and `bounce` 0 is critically
 * damped. Stepped at 240 Hz so the motion is the same at any frame rate.
 */
export const simulate = (
  t: number,
  { at, bounce, from, response, to }: Pull
) => {
  if (t <= at) {
    return from;
  }
  const w = (2 * Math.PI) / response;
  const k = w * w;
  const c = 2 * (1 - bounce) * w;
  const dt = 1 / 240;
  let x = from;
  let v = 0;
  for (let time = at; time < t; time += dt) {
    const step = Math.min(dt, t - time);
    v += (-k * (x - to) - c * v) * step;
    x += v * step;
  }
  return x;
};

/** How folded a pose still is: 1 for the booklet, 0 once fully open. */
export const closedness = (pose: FoldPose) => {
  let open = pose.cross;
  for (const crease of pose.creases) {
    open += crease;
  }
  return clamp01(1 - open / (CREASES + 1));
};

export const getOpenDuration = () =>
  FOLD_PARAMS.pullStart + MAX_DELAY + FOLD_PARAMS.pullResponse * 1.6;

export const getCloseDuration = () =>
  Math.max(
    FOLD_PARAMS.dropStart + FOLD_PARAMS.dropDuration,
    FOLD_PARAMS.closeCrossStart + FOLD_PARAMS.closeCrossDuration
  );

/**
 * `t` seconds into opening from `from`: the booklet lifts and grows, the
 * cross fold turns over, then the creases pull open from the top of the
 * stack down. A sheet caught half folded skips the waits it has passed.
 */
export const getOpenPose = (
  t: number,
  from: FoldPose = CLOSED_POSE
): FoldPose => {
  const wait = closedness(from);
  const creases = from.creases.map((start, i) =>
    simulate(t, {
      at:
        (FOLD_PARAMS.pullStart + (CREASES - 1 - i) * FOLD_PARAMS.stagger) *
        wait,
      bounce: FOLD_PARAMS.pullBounce,
      from: start,
      response: FOLD_PARAMS.pullResponse,
      to: 1,
    })
  );
  const pull = (start: number, at: number, response: number, bounce: number) =>
    simulate(t, { at, bounce, from: start, response, to: 1 });
  return {
    creases,
    cross: pull(
      from.cross,
      FOLD_PARAMS.crossStart * wait,
      FOLD_PARAMS.crossResponse,
      FOLD_PARAMS.crossBounce
    ),
    grow: pull(from.grow, 0, FOLD_PARAMS.liftResponse, 0),
    lift: pull(from.lift, 0, FOLD_PARAMS.liftResponse, 0),
  };
};

/**
 * `t` seconds into closing from `from`: the creases fold up from the bottom
 * of the stack, the cross fold turns the top row over, and the booklet drops
 * back onto the desk with a small hop.
 */
export const getClosePose = (
  t: number,
  from: FoldPose = OPEN_POSE
): FoldPose => {
  const creases = from.creases.map(
    (start, i) =>
      start *
      (1 -
        easeInOut3(
          clamp01(
            (t - i * FOLD_PARAMS.closeStagger) / FOLD_PARAMS.closeFoldDuration
          )
        ))
  );
  const cross =
    from.cross *
    (1 -
      easeInOutSine(
        clamp01(
          (t - FOLD_PARAMS.closeCrossStart) / FOLD_PARAMS.closeCrossDuration
        )
      ));
  const p = clamp01((t - FOLD_PARAMS.dropStart) / FOLD_PARAMS.dropDuration);
  let lift = 0;
  if (p < 0.78) {
    lift = from.lift * (1 - easeIn2(p / 0.78));
  } else if (p < 1) {
    lift = Math.sin((Math.PI * (p - 0.78)) / 0.22) * FOLD_PARAMS.dropBounce;
  }
  return {
    creases,
    cross,
    grow: from.grow * (1 - easeInOut3(p)),
    lift,
  };
};
