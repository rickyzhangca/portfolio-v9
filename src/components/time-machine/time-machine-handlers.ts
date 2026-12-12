import { type FocusEvent, type PointerEvent, useCallback } from "react";
import type { useTimeMachineOpen } from "./time-machine-open";
import type { useTimeMachineScroll } from "./time-machine-scroll";
import type { useTimeMachineState } from "./time-machine-state";
import type { useTimeMachineSteps } from "./time-machine-steps";
import type { TimeMachineProps } from "./time-machine-types";

type Env = TimeMachineProps &
  ReturnType<typeof useTimeMachineState> &
  ReturnType<typeof useTimeMachineScroll> &
  ReturnType<typeof useTimeMachineOpen> &
  ReturnType<typeof useTimeMachineSteps>;

export const useTimeMachineHandlers = (env: Env) => {
  const {
    buttonsRef,
    geometry,
    getPointerWindow,
    glassScene,
    glideRef,
    glideTo,
    labelsRef,
    pointerRef,
    pressedRef,
    rimsRef,
    scrollRef,
    setKeyboardIndex,
    shadowsRef,
    updateLifts,
    veilsRef,
    windowsRef,
  } = env;
  const handleScrollerPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
      updateLifts();
      const index = getPointerWindow(event.clientX, event.clientY);
      event.currentTarget.style.cursor = index === null ? "" : "pointer";
    },
    [getPointerWindow, pointerRef, updateLifts]
  );
  const handleScrollerPointerLeave = useCallback(() => {
    pointerRef.current = null;
    pressedRef.current = false;
    updateLifts();
  }, [pointerRef, pressedRef, updateLifts]);
  const handleScrollerPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      pressedRef.current = true;
      pointerRef.current = { x: event.clientX, y: event.clientY };
      updateLifts();
    },
    [pointerRef, pressedRef, updateLifts]
  );
  const handleScrollerPointerUp = useCallback(() => {
    pressedRef.current = false;
    updateLifts();
  }, [pressedRef, updateLifts]);

  /** Keyboard focus slides its window to the middle and lights its label. */
  const handleWindowFocus = useCallback(
    (index: number, event: FocusEvent<HTMLButtonElement>) => {
      if (!event.currentTarget.matches(":focus-visible")) {
        return;
      }
      setKeyboardIndex(index);
      const target = index * geometry.step;
      // Stage-driven focus follows the camera's existing destination.
      if (target !== (glideRef.current ?? scrollRef.current)) {
        glideTo(target);
      }
    },
    [geometry, glideRef, glideTo, scrollRef, setKeyboardIndex]
  );
  const handleWindowBlur = useCallback(
    () => setKeyboardIndex(null),
    [setKeyboardIndex]
  );
  const handlePresentFocus = useCallback(
    (event: FocusEvent<HTMLButtonElement>) => handleWindowFocus(0, event),
    [handleWindowFocus]
  );

  const registerButton = useCallback(
    (index: number, element: HTMLButtonElement | null) => {
      buttonsRef.current[index] = element;
    },
    [buttonsRef]
  );
  const registerPresentButton = useCallback(
    (element: HTMLButtonElement | null) => registerButton(0, element),
    [registerButton]
  );
  const registerWindow = useCallback(
    (index: number, element: HTMLDivElement | null) => {
      windowsRef.current[index] = element;
    },
    [windowsRef]
  );
  const registerImage = useCallback(
    (index: number, element: HTMLImageElement | null) => {
      glassScene.images[index] = element;
    },
    [glassScene]
  );
  const handleImageLoad = useCallback(() => {
    glassScene.notify();
  }, [glassScene]);
  const registerLabel = useCallback(
    (index: number, element: HTMLParagraphElement | null) => {
      labelsRef.current[index] = element;
    },
    [labelsRef]
  );
  const registerVeil = useCallback(
    (index: number, element: HTMLDivElement | null) => {
      veilsRef.current[index] = element;
    },
    [veilsRef]
  );
  const registerRim = useCallback(
    (index: number, element: SVGSVGElement | null) => {
      rimsRef.current[index] = element;
    },
    [rimsRef]
  );
  const registerPresentVeil = useCallback(
    (element: HTMLDivElement | null) => registerVeil(0, element),
    [registerVeil]
  );
  const registerPresentRim = useCallback(
    (element: SVGSVGElement | null) => registerRim(0, element),
    [registerRim]
  );
  const registerShadow = useCallback(
    (index: number, element: HTMLDivElement | null) => {
      shadowsRef.current[index] = element;
    },
    [shadowsRef]
  );
  return {
    handleImageLoad,
    handlePresentFocus,
    handleScrollerPointerDown,
    handleScrollerPointerLeave,
    handleScrollerPointerMove,
    handleScrollerPointerUp,
    handleWindowBlur,
    handleWindowFocus,
    registerButton,
    registerImage,
    registerLabel,
    registerPresentButton,
    registerPresentRim,
    registerPresentVeil,
    registerRim,
    registerShadow,
    registerVeil,
    registerWindow,
  };
};
