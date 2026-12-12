import { useEffect, useState } from "react";
import { getGlassEngine } from "@/components/liquid-glass/engine";
import {
  getTimelineCamera,
  getWindowCamera,
  getWindowRect,
  type Rect,
  type Size,
  type TimelineGeometry,
} from "@/lib/time-machine";
import { LINE_HEIGHT_PX } from "./time-machine-constants";
import type { Phase, Pose } from "./time-machine-types";
import { EARLIER_VERSIONS } from "./versions";

let warmed = false;

/** Fetches the screenshots and opens connections to the earlier sites. */
export const warmTimeMachine = () => {
  if (warmed) {
    return;
  }
  warmed = true;
  getGlassEngine();
  for (const version of EARLIER_VERSIONS) {
    const image = new Image();
    image.src = version.screenshot;
    image.decode().catch(() => {
      // Only a warm-up; the window shows the image when it arrives.
    });
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = new URL(version.url).origin;
    document.head.append(link);
  }
};

export const useViewportSize = () => {
  const [size, setSize] = useState<Size>(() => ({
    height: window.innerHeight,
    width: window.innerWidth,
  }));
  useEffect(() => {
    const handleResize = () =>
      setSize({ height: window.innerHeight, width: window.innerWidth });
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  return size;
};

export const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** A sideways wheel's movement in px. */
export const getSidewaysDelta = (event: WheelEvent) => {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return event.deltaX * LINE_HEIGHT_PX;
  }
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return event.deltaX * window.innerWidth;
  }
  return event.deltaX;
};

export const getPose = (
  geometry: TimelineGeometry,
  phase: Phase,
  openIndex: number,
  scroll: number
): Pose => {
  if (phase === "timeline") {
    return {
      ...getTimelineCamera(geometry, scroll),
      crop: 1,
      open: 0,
      push: 0,
    };
  }
  if (phase === "open") {
    return {
      ...getWindowCamera(geometry, openIndex),
      crop: 1,
      open: 1,
      push: 1,
    };
  }
  return { ...getWindowCamera(geometry, 0), crop: 0, open: 0, push: 1 };
};

/**
 * Window `index`'s world rectangle, pushed away from `pushFrom`. `pushFrom`
 * springs between windows when an open version steps to its neighbour, so
 * the one it leaves eases aside while the next eases back into its place.
 */
export const getPushedRect = (
  geometry: TimelineGeometry,
  index: number,
  pushFrom: number,
  push: number
): Rect => {
  const rect = getWindowRect(geometry, index);
  const side = Math.min(1, Math.max(-1, index - pushFrom));
  return {
    ...rect,
    x: rect.x + side * push * geometry.push,
  };
};

/** Whether a timeline scroll rests off every window by over a screen px. */
export const isBetweenWindows = (
  geometry: TimelineGeometry,
  scroll: number
) => {
  const offset = scroll - Math.round(scroll / geometry.step) * geometry.step;
  return Math.abs(offset) * geometry.timelineScale > 1;
};

export const toTransform = (x: number, y: number, scale: number) =>
  `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
