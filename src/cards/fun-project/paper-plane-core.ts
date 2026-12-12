"use no memo";

import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlaneInteractionState } from "@/components/lighting/lit-plane";
import { deskLampAtom, paperPlaneVariantAtom } from "@/context/atoms";
import { useCanvasSession } from "@/context/canvas-session";
import {
  type LocalPlanePose,
  REST_LOCAL_POSE,
  type ScreenPoint,
} from "@/lib/plane-flight";
import type { PlaneFlightMode } from "./plane-flight-overlay";

export interface ActiveFlight {
  id: number;
  initialPose: LocalPlanePose;
  mode: PlaneFlightMode;
  startPoint: ScreenPoint;
}

// The plane's resting state: its refs, hover/press/away/flight state, the
// landing handoff timers and the lit surface's readiness.
export const usePaperPlaneCore = (
  launchTick: number,
  onMeasure: ((height: number) => void) | undefined
) => {
  const ref = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const overlayRootRef = useRef<HTMLDivElement>(null);
  const isLampOn = useAtomValue(deskLampAtom);
  const variant = useAtomValue(paperPlaneVariantAtom);
  const { mossWorldOpen, mossWorldPhase } = useCanvasSession();
  const [isLitReady, setLitReady] = useState(false);
  const isLit = isLampOn && isLitReady;

  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  // Stays true from takeoff frame 0 until the landing flight touches down on
  // the desk — prevents the resting plane from ever flashing back mid-ascent.
  const [away, setAway] = useState(false);
  const [flight, setFlight] = useState<ActiveFlight | null>(null);
  const [wakeSignal, setWakeSignal] = useState(0);

  const interactionRef = useRef<PlaneInteractionState>({
    away: false,
    hovered: false,
    livePose: REST_LOCAL_POSE,
    pressedPose: null,
    takeoffPose: null,
  });
  const lastLaunchTickRef = useRef(launchTick);
  const flightCounterRef = useRef(0);
  const lastStartPointRef = useRef<ScreenPoint>({ x: 872, y: 674 });
  const landingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handoffSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const landingScheduledRef = useRef<boolean>(false);
  const awaitingDeskHandoffRef = useRef<boolean>(false);

  const wake = useCallback(() => {
    setWakeSignal((count) => count + 1);
  }, []);

  const clearLandingTimer = useCallback(() => {
    if (landingTimerRef.current !== null) {
      clearTimeout(landingTimerRef.current);
      landingTimerRef.current = null;
    }
  }, []);

  const clearHandoffSafetyTimer = useCallback(() => {
    if (handoffSafetyTimerRef.current !== null) {
      clearTimeout(handoffSafetyTimerRef.current);
      handoffSafetyTimerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearLandingTimer();
      clearHandoffSafetyTimer();
    },
    [clearHandoffSafetyTimer, clearLandingTimer]
  );

  const finalizeLandingHandoff = useCallback(() => {
    if (!awaitingDeskHandoffRef.current) {
      return;
    }
    awaitingDeskHandoffRef.current = false;
    clearHandoffSafetyTimer();
    if (overlayRootRef.current) {
      overlayRootRef.current.style.display = "none";
    }
    setFlight((current) => (current?.mode === "landing" ? null : current));
  }, [clearHandoffSafetyTimer]);

  const handleLitReady = useCallback(() => {
    setLitReady(true);
  }, []);

  const handleLitSettledOnDesk = useCallback(() => {
    finalizeLandingHandoff();
  }, [finalizeLandingHandoff]);

  useEffect(() => {
    if (!isLampOn) {
      setLitReady(false);
    }
  }, [isLampOn]);

  useEffect(() => {
    if (ref.current) {
      onMeasure?.(ref.current.offsetHeight);
    }
  }, [onMeasure]);

  // Clear pressed state on global release / cancel / blur.
  useEffect(() => {
    if (!pressed) {
      return;
    }
    const clear = () => {
      interactionRef.current.pressedPose = null;
      setPressed(false);
      wake();
    };
    window.addEventListener("pointerup", clear, { passive: true });
    window.addEventListener("pointercancel", clear, { passive: true });
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("pointerup", clear);
      window.removeEventListener("pointercancel", clear);
      window.removeEventListener("blur", clear);
    };
  }, [pressed, wake]);

  return {
    away,
    awaitingDeskHandoffRef,
    clearHandoffSafetyTimer,
    clearLandingTimer,
    finalizeLandingHandoff,
    flight,
    flightCounterRef,
    handleLitReady,
    handleLitSettledOnDesk,
    handoffSafetyTimerRef,
    hovered,
    interactionRef,
    isLampOn,
    isLit,
    landingScheduledRef,
    lastLaunchTickRef,
    lastStartPointRef,
    landingTimerRef,
    mossWorldOpen,
    mossWorldPhase,
    overlayRootRef,
    planeRef,
    pressed,
    ref,
    setAway,
    setFlight,
    setHovered,
    setPressed,
    variant,
    wake,
    wakeSignal,
  };
};
