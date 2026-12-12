import type { RefObject } from "react";
import type { CarGlow } from "@/components/lighting/car-glow";
import type { LampPosition } from "@/components/lighting/desk-lamp";
import { ARRIVAL, getDriveDistance, getSliceTimes } from "@/lib/flux-charge";
import { createArcAdder } from "./charge-arcs";
import { createArrivalBolts } from "./charge-arrival-bolts";
import { createChargeAssets } from "./charge-assets";
import { TRACKS } from "./charge-config";
import { createRoomDim } from "./charge-dim";
import { createDimLayer } from "./charge-dim-layer";
import { createChargeEffects } from "./charge-effects";
import { createChargeEmitter } from "./charge-emitter";
import { createChargeFrame } from "./charge-frame";
import { createChargeLifecycle } from "./charge-lifecycle";
import { createChargeLoop } from "./charge-loop";
import { createMoteEmitter } from "./charge-mote-emitter";
import { createChargePaint } from "./charge-paint";
import { createPlasmaLayer } from "./charge-plasma-layer";
import { createChargeScene } from "./charge-scene";
import { createChargeSimulation } from "./charge-simulation";
import { createChargeState } from "./charge-state";
import type { Trip } from "./flux-charge";

interface ChargeRuntimeOptions {
  bodyRef: RefObject<HTMLDivElement | null>;
  callbacksRef: RefObject<{ onDeparted: () => void; onReturned: () => void }>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  chargingRef: RefObject<boolean>;
  glow?: CarGlow;
  height: number;
  image: string;
  lampRef: RefObject<LampPosition | null>;
  obscuredRef: RefObject<boolean>;
  quenchRef: RefObject<() => void>;
  shaderCanvasRef: RefObject<HTMLCanvasElement | null>;
  startRef: RefObject<() => void>;
  tripRef: RefObject<Trip>;
  width: number;
}

export const mountChargeRuntime = ({
  bodyRef,
  callbacksRef,
  canvasRef,
  chargingRef,
  glow,
  height,
  image,
  lampRef,
  obscuredRef,
  quenchRef,
  shaderCanvasRef,
  startRef,
  tripRef,
  width,
}: ChargeRuntimeOptions) => {
  const canvas = canvasRef.current;
  const shaderCanvas = shaderCanvasRef.current;
  const context = canvas?.getContext("2d");
  if (!(canvas && shaderCanvas && context)) {
    return;
  }
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const state = createChargeState(tripRef.current);
  const assets = createChargeAssets(
    shaderCanvas,
    image,
    width,
    height,
    () => state.trip
  );
  const plasmaLayer = createPlasmaLayer(bodyRef, width, height);
  const dimLayer = createDimLayer(bodyRef, width);
  const dim = createRoomDim(dimLayer);
  const driveDistance = getDriveDistance(width);
  const rear = width * TRACKS.rear;
  const slice = getSliceTimes(width, rear);
  const emergedMs =
    ARRIVAL.appearMs +
    ARRIVAL.slideMs *
      (1 - Math.sqrt(Math.max(0, (ARRIVAL.slidePx - width) / ARRIVAL.slidePx)));
  const effects = createChargeEffects({
    assets,
    driveDistance,
    emergedMs,
    obscuredRef,
    plasmaLayer,
    rear,
    reducedMotion,
    slice,
    state,
    width,
  });
  const addArc = createArcAdder(state);
  const spawnCharge = createChargeEmitter(width, height, addArc);
  const spawnMotes = createMoteEmitter(width, height);
  const arrivalBolts = createArrivalBolts(height, addArc);
  const paint = createChargePaint({
    assets,
    canvas,
    context,
    effects,
    height,
    renderShader: (now, offset) =>
      scene.shader.render(now, offset, state.trip, state.departedAt),
    slice,
    state,
    width,
  });
  const scene = createChargeScene({
    assets,
    bodyRef,
    canvas,
    effects,
    getBumperGlow: paint.getBumperGlow,
    glow,
    height,
    lampRef,
    reducedMotion,
    shaderCanvas,
    slice,
    state,
    width,
  });
  const simulation = createChargeSimulation({
    arrivalBolts,
    assets,
    callbacksRef,
    chargingRef,
    driveDistance,
    emergedMs,
    height,
    isShown: effects.isShown,
    measureDeskPoint: scene.measureDeskPoint,
    measureFireLength: scene.measureFireLength,
    shader: scene.shader,
    slice,
    spawnCharge,
    spawnMotes,
    state,
    tripRef,
  });
  const run = createChargeFrame({
    dim,
    effects,
    obscuredRef,
    paint,
    plasmaLayer,
    reducedMotion,
    scene,
    simulation,
    state,
  });
  const loop = createChargeLoop({
    isDisposed: () => assets.disposed,
    requestOutline: assets.requestOutline,
    resize: paint.resize,
    run,
  });
  startRef.current = loop.start;
  const lifecycle = createChargeLifecycle({
    assets,
    body: bodyRef.current,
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
  });
  quenchRef.current = lifecycle.quench;
  if (
    (chargingRef.current && !obscuredRef.current) ||
    tripRef.current !== "parked"
  ) {
    startRef.current();
  }
  return lifecycle.dispose;
};
