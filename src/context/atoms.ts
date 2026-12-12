import { atom } from "jotai";
import { atomWithStorage, createJSONStorage } from "jotai/utils";
import {
  COLOR_SCHEME_STORAGE_KEY,
  type ColorScheme,
  isColorScheme,
} from "@/lib/color-scheme";
import { DEFAULT_FAN_CONFIG, type FanConfig } from "@/lib/fan";
import {
  DEFAULT_LAMP_CONFIG,
  type LampConfig,
  type LightingMode,
} from "@/lib/lamp-config";
import {
  DEFAULT_PAPER_PLANE_VARIANT,
  type PaperPlaneVariant,
} from "@/lib/origami-plane";
import {
  NO_RENDER_OVERLAYS,
  type RenderOverlays,
  type RenderPass,
} from "@/lib/render-pass";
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

const colorSchemeStorage = createJSONStorage<ColorScheme>(() => localStorage);

/**
 * Auto, light or dark, kept across visits. Under the lamp, light is the lit
 * desk and dark is Nocturne; auto follows the system's preference.
 */
export const colorSchemeAtom = atomWithStorage<ColorScheme>(
  COLOR_SCHEME_STORAGE_KEY,
  "auto",
  {
    ...colorSchemeStorage,
    getItem: (key, initialValue) => {
      const stored = colorSchemeStorage.getItem(key, initialValue);
      return isColorScheme(stored) ? stored : initialValue;
    },
  },
  { getOnInit: true }
);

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

/** What the lit desk draws, from the playground's Render tab. */
export const renderPassAtom = atom<RenderPass>("final");

/** Selected playground panel, retained across opens for this page session. */
export const playgroundTabAtom = atom<"lighting" | "render" | "variants">(
  "lighting"
);

/** Active paper airplane fold model on the desk, from the playground's Variants tab. */
export const paperPlaneVariantAtom = atom<PaperPlaneVariant>(
  DEFAULT_PAPER_PLANE_VARIANT
);

/** What the playground's Render tab draws over the desk, any together. */
export const renderOverlaysAtom = atom<RenderOverlays>(NO_RENDER_OVERLAYS);
