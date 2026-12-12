import {
  ARRIVAL,
  CHARGE_ORB,
  DEPARTURE,
  type getChargeOrb,
  getOrb,
  type getSliceTimes,
} from "@/lib/flux-charge";
import { SLICE_OPEN_MS, SNAP_FLASH_MS } from "./charge-config";
import type { Trip } from "./flux-charge";

export interface RiftState {
  chargedOrb: ReturnType<typeof getChargeOrb>;
  departedAt: number;
  emergedMs: number;
  fedOrb: number;
  impactSurge: number;
  rear: number;
  returnedAt: number;
  slice: ReturnType<typeof getSliceTimes>;
  trip: Trip;
  width: number;
}

export const getRift = (state: RiftState, now: number) => {
  const {
    chargedOrb,
    departedAt,
    emergedMs,
    fedOrb,
    impactSurge,
    rear,
    returnedAt,
    slice,
    trip,
    width,
  } = state;
  if (trip === "departing") {
    const elapsed = now - departedAt;
    const open =
      elapsed >= slice.opensAt && elapsed < slice.goneAt
        ? Math.min(1, (elapsed - slice.opensAt) / SLICE_OPEN_MS)
        : 0;
    const since = elapsed - slice.goneAt;
    const orb = getOrb(elapsed, width, rear, chargedOrb);
    return {
      heat: elapsed >= slice.noseAt && elapsed < slice.goneAt ? 1 : 0,
      open,
      orb: elapsed < slice.goneAt ? orb.size : 0,
      since: since >= 0 && since < SNAP_FLASH_MS ? since : -1,
      x: orb.x,
    };
  }
  if (trip === "returning") {
    const since = now - returnedAt;
    const [, , lastFlash = 0] = ARRIVAL.flashesMs;
    const open =
      since >= lastFlash
        ? Math.min(1, (since - lastFlash) / SLICE_OPEN_MS) *
          (1 - Math.min(1, Math.max(0, (since - emergedMs) / 90)))
        : 0;
    return {
      heat:
        since >= ARRIVAL.appearMs && since < emergedMs
          ? 1
          : Math.max(0, 1 - (since - emergedMs) / 90),
      open,
      orb: 0,
      since: -1,
      x: ARRIVAL.slidePx,
    };
  }
  if (trip === "parked") {
    const lead = DEPARTURE.orbLeadPx * CHARGE_ORB.lead;
    const size = fedOrb > 0 ? Math.min(1.25, fedOrb + impactSurge * 0.12) : 0;
    return { heat: 0, open: 0, orb: size, since: -1, x: -lead };
  }
  return { heat: 0, open: 0, orb: 0, since: -1, x: 0 };
};
