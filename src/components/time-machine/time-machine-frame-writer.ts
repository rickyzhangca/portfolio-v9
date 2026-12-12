import { cancelFrame, frame } from "framer-motion";
import { useLayoutEffect } from "react";
import { CAMERA_KEYS } from "./time-machine-constants";
import { writeTimeMachineFrame } from "./time-machine-frame";
import type { FrameEnv } from "./time-machine-frame-types";
import type { TimeMachineProps } from "./time-machine-types";

type WriterEnv = Omit<FrameEnv, "canvas"> &
  Pick<TimeMachineProps, "canvasWindow">;

export const useTimeMachineFrameWriter = ({
  buttonsRef,
  camera,
  canvasWindow,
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
}: WriterEnv) => {
  useLayoutEffect(() => {
    const frameEnv: FrameEnv = {
      buttonsRef,
      camera,
      canvas: canvasWindow.current,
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
    buttonsRef,
    camera,
    canvasWindow,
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
  ]);
};
