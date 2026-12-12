import type { RefObject } from "react";
import {
  CHARGE_ORB,
  DEPARTURE,
  getArrivalOffset,
  getChargeOrb,
  getDriveOffset,
  type getSliceTimes,
  OPEN_MS,
  type Point,
  RETURN_MS,
  stepCharge,
} from "@/lib/flux-charge";
import type { createArrivalBolts } from "./charge-arrival-bolts";
import type { createChargeAssets } from "./charge-assets";
import {
  MAX_TRAILS,
  STEAM_UPLOAD_DELAY_MS,
  SURGE_SECONDS,
  TWINKLE_LIFE_MS,
} from "./charge-config";
import type { createChargeEmitter } from "./charge-emitter";
import type { createMoteEmitter } from "./charge-mote-emitter";
import { stepOrb } from "./charge-orb-dynamics";
import type { createChargeShader } from "./charge-shader";
import type { ChargeState } from "./charge-state";
import type { Trip } from "./flux-charge";

interface SimulationDependencies {
  arrivalBolts: ReturnType<typeof createArrivalBolts>;
  assets: ReturnType<typeof createChargeAssets>;
  callbacksRef: RefObject<{ onDeparted: () => void; onReturned: () => void }>;
  chargingRef: RefObject<boolean>;
  driveDistance: number;
  emergedMs: number;
  height: number;
  isShown: (now: number) => boolean;
  measureDeskPoint: () => Point | undefined;
  measureFireLength: () => number;
  shader: ReturnType<typeof createChargeShader>;
  slice: ReturnType<typeof getSliceTimes>;
  spawnCharge: ReturnType<typeof createChargeEmitter>;
  spawnMotes: ReturnType<typeof createMoteEmitter>;
  state: ChargeState;
  tripRef: RefObject<Trip>;
}

export const createChargeSimulation = ({
  arrivalBolts,
  assets,
  callbacksRef,
  chargingRef,
  driveDistance,
  emergedMs,
  height,
  isShown,
  measureDeskPoint,
  measureFireLength,
  shader,
  slice,
  spawnCharge,
  spawnMotes,
  state,
  tripRef,
}: SimulationDependencies) => {
  const followTrip = (now: number) => {
    const next = tripRef.current;
    if (next === state.trip) {
      return;
    }
    state.trip = next;
    clearTimeout(state.steamTimer);
    if (next === "away") {
      state.steamTimer = window.setTimeout(() => {
        assets.renderer?.prepareSteam(true);
        shader.reserveReturn();
      }, STEAM_UPLOAD_DELAY_MS);
    }
    if (next === "departing") {
      const parkedOrb = getChargeOrb(state.level);
      state.chargedOrb = {
        lead: DEPARTURE.orbLeadPx * CHARGE_ORB.lead,
        size: Math.max(state.fedOrb, parkedOrb.size),
      };
      assets.renderer?.prepareSteam(false);
      state.departedAt = now;
      state.departedCalled = false;
      shader.resetReservation();
      state.sliceBolts = [];
      state.trails = [
        {
          anchor: measureDeskPoint(),
          departedAt: now,
          length: measureFireLength(),
        },
        ...state.trails,
      ].slice(0, MAX_TRAILS);
    } else if (next === "returning") {
      assets.renderer?.prepareSteam(true);
      state.returnedAt = now;
      state.returnedCalled = false;
      arrivalBolts.reset();
      state.level = 0;
    }
  };
  const step = (now: number, dt: number) => {
    const elapsed = now - state.departedAt;
    const departing = state.trip === "departing";
    const returning = state.trip === "returning";
    let offset = 0;
    if (departing) {
      offset = getDriveOffset(elapsed, driveDistance);
    } else if (returning) {
      offset = getArrivalOffset(now - state.returnedAt);
    }
    if (returning) {
      arrivalBolts.throwFlashForks(now, offset, state.returnedAt);
      arrivalBolts.throwLandingBolts(
        now,
        state.returnedAt,
        emergedMs,
        state.arcs,
        assets.outline
      );
    }
    if (departing && isShown(now)) {
      state.level = Math.min(1, state.level + dt / SURGE_SECONDS);
    } else if (isShown(now)) {
      state.level = stepCharge(state.level, chargingRef.current, dt);
    } else {
      state.level = 0;
      if (!returning) {
        state.arcs = [];
      }
    }
    if (departing && elapsed >= OPEN_MS && !state.departedCalled) {
      state.departedCalled = true;
      callbacksRef.current.onDeparted();
    }
    if (
      state.trip === "returning" &&
      now - state.returnedAt >= RETURN_MS &&
      !state.returnedCalled
    ) {
      state.returnedCalled = true;
      callbacksRef.current.onReturned();
    }
    if (isShown(now)) {
      spawnCharge(now, dt, state.level, assets.outline.coils, state.twinkles);
      spawnMotes({
        charging: chargingRef.current,
        coils: assets.outline.coils,
        departedAt: state.departedAt,
        dt,
        fedOrb: state.fedOrb,
        level: state.level,
        motes: state.motes,
        noseAt: slice.noseAt,
        now,
        trip: state.trip,
      });
    } else {
      state.motes = [];
    }
    state.arcs = state.arcs.filter((arc) => now - arc.born < arc.life);
    state.motes = state.motes.filter((mote) => now - mote.born < mote.life);
    state.twinkles = state.twinkles.filter(
      (twinkle) => now - twinkle.born < TWINKLE_LIFE_MS
    );
    const orb = stepOrb({
      absorbedMass: state.absorbedMass,
      charging: chargingRef.current,
      dt,
      fedOrb: state.fedOrb,
      height,
      impactKick: state.impactKick,
      impactSurge: state.impactSurge,
      impactVel: state.impactVel,
      level: state.level,
      motes: state.motes,
      now,
      trip: state.trip,
    });
    state.absorbedMass = orb.absorbedMass;
    state.fedOrb = orb.fedOrb;
    state.impactSurge = orb.impactSurge;
    return offset;
  };
  return { followTrip, step };
};
