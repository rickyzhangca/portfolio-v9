import { formatVersionDate } from "@/lib/time-machine";
import { TIMELINE, WINDOW_COUNT } from "./time-machine-constants";
import { DepthOfField } from "./time-machine-depth-of-field";
import type { TimeMachineEnv } from "./time-machine-env";
import { LiftShadow } from "./time-machine-lift-shadow";
import { VersionWindow } from "./time-machine-version-window";
import { WindowLabel } from "./time-machine-window-label";
import { WindowLight } from "./time-machine-window-light";
import { CURRENT_VERSION_LABEL } from "./versions";

export const renderTimeMachineRoom = (env: TimeMachineEnv) => {
  const {
    close,
    depthLeftRef,
    depthRightRef,
    geometry,
    handleFrameLoad,
    handleImageLoad,
    handlePresentFocus,
    handleScrollerClick,
    handleScrollerPointerDown,
    handleScrollerPointerLeave,
    handleScrollerPointerMove,
    handleScrollerPointerUp,
    handleWindowBlur,
    handleWindowFocus,
    keyboardIndex,
    mountedFrames,
    openIndex,
    openVersion,
    openedFrames,
    phase,
    readyFrames,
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
    roomRef,
    scrollerRef,
    viewport,
  } = env;
  return (
    <>
      {/* Behind every window. Empty dark room space is non-interactive. */}
      <div
        aria-hidden
        className="fixed inset-0 z-0 bg-[#17191f]"
        data-time-machine-backdrop=""
      >
        <div
          className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_35%,#22252e_0%,#0d0f13_70%)]"
          ref={roomRef}
        />
      </div>

      {/* Under every window, above the backdrop: the deeper shadow a window
          casts as it lifts. Sized like a window and scaled with it, so the
          stage only moves and fades it. */}
      {Array.from({ length: WINDOW_COUNT }, (_, index) => (
        <LiftShadow
          index={index}
          key={TIMELINE[index - 1]?.id ?? "now"}
          register={registerShadow}
          size={geometry.window}
          timelineScale={geometry.timelineScale}
        />
      ))}

      {/* Scrolls the timeline natively; sized to the row in screen px. */}
      <div
        aria-hidden
        className="fixed inset-0 z-[3] [scrollbar-width:none] overflow-x-hidden overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden"
        data-time-machine-scroller=""
        onClick={handleScrollerClick}
        onPointerCancel={handleScrollerPointerUp}
        onPointerDown={handleScrollerPointerDown}
        onPointerLeave={handleScrollerPointerLeave}
        onPointerMove={handleScrollerPointerMove}
        onPointerUp={handleScrollerPointerUp}
        ref={scrollerRef}
        style={{ pointerEvents: phase === "timeline" ? "auto" : "none" }}
      >
        <div
          style={{
            height:
              viewport.height + geometry.maxScroll * geometry.timelineScale,
          }}
        />
      </div>

      <button
        aria-label="Back to the current portfolio"
        className="fixed top-0 left-0 z-[2] origin-top-left cursor-pointer focus-visible:outline-none"
        data-time-machine-current=""
        inert={phase !== "timeline"}
        onBlur={handleWindowBlur}
        onClick={close}
        onFocus={handlePresentFocus}
        ref={registerPresentButton}
        style={{ height: geometry.window.height, width: geometry.window.width }}
        type="button"
      >
        <WindowLight
          registerRim={registerPresentRim}
          registerVeil={registerPresentVeil}
          viewBox={`0 0 ${geometry.window.width} ${geometry.window.height}`}
        />
      </button>

      {TIMELINE.map((version, position) => (
        <VersionWindow
          hasFrame={mountedFrames.has(version.id)}
          index={position + 1}
          isFrameShown={
            readyFrames.has(version.id) && openedFrames.has(version.id)
          }
          isOpen={phase === "open" && openIndex === position + 1}
          isSelectable={phase === "timeline"}
          key={version.id}
          onBlur={handleWindowBlur}
          onFocus={handleWindowFocus}
          onFrameLoad={handleFrameLoad}
          onImageLoad={handleImageLoad}
          onOpen={openVersion}
          registerButton={registerButton}
          registerImage={registerImage}
          registerRim={registerRim}
          registerVeil={registerVeil}
          registerWindow={registerWindow}
          size={geometry.window}
          version={version}
        />
      ))}

      {/* Over the windows and their labels, under the step buttons, which
          stay in the sharp middle. */}
      <DepthOfField
        geometry={geometry}
        leftRef={depthLeftRef}
        rightRef={depthRightRef}
      />

      {/* Labels sit outside the scaled windows, so text stays crisp. */}
      {Array.from({ length: WINDOW_COUNT }, (_, index) => {
        const version = TIMELINE[index - 1];
        const label = version
          ? formatVersionDate(version.date)
          : CURRENT_VERSION_LABEL;
        return (
          <WindowLabel
            index={index}
            isHighlighted={keyboardIndex === index}
            isShown={phase !== "closing"}
            key={version?.id ?? "now"}
            register={registerLabel}
          >
            {label}
          </WindowLabel>
        );
      })}
    </>
  );
};
