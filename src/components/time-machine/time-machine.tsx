import { renderTimeMachineControls } from "./time-machine-controls";
import { renderTimeMachineRoom } from "./time-machine-room";
import type { TimeMachineProps } from "./time-machine-types";
import { useTimeMachineState } from "./time-machine-state";
import { useTimeMachineStage } from "./time-machine-stage";
import { useTimeMachineScroll } from "./time-machine-scroll";
import { useTimeMachineOpen } from "./time-machine-open";
import { useTimeMachineSteps } from "./time-machine-steps";
import { useTimeMachineHandlers } from "./time-machine-handlers";
import { useTimeMachineKeys } from "./time-machine-keys";

export { warmTimeMachine } from "./time-machine-helpers";

/**
 * Mission Control for the portfolio's versions, as one camera over a row of
 * windows (`src/lib/time-machine.ts`). Opening zooms out from the live
 * canvas onto the newest earlier version, with the present's window
 * sliding left; opening a version flies the camera onto it; closing flies
 * back until the present fills the screen.
 *
 * Every value springs with the same spring, and each frame writes transforms
 * and squircle `clip-path`s straight to the elements: the corners grow with
 * the zoom, and nothing repaints the canvas. The canvas keeps its state: it
 * is locked and inert meanwhile, and the desk lamp pauses, because its
 * listeners measure in client px.
 */
export const TimeMachine = (props: TimeMachineProps) => {
  const state0 = useTimeMachineState(props);
  const env0 = { ...props, ...state0 };
  const state1 = useTimeMachineStage(env0);
  const env1 = { ...env0, ...state1 };
  const state2 = useTimeMachineScroll(env1);
  const env2 = { ...env1, ...state2 };
  const state3 = useTimeMachineOpen(env2);
  const env3 = { ...env2, ...state3 };
  const state4 = useTimeMachineSteps(env3);
  const env4 = { ...env3, ...state4 };
  const state5 = useTimeMachineHandlers(env4);
  const env5 = { ...env4, ...state5 };
  const state6 = useTimeMachineKeys(env5);
  const env6 = { ...env5, ...state6 };
  return (
    <div aria-label="Time machine" aria-modal="true" role="dialog">
      {renderTimeMachineRoom(env6)}
      {renderTimeMachineControls(env6)}
    </div>
  );
};
