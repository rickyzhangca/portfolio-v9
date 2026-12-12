import { animate } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect } from "react";
import { clampScroll, getTimelineCamera } from "@/lib/time-machine";
import { CAMERA_SPRING } from "./time-machine-constants";
import { getSidewaysDelta, isBetweenWindows } from "./time-machine-helpers";
import type { useTimeMachineState } from "./time-machine-state";
import type { TimeMachineProps } from "./time-machine-types";

type Env = TimeMachineProps & ReturnType<typeof useTimeMachineState>;

export const useTimeMachineScroll = (env: Env) => {
  const {
    camera,
    geometry,
    glideRef,
    phase,
    reducedMotion,
    scrollRef,
    scrolledAtRef,
    scrollerRef,
    setAdrift,
    setTimelineIndex,
    writtenTopRef,
  } = env;
  /**
   * Glides the row to `scroll` world px on the camera's spring, which keeps
   * the camera's speed: a second press while it is still moving carries on
   * from that speed instead of starting again from rest, as the browser's
   * smooth scroll did, so quick presses add up. The scroller is kept in
   * step, so a wheel can take over from wherever the glide is.
   */
  const glideTo = useCallback(
    (scroll: number) => {
      const scroller = scrollerRef.current;
      const target = clampScroll(scroll, geometry.maxScroll);
      setTimelineIndex(Math.round(target / geometry.step));
      // Gliding from one window to the next: the step buttons stay.
      setAdrift(false);
      if (reducedMotion) {
        scroller?.scrollTo({
          behavior: "instant",
          top: target * geometry.timelineScale,
        });
        return;
      }
      glideRef.current = target;
      // On the timeline the camera's x is the present's centre plus the
      // scroll.
      const origin = getTimelineCamera(geometry, 0).x;
      animate(camera.x, origin + target, {
        ...CAMERA_SPRING,
        onComplete: () => {
          if (glideRef.current === target) {
            glideRef.current = null;
          }
        },
        onUpdate: (x) => {
          // Past either end the camera overshoots a little; the scroller
          // stays within its range.
          scrollRef.current = x - origin;
          const top =
            clampScroll(scrollRef.current, geometry.maxScroll) *
            geometry.timelineScale;
          writtenTopRef.current = top;
          if (scroller) {
            scroller.scrollTop = top;
          }
        },
      });
    },
    [
      camera,
      geometry,
      glideRef,
      reducedMotion,
      scrollRef,
      scrollerRef,
      setAdrift,
      setTimelineIndex,
      writtenTopRef,
    ]
  );
  /** Stops a glide where it is, for the wheel or a scroll to take over. */
  const stopGlide = useCallback(() => {
    if (glideRef.current !== null) {
      glideRef.current = null;
      camera.x.stop();
      setAdrift(isBetweenWindows(geometry, scrollRef.current));
    }
  }, [camera, geometry, glideRef, scrollRef, setAdrift]);
  /** The window the timeline rests on, or is gliding to. */
  const getTimelineTarget = useCallback(
    () =>
      Math.round(
        (glideRef.current ??
          clampScroll(scrollRef.current, geometry.maxScroll)) / geometry.step
      ),
    [geometry, glideRef, scrollRef]
  );

  // The row scrolls natively: a transparent scroller over the timeline
  // reports its scroll and the camera follows it one to one, so the browser
  // brings its own momentum, wheel smoothing, end bounce and clamping, which
  // hand-rolled wheel handling only imitated. It scrolls vertically, so
  // mouse wheels work as they are; sideways swipes are added to it.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || phase !== "timeline") {
      return;
    }
    const handleScroll = () => {
      const top = scroller.scrollTop;
      // Written by a glide, which the camera is already making. WebKit
      // scrolls by whole px, so it reads back within a px.
      if (
        writtenTopRef.current !== null &&
        Math.abs(top - writtenTopRef.current) < 1
      ) {
        return;
      }
      writtenTopRef.current = null;
      const scroll = top / geometry.timelineScale;
      // Set by the stage itself (back from an open window): the camera is
      // already flying there.
      if (Math.abs(scroll - scrollRef.current) < 1e-3) {
        return;
      }
      glideRef.current = null;
      scrollRef.current = scroll;
      camera.x.jump(getTimelineCamera(geometry, scroll).x);
      scrolledAtRef.current = performance.now();
      setAdrift(isBetweenWindows(geometry, scroll));
      setTimelineIndex(
        Math.round(clampScroll(scroll, geometry.maxScroll) / geometry.step)
      );
    };
    const handleWheel = (event: WheelEvent) => {
      // The wheel takes over from a glide, where it has got to.
      stopGlide();
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
        return;
      }
      // Also keeps a sideways swipe from going back in history.
      event.preventDefault();
      scroller.scrollBy({
        behavior:
          event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? "instant" : "smooth",
        top: getSidewaysDelta(event),
      });
    };
    scroller.addEventListener("scroll", handleScroll, { passive: true });
    scroller.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      scroller.removeEventListener("scroll", handleScroll);
      scroller.removeEventListener("wheel", handleWheel);
    };
  }, [
    camera,
    geometry,
    glideRef,
    phase,
    scrollRef,
    scrolledAtRef,
    scrollerRef,
    setAdrift,
    setTimelineIndex,
    stopGlide,
    writtenTopRef,
  ]);

  // The scroller's range follows the geometry; it keeps its place in the row.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller) {
      const top =
        clampScroll(scrollRef.current, geometry.maxScroll) *
        geometry.timelineScale;
      writtenTopRef.current = top;
      scroller.scrollTop = top;
    }
  }, [geometry, scrollRef, scrollerRef, writtenTopRef]);
  return {
    getTimelineTarget,
    glideTo,
  };
};
