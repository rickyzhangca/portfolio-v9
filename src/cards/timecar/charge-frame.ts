import type { RefObject } from "react";
import type { createRoomDim } from "./charge-dim";
import type { createChargeEffects } from "./charge-effects";
import type { createChargePaint } from "./charge-paint";
import type { createPlasmaLayer } from "./charge-plasma-layer";
import type { createChargeScene } from "./charge-scene";
import type { createChargeSimulation } from "./charge-simulation";
import type { ChargeState } from "./charge-state";

interface FrameDependencies {
  dim: ReturnType<typeof createRoomDim>;
  effects: ReturnType<typeof createChargeEffects>;
  obscuredRef: RefObject<boolean>;
  paint: ReturnType<typeof createChargePaint>;
  plasmaLayer: ReturnType<typeof createPlasmaLayer>;
  reducedMotion: boolean;
  scene: ReturnType<typeof createChargeScene>;
  simulation: ReturnType<typeof createChargeSimulation>;
  state: ChargeState;
}

export const createChargeFrame =
  ({
    dim,
    effects,
    obscuredRef,
    paint,
    plasmaLayer,
    reducedMotion,
    scene,
    simulation,
    state,
  }: FrameDependencies) =>
  (now: number, dt: number) => {
    simulation.followTrip(now);
    if (reducedMotion) {
      state.level = 0;
      scene.writeBody(now, 0);
      return false;
    }
    effects.stepFlicker(now, dt);
    const offset = simulation.step(now, dt);
    const shading = paint.draw(now, offset);
    scene.writeBody(now, offset);
    scene.writeGlow(now, offset);
    effects.writePlasmaLight(now);
    dim.write({
      departedAt: state.departedAt,
      dt,
      level: state.level,
      now,
      obscured: obscuredRef.current,
      plasmaActive: plasmaLayer.isActive(),
      plasmaLight: state.plasmaLight,
      plasmaShift: state.plasmaShift,
      reducedMotion,
      returnedAt: state.returnedAt,
      trip: state.trip,
    });
    const particles =
      state.arcs.length + state.twinkles.length + state.motes.length;
    const settled =
      state.level === 0 &&
      dim.isSettled() &&
      !plasmaLayer.isActive() &&
      particles === 0 &&
      !shading &&
      state.trip !== "departing" &&
      !(state.trip === "returning" && !state.returnedCalled);
    return !settled;
  };
