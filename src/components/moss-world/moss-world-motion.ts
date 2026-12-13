import { clampMossCamera } from "@/lib/moss-floor";
import { clamp } from "./moss-world-environment";
import type { MossWorldRefs } from "./moss-world-refs";

const CAMERA_LERP_RATE = 18;
const SETTLE_EPSILON = 0.0005;
const CENTER_SETTLE_EPSILON = 0.05;
const POINTER_LERP_RATE = 8.5;
/**
 * Paging between slides follows a critically damped spring, as iOS Photos
 * does: ~90% of the way in 260ms, landed (within a pixel) by 650ms. A
 * swipe hands over part way (`slideFromRef`), so the spring starts there.
 */
const SLIDE_SPRING_RATE = 15;
const SLIDE_SETTLE_MS = 650;

export const advanceMossMotion = (
  refs: MossWorldRefs,
  reduced: boolean,
  dt: number,
  now: number,
  vw: number,
  vh: number
) => {
  const {
    backHoverCurRef,
    backHoverTargetRef,
    backPressCurRef,
    backPressTargetRef,
    currentCameraRef,
    pointerCurrentRef,
    pointerTargetRef,
    slideAnimStartRef,
    slideDirRef,
    slideMixRef,
    targetCameraRef,
  } = refs;
  if (reduced) {
    currentCameraRef.current = clampMossCamera(targetCameraRef.current, vw, vh);
    pointerCurrentRef.current.x = 0;
    pointerCurrentRef.current.y = 0;
    if (!refs.swipeRef.current.active) {
      slideMixRef.current = 1;
      slideDirRef.current = 0;
      slideAnimStartRef.current = null;
    }
    return;
  }
  const cur = currentCameraRef.current;
  const tgt = targetCameraRef.current;
  const dZoom = tgt.zoom - cur.zoom;
  const dCx = tgt.centerX - cur.centerX;
  const dCy = tgt.centerY - cur.centerY;
  if (
    Math.abs(dZoom) < SETTLE_EPSILON &&
    Math.abs(dCx) < CENTER_SETTLE_EPSILON &&
    Math.abs(dCy) < CENTER_SETTLE_EPSILON
  ) {
    currentCameraRef.current = clampMossCamera(tgt, vw, vh);
  } else {
    const camLerp = 1 - Math.exp(-CAMERA_LERP_RATE * dt);
    currentCameraRef.current = clampMossCamera(
      {
        centerX: cur.centerX + dCx * camLerp,
        centerY: cur.centerY + dCy * camLerp,
        zoom: cur.zoom + dZoom * camLerp,
      },
      vw,
      vh
    );
  }
  const pLerp = 1 - Math.exp(-POINTER_LERP_RATE * dt);
  const dx = pointerTargetRef.current.x - pointerCurrentRef.current.x;
  const dy = pointerTargetRef.current.y - pointerCurrentRef.current.y;
  if (Math.abs(dx) < SETTLE_EPSILON && Math.abs(dy) < SETTLE_EPSILON) {
    pointerCurrentRef.current.x = pointerTargetRef.current.x;
    pointerCurrentRef.current.y = pointerTargetRef.current.y;
  } else {
    pointerCurrentRef.current.x += dx * pLerp;
    pointerCurrentRef.current.y += dy * pLerp;
  }
  const btnLerp = 1 - Math.exp(-20 * dt);
  backHoverCurRef.current +=
    (backHoverTargetRef.current - backHoverCurRef.current) * btnLerp;
  backPressCurRef.current +=
    (backPressTargetRef.current - backPressCurRef.current) * btnLerp;
  if (Math.abs(backHoverTargetRef.current - backHoverCurRef.current) < 0.002) {
    backHoverCurRef.current = backHoverTargetRef.current;
  }
  if (Math.abs(backPressTargetRef.current - backPressCurRef.current) < 0.002) {
    backPressCurRef.current = backPressTargetRef.current;
  }
  if (slideAnimStartRef.current !== null) {
    const elapsed = Math.max(0, now - slideAnimStartRef.current);
    const x = (SLIDE_SPRING_RATE * elapsed) / 1000;
    const done = elapsed >= SLIDE_SETTLE_MS;
    const from = refs.slideFromRef.current;
    slideMixRef.current = done
      ? 1
      : clamp(1 - (1 - from) * (1 + x) * Math.exp(-x), 0, 1);
    if (done) {
      slideAnimStartRef.current = null;
      slideDirRef.current = 0;
    }
  }
};

export const isMossSettled = (
  refs: MossWorldRefs,
  reduced: boolean,
  videoPlaying: boolean
): boolean => {
  const cur = refs.currentCameraRef.current;
  const tgt = refs.targetCameraRef.current;
  return (
    Math.abs(tgt.zoom - cur.zoom) < SETTLE_EPSILON &&
    Math.abs(tgt.centerX - cur.centerX) < CENTER_SETTLE_EPSILON &&
    Math.abs(tgt.centerY - cur.centerY) < CENTER_SETTLE_EPSILON &&
    (reduced ||
      (Math.abs(
        refs.pointerTargetRef.current.x - refs.pointerCurrentRef.current.x
      ) < SETTLE_EPSILON &&
        Math.abs(
          refs.pointerTargetRef.current.y - refs.pointerCurrentRef.current.y
        ) < SETTLE_EPSILON &&
        Math.abs(
          refs.backHoverTargetRef.current - refs.backHoverCurRef.current
        ) < 0.002 &&
        Math.abs(
          refs.backPressTargetRef.current - refs.backPressCurRef.current
        ) < 0.002)) &&
    refs.slideAnimStartRef.current === null &&
    refs.transitionPhaseRef.current === "open" &&
    !videoPlaying
  );
};
