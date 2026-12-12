import type { RefObject } from "react";
import type { CarGlow } from "@/components/lighting/car-glow";
import { setLampFlare, wakeLamp } from "@/components/lighting/desk-lamp";
import type { createChargeAssets } from "./charge-assets";
import type { createRoomDim } from "./charge-dim";
import type { createDimLayer } from "./charge-dim-layer";
import type { createChargeLoop } from "./charge-loop";
import type { createPlasmaLayer } from "./charge-plasma-layer";
import type { createChargeScene } from "./charge-scene";
import type { ChargeState } from "./charge-state";

interface LifecycleDependencies {
  assets: ReturnType<typeof createChargeAssets>;
  body: HTMLDivElement | null;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  dim: ReturnType<typeof createRoomDim>;
  dimLayer: ReturnType<typeof createDimLayer>;
  glow: CarGlow | undefined;
  loop: ReturnType<typeof createChargeLoop>;
  plasmaLayer: ReturnType<typeof createPlasmaLayer>;
  quenchRef: RefObject<() => void>;
  scene: ReturnType<typeof createChargeScene>;
  startRef: RefObject<() => void>;
  state: ChargeState;
}

export const createChargeLifecycle = ({
  assets,
  body,
  canvas,
  context,
  dim,
  dimLayer,
  glow,
  loop,
  plasmaLayer,
  quenchRef,
  scene,
  startRef,
  state,
}: LifecycleDependencies) => {
  const clearGlow = () => {
    let hadGlow = false;
    for (const light of glow?.lights ?? []) {
      if (light.intensity > 0) {
        light.intensity = 0;
        hadGlow = true;
      }
    }
    if (hadGlow) {
      wakeLamp();
    }
  };
  const clearBody = () => {
    if (body) {
      body.style.transform = "";
      body.style.opacity = "";
      body.style.clipPath = "";
    }
  };
  const quench = () => {
    dim.clear();
    state.plasmaLight = 0;
    dimLayer.remove();
    plasmaLayer.remove();
    setLampFlare(null);
    dimLayer.raise(false);
    if (state.trip === "parked") {
      state.level = 0;
      state.fedOrb = 0;
      state.absorbedMass = 0;
      state.impactSurge = 0;
      state.impactKick.x = 0;
      state.impactKick.y = 0;
      state.impactVel.x = 0;
      state.impactVel.y = 0;
      state.arcs = [];
      state.motes = [];
      state.twinkles = [];
      state.sliceBolts = [];
      clearGlow();
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.restore();
      clearBody();
      if (state.trails.length === 0) {
        scene.shader.clear();
        loop.cancel();
      }
    }
  };
  const dispose = () => {
    assets.disposed = true;
    loop.cancel();
    clearTimeout(state.steamTimer);
    startRef.current = () => undefined;
    quenchRef.current = () => undefined;
    assets.renderer?.destroy();
    dimLayer.remove();
    plasmaLayer.remove();
    setLampFlare(null);
    dimLayer.raise(false);
    clearGlow();
    canvas.style.transform = "";
    canvas.style.maskImage = "";
    canvas.style.setProperty("-webkit-mask-image", "");
    clearBody();
  };
  return { dispose, quench };
};
