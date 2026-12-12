import { animate, frame, cancelFrame } from "framer-motion";
import { useEffect, useLayoutEffect } from "react";
import { pauseLamp } from "@/components/lighting/desk-lamp";
import { clampScroll } from "@/lib/time-machine";
import { APPROACH_SCALE, CAMERA_KEYS, CAMERA_SPRING, LANDING_SCALE, ROOM_FADE_MS } from "./time-machine-constants";
import { getPose } from "./time-machine-helpers";
import { writeTimeMachineFrame } from "./time-machine-frame";
import { type FrameEnv } from "./time-machine-frame-types";
import type { TimeMachineProps } from "./time-machine-types";
import type { useTimeMachineState } from "./time-machine-state";

type Env = TimeMachineProps &
  ReturnType<typeof useTimeMachineState>;

export const useTimeMachineStage = (env: Env) => {
  const { buttonsRef, camera, canvasWindow, closeButtonRef, closeIconRef, closeProgressRef, closeRef, depthLeftRef, depthRightRef, deskColor, geometry, glassScene, glideRef, labelsRef, lifts, newerRef, olderRef, onApproachingRef, onClosedRef, onLandingRef, openIndex, phase, pushFrom, reducedMotion, rimsRef, roomRef, scrollRef, shadowsRef, veilsRef, viewport, windowsRef } = env;
  // The canvas becomes a window: a fixed desk colour behind it, its own
  // layer, above the backdrop. Restored as it was when the stage unmounts,
  // so this runs before the first camera write.
  useLayoutEffect(() => {
    const element = canvasWindow.current;
    if (!element) {
      return;
    }
    const previousStyle = element.getAttribute("style");
    Object.assign(element.style, {
      background: deskColor,
      transformOrigin: "0 0",
      willChange: "transform",
      zIndex: "1",
    } satisfies Partial<CSSStyleDeclaration>);
    pauseLamp(true);
    return () => {
      if (previousStyle === null) {
        element.removeAttribute("style");
      } else {
        element.setAttribute("style", previousStyle);
      }
      pauseLamp(false);
    };
  }, [canvasWindow, deskColor]);

  // Writes every element's place from the camera, once per frame.
  useLayoutEffect(() => {
    const canvas = canvasWindow.current;
    const frameEnv: FrameEnv = {
      buttonsRef,
      camera,
      canvas,
      closeButtonRef,
      closeIconRef,
      closeRef,
      depthLeftRef,
      depthRightRef,
      geometry,
      glassScene,
      labelsRef,
      lifts,
      newerRef,
      olderRef,
      pushFrom,
      reducedMotion,
      rimsRef,
      shadowsRef,
      veilsRef,
      viewport,
      windowsRef,
    };
    const write = () => writeTimeMachineFrame(frameEnv);
    write();
    const schedule = () => frame.render(write);
    const unsubscribe = [
      ...CAMERA_KEYS.map((key) => camera[key].on("change", schedule)),
      ...lifts.map((lift) => lift.on("change", schedule)),
      pushFrom.on("change", schedule),
    ];
    return () => {
      for (const stop of unsubscribe) {
        stop();
      }
      cancelFrame(write);
    };
  }, [
    camera,
    canvasWindow,
    geometry,
    glassScene,
    lifts,
    pushFrom,
    reducedMotion,
    viewport,
  ]);

  // The room deepens from flat cool charcoal into its vignette.
  useLayoutEffect(() => {
    roomRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: reducedMotion ? 0 : ROOM_FADE_MS,
      easing: "ease-out",
    });
  }, [reducedMotion]);

  // Flies the camera to the phase's pose.
  useEffect(() => {
    // Takes over from a glide along the row.
    glideRef.current = null;
    // The timeline keeps the last window pushed from, as its push eases out.
    let pushTarget = pushFrom.get();
    if (phase === "open") {
      pushTarget = openIndex;
    } else if (phase === "closing") {
      pushTarget = 0;
    }
    // Nothing is pushed yet: the windows can take the new side at once.
    let pushFromAnimation: ReturnType<typeof animate> | undefined;
    if (reducedMotion || camera.push.get() < 1e-3) {
      pushFrom.jump(pushTarget);
    } else {
      pushFromAnimation = animate(pushFrom, pushTarget, CAMERA_SPRING);
    }
    const pose = getPose(
      geometry,
      phase,
      openIndex,
      clampScroll(scrollRef.current, geometry.maxScroll)
    );
    const advanceClose = (scale: number) => {
      if (scale >= APPROACH_SCALE && closeProgressRef.current === null) {
        closeProgressRef.current = "approaching";
        onApproachingRef.current();
      }
      if (scale >= LANDING_SCALE && closeProgressRef.current !== "landed") {
        closeProgressRef.current = "landed";
        onLandingRef.current();
      }
    };
    if (reducedMotion) {
      for (const key of CAMERA_KEYS) {
        camera[key].jump(pose[key]);
      }
      if (phase === "closing") {
        advanceClose(pose.scale);
        onClosedRef.current();
      }
      return;
    }
    const animations = CAMERA_KEYS.map((key) =>
      animate(camera[key], pose[key], CAMERA_SPRING)
    );
    let stopCloseProgress: (() => void) | undefined;
    let cancelled = false;
    if (phase === "closing") {
      advanceClose(camera.scale.get());
      stopCloseProgress = camera.scale.on("change", advanceClose);
      Promise.all(animations).then(() => {
        if (!cancelled) {
          advanceClose(pose.scale);
          onClosedRef.current();
        }
      });
    }
    return () => {
      cancelled = true;
      stopCloseProgress?.();
      pushFromAnimation?.stop();
      for (const animation of animations) {
        animation.stop();
      }
    };
  }, [camera, geometry, openIndex, phase, pushFrom, reducedMotion]);
};
