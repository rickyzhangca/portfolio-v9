import { NOCTURNE_START_ATTRIBUTE } from "@/lib/color-scheme";
import type { LampConfig, LightingMode } from "@/lib/lamp-config";
import { RENDER_PASS_INDEX, type RenderPass } from "@/lib/render-pass";
import { hasListeners, type LampPosition } from "./desk-lamp-listeners";
import { clearNightVariable, writeNightVariable } from "./desk-lamp-night";
import {
  type LampFlare,
  smoothStep,
  lampState as state,
  targetNightMix,
} from "./desk-lamp-state";
import { computeScreenStudioRig, type ScreenStudioRig } from "./lighting-rig";

export const computeEffectiveHeight = (mix: number) => {
  const smooth = smoothStep(mix);
  return (
    state.config.heightPx +
    (state.config.nocturneElevationPx - state.config.heightPx) * smooth
  );
};

export const updateStudioRig = () => {
  const vh = typeof window === "undefined" ? 900 : window.innerHeight || 900;
  const vw = typeof window === "undefined" ? 1440 : window.innerWidth || 1440;
  const { flare, lamp } = state;
  const weight = flare ? Math.min(1, flare.weight) : 0;
  state.studioRig = computeScreenStudioRig({
    config: state.config,
    lamp: {
      x: lamp.x + ((flare?.x ?? 0) - lamp.x) * weight,
      y: lamp.y + ((flare?.y ?? 0) - lamp.y) * weight,
    },
    nocturne: state.nocturneMix,
    renderPass: RENDER_PASS_INDEX[state.renderPass],
    viewportHeight: vh,
    viewportWidth: vw,
  });
};

export const syncLitFromLamp = () => {
  const { lamp, lit, flare, nocturneMix, studioRig } = state;
  let rigX = lamp.x;
  let rigY = lamp.y;
  if (nocturneMix > 0) {
    const smooth = smoothStep(nocturneMix);
    rigX = lamp.x + (studioRig.horizon.cx - lamp.x) * smooth;
    rigY = lamp.y + (studioRig.horizon.cy - lamp.y) * smooth;
  }
  const weight = flare ? Math.min(1, flare.weight) : 0;
  lit.x = rigX + ((flare?.x ?? 0) - rigX) * weight;
  lit.y = rigY + ((flare?.y ?? 0) - rigY) * weight;
};

export const updateLampLight = () => {
  state.effectiveHeightPx = computeEffectiveHeight(state.nocturneMix);
  updateStudioRig();
  state.intensity = 1 + 2 * (state.flare?.brightness ?? 0);
  syncLitFromLamp();
};

export const getLampConfig = (): LampConfig => state.config;
export const getRenderPass = (): RenderPass => state.renderPass;
export const getLightingMode = (): LightingMode => state.lightingMode;
export const getNocturneMix = (): number => state.nocturneMix;
export const getEffectiveLampHeight = (): number => state.effectiveHeightPx;
export const getStudioRig = (): ScreenStudioRig => state.studioRig;
export const getLampIntensity = () => state.intensity;
export const getLampPointer = (): LampPosition => state.lamp;

export const setRenderPass = (next: RenderPass) => {
  if (next === state.renderPass) {
    return;
  }
  state.renderPass = next;
  updateStudioRig();
  state.wake();
};

export const setLampConfig = (next: LampConfig) => {
  state.config = next;
  state.effectiveHeightPx = computeEffectiveHeight(state.nocturneMix);
  updateStudioRig();
  state.wake();
};

export const setLightingMode = (next: LightingMode) => {
  const previous = state.lightingMode;
  state.lightingMode = next;
  const root =
    typeof document === "undefined" ? null : document.documentElement;
  const isFirstPaint = root?.hasAttribute(NOCTURNE_START_ATTRIBUTE);
  if (
    isFirstPaint ||
    !hasListeners() ||
    state.sceneHidden ||
    previous === "off" ||
    next === "off"
  ) {
    state.nocturneMix = next === "off" ? 0 : targetNightMix();
    state.effectiveHeightPx = computeEffectiveHeight(state.nocturneMix);
    updateStudioRig();
    if (next === "off") {
      clearNightVariable();
    } else {
      writeNightVariable(state.nocturneMix);
    }
    root?.removeAttribute(NOCTURNE_START_ATTRIBUTE);
  }
  if (previous !== next) {
    state.wake();
  }
};

/** Flare weight moves the light; brightness changes shadow strength only. */
export const setLampFlare = (next: LampFlare | null) => {
  const active =
    next && (next.weight > 0.001 || next.brightness > 0.001) ? next : null;
  const { flare } = state;
  if (
    flare?.x === active?.x &&
    flare?.y === active?.y &&
    flare?.weight === active?.weight &&
    flare?.brightness === active?.brightness
  ) {
    return;
  }
  state.flare = active;
  updateStudioRig();
  state.wake();
};
