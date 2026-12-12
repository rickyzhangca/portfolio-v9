import { animate } from "framer-motion";
import { type MouseEvent, useCallback, useEffect, useRef } from "react";
import { isWindowInView } from "@/lib/time-machine";
import { LIFT_SPRING, PRESSED_LIFT, SCROLL_SETTLE_MS, SETTLED_SPEED_PX, SETTLED_ZOOM_SPEED, TIMELINE, WINDOW_COUNT } from "./time-machine-constants";
import type { TimeMachineProps } from "./time-machine-types";
import type { useTimeMachineState } from "./time-machine-state";
import type { useTimeMachineStage } from "./time-machine-stage";
import type { useTimeMachineScroll } from "./time-machine-scroll";
import type { useTimeMachineOpen } from "./time-machine-open";

type Env = TimeMachineProps &
  ReturnType<typeof useTimeMachineState> &
  ReturnType<typeof useTimeMachineStage> &
  ReturnType<typeof useTimeMachineScroll> &
  ReturnType<typeof useTimeMachineOpen>;

export const useTimeMachineSteps = (env: Env) => {
  const { camera, close, geometry, getPointerWindow, getTimelineTarget, glideTo, keyboardIndex, liftTargetsRef, liftTimerRef, lifts, newerButtonRef, olderButtonRef, openIndex, openVersion, phase, pointerRef, pressedRef, reducedMotion, scrolledAtRef } = env;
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
    [geometry, getSibling, getTimelineTarget, glideTo, openVersion, phase]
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
  const phaseRef = useRef(phase);
  const keyboardIndexRef = useRef(keyboardIndex);
  /**
   * Lifts the window one click would open: the one under the pointer when it
   * lies wholly on screen (a cut-off one only slides to the middle, so it
   * stays down), or the one with keyboard focus. Rechecked as the camera
   * moves, since the row slides under a still pointer.
   */
  const updateLifts = useCallback(() => {
    let hovered: number | null = null;
    const pointer = pointerRef.current;
    clearTimeout(liftTimerRef.current);
    const sinceScroll = performance.now() - scrolledAtRef.current;
    if (sinceScroll < SCROLL_SETTLE_MS) {
      // Native scrolls stop without a last change: check back once they
      // have.
      liftTimerRef.current = setTimeout(
        updateLifts,
        SCROLL_SETTLE_MS - sinceScroll + 1
      );
    }
    const isMoving =
      sinceScroll < SCROLL_SETTLE_MS ||
      Math.abs(camera.x.getVelocity()) * camera.scale.get() >
        SETTLED_SPEED_PX ||
      Math.abs(camera.scale.getVelocity()) > SETTLED_ZOOM_SPEED;
    if (phaseRef.current === "timeline" && pointer && !isMoving) {
      const index = getPointerWindow(pointer.x, pointer.y);
      const view = {
        scale: camera.scale.get(),
        x: camera.x.get(),
        y: camera.y.get(),
      };
      if (index !== null && isWindowInView(geometry, view, index)) {
        hovered = index;
      }
    }
    const focused =
      phaseRef.current === "timeline" ? keyboardIndexRef.current : null;
    lifts.forEach((lift, index) => {
      let target = 0;
      if (index === hovered) {
        target = pressedRef.current ? PRESSED_LIFT : 1;
      } else if (index === focused) {
        target = 1;
      }
      if (liftTargetsRef.current[index] === target) {
        return;
      }
      liftTargetsRef.current[index] = target;
      if (reducedMotion) {
        lift.jump(target);
      } else {
        animate(lift, target, LIFT_SPRING);
      }
    });
  }, [camera, geometry, getPointerWindow, lifts, reducedMotion]);
  useEffect(() => {
    phaseRef.current = phase;
    keyboardIndexRef.current = keyboardIndex;
    updateLifts();
  }, [keyboardIndex, phase, updateLifts]);
  useEffect(() => {
    // An animation reports completion just before it lets go of the
    // value; check once it has.
    const settle = () => queueMicrotask(updateLifts);
    const unsubscribe = [
      camera.x.on("change", updateLifts),
      camera.scale.on("change", updateLifts),
      camera.x.on("animationComplete", settle),
      camera.scale.on("animationComplete", settle),
    ];
    return () => {
      for (const stop of unsubscribe) {
        stop();
      }
      clearTimeout(liftTimerRef.current);
    };
  }, [camera, updateLifts]);
  return {
    getSibling,
    handleScrollerClick,
    showNewer,
    showOlder,
    showSibling,
    updateLifts,
  };
};
