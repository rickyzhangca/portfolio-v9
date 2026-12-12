import type { useTimeMachineHandlers } from "./time-machine-handlers";
import type { useTimeMachineKeys } from "./time-machine-keys";
import type { useTimeMachineOpen } from "./time-machine-open";
import type { useTimeMachineScroll } from "./time-machine-scroll";
import type { useTimeMachineState } from "./time-machine-state";
import type { useTimeMachineSteps } from "./time-machine-steps";
import type { TimeMachineProps } from "./time-machine-types";

export type TimeMachineEnv = TimeMachineProps &
  ReturnType<typeof useTimeMachineState> &
  ReturnType<typeof useTimeMachineScroll> &
  ReturnType<typeof useTimeMachineOpen> &
  ReturnType<typeof useTimeMachineSteps> &
  ReturnType<typeof useTimeMachineHandlers> &
  ReturnType<typeof useTimeMachineKeys>;
