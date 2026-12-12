/**
 * The toy time machine's charge-up: how full it is, and the shapes of the
 * electric arcs that crawl over its body as it charges. Pure: the caller
 * passes its own random source, so arcs can be tested.
 */

export interface Point {
  x: number;
  y: number;
}

/** Seconds from empty to full while the pointer rests on the car. */
export const CHARGE_SECONDS = 1.4;
/** Seconds from full to empty once the pointer leaves. */
export const DISCHARGE_SECONDS = 0.45;

/** Moves the charge towards full or empty over `dt` seconds. */
export const stepCharge = (level: number, charging: boolean, dt: number) =>
  charging
    ? Math.min(1, level + dt / CHARGE_SECONDS)
    : Math.max(0, level - dt / DISCHARGE_SECONDS);

/**
 * Arcs a second at a charge: none at first, then a crackle that builds as
 * the car fills. They are short and quick (`MICRO_ARC`), hugging the
 * conduits: long bolts across bare panels read as wire, not the film.
 */
export const getArcRate = (level: number) =>
  level < 0.08 ? 0 : 12 + 48 * level ** 2;

/** The crackle on the conduits: how far a micro-arc jumps, px, and lives, ms. */
export const MICRO_ARC = {
  length: { max: 16, min: 7 },
  life: { max: 90, min: 40 },
} as const;

/**
 * The balls of plasma the conduits shed, pulled into the ball of light
 * ahead of the nose, as the film's are: a second at most while it gathers
 * (`charge`) and as it drives (`drive`); how far their path bows out past
 * the body, px; how long the flight takes, ms; and how much of it their
 * tail trails, ms.
 */
export const MOTES = {
  bow: { max: 30, min: 10 },
  charge: 13,
  drive: 22,
  life: { max: 330, min: 210 },
  tailMs: 80,
} as const;

/**
 * Motes a second: none until the ball ahead has formed, more as it grows,
 * and the most while the car drives into it.
 */
export const getMoteRate = (orb: number, driving: boolean) => {
  if (orb < 0.08) {
    return 0;
  }
  return driving ? MOTES.drive : MOTES.charge * Math.min(1, orb / 0.4);
};

/**
 * Where a mote is, `t` (0 to 1) through its flight from `from` to `to`:
 * on a curve that bows `bow` px out to its side of the car first and runs
 * into its target from behind, gathering pace (`t` to the 1.7), so it is
 * sucked in rather than drifting.
 */
export const getMotePoint = (
  from: Point,
  to: Point,
  bow: number,
  t: number
): Point => {
  const u = Math.min(1, Math.max(0, t)) ** 1.7;
  const run = to.x - from.x;
  const c1 = { x: from.x + run * 0.25, y: from.y + bow };
  const c2 = { x: to.x - run * 0.3, y: to.y + bow * 1.4 };
  const v = 1 - u;
  return {
    x:
      v ** 3 * from.x +
      3 * v * v * u * c1.x +
      3 * v * u * u * c2.x +
      u ** 3 * to.x,
    y:
      v ** 3 * from.y +
      3 * v * v * u * c1.y +
      3 * v * u * u * c2.y +
      u ** 3 * to.y,
  };
};

/**
 * How bright the front bumper's emitter bar burns: it lights early in the
 * charge, and drives off at full.
 */
export const getBumperLevel = (level: number, driving: boolean) => {
  if (driving) {
    return 1;
  }
  const share = Math.min(1, Math.max(0, (level - 0.12) / 0.5));
  return share * share * (3 - 2 * share);
};

/**
 * How far back from the nose the arcs reach, as a fraction of the car's
 * length: they gather at the nose first, as the film's do, and wrap the
 * whole car by full charge.
 */
export const getReach = (level: number) => Math.min(1, 0.22 + level);

/**
 * Whether a pixel belongs to the car's cyan conduits and coils, which light
 * up as it charges.
 */
export const isCoilColor = (r: number, g: number, b: number, a: number) =>
  a > 200 && b > 110 && b > r + 22 && g > r + 8;
