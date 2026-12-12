import {
  ARRIVAL,
  DEPARTURE,
  getFrost,
  getSteam,
  getTrailsOutMs,
  type Point,
  RETURN_MS,
} from "@/lib/flux-charge";
import { getChargeBounds } from "./charge-bounds";
import { GLARE_MS, SKID_FADE_MS } from "./charge-config";
import type { getRift } from "./charge-rift";
import type { Trip } from "./flux-charge";
import type { TripFrame, TripTrails } from "./trip-renderer";

export interface Trail {
  anchor: Point | undefined;
  departedAt: number;
  length: number;
}

interface FrameInput {
  getBlur: () => TripFrame["car"]["blur"];
  getLamp: () => TripFrame["lamp"];
  getPulse: () => number;
  getRift: () => ReturnType<typeof getRift>;
  height: number;
  igniteAt: number;
  impactKick: Point;
  impactSurge: number;
  isShown: () => boolean;
  measureDeskPoint: () => Point | undefined;
  now: number;
  offset: number;
  returnedAt: number;
  trails: Trail[];
  trip: Trip;
  width: number;
}

export const makeChargeTripFrame = (input: FrameInput) => {
  const {
    getBlur,
    getLamp,
    getPulse,
    getRift: readRift,
    height,
    igniteAt,
    impactKick,
    impactSurge,
    isShown,
    measureDeskPoint,
    now,
    offset,
    returnedAt,
    trails,
    trip,
    width,
  } = input;
  const live = trails.filter(
    (trail) => now - trail.departedAt < getTrailsOutMs(trail.length)
  );
  const here = live.length > 0 ? measureDeskPoint() : undefined;
  const burning: TripTrails[] = live.map((trail) => ({
    elapsed: now - trail.departedAt,
    length: trail.length,
    shift:
      trail.anchor && here
        ? { x: trail.anchor.x - here.x, y: trail.anchor.y - here.y }
        : { x: 0, y: 0 },
  }));
  const since = now - returnedAt;
  const arriving = trip === "returning" && since < RETURN_MS;
  const rift = readRift();
  const gathering = trip === "parked" && rift.orb > 0;
  if (burning.length === 0 && !arriving && !gathering) {
    return { burning, frame: undefined };
  }
  const landed = arriving ? since - ARRIVAL.appearMs : -1;
  const frost = arriving ? getFrost(since) : 0;
  const steam = arriving ? getSteam(since) : 0;
  let clip = { from: Number.MIN_SAFE_INTEGER, to: Number.MAX_SAFE_INTEGER };
  if (trip === "departing") {
    clip = { from: -DEPARTURE.slicePx, to: Number.MAX_SAFE_INTEGER };
  } else if (trip === "returning") {
    clip = { from: Number.MIN_SAFE_INTEGER, to: ARRIVAL.slidePx };
  }
  const frame: TripFrame = {
    arrival: arriving ? since : -1,
    bounds: getChargeBounds(
      width,
      height,
      igniteAt,
      burning,
      arriving,
      trip === "departing",
      gathering ? rift.x : undefined
    ),
    car: {
      blur: getBlur(),
      frost,
      glare: landed >= 0 ? Math.max(0, 1 - landed / GLARE_MS) : 0,
      offset,
      standing: isShown(),
    },
    clip,
    impact: {
      kickX: impactKick.x,
      kickY: impactKick.y,
      pulse: getPulse(),
      surge: impactSurge,
    },
    rift,
    scale: 0,
    skid: arriving
      ? Math.min(1, Math.max(0, (RETURN_MS - since) / SKID_FADE_MS))
      : 0,
    lamp: steam > 0 ? getLamp() : undefined,
    steam: arriving
      ? { amount: steam, since: since - ARRIVAL.steamFromMs }
      : { amount: 0, since: 0 },
    time: now / 1000,
    trails: burning,
    vapour: landed >= 0 ? Math.min(1, landed / 200) * frost : 0,
  };
  return { burning, frame };
};
