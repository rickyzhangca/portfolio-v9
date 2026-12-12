import type { RefObject } from "react";
import type { CarGlow } from "@/components/lighting/car-glow";
import type { LampPosition } from "@/components/lighting/desk-lamp";
import type { getSliceTimes } from "@/lib/flux-charge";
import type { createChargeAssets } from "./charge-assets";
import { writeBodyTransform } from "./charge-body-transform";
import type { createChargeEffects } from "./charge-effects";
import { writeGlow as writeCarGlow } from "./charge-glow";
import {
  measureDeskPoint,
  measureFireLength,
  measureLamp,
} from "./charge-measure";
import { createChargeShader } from "./charge-shader";
import type { ChargeState } from "./charge-state";
import { makeChargeTripFrame } from "./charge-trip-frame";
import type { TripFrame } from "./trip-renderer";

interface SceneDependencies {
  assets: ReturnType<typeof createChargeAssets>;
  bodyRef: RefObject<HTMLDivElement | null>;
  canvas: HTMLCanvasElement;
  effects: ReturnType<typeof createChargeEffects>;
  getBumperGlow: (now: number) => number;
  glow: CarGlow | undefined;
  height: number;
  lampRef: RefObject<LampPosition | null>;
  reducedMotion: boolean;
  shaderCanvas: HTMLCanvasElement;
  slice: ReturnType<typeof getSliceTimes>;
  state: ChargeState;
  width: number;
}

export const createChargeScene = ({
  assets,
  bodyRef,
  canvas,
  effects,
  getBumperGlow,
  glow,
  height,
  lampRef,
  reducedMotion,
  shaderCanvas,
  slice,
  state,
  width,
}: SceneDependencies) => {
  const { getBlur, getPulse, getRift, isShown } = effects;
  const deskPoint = () => measureDeskPoint(bodyRef);
  const fireLength = () => measureFireLength(bodyRef, width);
  const getTripFrame = (now: number, offset: number): TripFrame | undefined => {
    const { burning, frame } = makeChargeTripFrame({
      getBlur: () => getBlur(now),
      getLamp: () => measureLamp(shaderCanvas, lampRef.current),
      getPulse,
      getRift: () => getRift(now),
      height,
      igniteAt: slice.igniteAt,
      impactKick: state.impactKick,
      impactSurge: state.impactSurge,
      isShown: () => isShown(now),
      measureDeskPoint: deskPoint,
      now,
      offset,
      returnedAt: state.returnedAt,
      trails: state.trails,
      trip: state.trip,
      width,
    });
    state.lastBurning = burning;
    return frame;
  };
  const shader = createChargeShader({
    canvas: shaderCanvas,
    getBurning: () => state.lastBurning,
    getFrame: getTripFrame,
    getPixelRatio: () => state.pixelRatio,
    getRenderer: () => assets.renderer,
    height,
    igniteAt: slice.igniteAt,
    width,
  });
  const writeBody = (now: number, offset: number) => {
    const rift = getRift(now);
    writeBodyTransform(canvas, bodyRef, {
      departedAt: state.departedAt,
      getBlur: () => getBlur(now),
      isShown: () => isShown(now),
      level: state.level,
      now,
      offset,
      reducedMotion,
      returnedAt: state.returnedAt,
      riftSince: rift.since,
      trip: state.trip,
      width,
    });
  };
  const writeGlow = (now: number, offset: number) => {
    if (!glow) {
      return;
    }
    writeCarGlow(glow, {
      arcs: state.arcs,
      getBumperGlow: () => getBumperGlow(now),
      getPulse,
      getRift: () => getRift(now),
      height,
      igniteAt: slice.igniteAt,
      level: state.level,
      lightMaps: assets.lightMaps,
      now,
      offset,
      returnedAt: state.returnedAt,
      trails: state.lastBurning,
      trip: state.trip,
      width,
    });
  };
  return {
    measureDeskPoint: deskPoint,
    measureFireLength: fireLength,
    shader,
    writeBody,
    writeGlow,
  };
};
