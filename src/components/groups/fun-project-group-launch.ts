"use no memo";

import { useCallback, useEffect, useRef, useState } from "react";
import { warmMossWorld } from "@/components/moss-world/load-moss-world";
import { useCanvasSession } from "@/context/canvas-session";
import { PLANE_LAUNCH_HANDOFF_MS } from "@/lib/plane-flight";

export function usePlaneLaunch(
  cardButtonRef: React.RefObject<HTMLDivElement | null>
) {
  const { openMossWorld } = useCanvasSession();
  const [planeLaunchTick, setPlaneLaunchTick] = useState(0);
  const launchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLaunchTimeout = useCallback(() => {
    if (launchTimeoutRef.current !== null) {
      clearTimeout(launchTimeoutRef.current);
      launchTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => clearLaunchTimeout, [clearLaunchTimeout]);

  const openFirstStation = useCallback(() => {
    const trigger = cardButtonRef.current;
    if (!(openMossWorld && trigger)) {
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      openMossWorld(trigger);
      return;
    }
    if (launchTimeoutRef.current !== null) {
      return;
    }
    warmMossWorld();
    setPlaneLaunchTick((count) => count + 1);
    launchTimeoutRef.current = setTimeout(() => {
      launchTimeoutRef.current = null;
      openMossWorld(trigger);
    }, PLANE_LAUNCH_HANDOFF_MS);
  }, [cardButtonRef, openMossWorld]);
  return { openFirstStation, planeLaunchTick };
}
