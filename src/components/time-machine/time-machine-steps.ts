import { type MouseEvent, useCallback } from "react";
import { isWindowInView } from "@/lib/time-machine";
import { TIMELINE, WINDOW_COUNT } from "./time-machine-constants";
import { useTimeMachineLifts } from "./time-machine-lifts";
import type { useTimeMachineOpen } from "./time-machine-open";
import type { useTimeMachineScroll } from "./time-machine-scroll";
import type { useTimeMachineState } from "./time-machine-state";
import type { TimeMachineProps } from "./time-machine-types";

type Env = TimeMachineProps &
  ReturnType<typeof useTimeMachineState> &
  ReturnType<typeof useTimeMachineScroll> &
  ReturnType<typeof useTimeMachineOpen>;

export const useTimeMachineSteps = (env: Env) => {
  const {
    camera,
    close,
    geometry,
    getPointerWindow,
    getTimelineTarget,
    glideTo,
    newerButtonRef,
    olderButtonRef,
    openIndex,
    openVersion,
    phase,
  } = env;
  /** The open version's neighbour: -1 is newer (left), 1 older (right). */
  const getSibling = useCallback(
    (direction: -1 | 1) => {
      const index = openIndex + direction;
      const version = TIMELINE[index - 1];
      return version ? { index, version } : null;
    },
    [openIndex]
  );
  /**
   * Open, flies straight to the neighbouring version, still open. On the
   * timeline, glides to the neighbour of the window in the middle there (or
   * of the one a glide is already headed for).
   */
  const showSibling = useCallback(
    (direction: -1 | 1) => {
      if (phase === "timeline") {
        const index = Math.min(
          WINDOW_COUNT - 1,
          Math.max(0, getTimelineTarget() + direction)
        );
        // A step button that runs out under focus hands it to the other.
        const pressed = direction < 0 ? newerButtonRef : olderButtonRef;
        const other = direction < 0 ? olderButtonRef : newerButtonRef;
        const isEnd = index === 0 || index === WINDOW_COUNT - 1;
        if (isEnd && document.activeElement === pressed.current) {
          other.current?.focus({ preventScroll: true });
        }
        glideTo(index * geometry.step);
        return;
      }
      const sibling = getSibling(direction);
      if (sibling) {
        openVersion(sibling.index, sibling.version);
      }
    },
    [
      geometry,
      getSibling,
      getTimelineTarget,
      glideTo,
      newerButtonRef,
      olderButtonRef,
      openVersion,
      phase,
    ]
  );
  const showNewer = useCallback(() => showSibling(-1), [showSibling]);
  const showOlder = useCallback(() => showSibling(1), [showSibling]);
  // The scroller takes the timeline's pointer: a click on a window (or its
  // date label) cut by the screen's edge slides it to the middle; on one
  // wholly in view it opens it (the present closes). Empty dark space does
  // nothing.
  const handleScrollerClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const index = getPointerWindow(event.clientX, event.clientY);
      if (index === null) {
        return;
      }
      const view = {
        scale: camera.scale.get(),
        x: camera.x.get(),
        y: camera.y.get(),
      };
      if (!isWindowInView(geometry, view, index)) {
        glideTo(index * geometry.step);
        return;
      }
      const version = TIMELINE[index - 1];
      if (version) {
        openVersion(index, version);
      } else {
        close();
      }
    },
    [camera, close, geometry, getPointerWindow, glideTo, openVersion]
  );
  const updateLifts = useTimeMachineLifts(env);
  return {
    getSibling,
    handleScrollerClick,
    showNewer,
    showOlder,
    showSibling,
    updateLifts,
  };
};
