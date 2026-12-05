import { atom } from "jotai";
import { DEFAULT_FAN_CONFIG, type FanConfig } from "@/lib/fan";
import {
  DEFAULT_LAMP_CONFIG,
  type LampConfig,
  type LightingMode,
} from "@/lib/lamp-config";
import {
  DEFAULT_REPULSION_CONFIG,
  type RepulsionConfig,
} from "@/lib/repulsion";

export const repulsionConfigAtom = atom<RepulsionConfig>({
  ...DEFAULT_REPULSION_CONFIG,
});

export const fanConfigAtom = atom<FanConfig>({
  ...DEFAULT_FAN_CONFIG,
});

/** Active WebGPU lighting mode: plain daylight ("off"), cursor desk lamp ("lamp"), or Nocturne backlit dark mode ("nocturne"). */
export const lightingModeAtom = atom<LightingMode>("off");

/** Whether WebGPU studio lighting (Desk Lamp or Nocturne) is switched on. */
export const deskLampAtom = atom(
  (get) => get(lightingModeAtom) !== "off",
  (get, set, next: boolean | ((prev: boolean) => boolean)) => {
    const current = get(lightingModeAtom) !== "off";
    const resolved = typeof next === "function" ? next(current) : next;
    set(lightingModeAtom, resolved ? "lamp" : "off");
  }
);

/** The desk lamp and Nocturne rig's tunable settings, from the playground's Light tab. */
export const lampConfigAtom = atom<LampConfig>({
  ...DEFAULT_LAMP_CONFIG,
});
