import { getChargeOrb, type Point } from "@/lib/flux-charge";
import type { Arc } from "./charge-arcs";
import type { Twinkle } from "./charge-lights";
import type { Mote } from "./charge-motes";
import type { SliceBolt } from "./charge-slice-bolts";
import type { Trail } from "./charge-trip-frame";
import type { Trip } from "./flux-charge";
import type { TripTrails } from "./trip-renderer";

export interface ChargeState {
  absorbedMass: number;
  arcs: Arc[];
  chargedOrb: ReturnType<typeof getChargeOrb>;
  departedAt: number;
  departedCalled: boolean;
  fedOrb: number;
  impactKick: Point;
  impactSurge: number;
  impactVel: Point;
  lastBurning: TripTrails[];
  level: number;
  motes: Mote[];
  pixelRatio: number;
  plasmaFlicker: number;
  plasmaFlickerNext: number;
  plasmaFlickerTarget: number;
  plasmaLight: number;
  plasmaShift: number;
  returnedAt: number;
  returnedCalled: boolean;
  sliceBolts: SliceBolt[];
  steamTimer: number | undefined;
  trails: Trail[];
  trip: Trip;
  twinkles: Twinkle[];
}

export const createChargeState = (trip: Trip): ChargeState => ({
  absorbedMass: 0,
  arcs: [],
  chargedOrb: getChargeOrb(0),
  departedAt: Number.NEGATIVE_INFINITY,
  departedCalled: false,
  fedOrb: 0,
  impactKick: { x: 0, y: 0 },
  impactSurge: 0,
  impactVel: { x: 0, y: 0 },
  lastBurning: [],
  level: 0,
  motes: [],
  pixelRatio: 1,
  plasmaFlicker: 1,
  plasmaFlickerNext: 0,
  plasmaFlickerTarget: 1,
  plasmaLight: 0,
  plasmaShift: 0,
  returnedAt: Number.NEGATIVE_INFINITY,
  returnedCalled: false,
  sliceBolts: [],
  steamTimer: undefined,
  trails: [],
  trip,
  twinkles: [],
});
