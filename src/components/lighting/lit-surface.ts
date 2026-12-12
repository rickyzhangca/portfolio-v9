import {
  getLampPointer,
  getNocturneMix,
  subscribeLamp,
  wakeLamp,
} from "./desk-lamp";
import { holdFolderReadiness } from "./folder-readiness";
import { FADE_IN_MS } from "./lit-surface-constants";
import { measure } from "./lit-surface-measure";
import {
  cancelPendingDraw,
  isLampMovingFastAt,
  paceFrame,
  requestDraw,
} from "./lit-surface-pacing";
import {
  allocatesBacking,
  computeStaleness,
  drawCost,
  drawPriority,
  hasNocturneChanged,
  createDrawnState,
  recordDrawn,
  skipKind,
} from "./lit-surface-plan";
import type { LitSurfaceOptions } from "./lit-surface-types";

export type { LocalStudioRig } from "./lighting-rig";
export { ALLOCATION_COST } from "./lit-surface-constants";
export { cancelGpuDraw, enqueueGpuDraw } from "./lit-surface-pacing";
export { lightStaleness } from "./lit-surface-staleness";
export type { SurfaceView } from "./lit-surface-types";

/**
 * Attaches a WebGPU surface and redraws it whenever the lamp, the element's
 * size or its zoom changes. Returns the cleanup for an effect.
 */
export const runLitSurface = <Surface extends { destroy: () => void }>({
  attach,
  canvases = 1,
  draw,
  element,
  holdsEntrance = false,
  label,
  maxPixelScale = Number.POSITIVE_INFINITY,
  motionScale = 1,
  onFail,
  onReady,
  overhang = 0,
  prominence,
  receiverHeight,
  step,
  warmOffscreen = false,
}: LitSurfaceOptions<Surface>) => {
  const abort = new AbortController();
  let surface: Surface | null = null;
  let unsubscribe: (() => void) | null = null;
  const owner = {};
  const resize = new ResizeObserver(wakeLamp);
  resize.observe(element);
  const releaseEntrance = holdsEntrance
    ? holdFolderReadiness()
    : () => undefined;

  const fail = (error: unknown) => {
    releaseEntrance();
    if (!abort.signal.aborted) {
      console.warn(`${label} unavailable`, error);
      onFail?.(error);
    }
  };

  const start = async () => {
    const attached = await attach(abort.signal);
    if (abort.signal.aborted) {
      attached.destroy();
      return;
    }
    surface = attached;
    let fadeStart = performance.now();
    const last = createDrawnState();
    let announced = false;
    let previousOwn = "";

    unsubscribe = subscribeLamp((lamp, time, elapsed) => {
      // Paced by the hand's lamp in Desk Lamp mode, or stationary horizon rig
      // in Nocturne mode so pointer motion never trips motion resolution drops.
      paceFrame(time, getNocturneMix() >= 1 ? lamp : getLampPointer());
      const now = performance.now();
      const own = step?.(elapsed) ?? [];
      const shown = prominence?.() ?? 1;
      const receiverZ =
        typeof receiverHeight === "function"
          ? receiverHeight()
          : receiverHeight;
      // A hidden surface would only redraw to change resolution and back.
      const measured = measure(
        element,
        lamp,
        fadeStart,
        overhang,
        shown > 0 ? motionScale : 1,
        maxPixelScale,
        shown > 0 ? receiverZ : undefined,
        warmOffscreen,
        !announced
      );
      if (!measured) {
        cancelPendingDraw(owner);
        return;
      }
      const {
        entrancePending,
        isUnseen,
        origin,
        rigSignature,
        screenScale,
        shadowKey,
        view,
      } = measured;
      const motionKey = own.map((value) => value.toFixed(4)).join();
      if (
        entrancePending ||
        motionKey !== previousOwn ||
        now - fadeStart < FADE_IN_MS ||
        (motionScale < 1 && isLampMovingFastAt(time))
      ) {
        wakeLamp();
      }
      previousOwn = motionKey;
      const ownKey = own.map((value) => value.toFixed(2)).join();
      const ownAnimating = ownKey !== last.own;
      const shadowChanged = shadowKey !== last.shadows;
      const nocturneChanged = hasNocturneChanged(last, view, rigSignature);
      const animating = ownAnimating || shadowChanged;
      const staleness = computeStaleness({
        drawn: last.view,
        drawnOrigin: last.origin,
        nocturneChanged,
        origin,
        screenScale,
        shown,
        view,
      });
      const priority = drawPriority(ownAnimating, shadowChanged, staleness);
      const skip = skipKind(animating, staleness, time, last.at);
      if (skip) {
        cancelPendingDraw(owner);
        if (skip === "paced") {
          wakeLamp();
        }
        return;
      }
      const allocates = allocatesBacking(last.view, view, staleness);
      // Queued with this frame's view; a later frame replaces it.
      requestDraw(
        owner,
        () => {
          if (abort.signal.aborted) {
            return;
          }
          try {
            draw(attached, view);
          } catch (error) {
            unsubscribe?.();
            fail(error);
            return;
          }
          recordDrawn(last, measured, time, ownKey);
          if (isUnseen) {
            // Drawn fully lit already, so showing later must not fade it down.
            fadeStart = Number.NEGATIVE_INFINITY;
          }
          if (!announced) {
            announced = true;
            releaseEntrance();
            onReady();
          }
        },
        priority,
        drawCost(view, overhang, canvases, allocates),
        allocates
      );
    });
  };

  start().catch(fail);

  return () => {
    abort.abort();
    releaseEntrance();
    resize.disconnect();
    cancelPendingDraw(owner);
    unsubscribe?.();
    surface?.destroy();
  };
};
