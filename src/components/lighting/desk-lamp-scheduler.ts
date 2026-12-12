import { cancelFrame, frame as motionFrame } from "framer-motion";
import { tickLamp } from "./desk-lamp-frame";
import {
  bucketFor,
  hasListeners,
  isTicking,
  type LampListener,
  type LampPhase,
  runListeners,
} from "./desk-lamp-listeners";
import { writeNightVariable } from "./desk-lamp-night";
import {
  computeEffectiveHeight,
  syncLitFromLamp,
  updateStudioRig,
} from "./desk-lamp-rig";
import {
  NOCTURNE_EPSILON,
  restingPosition,
  lampState as state,
  targetNightMix,
} from "./desk-lamp-state";

let frame = 0;
let scheduledPostRender = false;
let paintedSinceTick = true;
const usePostRender = import.meta.env?.MODE !== "test";

if (typeof MessageChannel !== "undefined" && usePostRender) {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    paintedSinceTick = true;
  };
  state.markPrePaint = () => {
    if (paintedSinceTick) {
      paintedSinceTick = false;
      channel.port2.postMessage(null);
    }
  };
}

const tick = (time: number) => {
  frame = 0;
  tickLamp(time);
};
const runPostRender = (data: { timestamp: number }) => {
  scheduledPostRender = false;
  tick(data.timestamp);
};
const cancelScheduledFrame = () => {
  if (scheduledPostRender) {
    cancelFrame(runPostRender);
    scheduledPostRender = false;
  }
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
};

/** Request one frame; listeners request another while work is moving. */
export const wakeLamp = () => {
  if (
    frame ||
    scheduledPostRender ||
    !hasListeners() ||
    state.pauses.size ||
    document.hidden
  ) {
    return;
  }
  if (!isTicking()) {
    state.lastTime = performance.now();
  }
  if (usePostRender) {
    scheduledPostRender = true;
    motionFrame.postRender(runPostRender);
  } else {
    frame = requestAnimationFrame(tick);
  }
};
state.wake = wakeLamp;
state.cancel = cancelScheduledFrame;

const trackBootPointer = (event: PointerEvent) => {
  state.target = { x: event.clientX, y: event.clientY };
};
if (typeof window !== "undefined") {
  window.addEventListener("pointermove", trackBootPointer, { passive: true });
}

const handlePointerMove = (event: PointerEvent) => {
  state.target = { x: event.clientX, y: event.clientY };
  if (
    state.lightingMode === "nocturne" &&
    state.nocturneMix >= 1 - NOCTURNE_EPSILON &&
    !state.flare
  ) {
    return;
  }
  wakeLamp();
};

const handleVisibility = () => {
  if (document.hidden) {
    cancelScheduledFrame();
  } else {
    state.lastTime = performance.now();
    wakeLamp();
  }
};

const WAKE_EVENTS = [
  "pointerdown",
  "pointerup",
  "pointerover",
  "pointerout",
  "pointercancel",
  "keydown",
  "keyup",
  "click",
  "wheel",
  "scroll",
  "resize",
  "focusin",
  "focusout",
] as const;

/** Reproject early and late phases when a camera move follows postRender. */
export const syncLampTransform = () => {
  if (
    !(
      paintedSinceTick ||
      isTicking() ||
      state.pauses.size ||
      document.hidden
    ) &&
    hasListeners()
  ) {
    runListeners(state.lit, state.lastTime, 0, true);
    wakeLamp();
    return;
  }
  wakeLamp();
};

export const subscribeLamp = (
  listener: LampListener,
  phase: LampPhase = "normal"
) => {
  const wasEmpty = !hasListeners();
  const bucket = bucketFor(phase);
  bucket.add(listener);
  if (wasEmpty) {
    Object.assign(state.lamp, state.target ?? restingPosition());
    state.nocturneMix = targetNightMix();
    state.effectiveHeightPx = computeEffectiveHeight(state.nocturneMix);
    updateStudioRig();
    syncLitFromLamp();
    writeNightVariable(state.nocturneMix);
    state.lastTime = 0;
    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    for (const event of WAKE_EVENTS) {
      window.addEventListener(event, wakeLamp, {
        capture: true,
        passive: true,
      });
    }
    document.addEventListener("visibilitychange", handleVisibility);
  }
  wakeLamp();
  return () => {
    bucket.delete(listener);
    if (!hasListeners()) {
      cancelScheduledFrame();
      window.removeEventListener("pointermove", handlePointerMove);
      for (const event of WAKE_EVENTS) {
        window.removeEventListener(event, wakeLamp, true);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
    }
  };
};
