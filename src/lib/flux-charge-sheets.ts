import { ARRIVAL } from "./flux-charge-flames";

/**
 * The steam the landed car pours, simulated and rendered in Blender
 * (`tools/render-steam.py`) into a sheet of frames, `cols` by `rows`, played
 * at `fps` from `ARRIVAL.steamFromMs`. `region` is the desk it covers, CSS
 * px from the middle of the car's photo. `fadeMs` eases out its last frames.
 * Its colour channels are the steam lit by three suns in turn (see
 * `STEAM_LIGHTS` in trip-shader.glsl), its alpha the steam's coverage.
 */
export const STEAM_SHEET = {
  cols: 10,
  fadeMs: 1200,
  fps: 10,
  frames: 60,
  region: { height: 500, left: -170, top: -330, width: 810 },
  rows: 6,
} as const;

/**
 * The trails' simulated fire, `tools/render-fire.py`'s atlas: `frames`
 * looping frames at `fps`, `cols` by `rows`, each showing `tile` px of a
 * burning track (as wide and as tall as that on the desk, its fuel line
 * `base` px above its bottom edge). The trip shader tiles it along each
 * track and colours its heat.
 */
export const FIRE_SHEET = {
  cols: 6,
  fps: 24,
  frames: 36,
  rows: 6,
  tile: { base: 21, height: 120, width: 360 },
} as const;

/** How long the steam sheet plays, ms. */
export const STEAM_MS = (STEAM_SHEET.frames / STEAM_SHEET.fps) * 1000;

/** How strongly the steam shows, 0 to 1: in quickly, out over its end. */
export const getSteam = (sinceReturn: number) => {
  const since = sinceReturn - ARRIVAL.steamFromMs;
  if (since < 0 || since >= STEAM_MS) {
    return 0;
  }
  const rising = Math.min(1, since / 200);
  const easing = Math.min(
    1,
    Math.max(0, (STEAM_MS - since) / STEAM_SHEET.fadeMs)
  );
  return rising * easing;
};

/**
 * The light the charge throws on the car's own body, baked from the model
 * by `tools/render-carlight.py` into `src/assets/timecar/car-light.webp`:
 * grey tiles side by side, each the photo's box at `density` px per CSS px,
 * in this order. `orbAhead` is metres from the nose to the ball of light;
 * `sliceAt` and `exitAt` are where the slice and the exit cut the car, as
 * shares of its length from the nose. `metres` and `pxPerMetre` place the
 * car in its photo.
 */
export const CAR_LIGHT = {
  density: 2,
  exitAt: [0.2, 0.4, 0.6, 0.8, 1],
  metres: 4.216,
  orbAhead: [0.06, 0.35, 0.8, 1.4],
  pxPerMetre: 57.3,
  sliceAt: [0, 0.2, 0.4, 0.6, 0.8],
} as const;

/** Each map's tile in the sheet. */
export const CAR_LIGHT_TILES = {
  exit: CAR_LIGHT.orbAhead.length + CAR_LIGHT.sliceAt.length,
  orb: 0,
  rimFront: CAR_LIGHT.orbAhead.length + CAR_LIGHT.sliceAt.length * 2,
  rimRear: CAR_LIGHT.orbAhead.length + CAR_LIGHT.sliceAt.length * 2 + 1,
  slice: CAR_LIGHT.orbAhead.length,
} as const;

/** How many tiles the sheet holds. */
export const CAR_LIGHT_COUNT = CAR_LIGHT_TILES.rimRear + 1;

/** A map's share of the light: its index within its family and weight. */
export type LightShare = readonly [index: number, weight: number];

/**
 * Blends the two maps either side of `value` along increasing `stops`,
 * holding the end maps beyond them.
 */
export const getLightBlend = (
  stops: readonly number[],
  value: number
): LightShare[] => {
  const last = stops.length - 1;
  if (value <= (stops[0] ?? 0)) {
    return [[0, 1]];
  }
  if (value >= (stops[last] ?? 0)) {
    return [[last, 1]];
  }
  const next = stops.findIndex((stop) => stop > value);
  const from = stops[next - 1] ?? 0;
  const to = stops[next] ?? 1;
  const share = (value - from) / (to - from);
  return [
    [next - 1, 1 - share],
    [next, share],
  ];
};

/** Over how much of the car's length a cut map hands over to the next. */
export const CUT_HANDOVER = 0.06;

/**
 * The maps for a cut at `cut` (share of the length from the nose), using
 * only maps whose own cut is hidden behind the screen's: for the slice the
 * car shows behind its cut, so maps cut at or before it (`behind`), for the
 * exit ahead of it, so maps cut at or after it. Each takes over from the
 * last just past its own cut.
 */
export const getCutBlend = (
  stops: readonly number[],
  cut: number,
  behind: boolean
): LightShare[] => {
  if (behind) {
    let index = -1;
    stops.forEach((candidate, at) => {
      if (candidate <= cut) {
        index = at;
      }
    });
    if (index < 0) {
      return [];
    }
    const mark = stops[index] ?? 0;
    const share = index === 0 ? 1 : Math.min(1, (cut - mark) / CUT_HANDOVER);
    return share >= 1
      ? [[index, 1]]
      : [
          [index - 1, 1 - share],
          [index, share],
        ];
  }
  const index = stops.findIndex((candidate) => candidate >= cut);
  if (index < 0) {
    return [];
  }
  const mark = stops[index] ?? 1;
  const last = stops.length - 1;
  const share = index === last ? 1 : Math.min(1, (mark - cut) / CUT_HANDOVER);
  return share >= 1
    ? [[index, 1]]
    : [
        [index + 1, 1 - share],
        [index, share],
      ];
};
