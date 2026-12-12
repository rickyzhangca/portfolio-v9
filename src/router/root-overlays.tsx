import type { RefObject } from "react";
import type { MossWorldComponent } from "./root-moss";
import type { TimeMachineComponent } from "./root-time-machine";

interface RootOverlaysProps {
  canvasWindowRef: RefObject<HTMLDivElement | null>;
  MossWorld: MossWorldComponent | null;
  mossCoversDesk: boolean;
  mossHandlers: {
    onAscentComplete: () => void;
    onDescentStart: () => void;
    onRequestClose: (
      beforeScreen: TexImageSource | null,
      origin: { x: number; y: number }
    ) => void;
  };
  mossWorldState: {
    initialIndex: number;
    phase: "entering" | "open" | "exiting";
  } | null;
  showMossWorld: boolean;
  showTimeMachine: boolean;
  TimeMachine: TimeMachineComponent | null;
  timeMachineHandlers: {
    onApproaching: () => void;
    onClosed: () => void;
    onLanding: () => void;
  };
}

export function renderRootOverlays({
  canvasWindowRef,
  mossCoversDesk,
  mossHandlers,
  MossWorld,
  mossWorldState,
  showMossWorld,
  showTimeMachine,
  TimeMachine,
  timeMachineHandlers,
}: RootOverlaysProps) {
  return (
    <>
      {showTimeMachine && TimeMachine ? (
        <TimeMachine
          canvasWindow={canvasWindowRef}
          onApproaching={timeMachineHandlers.onApproaching}
          onClosed={timeMachineHandlers.onClosed}
          onLanding={timeMachineHandlers.onLanding}
        />
      ) : null}
      {showMossWorld && MossWorld !== null && mossWorldState !== null ? (
        <div
          className="fixed inset-0 z-50"
          inert={mossWorldState.phase === "exiting"}
        >
          <MossWorld
            canvasWindow={canvasWindowRef}
            deskHidden={mossCoversDesk}
            initialIndex={mossWorldState.initialIndex}
            onAscentComplete={mossHandlers.onAscentComplete}
            onDescentStart={mossHandlers.onDescentStart}
            onRequestClose={mossHandlers.onRequestClose}
          />
        </div>
      ) : null}
    </>
  );
}
