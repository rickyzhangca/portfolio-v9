import { animate } from "framer-motion";
import { useCallback, useEffect, useRef } from "react";
import { isWindowInView } from "@/lib/time-machine";
import {
  LIFT_SPRING,
  PRESSED_LIFT,
  SCROLL_SETTLE_MS,
  SETTLED_SPEED_PX,
  SETTLED_ZOOM_SPEED,
} from "./time-machine-constants";
import type { useTimeMachineOpen } from "./time-machine-open";
import type { useTimeMachineState } from "./time-machine-state";

type Env = ReturnType<typeof useTimeMachineState> &
  ReturnType<typeof useTimeMachineOpen>;

export const useTimeMachineLifts = ({
  camera,
  geometry,
  getPointerWindow,
  keyboardIndex,
  liftTargetsRef,
  liftTimerRef,
  lifts,
  phase,
  pointerRef,
  pressedRef,
  reducedMotion,
  scrolledAtRef,
}: Env) => {
  const phaseRef = useRef(phase);
  const keyboardIndexRef = useRef(keyboardIndex);
  /**
   * Lift the window one click would open, or the keyboard-focused window.
   * Recheck as the camera moves, since the row slides under a still pointer.
   */
  const updateLifts = useCallback(() => {
    let hovered: number | null = null;
    const pointer = pointerRef.current;
    clearTimeout(liftTimerRef.current);
    const sinceScroll = performance.now() - scrolledAtRef.current;
    if (sinceScroll < SCROLL_SETTLE_MS) {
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
  }, [
    camera,
    geometry,
    getPointerWindow,
    liftTargetsRef,
    liftTimerRef,
    lifts,
    pointerRef,
    pressedRef,
    reducedMotion,
    scrolledAtRef,
  ]);
  useEffect(() => {
    phaseRef.current = phase;
    keyboardIndexRef.current = keyboardIndex;
    updateLifts();
  }, [keyboardIndex, phase, updateLifts]);
  useEffect(() => {
    // Completion fires just before the animation releases the value.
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
  }, [camera, liftTimerRef, updateLifts]);
  return updateLifts;
};
