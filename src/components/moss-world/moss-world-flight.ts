import { syncPausedLampNow } from "@/components/lighting/desk-lamp";
import { getMossFlightPose, MOSS_CLOUD_SEAL } from "@/lib/moss-flight";
import {
  applyDeskFlightStyle,
  applyForegroundFlight,
  resetHudFlightStyle,
} from "./moss-flight-style";
import {
  clamp,
  computeAscentZ,
  computeDeskTransform,
  computePierceMist,
} from "./moss-world-environment";
import type { MossWorldRefs } from "./moss-world-refs";

export const ASCENT_DURATION_MS = 2300;
export const DESCENT_DURATION_MS = 2400;

interface FlightOptions {
  height: number;
  measureGlassLenses: () => void;
  now: number;
  reduced: boolean;
  refs: MossWorldRefs;
  resetDeskWindowStyle: () => void;
  showHud: () => void;
  width: number;
}

export const advanceMossFlight = ({
  height: vh,
  measureGlassLenses,
  now,
  reduced,
  refs,
  resetDeskWindowStyle,
  showHud,
}: FlightOptions): boolean => {
  const deskEl = refs.canvasWindowRef.current?.current ?? null;
  const phase = refs.transitionPhaseRef.current;
  if (phase === "open") {
    return true;
  }
  if (!refs.rendererRef.current) {
    return false;
  }
  refs.transitionStartMsRef.current ??= now;
  const ascending = phase === "ascent";
  const duration = ascending ? ASCENT_DURATION_MS : DESCENT_DURATION_MS;
  const u = reduced
    ? 1
    : clamp((now - refs.transitionStartMsRef.current) / duration, 0, 1);
  const { cloud, height } = getMossFlightPose(u, phase);
  refs.flightHeightRef.current = height;
  const foregroundRefs = {
    backButton: refs.backButtonRef,
    dock: refs.dockRef,
    flightLens: refs.flightBackLensRef,
    glassLenses: refs.glassLensesRef,
    hudCard: refs.hudCardRef,
    transition: refs.transitionStateRef,
  };
  applyForegroundFlight(
    foregroundRefs,
    clamp((1 - cloud) / 0.42, 0, 1),
    cloud,
    computeAscentZ(cloud),
    computePierceMist(cloud),
    vh
  );
  if (cloud < MOSS_CLOUD_SEAL && deskEl) {
    applyDeskFlightStyle(
      deskEl,
      computeDeskTransform(height, vh),
      "1",
      (1 - cloud / MOSS_CLOUD_SEAL).toFixed(4)
    );
  } else if (
    ascending &&
    !refs.ascentNotifiedRef.current &&
    cloud >= MOSS_CLOUD_SEAL
  ) {
    refs.ascentNotifiedRef.current = true;
    resetDeskWindowStyle();
    showHud();
    refs.onAscentCompleteRef.current?.();
  } else if (!ascending && deskEl) {
    applyDeskFlightStyle(deskEl, "", "0", "0");
    if (deskEl.offsetWidth > 0) {
      syncPausedLampNow(!refs.descentLampSyncedRef.current);
      refs.descentLampSyncedRef.current = true;
    }
  }
  if (u >= 1) {
    refs.transitionPhaseRef.current = "open";
    refs.transitionStartMsRef.current = null;
    if (!ascending) {
      resetDeskWindowStyle();
      refs.onRequestCloseRef.current(null, refs.descentOriginRef.current);
      return false;
    }
    resetHudFlightStyle(foregroundRefs);
    measureGlassLenses();
  }
  return true;
};
