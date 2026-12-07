import { useStore } from "jotai";
import { useEffect, useLayoutEffect, useState } from "react";
import { isDeskLampSupported } from "@/components/lighting/desk-lamp";
import { colorSchemeAtom, lightingModeAtom } from "@/context/atoms";
import { resolveLightingMode } from "@/hooks/use-color-scheme";
import type { CanvasEntrancePhase } from "@/hooks/use-canvas-entrance";
import { type ColorScheme, NOCTURNE_START_ATTRIBUTE } from "@/lib/color-scheme";
import type { LightingMode } from "@/lib/lamp-config";

/**
 * Whether the desk lamp is coming on by default: `pending` while WebGPU is
 * asked for an adapter, `found` once one answers, `none` when the lamp stays
 * as it is.
 */
export type DeskLampProbe = "pending" | "found" | "none";

// Once per page load: after that the lamp stays as the visitor left it, even
// when the canvas remounts.
let hasSwitchedOn = false;

/** `?lighting=nocturne` forces the night desk; otherwise the visitor's scheme. */
const getRequestedLightingMode = (scheme: ColorScheme): LightingMode => {
  const requested = new URLSearchParams(window.location.search).get("lighting");
  return requested === "nocturne" ? "nocturne" : resolveLightingMode(scheme);
};

/**
 * Asks desktop Chromium for a WebGPU adapter that can actually draw.
 * `navigator.gpu` alone is not enough: browsers without a usable GPU expose
 * it and then return no adapter, and the lamp would flick on and off again.
 */
export const useDeskLampProbe = (enabled: boolean): DeskLampProbe => {
  const [probe, setProbe] = useState<DeskLampProbe>(() =>
    hasSwitchedOn || !enabled || !isDeskLampSupported() ? "none" : "pending"
  );

  useEffect(() => {
    if (probe !== "pending") {
      return;
    }
    let cancelled = false;
    navigator.gpu
      .requestAdapter()
      .then((adapter) => {
        if (!cancelled) {
          setProbe(adapter ? "found" : "none");
        }
      })
      .catch(() => {
        // No adapter: the plain DOM rendering stays.
        if (!cancelled) {
          setProbe("none");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [probe]);

  return probe;
};

/**
 * Switches studio lighting on once the probe finds an adapter, in the
 * visitor's colour scheme (Desk Lamp by day, Nocturne by night), or Nocturne
 * when `?lighting=nocturne` is present.
 *
 * The adapter usually answers while the scene still waits, hidden, for its
 * first view; the lamp then comes on unseen and the cards rise already lit.
 * An answer that arrives once the wave has started waits for the cards to
 * settle, because starting WebGPU mid-wave would cost it frames.
 */
export const useDefaultDeskLamp = (
  probe: DeskLampProbe,
  entrance: CanvasEntrancePhase
) => {
  const store = useStore();

  useLayoutEffect(() => {
    if (probe === "none") {
      document.documentElement.removeAttribute(NOCTURNE_START_ATTRIBUTE);
    }
  }, [probe]);

  useEffect(() => {
    if (probe === "found" && entrance !== "playing" && !hasSwitchedOn) {
      hasSwitchedOn = true;
      store.set(
        lightingModeAtom,
        getRequestedLightingMode(store.get(colorSchemeAtom))
      );
    }
  }, [entrance, probe, store]);
};
