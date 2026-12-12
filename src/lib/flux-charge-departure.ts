/**
 * The departure, in ms from the click, after the film. The charge surges and
 * the car launches, squatting on its rear springs, and gathers speed over a
 * long run. Its conduits pour their charge forward into a ball of light that
 * rides ahead of its nose and grows; where it reaches the spot the car leaves
 * from, it stops and tears open into the time slice, and the car drives
 * into it: it is gone nose first, front to back, at full speed, and the
 * slice snaps shut behind its tail in one flash. As its rear tyres cross the
 * slice, twin fire trails erupt there and race on ahead along the path it
 * would have driven; they burn white-hot and orange, turn blue as they die
 * down, and leave white smoke and charred scorch marks. Behind the slice,
 * the launch leaves only burnt rubber. The time machine opens.
 */
export const DEPARTURE = {
  /** The charge surges this long before the car moves. */
  driveFromMs: 160,
  /**
   * From standing to its tail through the slice, ms: long enough to watch
   * it gather speed, the light squeeze into the slice and the car go
   * through. At 560 the whole departure was over in a blink and the slice
   * stood for about 150ms.
   */
  driveMs: 1000,
  /** The distance grows as time to this power: it accelerates. */
  drivePower: 1.7,
  /** The trails race on ahead of the slice this fast, local px/s. */
  fireSpeed: 1800,
  /**
   * Then it dies down over this long, ms: blue through its first part, as
   * the film's trails turn, then out.
   */
  flameFadeMs: 2600,
  /** Once a spot catches, it burns at full height this long, ms. */
  flameHoldMs: 700,
  /** A spot catches this fast as the fire reaches it. */
  igniteMs: 60,
  /** The squat on launch: the nose lifts this far, local px. */
  launchLiftPx: 2,
  /** The camera pulls back this long after the tail clears the slice. */
  openDelayMs: 420,
  /** The ball of light moves out to its lead over this long, ms. */
  orbLeadMs: 260,
  /** The ball of light rides this far ahead of the nose once grown, px. */
  orbLeadPx: 64,
  /** Scorch marks fade once the flames are out. */
  scorchFadeMs: 6000,
  /** The slice stands this far ahead of the parked nose, local px. */
  slicePx: 400,
  /** Smoke thins out once the flames are out. */
  smokeFadeMs: 3000,
} as const;

/** When the car's tail is through the slice, ms from the click. */
export const DRIVE_END_MS = DEPARTURE.driveFromMs + DEPARTURE.driveMs;

/** When the time machine opens, ms from the click. */
export const OPEN_MS = DRIVE_END_MS + DEPARTURE.openDelayMs;

/** How far the nose drives to bring the tail through the slice, local px. */
export const getDriveDistance = (carWidth: number) =>
  DEPARTURE.slicePx + carWidth;

export const getDriveProgress = (elapsed: number) =>
  Math.min(
    1,
    Math.max(0, (elapsed - DEPARTURE.driveFromMs) / DEPARTURE.driveMs)
  );

/**
 * The car's offset along the desk, accelerating left until it has covered
 * `distance` px. The trip shader mirrors it.
 */
export const getDriveOffset = (elapsed: number, distance: number) =>
  -distance * getDriveProgress(elapsed) ** DEPARTURE.drivePower;

/** When the car has covered `covered` of its `distance`, ms from the click. */
export const getDriveTime = (covered: number, distance: number) => {
  const { driveFromMs, driveMs, drivePower } = DEPARTURE;
  const share = distance > 0 ? Math.min(1, Math.max(0, covered / distance)) : 1;
  return driveFromMs + driveMs * share ** (1 / drivePower);
};

/**
 * The slice's clock, ms from the click, for a car `carWidth` long whose rear
 * tyres sit `rear` px from its nose: when it tears open, when the nose
 * reaches it, when the rear tyres cross it (the fire erupts) and when the
 * tail is through (it snaps shut).
 */
export const getSliceTimes = (carWidth: number, rear: number) => {
  const { orbLeadPx, slicePx } = DEPARTURE;
  const distance = getDriveDistance(carWidth);
  return {
    goneAt: DRIVE_END_MS,
    igniteAt: getDriveTime(slicePx + rear, distance),
    noseAt: getDriveTime(slicePx, distance),
    // The ball of light reaches the slice's spot ahead of the nose.
    opensAt: getDriveTime(slicePx - orbLeadPx, distance),
  };
};

/**
 * The parked car's charge starts gathering ahead of its nose from `from` of
 * a full charge, into a ball of light that grows to `size` of its departing
 * size and moves out `lead` of its departing lead.
 */
export const CHARGE_ORB = { from: 0.16, lead: 0.88, size: 0.88 } as const;

/** A ball of light: how far ahead of the nose, local px, and how grown. */
export interface OrbState {
  lead: number;
  size: number;
}

/** The ball of light a parked car's charge has gathered, 0 to 1 charged. */
export const getChargeOrb = (level: number): OrbState => {
  if (level <= CHARGE_ORB.from) {
    return { lead: 0, size: 0 };
  }
  const share = Math.min(
    1,
    Math.max(0, (level - CHARGE_ORB.from) / (1 - CHARGE_ORB.from))
  );
  return {
    lead: DEPARTURE.orbLeadPx * CHARGE_ORB.lead,
    size: CHARGE_ORB.size * (0.12 + 0.88 * share ** 1.25),
  };
};

export const NO_ORB: OrbState = { lead: 0, size: 0 };

/**
 * The ball of light the charge gathers into ahead of the departing car's
 * nose: where it is, local px from the parked nose (negative is ahead), and
 * how grown, 0 to 1. It carries on from the ball the charge had gathered
 * (`charged`), rides ahead of the nose, moving out to its lead, and stops
 * where the slice will open.
 */
export const getOrb = (
  elapsed: number,
  carWidth: number,
  rear: number,
  charged: OrbState = NO_ORB
) => {
  const { driveFromMs, orbLeadMs, orbLeadPx, slicePx } = DEPARTURE;
  const since = elapsed - driveFromMs;
  if (since < 0) {
    return { size: charged.size, x: -charged.lead };
  }
  const { opensAt } = getSliceTimes(carWidth, rear);
  const grown = Math.min(1, since / (opensAt - driveFromMs));
  const out = Math.sin((Math.min(1, since / orbLeadMs) * Math.PI) / 2);
  const lead = charged.lead + (orbLeadPx - charged.lead) * out;
  const nose = getDriveOffset(elapsed, getDriveDistance(carWidth));
  return {
    size: Math.max(charged.size, grown ** 1.5),
    x: Math.max(-slicePx, nose - lead),
  };
};

/**
 * When the fire reaches a spot `distance` px past the slice, ms from the
 * click, given when it erupted. The trip shader mirrors it.
 */
export const getFirePass = (distance: number, igniteAt: number) =>
  igniteAt + (Math.max(0, distance) / DEPARTURE.fireSpeed) * 1000;

/** When the last of trails `length` px long has faded, ms from the click. */
export const getTrailsOutMs = (length: number) =>
  DRIVE_END_MS +
  (length / DEPARTURE.fireSpeed) * 1000 +
  DEPARTURE.flameHoldMs +
  DEPARTURE.flameFadeMs +
  Math.max(DEPARTURE.smokeFadeMs, DEPARTURE.scorchFadeMs);
