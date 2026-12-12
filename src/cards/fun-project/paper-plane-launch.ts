"use no memo";

import { useEffect } from "react";
import type { ScreenPoint } from "@/lib/plane-flight";
import type { usePaperPlaneCore } from "./paper-plane-core";
import { prefersReducedMotion } from "./paper-plane-shapes";

// Starts the takeoff each time the launch tick moves.
export const usePaperPlaneLaunch = (
  core: ReturnType<typeof usePaperPlaneCore>,
  launchTick: number
) => {
  const {
    awaitingDeskHandoffRef,
    clearHandoffSafetyTimer,
    clearLandingTimer,
    flightCounterRef,
    interactionRef,
    landingScheduledRef,
    lastLaunchTickRef,
    lastStartPointRef,
    planeRef,
    ref,
    setFlight,
    setPressed,
  } = core;
  // Launch the full-viewport 3D takeoff spiral when FunProjectGroup fires launchTick.
  useEffect(() => {
    if (launchTick === lastLaunchTickRef.current) {
      return;
    }
    lastLaunchTickRef.current = launchTick;
    if (prefersReducedMotion()) {
      return;
    }
    clearLandingTimer();
    clearHandoffSafetyTimer();
    awaitingDeskHandoffRef.current = false;
    landingScheduledRef.current = false;

    const el = planeRef.current ?? ref.current;
    const rect = el?.getBoundingClientRect();
    const startPoint: ScreenPoint =
      rect && rect.width > 1
        ? {
            x: rect.left + rect.width * 0.5,
            y: rect.top + rect.height * 0.5,
          }
        : lastStartPointRef.current;
    lastStartPointRef.current = startPoint;

    const initialPose = interactionRef.current.livePose;
    interactionRef.current.takeoffPose = initialPose;
    interactionRef.current.hovered = false;
    interactionRef.current.pressedPose = null;
    setPressed(false);

    flightCounterRef.current += 1;
    setFlight({
      id: flightCounterRef.current,
      initialPose,
      mode: "takeoff",
      startPoint,
    });
  }, [
    clearHandoffSafetyTimer,
    clearLandingTimer,
    launchTick,
    setPressed,
    setFlight,
    interactionRef.current.livePose,
    lastStartPointRef.current,
    lastStartPointRef,
    lastLaunchTickRef.current,
    flightCounterRef.current,
    ref.current,
    awaitingDeskHandoffRef,
    flightCounterRef,
    interactionRef.current,
    planeRef.current,
    lastLaunchTickRef,
    landingScheduledRef,
  ]);
};
