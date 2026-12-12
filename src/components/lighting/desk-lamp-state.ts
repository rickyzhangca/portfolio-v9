import {
  DEFAULT_LAMP_CONFIG,
  type LampConfig,
  type LightingMode,
} from "@/lib/lamp-config";
import type { RenderPass } from "@/lib/render-pass";
import type { LampPosition } from "./desk-lamp-listeners";
import { computeScreenStudioRig, type ScreenStudioRig } from "./lighting-rig";

export interface LampFlare extends LampPosition {
  brightness: number;
  weight: number;
}

interface LampState {
  cancel: () => void;
  catchingUp: boolean;
  catchUpSince: number;
  config: LampConfig;
  effectiveHeightPx: number;
  entranceStartedAt: number | null;
  flare: LampFlare | null;
  intensity: number;
  lamp: LampPosition;
  lastTime: number;
  lightingMode: LightingMode;
  lit: LampPosition;
  markPrePaint: () => void;
  nocturneMix: number;
  pauses: Set<string>;
  renderPass: RenderPass;
  resumeGeneration: number;
  sceneHidden: boolean;
  shadowsHeld: boolean;
  smoothNextResume: boolean;
  studioRig: ScreenStudioRig;
  target: LampPosition | null;
  wake: () => void;
}

export const lampState: LampState = {
  config: DEFAULT_LAMP_CONFIG,
  lightingMode: "lamp",
  nocturneMix: 0,
  effectiveHeightPx: DEFAULT_LAMP_CONFIG.heightPx,
  renderPass: "final",
  studioRig: computeScreenStudioRig({
    config: DEFAULT_LAMP_CONFIG,
    lamp: { x: 0, y: 0 },
    nocturne: 0,
    viewportHeight: 900,
    viewportWidth: 1440,
  }),
  lamp: { x: 0, y: 0 },
  lit: { x: 0, y: 0 },
  flare: null,
  intensity: 1,
  target: null,
  lastTime: 0,
  shadowsHeld: false,
  entranceStartedAt: null,
  sceneHidden: false,
  pauses: new Set<string>(),
  resumeGeneration: 0,
  smoothNextResume: false,
  catchingUp: false,
  catchUpSince: 0,
  wake: () => undefined,
  cancel: () => undefined,
  markPrePaint: () => undefined,
};

export const NOCTURNE_EPSILON = 0.002;
export const POSITION_EPSILON = 0.05;
export const smoothStep = (t: number) => t * t * (3 - 2 * t);
export const targetNightMix = () =>
  lampState.lightingMode === "nocturne" ? 1 : 0;
export const restingPosition = (): LampPosition => ({
  x: window.innerWidth * 0.3,
  y: window.innerHeight * 0.18,
});
