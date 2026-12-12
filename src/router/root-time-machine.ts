"use no memo";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadTimeMachine } from "@/components/time-machine/load-time-machine";

export type TimeMachineComponent = Awaited<
  ReturnType<typeof loadTimeMachine>
>["TimeMachine"];

export function useRootTimeMachine() {
  const [isTimeMachineOpen, setTimeMachineOpen] = useState(false);
  const [isTimeMachineReturning, setTimeMachineReturning] = useState(false);
  // Closing, the camera is nearly home: the toolbar can fade back in.
  const [isTimeMachineLanding, setTimeMachineLanding] = useState(false);
  // Held in state rather than React.lazy, which suspends once even for a
  // loaded chunk and held the first frame back by Suspense's ~300ms throttle.
  const [TimeMachine, setTimeMachine] = useState<TimeMachineComponent | null>(
    null
  );
  const timeMachineTriggerRef = useRef<HTMLElement | null>(null);

  const openTimeMachine = useCallback((trigger: HTMLElement) => {
    loadTimeMachine()
      .then((module) => {
        timeMachineTriggerRef.current = trigger;
        setTimeMachine(() => module.TimeMachine);
        setTimeMachineReturning(false);
        setTimeMachineLanding(false);
        setTimeMachineOpen(true);
      })
      .catch(() => {
        // The chunk could not load: the canvas stays as it is.
      });
  }, []);

  const handleTimeMachineClosed = useCallback(
    () => setTimeMachineOpen(false),
    []
  );
  const handleTimeMachineApproaching = useCallback(
    () => setTimeMachineReturning(true),
    []
  );
  const handleTimeMachineLanding = useCallback(
    () => setTimeMachineLanding(true),
    []
  );

  // Back on the canvas, focus returns to the button that opened it, which
  // could not take focus while the canvas was inert.
  useEffect(() => {
    if (isTimeMachineOpen) {
      return;
    }
    const trigger = timeMachineTriggerRef.current;
    timeMachineTriggerRef.current = null;
    if (trigger?.isConnected) {
      trigger.focus({ preventScroll: true });
    }
  }, [isTimeMachineOpen]);

  return {
    TimeMachine,
    handleTimeMachineApproaching,
    handleTimeMachineClosed,
    handleTimeMachineLanding,
    isTimeMachineLanding,
    isTimeMachineOpen,
    isTimeMachineReturning,
    openTimeMachine,
  };
}
