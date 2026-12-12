import { type FrameEnv } from "./time-machine-frame-types";
import { writeFrameControls } from "./time-machine-frame-controls";
import { writeFramePresent } from "./time-machine-frame-present";
import { computeFrameValues } from "./time-machine-frame-values";
import { writeFrameWindows } from "./time-machine-frame-windows";

export const writeTimeMachineFrame = (env: FrameEnv): void => {
  const fv = computeFrameValues(env);
  const presentLift = writeFramePresent(env, fv);
  writeFrameWindows(env, fv, presentLift);
  writeFrameControls(env, fv);
};
