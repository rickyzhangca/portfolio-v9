"use no memo";

import { useCallback, useEffect, useRef, useState } from "react";
import { warmMossWorld } from "@/components/moss-world/load-moss-world";
import { useCanvasSession } from "@/context/canvas-session";
import { PLANE_LAUNCH_HANDOFF_MS } from "@/lib/plane-flight";
import type { CanvasFunStackItem } from "@/types/canvas";

export function usePlaneLaunch(
  item: CanvasFunStackItem,
  cardButtonRef: React.RefObject<HTMLDivElement | null>
) {
  const { openMossWorld } = useCanvasSession();
  const [planeLaunchTick, setPlaneLaunchTick] = useState(0);
  const launchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPlaneEntry = item.card.content.entry === "plane";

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
    const openNow = () => {
      const rect = trigger.getBoundingClientRect();
      openMossWorld(
        0,
        {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        },
        null,
        trigger
      );
    };
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!isPlaneEntry || reduced) {
      openNow();
      return;
    }
    if (launchTimeoutRef.current !== null) {
      return;
    }
    warmMossWorld();
    setPlaneLaunchTick((count) => count + 1);
    launchTimeoutRef.current = setTimeout(() => {
      launchTimeoutRef.current = null;
      openNow();
    }, PLANE_LAUNCH_HANDOFF_MS);
  }, [cardButtonRef, isPlaneEntry, openMossWorld]);
  return { openFirstStation, planeLaunchTick };
}
