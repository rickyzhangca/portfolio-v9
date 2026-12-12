import type { TimeMachineProps } from "./time-machine-types";
import type { useTimeMachineState } from "./time-machine-state";
import type { useTimeMachineStage } from "./time-machine-stage";
import type { useTimeMachineScroll } from "./time-machine-scroll";
import type { useTimeMachineOpen } from "./time-machine-open";
import type { useTimeMachineSteps } from "./time-machine-steps";
import type { useTimeMachineHandlers } from "./time-machine-handlers";
import type { useTimeMachineKeys } from "./time-machine-keys";

export type TimeMachineEnv = TimeMachineProps &
  ReturnType<typeof useTimeMachineState> &
  ReturnType<typeof useTimeMachineStage> &
  ReturnType<typeof useTimeMachineScroll> &
  ReturnType<typeof useTimeMachineOpen> &
  ReturnType<typeof useTimeMachineSteps> &
  ReturnType<typeof useTimeMachineHandlers> &
  ReturnType<typeof useTimeMachineKeys>;
