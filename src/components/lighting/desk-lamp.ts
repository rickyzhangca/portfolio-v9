import { cancelFrame, frame as motionFrame } from "framer-motion";
import { NOCTURNE_START_ATTRIBUTE } from "@/lib/color-scheme";
import {
  DEFAULT_LAMP_CONFIG,
  LAMP_FOLLOW_RATE,
  type LampConfig,
  type LightingMode,
} from "@/lib/lamp-config";
import { RENDER_PASS_INDEX, type RenderPass } from "@/lib/render-pass";
import { createTransformCache } from "./lamp-shadows";
import { computeScreenStudioRig, type ScreenStudioRig } from "./lighting-rig";

/** Lamp position in client px. It trails the pointer like a hand-held lamp. */
export interface LampPosition {
  x: number;
  y: number;
}

/**
 * Called every frame with the lamp and the frame's requestAnimationFrame
 * timestamp. A listener reads layout when called and returns its DOM writes,
 * which run once every listener has read: a write between two listeners'
 * reads would force a style recalculation for each of them.
 */
type LampListener = (
  lamp: LampPosition,
  time: number,
  elapsed: number
) => (() => void) | undefined;

let config: LampConfig = DEFAULT_LAMP_CONFIG;
let lightingMode: LightingMode = "lamp";
let nocturneMix = 0;
let writtenNight = -1;
let effectiveHeightPx = DEFAULT_LAMP_CONFIG.heightPx;
let renderPass: RenderPass = "final";

/** Smoothly glides between Desk Lamp and Nocturne in ~450ms. */
const NOCTURNE_TRANSITION_RATE = 7;
const NOCTURNE_EPSILON = 0.002;

const smoothStep = (t: number) => t * t * (3 - 2 * t);

const viewportSize = () => ({
  height: typeof window === "undefined" ? 900 : window.innerHeight || 900,
  width: typeof window === "undefined" ? 1440 : window.innerWidth || 1440,
});

const computeEffectiveHeight = (mix: number) => {
  const smooth = smoothStep(mix);
  return (
    config.heightPx + (config.nocturneElevationPx - config.heightPx) * smooth
  );
};

let studioRig: ScreenStudioRig = computeScreenStudioRig({
  config,
  lamp: { x: 0, y: 0 },
  nocturne: 0,
  viewportHeight: 900,
  viewportWidth: 1440,
});

/** The lamp's tunable settings; listeners read them every frame. */
export const getLampConfig = () => config;

/** What the lit surfaces draw: the picture, or their normals as colour. */
export const getRenderPass = (): RenderPass => renderPass;

export const setRenderPass = (next: RenderPass) => {
  if (next === renderPass) {
    return;
  }
  renderPass = next;
  updateStudioRig();
  wakeLamp();
};

export const setLampConfig = (next: LampConfig) => {
  config = next;
  effectiveHeightPx = computeEffectiveHeight(nocturneMix);
  updateStudioRig();
  wakeLamp();
};

/** Current studio lighting mode ("off", "lamp", or "nocturne"). */
export const getLightingMode = (): LightingMode => lightingMode;

/** Smooth 0..1 blend from Desk Lamp (0) to Nocturne Backlit Mode (1). */
export const getNocturneMix = (): number => nocturneMix;

const targetNightMix = () => (lightingMode === "nocturne" ? 1 : 0);

const NIGHT_VARIABLES = ["--night", "--night-surface", "--night-ink"];

const rampBetween = (value: number, from: number, to: number) =>
  smoothStep(Math.min(1, Math.max(0, (value - from) / (to - from))));

/**
 * Mirrors the blend into the root so document tokens and canvas surfaces
 * cross-fade with the lighting instead of flipping at a class change:
 * - `--night`: linear, for the desk, filters and shadow strengths.
 * - `--night-surface`: eased over the middle, for surfaces that carry text.
 * - `--night-ink`: steep around the midpoint, for text, so ink crosses its
 *   surface quickly and stays readable through the rest of the glide.
 * Runs in the write phase, after listeners have read the DOM.
 */
const writeNightVariable = () => {
  if (typeof document === "undefined") {
    return;
  }
  const value = Math.round(nocturneMix * 1000) / 1000;
  if (value === writtenNight) {
    return;
  }
  writtenNight = value;
  const { style } = document.documentElement;
  style.setProperty("--night", String(value));
  style.setProperty("--night-surface", rampBetween(value, 0.2, 0.8).toFixed(3));
  style.setProperty("--night-ink", rampBetween(value, 0.4, 0.6).toFixed(3));
};

const clearNightVariable = () => {
  if (typeof document === "undefined") {
    return;
  }
  writtenNight = -1;
  for (const name of NIGHT_VARIABLES) {
    document.documentElement.style.removeProperty(name);
  }
};

/** Effective primary light height in screen px (blends Desk Lamp height -> Nocturne grazing elevation). */
export const getEffectiveLampHeight = (): number => effectiveHeightPx;

/** Authoritative per-frame screen-space StudioRig (handheld lamp, horizon strip, studio softbox). */
export const getStudioRig = (): ScreenStudioRig => studioRig;

/**
 * Switches the active lighting mode. Switching between "lamp" and "nocturne"
 * while visible eases smoothly over ~450ms; starting fresh or while hidden
 * snaps immediately so Nocturne never flashes a bright Desk Lamp frame.
 */
export const setLightingMode = (next: LightingMode) => {
  const previous = lightingMode;
  lightingMode = next;
  const root =
    typeof document === "undefined" ? null : document.documentElement;
  const isFirstPaint = root?.hasAttribute(NOCTURNE_START_ATTRIBUTE);
  if (
    isFirstPaint ||
    !hasListeners() ||
    sceneHidden ||
    previous === "off" ||
    next === "off"
  ) {
    nocturneMix = next === "off" ? 0 : targetNightMix();
    effectiveHeightPx = computeEffectiveHeight(nocturneMix);
    updateStudioRig();
    if (next === "off") {
      clearNightVariable();
    } else {
      writeNightVariable();
    }
    root?.removeAttribute(NOCTURNE_START_ATTRIBUTE);
  }
  if (previous !== next) {
    wakeLamp();
  }
};

/**
 * Frame phase for a lamp listener:
 * - "early": reads casters and updates shared 3D shadow proxies before any
 *   lit surface reads them.
 * - "normal": lit surfaces and sprites read proxies and enqueue draws.
 * - "late": the z = 0 desk shadow plane renders from the finalized proxy list.
 */
export type LampPhase = "early" | "late" | "normal";

const earlyListeners = new Set<LampListener>();
const listeners = new Set<LampListener>();
const lateListeners = new Set<LampListener>();

const hasListeners = () =>
  earlyListeners.size > 0 || listeners.size > 0 || lateListeners.size > 0;

const bucketFor = (phase: LampPhase) => {
  if (phase === "early") {
    return earlyListeners;
  }
  if (phase === "late") {
    return lateListeners;
  }
  return listeners;
};
const lamp: LampPosition = { x: 0, y: 0 };
// Where the light comes from this frame: the lamp, or pulled towards a
// brighter light on the desk while one burns.
const lit: LampPosition = { x: 0, y: 0 };

/** A brighter light on the desk, client px, and how it outshines the lamp. */
interface LampFlare extends LampPosition {
  /**
   * How much brighter it makes the room's light than the lamp alone: 0 adds
   * nothing, 1 deepens shadows by `FLARE_SHADOW_GAIN` more.
   */
  brightness: number;
  /** 0 leaves the light at the lamp; 1 moves it wholly onto the flare. */
  weight: number;
}

let flare: LampFlare | null = null;
/** How much darker shadows grow at a flare's full brightness. */
const FLARE_SHADOW_GAIN = 2;
let intensity = 1;

const updateStudioRig = () => {
  const { height: vh, width: vw } = viewportSize();
  const weight = flare ? Math.min(1, flare.weight) : 0;
  const pointX = lamp.x + ((flare?.x ?? 0) - lamp.x) * weight;
  const pointY = lamp.y + ((flare?.y ?? 0) - lamp.y) * weight;
  studioRig = computeScreenStudioRig({
    config,
    lamp: { x: pointX, y: pointY },
    nocturne: nocturneMix,
    renderPass: RENDER_PASS_INDEX[renderPass],
    viewportHeight: vh,
    viewportWidth: vw,
  });
};

/**
 * A light brighter than the lamp burning on the desk (the time machine's
 * plasma), or null once it is out. While it burns the room is lit from
 * between the lamp and it, by `weight`, unsmoothed, so shadows swing away
 * from it as it grows and a flash throws them at once; its flicker belongs in
 * `brightness`, which deepens shadows without moving the light: a light that
 * jittered in place counted as a moving lamp and sent every lit surface to
 * half resolution and back, reallocating their canvases.
 */
export const setLampFlare = (next: LampFlare | null) => {
  const active =
    next && (next.weight > 0.001 || next.brightness > 0.001) ? next : null;
  if (
    flare?.x === active?.x &&
    flare?.y === active?.y &&
    flare?.weight === active?.weight &&
    flare?.brightness === active?.brightness
  ) {
    return;
  }
  flare = active;
  updateStudioRig();
  wakeLamp();
};

/**
 * How bright the room's light is against the lamp alone: above 1 while a
 * flare burns, so shadows deepen with it and flicker as it does.
 */
export const getLampIntensity = () => intensity;

/**
 * The lamp itself, eased after the pointer, whatever a flare does to the
 * light: how fast it moves is how fast the hand moves.
 */
export const getLampPointer = (): LampPosition => lamp;

let target: LampPosition | null = null;
let frame = 0;
let scheduledPostRender = false;
let lastTime = 0;
let ticking = false;
let paintedSinceTick = true;

const usePostRender = import.meta.env?.MODE !== "test";

let markPrePaint: (() => void) | null = null;
if (typeof MessageChannel !== "undefined" && usePostRender) {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    paintedSinceTick = true;
  };
  markPrePaint = () => {
    if (paintedSinceTick) {
      paintedSinceTick = false;
      channel.port2.postMessage(null);
    }
  };
}

const runListeners = (
  time: number,
  elapsed: number,
  buckets: readonly Set<LampListener>[] = [
    earlyListeners,
    listeners,
    lateListeners,
  ]
) => {
  transformCache = createTransformCache();
  ticking = true;
  try {
    const writes: (() => void)[] = [];
    for (const bucket of buckets) {
      for (const listener of bucket) {
        const write = listener(lit, time, elapsed);
        if (write) {
          writes.push(write);
        }
      }
    }
    for (const write of writes) {
      write();
    }
  } finally {
    ticking = false;
  }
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
// Element transforms measured this frame, shared by every listener: shadows
// and lit surfaces climb the same ancestors.
let transformCache = createTransformCache();

let shadowsHeld = false;
let entranceStartedAt: number | null = null;

/**
 * While the canvas's entrance plays, the lamp's DOM shadows keep the frame
 * they had at rest and ride up with their cards. Rewriting every caster's
 * filter each frame would re-raster the rising cards on the main thread and
 * take the wave off the compositor.
 */
export const holdLampShadows = (held: boolean) => {
  if (shadowsHeld === held) {
    return;
  }
  shadowsHeld = held;
  if (held) {
    entranceStartedAt = performance.now();
  }
  wakeLamp();
};

export const areLampShadowsHeld = () => shadowsHeld;

/** Timestamp when the current canvas entrance wave began, or null before it starts. */
export const getLampEntranceStart = () => entranceStartedAt;

let sceneHidden = false;

/**
 * While the canvas waits, hidden, for its first view, shadows land at once
 * instead of easing round: nobody sees them arrive, and an easing filter
 * would still be running on the cards once they start to rise.
 */
export const hideLampScene = (hidden: boolean) => {
  if (sceneHidden === hidden) {
    return;
  }
  sceneHidden = hidden;
  if (hidden) {
    entranceStartedAt = null;
  }
  wakeLamp();
};

export const isLampSceneHidden = () => sceneHidden;

const pauses = new Set<string>();
export const isLampPaused = () => pauses.size > 0;
let resumeGeneration = 0;
let smoothNextResume = false;

/** Incremented every time the lamp resumes from a pause (e.g. reader close). */
export const getLampResumeGeneration = () => resumeGeneration;

/**
 * Runs one lamp update pass while paused so an unscaled, temporarily hidden
 * desk (e.g. behind opaque Descent clouds) can pre-render its shadows and
 * WebGPU lit surfaces for the live cursor before appearing, then glide
 * smoothly once the pause lifts instead of snapping after touchdown.
 */
export const syncPausedLampNow = (isFirstSync = false) => {
  if (!hasListeners() || document.hidden) {
    return;
  }
  const now = performance.now();
  const goal = target ?? restingPosition();
  const elapsed =
    isFirstSync || !lastTime
      ? 1 / 60
      : Math.max(0, Math.min((now - lastTime) / 1000, 0.1));
  lastTime = now;

  nocturneMix = targetNightMix();
  if (isFirstSync || nocturneMix >= 1) {
    Object.assign(lamp, goal);
    resumeGeneration += 1;
  } else {
    const follow = 1 - Math.exp(-elapsed * LAMP_FOLLOW_RATE);
    lamp.x += (goal.x - lamp.x) * follow;
    lamp.y += (goal.y - lamp.y) * follow;
    if (Math.hypot(goal.x - lamp.x, goal.y - lamp.y) < POSITION_EPSILON) {
      Object.assign(lamp, goal);
    }
  }

  effectiveHeightPx = computeEffectiveHeight(nocturneMix);
  updateStudioRig();
  let rigX = lamp.x;
  let rigY = lamp.y;
  if (nocturneMix > 0) {
    const smooth = smoothStep(nocturneMix);
    rigX = lamp.x + (studioRig.horizon.cx - lamp.x) * smooth;
    rigY = lamp.y + (studioRig.horizon.cy - lamp.y) * smooth;
  }
  const weight = flare ? Math.min(1, flare.weight) : 0;
  intensity = 1 + FLARE_SHADOW_GAIN * (flare?.brightness ?? 0);
  lit.x = rigX + ((flare?.x ?? 0) - rigX) * weight;
  lit.y = rigY + ((flare?.y ?? 0) - rigY) * weight;

  catchingUp = true;
  catchUpSince = now;
  smoothNextResume = true;
  runListeners(now, elapsed);
  writeNightVariable();
};

/**
 * While the time machine shows the canvas as a scaled window, the lamp stops
 * where it is and its listeners stop drawing: they measure in client px,
 * which the window's transform would skew, and a frozen scene costs nothing.
 * The pointer is still tracked; on resuming, snap the lamp to the current
 * pointer so shadows do not whip across the whole desk from pre-pause coords
 * (unless the desk was just pre-synced while hidden, in which case glide).
 */
export const pauseLamp = (isPaused: boolean, reason = "time-machine") => {
  const wasPaused = pauses.size > 0;
  if (isPaused) {
    pauses.add(reason);
  } else {
    pauses.delete(reason);
  }
  if (pauses.size > 0) {
    cancelScheduledFrame();
  } else if (wasPaused) {
    resumeGeneration += 1;
    if (!smoothNextResume) {
      Object.assign(lamp, target ?? restingPosition());
    }
    smoothNextResume = false;
    updateStudioRig();
    catchingUp = true;
    catchUpSince = 0;
    lastTime = performance.now();
    wakeLamp();
  }
};

let catchingUp = false;
let catchUpSince = 0;
/** The longest a glide back counts as one: a hand moving all along sweeps. */
const MAX_CATCH_UP_MS = 600;

/**
 * Whether the lamp is gliding back to the pointer after a pause or smoothly
 * transitioning between Desk Lamp and Nocturne modes. Lit surfaces keep full
 * resolution through these glides instead of dropping to motionScale.
 */
export const isLampCatchingUp = () =>
  catchingUp || Math.abs(targetNightMix() - nocturneMix) >= NOCTURNE_EPSILON;

/** Transforms measured during the current lamp frame. */
export const getFrameTransformCache = () => transformCache;

// Before the pointer moves, the lamp hangs over the upper left of the desk.
const restingPosition = (): LampPosition => ({
  x: window.innerWidth * 0.3,
  y: window.innerHeight * 0.18,
});

// Capture pointer coordinates even during page boot (before WebGPU probe and
// lazy lit surfaces attach) so the first lit frame lands at the live cursor
// instead of snapping from restingPosition() on the first mouse nudge.
const trackBootPointer = (event: PointerEvent) => {
  target = { x: event.clientX, y: event.clientY };
};
if (typeof window !== "undefined") {
  window.addEventListener("pointermove", trackBootPointer, { passive: true });
}

const syncLitFromLamp = () => {
  let rigX = lamp.x;
  let rigY = lamp.y;
  if (nocturneMix > 0) {
    const smooth = smoothStep(nocturneMix);
    rigX = lamp.x + (studioRig.horizon.cx - lamp.x) * smooth;
    rigY = lamp.y + (studioRig.horizon.cy - lamp.y) * smooth;
  }
  const weight = flare ? Math.min(1, flare.weight) : 0;
  lit.x = rigX + ((flare?.x ?? 0) - rigX) * weight;
  lit.y = rigY + ((flare?.y ?? 0) - rigY) * weight;
};

const handlePointerMove = (event: PointerEvent) => {
  target = { x: event.clientX, y: event.clientY };
  // In settled Nocturne mode the horizon strip is stationary: pointer motion
  // over empty desk space performs zero global DOM reads and zero GPU redraws.
  if (
    lightingMode === "nocturne" &&
    nocturneMix >= 1 - NOCTURNE_EPSILON &&
    !flare
  ) {
    return;
  }
  wakeLamp();
};

/** Request one frame; listeners request another while their work is moving. */
export const wakeLamp = () => {
  if (
    frame ||
    scheduledPostRender ||
    !hasListeners() ||
    pauses.size ||
    document.hidden
  ) {
    return;
  }
  if (!ticking) {
    lastTime = performance.now();
  }
  // Run after Framer Motion's `render` phase so DeskShadowPlane and lit
  // surfaces always read this frame's committed transforms with zero lag.
  if (usePostRender) {
    scheduledPostRender = true;
    motionFrame.postRender(runPostRender);
  } else {
    frame = requestAnimationFrame(tick);
  }
};

const handleVisibility = () => {
  if (document.hidden) {
    cancelScheduledFrame();
  } else {
    lastTime = performance.now();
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

const POSITION_EPSILON = 0.05;

const tick = (time: number) => {
  frame = 0;
  if (pauses.size || document.hidden || !hasListeners()) {
    return;
  }
  const goal = target ?? restingPosition();
  const elapsed = lastTime
    ? Math.max(0, Math.min((time - lastTime) / 1000, 0.1))
    : 1 / 60;
  lastTime = time;

  const targetNocturne = targetNightMix();
  let transitioningNocturne = false;
  if (Math.abs(targetNocturne - nocturneMix) >= NOCTURNE_EPSILON) {
    const mixFollow = 1 - Math.exp(-elapsed * NOCTURNE_TRANSITION_RATE);
    nocturneMix += (targetNocturne - nocturneMix) * mixFollow;
    if (Math.abs(targetNocturne - nocturneMix) < NOCTURNE_EPSILON) {
      nocturneMix = targetNocturne;
    } else {
      transitioningNocturne = true;
    }
  } else {
    nocturneMix = targetNocturne;
  }

  let moving = false;
  if (nocturneMix < 1) {
    const follow = 1 - Math.exp(-elapsed * LAMP_FOLLOW_RATE);
    lamp.x += (goal.x - lamp.x) * follow;
    lamp.y += (goal.y - lamp.y) * follow;
    moving = Math.hypot(goal.x - lamp.x, goal.y - lamp.y) >= POSITION_EPSILON;
    if (!moving) {
      Object.assign(lamp, goal);
    }
  } else {
    Object.assign(lamp, goal);
  }

  if (catchingUp) {
    catchUpSince ||= time;
    if (
      nocturneMix >= 1 ||
      Math.hypot(goal.x - lamp.x, goal.y - lamp.y) < 2 ||
      time - catchUpSince > MAX_CATCH_UP_MS
    ) {
      catchingUp = false;
    }
  }

  effectiveHeightPx = computeEffectiveHeight(nocturneMix);
  updateStudioRig();

  let rigX = lamp.x;
  let rigY = lamp.y;
  if (nocturneMix > 0) {
    const smooth = smoothStep(nocturneMix);
    rigX = lamp.x + (studioRig.horizon.cx - lamp.x) * smooth;
    rigY = lamp.y + (studioRig.horizon.cy - lamp.y) * smooth;
  }

  const weight = flare ? Math.min(1, flare.weight) : 0;
  intensity = 1 + FLARE_SHADOW_GAIN * (flare?.brightness ?? 0);
  lit.x = rigX + ((flare?.x ?? 0) - rigX) * weight;
  lit.y = rigY + ((flare?.y ?? 0) - rigY) * weight;
  markPrePaint?.();
  if (moving || transitioningNocturne) {
    wakeLamp();
  }
  runListeners(time, elapsed);
  writeNightVariable();
};

/**
 * Keeps camera-driven transforms in lockstep with the lamp within the same
 * display frame: when a pan callback runs in a later rAF slot after `postRender`
 * already sampled stale bounds, re-project with zero elapsed step before paint.
 */
export const syncLampTransform = () => {
  if (
    !(paintedSinceTick || ticking || pauses.size || document.hidden) &&
    hasListeners()
  ) {
    // Lit surfaces ride inside `.react-transform-component` on the compositor;
    // only screen-space proxy bounds (`early`) and DeskShadowPlane (`late`)
    // need same-frame re-projection before paint, avoiding duplicate surface
    // GPU submits in one vsync.
    runListeners(lastTime, 0, [earlyListeners, lateListeners]);
    wakeLamp();
    return;
  }
  wakeLamp();
};

/**
 * Reads first (early -> normal -> late) and runs returned writes after. The
 * loop sleeps once the lamp converges; listeners call `wakeLamp` while easing
 * or waiting for a draw.
 */
export const subscribeLamp = (
  listener: LampListener,
  phase: LampPhase = "normal"
) => {
  const wasEmpty = !hasListeners();
  const bucket = bucketFor(phase);
  bucket.add(listener);
  if (wasEmpty) {
    Object.assign(lamp, target ?? restingPosition());
    nocturneMix = targetNightMix();
    effectiveHeightPx = computeEffectiveHeight(nocturneMix);
    updateStudioRig();
    syncLitFromLamp();
    writeNightVariable();
    lastTime = 0;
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

/** Chromium's client hints; the DOM lib does not type them yet. */
interface UserAgentData {
  brands: { brand: string }[];
  mobile: boolean;
  platform: string;
}

const MAC_PATTERN = /Macintosh/u;
const WEBKIT_PATTERN = /AppleWebKit\//u;
const OTHER_ENGINE_PATTERN = /Chrome|Chromium|Firefox/u;

/**
 * Safari, or another WebKit browser, on a Mac. WebKit sends no client hints,
 * so this reads the user agent. iPadOS asks for desktop sites with this same
 * Mac user agent, but a Mac reports no touch points.
 */
const isDesktopWebKit = () => {
  const { maxTouchPoints, userAgent } = navigator;
  return (
    MAC_PATTERN.test(userAgent) &&
    WEBKIT_PATTERN.test(userAgent) &&
    !OTHER_ENGINE_PATTERN.test(userAgent) &&
    !maxTouchPoints
  );
};

/**
 * Whether this browser gets the desk lamp: desktop Chromium (Chrome, Edge,
 * Brave, Opera, Arc, Vivaldi) or desktop Safari, with WebGPU. Everywhere else
 * (Firefox, phones, tablets) keeps the DOM rendering and hides the lamp's
 * switch. Every Chromium browser lists a "Chromium" brand in its client
 * hints, beside its own and a randomised GREASE brand, so the brand is
 * matched exactly. `mobile` is false on Android tablets, so the platform
 * rules those out. Client hints exist only in secure contexts, so Chromium on
 * a plain-HTTP LAN address shows no lamp; localhost and HTTPS do.
 *
 * `?lamp=force` skips the browser check, for comparing the lamp in Firefox;
 * it still needs WebGPU, and the adapter probe still decides.
 */
export const isDeskLampSupported = () => {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    return false;
  }
  if (new URLSearchParams(window.location.search).get("lamp") === "force") {
    return true;
  }
  const hints = (navigator as Navigator & { userAgentData?: UserAgentData })
    .userAgentData;
  if (!hints) {
    return isDesktopWebKit();
  }
  return (
    !hints.mobile &&
    hints.platform !== "Android" &&
    hints.brands.some(({ brand }) => brand === "Chromium")
  );
};
