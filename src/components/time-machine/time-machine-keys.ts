import { useEffect } from "react";
import { WINDOW_COUNT } from "./time-machine-constants";
import type { TimeMachineProps } from "./time-machine-types";
import type { useTimeMachineState } from "./time-machine-state";
import type { useTimeMachineStage } from "./time-machine-stage";
import type { useTimeMachineScroll } from "./time-machine-scroll";
import type { useTimeMachineOpen } from "./time-machine-open";
import type { useTimeMachineSteps } from "./time-machine-steps";
import type { useTimeMachineHandlers } from "./time-machine-handlers";

type Env = TimeMachineProps &
  ReturnType<typeof useTimeMachineState> &
  ReturnType<typeof useTimeMachineStage> &
  ReturnType<typeof useTimeMachineScroll> &
  ReturnType<typeof useTimeMachineOpen> &
  ReturnType<typeof useTimeMachineSteps> &
  ReturnType<typeof useTimeMachineHandlers>;

export const useTimeMachineKeys = (env: Env) => {
  const { buttonsRef, close, geometry, getSibling, getTimelineTarget, glideTo, isAdrift, phase, showSibling, showTimeline, timelineIndex } = env;
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }
      if (event.key === "Escape" && phase === "open") {
        event.preventDefault();
        showTimeline();
      } else if (
        phase === "open" &&
        (event.key === "ArrowLeft" || event.key === "ArrowRight")
      ) {
        event.preventDefault();
        showSibling(event.key === "ArrowRight" ? 1 : -1);
      } else if (event.key === "Escape" && phase === "timeline") {
        event.preventDefault();
        close();
      } else if (
        phase === "timeline" &&
        (event.key === "ArrowLeft" || event.key === "ArrowRight")
      ) {
        event.preventDefault();
        const next = Math.min(
          WINDOW_COUNT - 1,
          Math.max(
            0,
            getTimelineTarget() + (event.key === "ArrowRight" ? 1 : -1)
          )
        );
        buttonsRef.current[next]?.focus({ preventScroll: true });
        glideTo(next * geometry.step);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    close,
    geometry,
    getTimelineTarget,
    glideTo,
    phase,
    showSibling,
    showTimeline,
  ]);

  // Open, a version steps only to other versions; the present closes.
  const hasNewer =
    phase === "open" ? Boolean(getSibling(-1)) : timelineIndex > 0;
  const hasOlder =
    phase === "open"
      ? Boolean(getSibling(1))
      : timelineIndex < WINDOW_COUNT - 1;
  const stepsAway = phase === "timeline" && isAdrift;
  return {
    hasNewer,
    hasOlder,
    stepsAway,
  };
};
