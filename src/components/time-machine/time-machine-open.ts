import { useCallback, useEffect, useRef } from "react";
import { AnalyticsEvents, track } from "@/lib/analytics";
import { clampScroll, getWindowAt } from "@/lib/time-machine";
import {
  FRAME_REVEAL_AFTER_OPEN_MS,
  FRAME_SETTLE_MS,
  LABEL_HIT_PAD_X,
  LABEL_HIT_PAD_Y,
  WINDOW_COUNT,
} from "./time-machine-constants";
import type { useTimeMachineScroll } from "./time-machine-scroll";
import type { useTimeMachineState } from "./time-machine-state";
import type { TimeMachineProps } from "./time-machine-types";
import type { PortfolioVersion } from "./versions";

type Env = TimeMachineProps &
  ReturnType<typeof useTimeMachineState> &
  ReturnType<typeof useTimeMachineScroll>;

export const useTimeMachineOpen = (env: Env) => {
  const {
    buttonsRef,
    camera,
    closeButtonRef,
    frameTimersRef,
    geometry,
    glideRef,
    labelsRef,
    openIndex,
    phase,
    scrollRef,
    scrollerRef,
    setAdrift,
    setMountedFrames,
    setOpenIndex,
    setOpenedFrames,
    setPhase,
    setReadyFrames,
    setTimelineIndex,
    writtenTopRef,
  } = env;
  /**
   * The window under a pointer on the scroller, which covers them all. A
   * window's date label counts as part of its hit target so hovering or
   * clicking the date behaves identically to hovering or clicking the window.
   */
  const getPointerWindow = useCallback(
    (clientX: number, clientY: number) => {
      const windowIndex = getWindowAt(
        geometry,
        { scale: camera.scale.get(), x: camera.x.get(), y: camera.y.get() },
        { x: clientX, y: clientY },
        WINDOW_COUNT
      );
      if (windowIndex !== null) {
        return windowIndex;
      }
      for (let index = 0; index < WINDOW_COUNT; index += 1) {
        const span = labelsRef.current[index]?.firstElementChild;
        if (!span) {
          continue;
        }
        const box = span.getBoundingClientRect();
        if (
          box.width > 0 &&
          box.height > 0 &&
          clientX >= box.left - LABEL_HIT_PAD_X &&
          clientX <= box.right + LABEL_HIT_PAD_X &&
          clientY >= box.top - LABEL_HIT_PAD_Y &&
          clientY <= box.bottom + LABEL_HIT_PAD_Y
        ) {
          return index;
        }
      }
      return null;
    },
    [camera, geometry, labelsRef]
  );

  useEffect(() => {
    const timers = frameTimersRef.current;
    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [frameTimersRef]);

  // Focus follows the camera: the close button while a version is open,
  // the window it came from back on the timeline. Stepping between open
  // versions keeps focus on the arrow pressed, unless it has run out.
  const wasOpenRef = useRef<boolean>(false);
  useEffect(() => {
    if (phase === "open") {
      const active = document.activeElement;
      const keepsFocus =
        wasOpenRef.current &&
        active instanceof HTMLButtonElement &&
        !active.disabled;
      if (!keepsFocus) {
        closeButtonRef.current?.focus({ preventScroll: true });
      }
    } else if (phase === "timeline") {
      buttonsRef.current[openIndex]?.focus({ preventScroll: true });
    }
    wasOpenRef.current = phase === "open";
  }, [buttonsRef, closeButtonRef, phase, openIndex]);

  const mountFrame = useCallback(
    (id: string) => {
      setMountedFrames((value) =>
        value.has(id) ? value : new Set(value).add(id)
      );
    },
    [setMountedFrames]
  );

  const handleFrameLoad = useCallback(
    (id: string) => {
      const timer = setTimeout(() => {
        frameTimersRef.current.delete(timer);
        setReadyFrames((value) =>
          value.has(id) ? value : new Set(value).add(id)
        );
      }, FRAME_SETTLE_MS);
      frameTimersRef.current.add(timer);
    },
    [frameTimersRef, setReadyFrames]
  );

  const openVersion = useCallback(
    (index: number, version: PortfolioVersion) => {
      track(AnalyticsEvents.TIME_MACHINE_VERSION_OPEN, {
        version: version.id,
      });
      mountFrame(version.id);
      const timer = setTimeout(() => {
        frameTimersRef.current.delete(timer);
        setOpenedFrames((value) =>
          value.has(version.id) ? value : new Set(value).add(version.id)
        );
      }, FRAME_REVEAL_AFTER_OPEN_MS);
      frameTimersRef.current.add(timer);
      setOpenIndex(index);
      setPhase("open");
    },
    [frameTimersRef, mountFrame, setOpenIndex, setOpenedFrames, setPhase]
  );

  const showTimeline = useCallback(() => {
    // Back out with the window it left in the middle; the scroller follows
    // without moving the camera, which flies there.
    const scroll = clampScroll(openIndex * geometry.step, geometry.maxScroll);
    scrollRef.current = scroll;
    glideRef.current = null;
    if (scrollerRef.current) {
      const top = scroll * geometry.timelineScale;
      writtenTopRef.current = top;
      scrollerRef.current.scrollTop = top;
    }
    setTimelineIndex(openIndex);
    setAdrift(false);
    setPhase("timeline");
  }, [
    geometry,
    glideRef,
    openIndex,
    scrollRef,
    scrollerRef,
    setAdrift,
    setPhase,
    setTimelineIndex,
    writtenTopRef,
  ]);

  const close = useCallback(() => setPhase("closing"), [setPhase]);
  return {
    close,
    getPointerWindow,
    handleFrameLoad,
    openVersion,
    showTimeline,
  };
};
