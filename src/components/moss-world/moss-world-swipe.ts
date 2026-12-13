import { getMossCameraScale } from "@/lib/moss-floor";
import { MOSS_SCREEN_WIDTH } from "@/lib/moss-screen-layout";
import { mossProjects } from "@/scenes/data/moss-projects";
import type { MossSlideSource } from "./moss-renderer-types";
import {
  getViewportSize,
  prefersReducedMotion,
} from "./moss-world-environment";
import { getMossSlideSource } from "./moss-world-media";
import type { MossWorldRefs } from "./moss-world-refs";
import { getMossSlide } from "./moss-world-still";

/**
 * Dragging sideways pages the projects as iOS Photos does: the pictures
 * follow the finger as one strip, the neighbour sliding in beside the
 * current one, and letting go settles on whichever is mostly in view, or on
 * the neighbour after a flick. Past the first or last project the picture
 * stretches away with a rubber band and springs back.
 */

/** The shader's `SLIDE_GAP`: the pictures sit 20 world px apart. */
const SLIDE_GAP_WORLD = 20;
/** UIScrollView's rubber-band constant. */
const RUBBER_BAND = 0.55;
/** A release faster than this (CSS px per ms) carries on to the neighbour. */
const FLICK_SPEED = 0.35;
const VELOCITY_WEIGHT = 0.6;

const getPagePx = (refs: MossWorldRefs): number => {
  const fallback = refs.fallbackScreenRef.current;
  if (!refs.rendererRef.current && fallback) {
    return Math.max(1, fallback.getBoundingClientRect().width);
  }
  const { height: vh, width: vw } = getViewportSize();
  const scale = getMossCameraScale(refs.currentCameraRef.current, vw, vh);
  return Math.max(1, (MOSS_SCREEN_WIDTH + SLIDE_GAP_WORLD) * scale);
};

/** The finger moving left (a negative offset) reveals the next project. */
const getNeighbour = (origin: number, offsetPx: number) => {
  if (offsetPx === 0) {
    return null;
  }
  const step = offsetPx < 0 ? 1 : -1;
  const index = origin + step;
  return index >= 0 && index < mossProjects.length ? { index, step } : null;
};

const rubberBand = (offsetPx: number, pagePx: number): number =>
  Math.sign(offsetPx) *
  (1 - 1 / ((Math.abs(offsetPx) * RUBBER_BAND) / pagePx + 1)) *
  pagePx;

const getPresentation = (refs: MossWorldRefs, index: number) => {
  const slide = getMossSlide(index, refs.slideIndicesRef.current);
  return slide
    ? { slide, source: getMossSlideSource(refs, index, slide) }
    : null;
};

const showMedia = (
  refs: MossWorldRefs,
  current: MossSlideSource,
  previous: MossSlideSource | null
) => {
  const swipe = refs.swipeRef.current;
  if (swipe.shown[0] === current && swipe.shown[1] === previous) {
    return;
  }
  swipe.shown = [current, previous];
  refs.rendererRef.current?.setActiveMedia(current, previous);
};

const settle = (refs: MossWorldRefs, dir: number, from: number) => {
  const still = dir === 0 || from >= 1 || prefersReducedMotion();
  refs.slideDirRef.current = still ? 0 : dir;
  refs.slideFromRef.current = still ? 1 : from;
  refs.slideMixRef.current = still ? 1 : from;
  refs.slideAnimStartRef.current = still ? null : performance.now();
};

export const beginMossSwipe = (refs: MossWorldRefs) => {
  const swipe = refs.swipeRef.current;
  swipe.active = true;
  swipe.lastMs = performance.now();
  swipe.offsetPx = 0;
  swipe.origin = refs.activeIndexRef.current;
  swipe.shown = [null, null];
  swipe.velocity = 0;
  // A finger catches a page still settling.
  refs.slideAnimStartRef.current = null;
};

export const moveMossSwipe = (refs: MossWorldRefs, dxPx: number) => {
  const swipe = refs.swipeRef.current;
  const now = performance.now();
  const dt = Math.max(1, now - swipe.lastMs);
  swipe.velocity =
    swipe.velocity * (1 - VELOCITY_WEIGHT) + (dxPx / dt) * VELOCITY_WEIGHT;
  swipe.lastMs = now;
  swipe.offsetPx += dxPx;
  const origin = getPresentation(refs, swipe.origin);
  if (!origin) {
    return;
  }
  const pagePx = getPagePx(refs);
  const neighbour = getNeighbour(swipe.origin, swipe.offsetPx);
  const next = neighbour && getPresentation(refs, neighbour.index);
  if (neighbour && next) {
    refs.slideDirRef.current = neighbour.step;
    refs.slideMixRef.current = Math.min(1, Math.abs(swipe.offsetPx) / pagePx);
    showMedia(refs, next.source, origin.source);
    return;
  }
  const pulled = rubberBand(swipe.offsetPx, pagePx);
  refs.slideDirRef.current = Math.sign(pulled);
  refs.slideMixRef.current = 1 - Math.min(1, Math.abs(pulled) / pagePx);
  showMedia(refs, origin.source, null);
};

/** Settles a swipe; `commit` selects the neighbour it landed on. */
export const endMossSwipe = (
  refs: MossWorldRefs,
  commit: (index: number, step: number) => void,
  wake: () => void
) => {
  const swipe = refs.swipeRef.current;
  if (!swipe.active) {
    return;
  }
  swipe.active = false;
  wake();
  const pagePx = getPagePx(refs);
  const progress = Math.min(1, Math.abs(swipe.offsetPx) / pagePx);
  const neighbour = getNeighbour(swipe.origin, swipe.offsetPx);
  const origin = getPresentation(refs, swipe.origin);
  const fling = Math.abs(swipe.velocity) > FLICK_SPEED;
  const toward =
    neighbour !== null && -Math.sign(swipe.velocity) === neighbour.step;
  const lands = fling ? toward : progress > 0.5;
  const next = neighbour && getPresentation(refs, neighbour.index);
  if (neighbour && lands) {
    if (next && origin) {
      refs.presentedSlideRef.current = next;
      refs.previousSlideSourceRef.current = origin.source;
      settle(refs, neighbour.step, progress);
      showMedia(refs, next.source, origin.source);
    }
    commit(neighbour.index, neighbour.step);
    return;
  }
  if (!origin) {
    return;
  }
  refs.presentedSlideRef.current = origin;
  if (neighbour && next) {
    refs.previousSlideSourceRef.current = next.source;
    settle(refs, -neighbour.step, 1 - progress);
    showMedia(refs, origin.source, next.source);
    return;
  }
  const pulled = rubberBand(swipe.offsetPx, pagePx);
  refs.previousSlideSourceRef.current = null;
  settle(refs, Math.sign(pulled), 1 - Math.min(1, Math.abs(pulled) / pagePx));
  showMedia(refs, origin.source, null);
};
