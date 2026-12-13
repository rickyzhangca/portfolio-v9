import { useCallback, useLayoutEffect } from "react";
import { pauseLamp } from "@/components/lighting/desk-lamp";
import { getMossFlightProgress } from "@/lib/moss-flight";
import {
  getDefaultMossCamera,
  MOSS_FLOOR,
  worldToViewport,
  zoomMossCameraAtPoint,
} from "@/lib/moss-floor";
import { isInMossMedia, MOSS_MEDIA_BOX } from "@/lib/moss-screen-layout";
import { applyDeskFlightStyle } from "./moss-flight-style";
import type { MossRenderFrameState } from "./moss-renderer-types";
import { captureDeskSnapshot } from "./moss-sweep";
import {
  getViewportSize,
  prefersReducedMotion,
} from "./moss-world-environment";
import { DESCENT_DURATION_MS } from "./moss-world-flight";
import type { MossWorldRefs } from "./moss-world-refs";

interface ControlOptions {
  getFrameState: () => MossRenderFrameState;
  measureGlassLenses: () => void;
  refs: MossWorldRefs;
  resetDeskWindowStyle: () => void;
  scheduleFrame: () => void;
  wakeLoop: () => void;
}

export const usePauseDeskLamp = () => {
  useLayoutEffect(() => {
    pauseLamp(true, "moss-world");
    return () => pauseLamp(false, "moss-world");
  }, []);
};

export const useMossControls = ({
  getFrameState,
  measureGlassLenses,
  refs,
  resetDeskWindowStyle,
  scheduleFrame,
  wakeLoop,
}: ControlOptions) => {
  const resetCamera = useCallback(() => {
    const { height: vh, width: vw } = getViewportSize();
    const def = getDefaultMossCamera(vw, vh);
    refs.targetCameraRef.current = def;
    if (prefersReducedMotion()) {
      refs.currentCameraRef.current = def;
    }
    wakeLoop();
  }, [refs, wakeLoop]);
  // The camera never pans: zooming grows the iPad about its own centre.
  const zoomInPlace = useCallback(
    (nextZoom: number) => {
      const { height: vh, width: vw } = getViewportSize();
      const rest = getDefaultMossCamera(vw, vh);
      const { ipad } = MOSS_FLOOR;
      const anchor = worldToViewport(ipad.x, ipad.y, rest, vw, vh);
      const next = zoomMossCameraAtPoint(
        refs.targetCameraRef.current,
        nextZoom,
        anchor.x,
        anchor.y,
        vw,
        vh
      );
      refs.targetCameraRef.current = next;
      if (prefersReducedMotion()) {
        refs.currentCameraRef.current = next;
      }
      wakeLoop();
    },
    [refs, wakeLoop]
  );
  const requestClose = useCallback(
    (origin?: { x: number; y: number }) => {
      if (refs.closingRef.current) {
        return;
      }
      refs.closingRef.current = true;
      const resolveOrigin = (): { x: number; y: number } => {
        if (origin) {
          return origin;
        }
        const button = refs.backButtonRef.current;
        if (button) {
          const rect = button.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
            };
          }
        }
        return { x: 46, y: 46 };
      };
      const closeOrigin = resolveOrigin();
      const renderer = refs.rendererRef.current;
      if (renderer && !prefersReducedMotion() && refs.canvasWindowRef.current) {
        refs.descentOriginRef.current = closeOrigin;
        refs.descentLampSyncedRef.current = false;
        measureGlassLenses();
        refs.flightBackLensRef.current = {
          ...refs.flightBackLensRef.current,
          dy: 0,
          scale: 1,
          visible: true,
        };
        const deskEl = refs.canvasWindowRef.current.current;
        if (deskEl && refs.ascentNotifiedRef.current) {
          applyDeskFlightStyle(deskEl, "", "0", "0");
        }
        refs.onDescentStartRef.current?.();
        refs.transitionPhaseRef.current = "descent";
        refs.transitionStartMsRef.current =
          performance.now() -
          getMossFlightProgress(refs.flightHeightRef.current, "descent") *
            DESCENT_DURATION_MS;
        refs.ambientDeadlineRef.current = null;
        scheduleFrame();
        return;
      }
      if (refs.rafIdRef.current !== null) {
        cancelAnimationFrame(refs.rafIdRef.current);
        refs.rafIdRef.current = null;
      }
      resetDeskWindowStyle();
      refs.onRequestCloseRef.current(captureDeskSnapshot(), closeOrigin);
    },
    [measureGlassLenses, refs, resetDeskWindowStyle, scheduleFrame]
  );
  const hitTestScreenPoint = useCallback(
    (clientX: number, clientY: number): boolean => {
      const { height: vh, width: vw } = getViewportSize();
      const renderer = refs.rendererRef.current;
      if (renderer) {
        const hit = renderer.hitTestScreen(
          clientX / vw,
          clientY / vh,
          getFrameState()
        );
        return hit !== null && isInMossMedia(hit.u, hit.v, MOSS_MEDIA_BOX);
      }
      const fallbackScreen = refs.fallbackScreenRef.current;
      if (!fallbackScreen) {
        return false;
      }
      const rect = fallbackScreen.getBoundingClientRect();
      return (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      );
    },
    [getFrameState, refs]
  );
  const handleBackHoverChange = useCallback(
    (hovered: boolean) => {
      refs.backHoverTargetRef.current = hovered ? 1 : 0;
      wakeLoop();
    },
    [refs, wakeLoop]
  );
  // The magnifying dock resizes its glass and moves Close beside it.
  const handleDockLayout = useCallback(() => {
    measureGlassLenses();
    wakeLoop();
  }, [measureGlassLenses, wakeLoop]);
  const handleBackPressChange = useCallback(
    (pressed: boolean) => {
      refs.backPressTargetRef.current = pressed ? 1 : 0;
      wakeLoop();
    },
    [refs, wakeLoop]
  );
  return {
    handleBackHoverChange,
    handleBackPressChange,
    handleDockLayout,
    hitTestScreenPoint,
    requestClose,
    resetCamera,
    zoomInPlace,
  };
};
