"use no memo";

import { type PointerEvent, useCallback } from "react";
import { getPressedPlanePose } from "@/lib/plane-flight";
import type { usePaperPlaneCore } from "./paper-plane-core";
import { loadPlaneFlightOverlay } from "./paper-plane-lazy";

// Hover and press handling on top of the plane's core state.
export const usePaperPlanePointer = (
  core: ReturnType<typeof usePaperPlaneCore>,
  onWarmProjects: (() => void) | undefined
) => {
  const { away, flight, interactionRef, setHovered, setPressed, wake } = core;
  const handlePointerEnter = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      onWarmProjects?.();
      loadPlaneFlightOverlay().catch(() => undefined);
      if (event.pointerType === "touch" || away || flight !== null) {
        return;
      }
      interactionRef.current.hovered = true;
      setHovered(true);
      wake();
    },
    [away, flight, onWarmProjects, wake, setHovered, interactionRef.current]
  );

  const handlePointerLeave = useCallback(() => {
    interactionRef.current.hovered = false;
    interactionRef.current.pressedPose = null;
    setHovered(false);
    setPressed(false);
    wake();
  }, [wake, setPressed, setHovered, interactionRef.current]);

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || away || flight !== null) {
        return;
      }
      const interaction = interactionRef.current;
      interaction.pressedPose ??= getPressedPlanePose(interaction.livePose);
      setPressed(true);
      wake();
    },
    [away, flight, wake, setPressed, interactionRef.current]
  );

  return { handlePointerDown, handlePointerEnter, handlePointerLeave };
};
