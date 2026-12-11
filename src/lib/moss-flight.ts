/** Fraction of the trip spent below the cloud volume (in height, not time). */
const CLOUD_BASE_HEIGHT = 0.24;
/** Fraction of flight time spent pulling away from rest (~280ms). */
const DEPART = 0.12;
/** Fraction of flight time spent settling onto the destination (~510ms). */
const ARRIVE = 0.22;
/** Extra speed at the middle of the trip, so the cruise never reads as constant. */
const SURGE = 0.2;
const STEPS = 1024;

/** Cloud-relative height at which even gaps in the deck hide the desk. */
export const MOSS_CLOUD_SEAL = 0.66;

export type MossFlightDirection = "ascent" | "descent";

// Departures kick in at once (quarter sine) so a click answers immediately;
// arrivals ease to rest with no jolt (raised cosine).
const getSpeed = (t: number): number => {
  const depart = t < DEPART ? Math.sin((Math.PI / 2) * (t / DEPART)) : 1;
  const arrive =
    t > 1 - ARRIVE ? (1 - Math.cos((Math.PI * (1 - t)) / ARRIVE)) / 2 : 1;
  return depart * arrive * (1 + SURGE * Math.sin(Math.PI * t));
};

const TRAVEL = (() => {
  const table = new Float64Array(STEPS + 1);
  for (let i = 1; i <= STEPS; i += 1) {
    const mid = getSpeed((i - 0.5) / STEPS);
    table[i] = table[i - 1] + mid;
  }
  const total = table[STEPS];
  return table.map((value) => value / total);
})();

/** Share of the trip covered after `progress` of its duration. */
const getTravel = (progress: number): number => {
  const scaled = Math.min(1, Math.max(0, progress)) * STEPS;
  const index = Math.min(STEPS - 1, Math.floor(scaled));
  return TRAVEL[index] + (TRAVEL[index + 1] - TRAVEL[index]) * (scaled - index);
};

const getProgress = (travel: number): number => {
  const target = Math.min(1, Math.max(0, travel));
  let low = 0;
  let high = STEPS;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (TRAVEL[mid] < target) {
      low = mid;
    } else {
      high = mid;
    }
  }
  const span = TRAVEL[high] - TRAVEL[low];
  return (low + (span > 0 ? (target - TRAVEL[low]) / span : 0)) / STEPS;
};

/** Camera height (0 desk, 1 sky) and cloud depth after `progress` of a trip. */
export const getMossFlightPose = (
  progress: number,
  direction: MossFlightDirection
) => {
  const travel = getTravel(progress);
  const height = direction === "ascent" ? travel : 1 - travel;
  const cloud = Math.max(
    0,
    (height - CLOUD_BASE_HEIGHT) / (1 - CLOUD_BASE_HEIGHT)
  );
  return { cloud, height };
};

/** Trip progress at which a flight in `direction` passes `height`. */
export const getMossFlightProgress = (
  height: number,
  direction: MossFlightDirection
): number => getProgress(direction === "ascent" ? height : 1 - height);
