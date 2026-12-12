import { useCallback, useEffect } from "react";
import { wakeLamp } from "@/components/lighting/desk-lamp";
import { PLANE_LANDING_DELAY_MS, REST_LOCAL_POSE } from "@/lib/plane-flight";
import type { usePaperPlaneCore } from "./paper-plane-core";
import { prefersReducedMotion } from "./paper-plane-shapes";

// Takeoff, landing and pointer handling on top of the plane's core state.
export const usePaperPlaneFlight = (
  core: ReturnType<typeof usePaperPlaneCore>,
  _launchTick: number
) => {
  const {
    away,
    awaitingDeskHandoffRef,
    clearHandoffSafetyTimer,
    clearLandingTimer,
    finalizeLandingHandoff,
    flight,
    flightCounterRef,
    handoffSafetyTimerRef,
    interactionRef,
    isLit,
    landingScheduledRef,
    lastStartPointRef,
    landingTimerRef,
    mossWorldOpen,
    mossWorldPhase,
    setAway,
    setFlight,
    setHovered,
    wake,
  } = core;

  // Schedule the graceful descending landing approach once Moss World begins
  // its Descent (`mossWorldPhase === "exiting"`).
  useEffect(() => {
    if (mossWorldPhase === "exiting" && away && !landingScheduledRef.current) {
      if (prefersReducedMotion()) {
        interactionRef.current.away = false;
        setAway(false);
        setFlight(null);
        wake();
        return;
      }
      landingScheduledRef.current = true;
      clearLandingTimer();
      landingTimerRef.current = setTimeout(() => {
        landingTimerRef.current = null;
        flightCounterRef.current += 1;
        setFlight({
          id: flightCounterRef.current,
          initialPose: REST_LOCAL_POSE,
          mode: "landing",
          startPoint: lastStartPointRef.current,
        });
      }, PLANE_LANDING_DELAY_MS);
      return;
    }

    // Safety net: if Moss World closed without going through "exiting" (e.g.
    // reduced motion or instant unmount) and no landing is queued/running,
    // restore the desk plane cleanly so it can never stay hidden.
    if (
      !mossWorldOpen &&
      mossWorldPhase === null &&
      away &&
      flight === null &&
      !landingScheduledRef.current
    ) {
      interactionRef.current.away = false;
      setAway(false);
      wake();
    }
  }, [
    away,
    clearLandingTimer,
    flight,
    mossWorldOpen,
    mossWorldPhase,
    wake,
    lastStartPointRef.current,
    landingScheduledRef.current,
    interactionRef.current,
    landingScheduledRef,
    flightCounterRef.current,
    setFlight,
    setAway,
    landingTimerRef,
    flightCounterRef,
  ]);

  const handleFlightAttached = useCallback(() => {
    if (!interactionRef.current.away) {
      interactionRef.current.away = true;
      interactionRef.current.takeoffPose = null;
      setHovered(false);
      setAway(true);
      wake();
    }
  }, [
    wake,
    setHovered,
    interactionRef.current.away,
    setAway,
    interactionRef.current,
  ]);

  const handleFlightComplete = useCallback(() => {
    setFlight((current) => {
      if (!current) {
        return null;
      }
      if (current.mode === "landing") {
        landingScheduledRef.current = false;
        interactionRef.current.away = false;
        setAway(false);
        wakeLamp();
        wake();
        if (isLit) {
          // Hold the overlay's final resting frame until `LitPaperPlane`
          // submits its visible `!away` WebGPU frame, then hide & unmount
          // inside that exact composite frame so zero frames flicker!
          awaitingDeskHandoffRef.current = true;
          clearHandoffSafetyTimer();
          handoffSafetyTimerRef.current = setTimeout(
            finalizeLandingHandoff,
            120
          );
          return current;
        }
        return null;
      }
      // On takeoff completion, keep `away = true` until Moss World descends
      // and the landing flight brings the plane back to the desk!
      return null;
    });
  }, [
    clearHandoffSafetyTimer,
    finalizeLandingHandoff,
    isLit,
    wake,
    landingScheduledRef,
    setFlight,
    interactionRef.current,
    setAway,
    handoffSafetyTimerRef, // Hold the overlay's final resting frame until `LitPaperPlane`
    // submits its visible `!away` WebGPU frame, then hide & unmount
    // inside that exact composite frame so zero frames flicker!
    awaitingDeskHandoffRef,
  ]);

  return {
    handleFlightAttached,
    handleFlightComplete,
  };
};
