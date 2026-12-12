import { motionValue } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { getTimelineGeometry, type Point } from "@/lib/time-machine";
import { createRoomGlassScene } from "./room-button-glass";
import { INITIAL_INDEX, WINDOW_COUNT } from "./time-machine-constants";
import { type CameraValues, type Phase } from "./time-machine-types";
import { getPose, prefersReducedMotion, useViewportSize } from "./time-machine-helpers";
import type { TimeMachineProps } from "./time-machine-types";

export const useTimeMachineState = (props: TimeMachineProps) => {
  const { onApproaching, onClosed, onLanding } = props;
  const viewport = useViewportSize();
  const geometry = useMemo(
    () => getTimelineGeometry(viewport, WINDOW_COUNT),
    [viewport]
  );
  const [reducedMotion] = useState(prefersReducedMotion);
  const [deskColor] = useState(
    () => getComputedStyle(document.body).backgroundColor
  );
  const [glassScene] = useState(() =>
    createRoomGlassScene(WINDOW_COUNT, viewport, deskColor)
  );
  const [phase, setPhase] = useState<Phase>("timeline");
  /** The open window, or the last one opened; the present is 0. */
  const [openIndex, setOpenIndex] = useState(INITIAL_INDEX);
  /** The window nearest the middle of the timeline. */
  const [timelineIndex, setTimelineIndex] = useState(INITIAL_INDEX);
  /**
   * The wheel has left the timeline between windows. The step buttons go
   * away until it rests on one again (a glide, a click, or the wheel
   * happening to stop there): a step is from one window to the next.
   */
  const [isAdrift, setAdrift] = useState(false);
  /** The window whose button has keyboard focus, for its label. */
  const [keyboardIndex, setKeyboardIndex] = useState<number | null>(null);
  const [mountedFrames, setMountedFrames] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [readyFrames, setReadyFrames] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  /**
   * Versions whose window has been opened and has landed. A load event can
   * come before an old site has painted anything. The page fades in over
   * its screenshot once its window has been
   * opened and the camera has settled on it, and stays live from then on.
   */
  const [openedFrames, setOpenedFrames] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  // Start fullscreen, unless the user asks to skip the opening flight.
  const [camera] = useState<CameraValues>(() => {
    const start = reducedMotion
      ? getPose(
          geometry,
          "timeline",
          INITIAL_INDEX,
          INITIAL_INDEX * geometry.step
        )
      : getPose(geometry, "closing", 0, 0);
    return {
      crop: motionValue(start.crop),
      open: motionValue(start.open),
      push: motionValue(start.push),
      scale: motionValue(start.scale),
      x: motionValue(start.x),
      y: motionValue(start.y),
    };
  });
  /** The window the others are pushed away from. */
  const [pushFrom] = useState(() => motionValue(0));
  /** How far each window has risen under the pointer, 0 to 1. */
  const [lifts] = useState(() =>
    Array.from({ length: WINDOW_COUNT }, () => motionValue(0))
  );
  /** Unclamped: stretches past the ends while the wheel is still turning. */
  const scrollRef = useRef(INITIAL_INDEX * geometry.step);
  const windowsRef = useRef<(HTMLDivElement | null)[]>([]);
  const labelsRef = useRef<(HTMLParagraphElement | null)[]>([]);
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const veilsRef = useRef<(HTMLDivElement | null)[]>([]);
  const rimsRef = useRef<(SVGSVGElement | null)[]>([]);
  const shadowsRef = useRef<(HTMLDivElement | null)[]>([]);
  const depthLeftRef = useRef<HTMLDivElement>(null);
  const depthRightRef = useRef<HTMLDivElement>(null);
  /** Where the pointer is over the timeline, in client px. */
  const pointerRef = useRef<Point | null>(null);
  const pressedRef = useRef<boolean>(false);
  /** Each window's lift target, so the springs restart only on a change. */
  const liftTargetsRef = useRef<number[]>(new Array(WINDOW_COUNT).fill(0));
  /** When the user last scrolled the row natively. */
  const scrolledAtRef = useRef(Number.NEGATIVE_INFINITY);
  const liftTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  const roomRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeIconRef = useRef<HTMLSpanElement>(null);
  const closeRef = useRef<HTMLDivElement>(null);
  const newerRef = useRef<HTMLDivElement>(null);
  const olderRef = useRef<HTMLDivElement>(null);
  const newerButtonRef = useRef<HTMLButtonElement>(null);
  const olderButtonRef = useRef<HTMLButtonElement>(null);
  /** The scroll the camera is gliding to, in world px, until it lands. */
  const glideRef = useRef<number | null>(null);
  /** The scroller position the glide last wrote, to tell from the user's. */
  const writtenTopRef = useRef<number | null>(null);
  const frameTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const closeProgressRef = useRef<"approaching" | "landed" | null>(null);
  const onApproachingRef = useRef(onApproaching);
  const onClosedRef = useRef(onClosed);
  const onLandingRef = useRef(onLanding);
  useEffect(() => {
    onApproachingRef.current = onApproaching;
    onClosedRef.current = onClosed;
    onLandingRef.current = onLanding;
  }, [onApproaching, onClosed, onLanding]);
  return {
    buttonsRef,
    camera,
    closeButtonRef,
    closeIconRef,
    closeProgressRef,
    closeRef,
    depthLeftRef,
    depthRightRef,
    deskColor,
    frameTimersRef,
    geometry,
    glassScene,
    glideRef,
    isAdrift,
    keyboardIndex,
    labelsRef,
    liftTargetsRef,
    liftTimerRef,
    lifts,
    mountedFrames,
    newerButtonRef,
    newerRef,
    olderButtonRef,
    olderRef,
    onApproachingRef,
    onClosedRef,
    onLandingRef,
    openIndex,
    openedFrames,
    phase,
    pointerRef,
    pressedRef,
    pushFrom,
    readyFrames,
    reducedMotion,
    rimsRef,
    roomRef,
    scrollRef,
    scrolledAtRef,
    scrollerRef,
    setAdrift,
    setKeyboardIndex,
    setMountedFrames,
    setOpenIndex,
    setOpenedFrames,
    setPhase,
    setReadyFrames,
    setTimelineIndex,
    shadowsRef,
    timelineIndex,
    veilsRef,
    viewport,
    windowsRef,
    writtenTopRef,
  };
};
