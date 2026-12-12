import { CaretLeftIcon, CaretRightIcon, XIcon } from "@phosphor-icons/react";
import { tw } from "@/lib/utils";
import { RoomButtonGlass } from "./room-button-glass";
import { STEP_BUTTON_CLASS, STEP_BUTTON_STYLE } from "./time-machine-constants";
import type { TimeMachineEnv } from "./time-machine-env";

export const renderTimeMachineControls = (env: TimeMachineEnv) => {
  const {
    closeButtonRef,
    closeIconRef,
    closeRef,
    glassScene,
    hasNewer,
    hasOlder,
    newerButtonRef,
    newerRef,
    olderButtonRef,
    olderRef,
    phase,
    showNewer,
    showOlder,
    showTimeline,
    stepsAway,
  } = env;
  return (
    <>
      {/* Newer and older: on the timeline they slide the row a window;
          open, they fly to the neighbouring version. The stage places them
          every frame. */}
      <div
        className="pointer-events-none fixed top-0 left-0 z-[5]"
        inert={phase === "closing" || stepsAway}
        ref={newerRef}
      >
        <button
          aria-label="Newer version"
          className={STEP_BUTTON_CLASS}
          data-away={stepsAway ? "" : undefined}
          data-glass-host=""
          disabled={!hasNewer}
          onClick={showNewer}
          ref={newerButtonRef}
          style={STEP_BUTTON_STYLE}
          type="button"
        >
          <RoomButtonGlass id="newer" scene={glassScene} />
          <CaretLeftIcon aria-hidden size={20} weight="bold" />
        </button>
      </div>
      <div
        className="pointer-events-none fixed top-0 left-0 z-[5]"
        inert={phase === "closing" || stepsAway}
        ref={olderRef}
      >
        <button
          aria-label="Older version"
          className={STEP_BUTTON_CLASS}
          data-away={stepsAway ? "" : undefined}
          data-glass-host=""
          disabled={!hasOlder}
          onClick={showOlder}
          ref={olderButtonRef}
          style={STEP_BUTTON_STYLE}
          type="button"
        >
          <RoomButtonGlass id="older" scene={glassScene} />
          <CaretRightIcon aria-hidden size={20} weight="bold" />
        </button>
      </div>

      {/* Back to the timeline, only while a version is open: centred in the
          same slot as the date label below the window, morphing in from a
          fading horizontal pill and dissolving back out to clean text. */}
      <div
        className="pointer-events-none fixed top-0 left-0 z-[5]"
        inert={phase !== "open"}
        ref={closeRef}
      >
        <button
          aria-label="Back to all versions"
          className={tw(
            STEP_BUTTON_CLASS,
            phase !== "open" && "pointer-events-none"
          )}
          data-glass-host=""
          onClick={showTimeline}
          ref={closeButtonRef}
          style={STEP_BUTTON_STYLE}
          type="button"
        >
          <RoomButtonGlass id="close" scene={glassScene} />
          <span className="inline-flex" ref={closeIconRef}>
            <XIcon aria-hidden size={20} weight="bold" />
          </span>
        </button>
      </div>
    </>
  );
};
