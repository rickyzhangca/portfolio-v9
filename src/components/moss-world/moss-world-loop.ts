import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { resetDeskWindowStyle as resetDeskStyle } from "./moss-flight-style";
import type { MossRenderFrameState } from "./moss-renderer-types";
import { resizeMossScreenLayer, syncMossScreenLayer } from "./moss-screen-sync";
import {
  clamp,
  getViewportSize,
  prefersReducedMotion,
} from "./moss-world-environment";
import { advanceMossFlight } from "./moss-world-flight";
import { advanceMossMotion, isMossSettled } from "./moss-world-motion";
import type { MossWorldRefs } from "./moss-world-refs";

interface LoopOptions {
  deskHidden: boolean;
  getFrameState: (includeLenses?: boolean) => MossRenderFrameState;
  measureGlassLenses: () => void;
  night: boolean;
  refs: MossWorldRefs;
  setHudShown: Dispatch<SetStateAction<boolean>>;
  syncVideoPlayback: () => boolean;
}

const AMBIENT_ASCII_FRAME_MS = 1000 / 30;

export const useMossLoop = ({
  deskHidden,
  getFrameState,
  measureGlassLenses,
  night,
  refs,
  setHudShown,
  syncVideoPlayback,
}: LoopOptions) => {
  const captureForSweep = useCallback(() => {
    const renderer = refs.rendererRef.current;
    const notify = refs.onFirstFrameRef.current;
    if (!(renderer && notify) || refs.deskHiddenRef.current) {
      return;
    }
    renderer
      .captureFrameBitmap(getFrameState(false))
      .then((bitmap) => {
        if (bitmap) {
          refs.onFirstFrameRef.current?.(bitmap);
        }
      })
      .catch(() => undefined);
  }, [getFrameState, refs]);
  const captureForSweepRef = useRef(captureForSweep);
  captureForSweepRef.current = captureForSweep;
  const tickRef = useRef<(now: number) => void>(() => undefined);
  const scheduleFrame = useCallback(() => {
    if (refs.rafIdRef.current === null) {
      refs.rafIdRef.current = requestAnimationFrame((now) =>
        tickRef.current(now)
      );
    }
  }, [refs]);
  const wakeLoop = useCallback(() => {
    refs.ambientDeadlineRef.current = null;
    if (!refs.closingRef.current) {
      scheduleFrame();
    }
  }, [refs, scheduleFrame]);
  const resetDeskWindowStyle = useCallback(() => {
    resetDeskStyle(refs.canvasWindowRef.current?.current);
  }, [refs]);
  useEffect(() => resetDeskWindowStyle, [resetDeskWindowStyle]);
  useLayoutEffect(() => {
    const place = () => {
      const { height, width } = getViewportSize();
      resizeMossScreenLayer(refs, width, height, prefersReducedMotion());
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [refs]);
  useEffect(() => {
    refs.nightRef.current = night;
    wakeLoop();
  }, [night, refs, wakeLoop]);
  useEffect(() => {
    if (deskHidden) {
      measureGlassLenses();
      setHudShown(true);
    }
    wakeLoop();
  }, [deskHidden, measureGlassLenses, setHudShown, wakeLoop]);
  tickRef.current = (now: number) => {
    refs.rafIdRef.current = null;
    if (
      refs.closingRef.current &&
      refs.transitionPhaseRef.current !== "descent"
    ) {
      return;
    }
    const deadline = refs.ambientDeadlineRef.current;
    if (deadline !== null && now + 0.5 < deadline) {
      scheduleFrame();
      return;
    }
    const dt =
      refs.lastFrameMsRef.current === null
        ? 1 / 60
        : clamp((now - refs.lastFrameMsRef.current) / 1000, 0.001, 0.05);
    refs.lastFrameMsRef.current = now;
    refs.lastDtRef.current = dt;
    refs.timeSecondsRef.current += dt;
    const brushDecay = Math.exp(-12 * dt);
    refs.pointerBrushRef.current.velX *= brushDecay;
    refs.pointerBrushRef.current.velY *= brushDecay;
    const reduced = prefersReducedMotion();
    const { height, width } = getViewportSize();
    if (
      !advanceMossFlight({
        height,
        measureGlassLenses,
        now,
        reduced,
        refs,
        resetDeskWindowStyle,
        showHud: () => setHudShown(true),
        width,
      })
    ) {
      return;
    }
    advanceMossMotion(refs, reduced, dt, now, width, height);
    syncMossScreenLayer(refs, width, height, reduced);
    const videoPlaying = syncVideoPlayback();
    const renderer = refs.rendererRef.current;
    const frame = renderer ? getFrameState() : null;
    if (renderer && frame) {
      renderer.render(frame);
      if (!refs.firstFrameSentRef.current) {
        refs.firstFrameSentRef.current = true;
        captureForSweep();
      }
    }
    const isSettled = isMossSettled(refs, reduced, videoPlaying);
    if (isSettled && !renderer?.animated) {
      refs.lastFrameMsRef.current = null;
      return;
    }
    if (
      isSettled &&
      frame?.renderMode === "ascii" &&
      !frame.pointerActive &&
      !frame.ripple
    ) {
      const next = (deadline ?? now) + AMBIENT_ASCII_FRAME_MS;
      refs.ambientDeadlineRef.current =
        next > now ? next : now + AMBIENT_ASCII_FRAME_MS;
    } else {
      refs.ambientDeadlineRef.current = null;
    }
    scheduleFrame();
  };
  return {
    captureForSweep,
    captureForSweepRef,
    resetDeskWindowStyle,
    scheduleFrame,
    wakeLoop,
  };
};
