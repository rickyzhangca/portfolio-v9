"use no memo";

import { type Transition, useMotionValue, useTransform } from "framer-motion";
import {
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { getCoverFreeEdgeX } from "@/lib/folder-shape";
import type { CanvasStackItem } from "@/types/canvas";
import {
  COVER_CLOSE_DELAY_S,
  COVER_FLING_SPRING,
  COVER_OPEN_BURST_DEG,
  COVER_OPEN_BURST_MS,
  COVER_OPEN_HOVER_DEG,
  COVER_OPEN_RELEASE_HOLD_MS,
  COVER_OPEN_REST_DEG,
  COVER_PEEK_PERSPECTIVE_PX,
  COVER_PEEK_SPRING,
  COVER_PEEK_TILT_DEG,
  COVER_SETTLE_SPRING,
  PEEK_LOCK_AFTER_TOGGLE_MS,
} from "./card-group-constants";
import { useCoverPointerHandlers } from "./card-group-pointer";

interface CoverInteractionOptions {
  coverWidth: number;
  isDragged: boolean;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  stack: CanvasStackItem;
}

export function useCoverInteraction({
  coverWidth,
  isDragged,
  isExpanded,
  onToggleExpanded,
  stack,
}: CoverInteractionOptions) {
  const [isCoverPressed, setCoverPressed] = useState(false);
  const isFolderPressed = isCoverPressed && !isExpanded;
  const isPanelPressed = isCoverPressed && isExpanded;

  const [isPeeking, setIsPeeking] = useState(false);

  const peekLockedUntilRef = useRef(0);
  const [isCoverFlung, setIsCoverFlung] = useState(false);
  const hasToggledRef = useRef(false);
  /** The opening came from a press that already flung the cover wide. */
  const wasOpenedByPressRef = useRef<boolean>(false);
  /** Lets go of a release's fling if the opening it asked for never comes. */
  const releaseFlingTimerRef = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(releaseFlingTimerRef.current);
    },
    []
  );
  useEffect(() => {
    // Opening or closing moves the camera. A cover that slides under or away
    // from a still pointer is not a hover, and reading it as one makes the
    // tucked cards shift again once the camera settles.
    peekLockedUntilRef.current = performance.now() + PEEK_LOCK_AFTER_TOGGLE_MS;
    setIsPeeking(false);
    // A folder that mounts open (a restored scene) was not just opened.
    const isFirstRun = !hasToggledRef.current;
    hasToggledRef.current = true;
    if (!isExpanded || isFirstRun) {
      setIsCoverFlung(false);
      return;
    }
    window.clearTimeout(releaseFlingTimerRef.current);
    const hold = wasOpenedByPressRef.current
      ? COVER_OPEN_RELEASE_HOLD_MS
      : COVER_OPEN_BURST_MS;
    wasOpenedByPressRef.current = false;
    setIsCoverFlung(true);
    const timer = setTimeout(() => setIsCoverFlung(false), hold);
    return () => clearTimeout(timer);
  }, [isExpanded]);
  // A folder being carried around is closed: the peek is a hover on a resting
  // folder, and held open it swung its papers about under the pointer.
  const isDraggedRef = useRef<boolean>(false);
  const triggerPeek = useCallback(() => {
    if (
      isDraggedRef.current ||
      performance.now() < peekLockedUntilRef.current
    ) {
      return;
    }
    setIsPeeking(true);
  }, []);
  const handleCoverPointerEnter = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "touch") {
        return;
      }
      triggerPeek();
    },
    [triggerPeek]
  );
  // Leaving the cover mid-press releases both hover peek and press cleanly.
  const handleCoverHoverEnd = useCallback(() => {
    setIsPeeking(false);
    setCoverPressed(false);
  }, []);

  useEffect(() => {
    isDraggedRef.current = isDragged;
    if (isDragged) {
      setIsPeeking(false);
    }
  }, [isDragged]);

  let coverOpenDeg = isPeeking ? COVER_PEEK_TILT_DEG : 0;
  if (isExpanded) {
    coverOpenDeg = isPeeking ? COVER_OPEN_HOVER_DEG : COVER_OPEN_REST_DEG;
  }
  // Pressing a closed folder flings it open in the hand; a press that turns
  // into a drag carries the folder closed.
  const isFlingHeld = isFolderPressed && !isDragged;
  if (isCoverFlung || isFlingHeld) {
    coverOpenDeg = COVER_OPEN_BURST_DEG;
  }
  let coverOpenTransition: Transition = {
    ...COVER_PEEK_SPRING,
    delay: COVER_CLOSE_DELAY_S,
  };
  if (isCoverFlung || isFlingHeld) {
    coverOpenTransition = COVER_FLING_SPRING;
  } else if (isPeeking) {
    coverOpenTransition = COVER_PEEK_SPRING;
  } else if (isExpanded) {
    coverOpenTransition = COVER_SETTLE_SPRING;
  }
  // The cover's live turn, which Motion animates through `animate`. The
  // edge shadow reads it to stay under the free edge as it lifts.
  const coverAngle = useMotionValue(coverOpenDeg);
  const flatCoverWidth = coverWidth;
  const coverEdgeShift = useTransform(
    coverAngle,
    (angle) =>
      getCoverFreeEdgeX(flatCoverWidth, angle, COVER_PEEK_PERSPECTIVE_PX) -
      flatCoverWidth
  );

  const {
    handleCoverKeyDown,
    handleCoverPointerCancel,
    handleCoverPointerDown,
    handleCoverPointerUp,
  } = useCoverPointerHandlers({
    isExpanded,
    onToggleExpanded,
    releaseFlingTimerRef,
    setCoverPressed,
    setIsCoverFlung,
    setIsPeeking,
    stack,
    wasOpenedByPressRef,
  });

  return {
    coverAngle,
    coverEdgeShift,
    coverHandlers: {
      onKeyDown: handleCoverKeyDown,
      onPointerCancel: handleCoverPointerCancel,
      onPointerDown: handleCoverPointerDown,
      onPointerEnter: handleCoverPointerEnter,
      onPointerLeave: handleCoverHoverEnd,
      onPointerUp: handleCoverPointerUp,
    },
    coverOpenDeg,
    coverOpenTransition,
    isFolderPressed,
    isPanelPressed,
    isPeeking,
  };
}
