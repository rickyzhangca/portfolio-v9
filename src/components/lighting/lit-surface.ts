import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import {
  getEffectiveLampHeight,
  getFrameTransformCache,
  getLampConfig,
  getLampEntranceStart,
  getLampPointer,
  getNocturneMix,
  getStudioRig,
  isLampCatchingUp,
  isLampSceneHidden,
  type LampPosition,
  subscribeLamp,
  wakeLamp,
} from "./desk-lamp";
import {
  EMPTY_RECEIVER_SHADOWS,
  type LocalShadowProxy,
  queryReceiverProxies,
} from "./desk-proxies";
import { holdFolderReadiness } from "./folder-readiness";
import { withGpuFrame } from "./gpu-frame";
import { screenBounds, screenLinear } from "./lamp-shadows";
import {
  type LocalStudioRig,
  projectStudioRigToLocal,
  type ScreenStudioRig,
} from "./lighting-rig";

export type { LocalStudioRig } from "./lighting-rig";

/** What a lit surface needs each frame, in its own untransformed CSS px. */
export interface SurfaceView {
  height: number;
  /** 0 to 1 as the lamp warms up after the surface mounts. */
  intensity: number;
  /** Lamp or Nocturne horizon strip position; z is its effective height above the surface. */
  light: { x: number; y: number; z: number };
  /** Smooth 0..1 blend from Desk Lamp (0) to Nocturne Backlit Mode (1). */
  nocturne: number;
  /** Nocturne subsurface backlight & caustic intensity multiplier (0..2). */
  nocturneGlow: number;
  /** Device pixels per local px for the canvas backing store. */
  pixelScale: number;
  /** World-consistent StudioRig projected into this surface's local CSS px. */
  rig: LocalStudioRig;
  /** Up to 4 elevated neighbor proxies casting onto this surface, in local px. */
  shadows: readonly LocalShadowProxy[];
  /** Viewport center mapped into this surface's local CSS px. */
  viewCenter: { x: number; y: number };
  /** Surface top-left origin in viewport CSS px. */
  viewOrigin: { x: number; y: number };
  width: number;
}

interface LitSurfaceOptions<Surface extends { destroy: () => void }> {
  attach: (signal: AbortSignal) => Promise<Surface>;
  /** Canvases each draw fills, overhang included; the budget counts them. */
  canvases?: number;
  draw: (surface: Surface, view: SurfaceView) => void;
  /** The element the surface covers; its box and transforms are measured. */
  element: HTMLElement;
  /**
   * Keeps the canvas's first view waiting (within its cap), as lit folders
   * do, until this surface has drawn its first frame or failed. Otherwise a
   * surface ready only once the scene had risen faded from its plain DOM
   * look to its lit one in view, which at night read as it dimming.
   */
  holdsEntrance?: boolean;
  /** Names the surface in the console when WebGPU fails. */
  label: string;
  /**
   * Optional upper bound on backing-store device pixels per local CSS px.
   * Caps `fullScale` before motion scaling and `MAX_CANVAS_PIXELS`.
   */
  maxPixelScale?: number;
  /**
   * Share of the full backing-store resolution to draw at while the lamp
   * moves fast; full resolution returns once it slows. For surfaces whose
   * detail is soft (paper grain, board relief), where fewer pixels let every
   * stale surface redraw each frame. Absent, the surface keeps full
   * resolution, as surfaces drawing sharp prints or text must.
   */
  motionScale?: number;
  /** Called when the surface cannot attach or a draw throws. */
  onFail?: (error: unknown) => void;
  onReady: () => void;
  /** How far the canvas overhangs the element on each side, in local px. */
  overhang?: number;
  /**
   * How much of the surface shows, from 0 to 1, read every frame. A mostly
   * covered surface waits for proportionally more lamp travel before it
   * redraws, leaving the turns to surfaces in plain view. At 0 it keeps its
   * last frame however the lamp moves, at full resolution, until it shows
   * again or its size or zoom changes.
   */
  prominence?: () => number;
  /**
   * Height of this surface's top face above z = 0 in local px. When provided,
   * `view.shadows` is populated with elevated neighbor proxies whose shadows
   * overlap this surface, and neighbor motion triggers redraws automatically.
   */
  receiverHeight?: number | (() => number);
  /**
   * Advances the surface's own animated values once per frame (seconds since
   * the last frame); a change in them redraws like a lamp move does.
   */
  step?: (elapsed: number) => readonly number[];
  /**
   * Draws the first frame even while the element lies off screen, at full
   * lamp intensity, then culls it as usual. Without it an off-screen surface
   * is never drawn, so it scrolls in showing its CSS look and swaps to the
   * lit one in view. It also counts as ready (`onReady`) once that frame is on
   * the canvas, rather than only after it first shows.
   */
  warmOffscreen?: boolean;
}

const FADE_IN_MS = 700;
const MAX_CANVAS_PIXELS = 2048;
/** Backing-store scale steps, so zooming does not reallocate every frame. */
const PIXEL_SCALE_STEP = 0.25;
/**
 * Receiver shadows wait until the overlapping caster is nearly opaque and
 * within a few pixels of its resting place, then deepen smoothly as it lands
 * instead of baking a full resting-position shadow before the entrance starts.
 */
const RECEIVER_ENTRANCE_DELAY_MS = 260;
const RECEIVER_ENTRANCE_FADE_MS = 380;
const MAX_RECEIVER_ENTRANCE_MS = 1600;
const entranceDelayCache = new WeakMap<Element, number>();

const readEntranceDelayMs = (itemRoot: Element | null) => {
  if (!itemRoot) {
    return 0;
  }
  const cached = entranceDelayCache.get(itemRoot);
  if (cached !== undefined) {
    return cached;
  }
  const ms =
    itemRoot instanceof HTMLElement
      ? Number.parseFloat(
          itemRoot.style.getPropertyValue("--entrance-delay")
        ) || 0
      : 0;
  entranceDelayCache.set(itemRoot, ms);
  return ms;
};

const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Lamp speed, in screen px per second, above which `motionScale` surfaces
 * drop resolution, and how long it must stay slower before they restore it.
 * Redrawing costs per pixel, not per surface or shader step: on an Apple GPU
 * at 2x, about 4.5 million canvas pixels a frame. A fast sweep makes every
 * paper and folder stale at once, so at full resolution they took turns and
 * their shadows trailed the lamp in steps; at half they all keep up.
 */
const MOTION_SPEED = 240;
const MOTION_REST_MS = 80;

/**
 * WebGPU surfaces redrawn per frame. Opening a folder of 14 prints moves
 * every one of them against the lamp at once; on a slow or power-saving GPU,
 * redrawing all of them each frame stalled the GPU process on canvas
 * presents and dropped half the frames. A fixed budget of four made a fast
 * machine relight each folder only every fifth frame, so the budget follows
 * frame pacing instead: it creeps up while frames arrive on time and halves
 * after a late one. Creeping, rather than jumping, keeps a busy GPU from
 * being probed with a dropped frame every few frames. It grows only on
 * frames that spent all of it: a resting lamp used to let it climb to the
 * maximum, and the first fast sweep then redrew every surface in one frame,
 * stalled the GPU, and halved it down to the minimum for a third of a
 * second. Over budget, surfaces wait their turn, so lighting trails motion
 * by a few frames and catches up once it settles.
 *
 * The turn goes to the surface whose lighting is most out of date as seen:
 * a moving lamp changes the surfaces under it a lot and those across the
 * desk barely, so the ones under the pointer keep redrawing while the rest
 * wait. Raising a waiting surface's claim with every frame it waited gave
 * those across the desk regular turns, but took them from the ones under
 * the pointer, whose shadows then stepped as it circled them. Surfaces
 * animating their own parts (a key going down, a keycap lifting) go first:
 * the pointer that drives them also moves the lamp, and a part that skips
 * frames stutters where relighting a few frames late does not show.
 *
 * The budget counts backing pixels, not surfaces: redrawing costs per pixel,
 * and surfaces differ forty-fold, from a folder label to a folder cover's
 * two full-size canvases. Counted in surfaces, the 15 prints of a folder
 * that opened all fell stale at once and fitted the budget a sweep had left,
 * twice the pixels the GPU could draw in a frame: four frames in a row ran
 * late. Each late frame also records the budget it happened at; growth
 * slows close to that ceiling, so a saturated lamp probes past it every few
 * seconds rather than every third of a second.
 */
const INITIAL_PIXEL_BUDGET = 1_000_000;
const MIN_PIXEL_BUDGET = 250_000;
const MAX_PIXEL_BUDGET = 24_000_000;
/** Growth per frame that arrives on time, as a share of the budget. */
const BUDGET_GROWTH = 0.1;
/** Growth once within `NEAR_CEILING` of the budget a frame ran late at. */
const BUDGET_GROWTH_NEAR_CEILING = 0.006;
const NEAR_CEILING = 0.85;
/**
 * A late frame only counts against the budget when the frame before it drew
 * at least this share of it across more than one surface (the queue always
 * draws at least one surface, so halving on a single-surface frame cannot
 * reduce GPU work and only starves the queue on CPU-bound animation frames).
 */
const SATURATED_SHARE = 0.5;
/** Two late frames this close together mean the GPU is at its limit. */
const LATE_AGAIN_MS = 500;
/**
 * Once the budget has grown this far past a recorded ceiling with no late
 * frame, the ceiling was not the GPU's limit, and is forgotten.
 */
const CEILING_DISPROVED = 1.15;
/**
 * A draw into a new or resized backing store costs this many times its
 * pixels: the texture is allocated as well as filled. A folder that opened
 * right after a sweep still ran two frames late at a budget it had been
 * drawing within, until its fresh canvases were counted double.
 */
export const ALLOCATION_COST = 2;
/** A frame this many display intervals after the last one came late. */
const LATE_FRAME = 1.5;
/** Longer gaps are pauses (an idle lamp waking up, a hidden tab), not frames. */
const MAX_FRAME_GAP_MS = 64;
/**
 * Sub-vsync intervals below 120Hz (e.g. an input/wake frame landing 4ms
 * before the next display vsync) are phase alignment, not the refresh rate.
 */
const MIN_DISPLAY_INTERVAL_MS = 7.5;
/** How quickly the display interval estimate adapts downward and upward. */
const INTERVAL_FALL = 0.15;
const INTERVAL_RISE = 0.02;
/**
 * The lamp moves this far, in local px, before a surface right under it
 * redraws; surfaces further from it wait for proportionally more travel.
 */
const LIGHT_STEP = 2.5;
/**
 * Minimum time between relight draws for a surface that is neither reshaped
 * nor animating its own parts, pacing static relighting to ~60Hz on 120Hz
 * displays (8.3ms odd frames defer; 14-17ms 60Hz frames always draw).
 */
const MIN_STATIC_REDRAW_MS = 12;
/** Staleness of a surface whose size, zoom or fade-in has changed. */
const RESHAPED = Number.MAX_VALUE;
/** Staleness of a surface animating its own parts: it always goes first. */
const ANIMATING = Number.POSITIVE_INFINITY;

interface PendingDraw {
  /** Whether the draw allocates its backing store. */
  allocates: boolean;
  draw: () => void;
  /** Backing pixels the draw fills. */
  pixels: number;
  since: number;
  /** How far the drawn frame is from the current one; larger goes first. */
  staleness: number;
}

const pending = new Map<object, PendingDraw>();
const sideDraws = new Map<object, () => void>();
let flushQueued = false;
let pixelBudget = INITIAL_PIXEL_BUDGET;
/** The budget the last late frame ran at. */
let ceiling = MAX_PIXEL_BUDGET;
/** Whether the last frame left surfaces waiting for budget. */
let budgetSpent = false;
/**
 * Backing pixels the last frame redrew into canvases it already had. Draws
 * that allocate theirs are budgeted but teach nothing about the limit: the
 * entrance allocates every canvas on the desk in a few frames, which ran
 * late and left the ceiling at a quarter of what the GPU then redrew on time.
 */
let pixelsDrawn = 0;
let surfacesDrawn = 0;
/** When a frame that was drawing near its budget last ran late. */
let lateAt = Number.NEGATIVE_INFINITY;
let frameTime = 0;
/** The display's frame interval: adapts smoothly, ignoring sub-vsync jitter. */
let frameInterval = 0;
/** The lamp at the last frame, to measure its speed. */
let lastLamp: LampPosition | null = null;
/** Frame time until which the lamp counts as moving fast. */
let movingUntil = 0;

/**
 * Adjusts the draw budget and the lamp's motion once per frame, from the
 * lamp's frame timestamp and position.
 */
const paceFrame = (time: number, lamp: LampPosition) => {
  if (time === frameTime) {
    return;
  }
  const interval = time - frameTime;
  frameTime = time;
  const previous = lastLamp;
  lastLamp = { x: lamp.x, y: lamp.y };
  if (interval <= 0 || interval > MAX_FRAME_GAP_MS) {
    pixelsDrawn = 0;
    surfacesDrawn = 0;
    budgetSpent = false;
    return;
  }
  if (interval < MIN_DISPLAY_INTERVAL_MS) {
    pixelsDrawn = 0;
    surfacesDrawn = 0;
    budgetSpent = false;
    return;
  }
  // Resolution drops only when a fast lamp leaves surfaces waiting for
  // budget, and then holds until the lamp slows. Dropped on speed alone,
  // every soft surface was redrawn sharp again 150ms after any quick move of
  // the pointer, a visible snap across the desk, on GPUs that had kept up at
  // full resolution all along.
  if (
    previous &&
    !isLampCatchingUp() &&
    (Math.hypot(lamp.x - previous.x, lamp.y - previous.y) / interval) * 1000 >
      MOTION_SPEED &&
    (budgetSpent || time < movingUntil)
  ) {
    movingUntil = time + MOTION_REST_MS;
  }
  if (frameInterval === 0) {
    frameInterval = interval;
  } else if (interval < frameInterval) {
    const clamped = Math.max(interval, frameInterval * 0.8);
    frameInterval += (clamped - frameInterval) * INTERVAL_FALL;
  } else {
    frameInterval += (interval - frameInterval) * INTERVAL_RISE;
  }
  const wasLate = interval > frameInterval * LATE_FRAME;
  if (wasLate) {
    if (surfacesDrawn > 1 && pixelsDrawn >= pixelBudget * SATURATED_SHARE) {
      // One late frame is not a limit: the first frame of a quick move ran
      // late at 2.2 million pixels on a GPU that then drew as many for
      // seconds on time. A second within `LATE_AGAIN_MS` is.
      if (time - lateAt < LATE_AGAIN_MS) {
        ceiling = pixelBudget;
        pixelBudget = Math.max(MIN_PIXEL_BUDGET, pixelBudget / 2);
        lateAt = Number.NEGATIVE_INFINITY;
      } else {
        lateAt = time;
      }
    }
  } else if (budgetSpent) {
    const growth =
      pixelBudget < ceiling * NEAR_CEILING
        ? BUDGET_GROWTH
        : BUDGET_GROWTH_NEAR_CEILING;
    pixelBudget = Math.min(MAX_PIXEL_BUDGET, pixelBudget * (1 + growth));
    if (pixelBudget > ceiling * CEILING_DISPROVED) {
      ceiling = MAX_PIXEL_BUDGET;
    }
  }
  pixelsDrawn = 0;
  surfacesDrawn = 0;
  budgetSpent = false;
};

// Runs after every lamp listener of this frame has queued its redraw. The
// first surface always draws, so one larger than the budget is not stuck.
const flushDraws = () => {
  flushQueued = false;
  const queue = [...pending.entries()].sort(
    (a, b) => b[1].staleness - a[1].staleness || a[1].since - b[1].since
  );
  const extra = [...sideDraws.values()];
  sideDraws.clear();
  let spent = 0;
  let redrawn = 0;
  let drawn = 0;
  withGpuFrame(() => {
    for (const run of extra) {
      run();
    }
    for (const [owner, entry] of queue) {
      if (drawn > 0 && spent + entry.pixels > pixelBudget) {
        budgetSpent = true;
        wakeLamp();
        return;
      }
      pending.delete(owner);
      entry.draw();
      spent += entry.pixels;
      if (!entry.allocates) {
        redrawn += entry.pixels;
      }
      drawn += 1;
    }
  });
  pixelsDrawn += redrawn;
  surfacesDrawn += drawn;
};

/**
 * Joins this frame's shared `withGpuFrame` command encoder (used by
 * DeskShadowPlane so the whole desk submits once per frame).
 */
export const enqueueGpuDraw = (owner: object, draw: () => void) => {
  sideDraws.set(owner, draw);
  if (!flushQueued) {
    flushQueued = true;
    queueMicrotask(flushDraws);
  }
};

export const cancelGpuDraw = (owner: object) => {
  sideDraws.delete(owner);
};

const requestDraw = (
  owner: object,
  draw: () => void,
  staleness: number,
  pixels: number,
  allocates: boolean
) => {
  pending.set(owner, {
    allocates,
    draw,
    pixels,
    since: pending.get(owner)?.since ?? performance.now(),
    staleness,
  });
  if (!flushQueued) {
    flushQueued = true;
    queueMicrotask(flushDraws);
  }
};

/**
 * How far the lamp has moved since the drawn frame, in local px as seen from
 * right under it. Shading follows how steeply the light falls on the
 * surface, which a step of the lamp changes less the further away it hangs:
 * travel is scaled by the square of the lamp's height over its distance to
 * the nearest point of the surface.
 */
export const lightStaleness = (
  drawn: SurfaceView["light"],
  view: Pick<SurfaceView, "height" | "light" | "width">
) => {
  const { light, width, height } = view;
  const travel = Math.hypot(
    light.x - drawn.x,
    light.y - drawn.y,
    light.z - drawn.z
  );
  const outsideX = Math.max(0, -light.x, light.x - width);
  const outsideY = Math.max(0, -light.y, light.y - height);
  const reach = Math.hypot(outsideX, outsideY, light.z);
  return reach > 0 ? travel * (light.z / reach) ** 2 : travel;
};

/**
 * What of the rig, beyond the lamp, changes a drawn surface: the render pass
 * in any mode, and at night the strip's place and colour temperature.
 */
const screenRigSignature = (rig: ScreenStudioRig): string => {
  const pass = `${rig.renderPass}`;
  if (rig.nocturne <= 0.001) {
    return pass;
  }
  const { horizon, stripTint } = rig;
  return `${pass}|${Math.round(horizon.ax * 2)},${Math.round(horizon.ay * 2)},${Math.round(horizon.bx * 2)},${Math.round(horizon.by * 2)},${Math.round(horizon.z * 2)}|${stripTint.x.toFixed(3)},${stripTint.y.toFixed(3)},${stripTint.z.toFixed(3)}`;
};

const measure = (
  element: HTMLElement,
  lamp: LampPosition,
  fadeStart: number,
  overhang: number,
  motionScale: number,
  maxPixelScale: number,
  receiverTopZ: number | undefined,
  allowOffscreen: boolean
): {
  /** True while an overlapping caster's entrance shadow is still fading in. */
  entrancePending: boolean;
  /** Off screen, or the whole scene still hidden before its first view. */
  isUnseen: boolean;
  origin: { x: number; y: number };
  rigSignature: string;
  screenScale: number;
  shadowKey: string;
  view: SurfaceView;
} | null => {
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  const rect = screenBounds(element, getFrameTransformCache());
  const isOffscreen =
    rect.right < 0 ||
    rect.bottom < 0 ||
    rect.left > window.innerWidth ||
    rect.top > window.innerHeight;
  // Surfaces off screen keep their last frame.
  if (!(width && height) || (isOffscreen && !allowOffscreen)) {
    return null;
  }
  const linear = screenLinear(element, getFrameTransformCache());
  const det = linear.a * linear.d - linear.b * linear.c;
  if (Math.abs(det) < 1e-4) {
    return null;
  }
  const screenScale = Math.sqrt(Math.abs(det));

  // The bounding box's center is the element's center under any affine
  // transform, so the lamp and viewport center map into the element's own space.
  const rectCenterX = rect.left + rect.width / 2;
  const rectCenterY = rect.top + rect.height / 2;
  const awayX = lamp.x - rectCenterX;
  const awayY = lamp.y - rectCenterY;
  const centerAwayX = window.innerWidth * 0.5 - rectCenterX;
  const centerAwayY = window.innerHeight * 0.5 - rectCenterY;
  const lampConfig = getLampConfig();
  const nocturne = getNocturneMix();
  const nocturneGlow =
    lampConfig.nocturneGlow ?? DEFAULT_LAMP_CONFIG.nocturneGlow;
  const heightPx = getEffectiveLampHeight();
  const screenRig = getStudioRig();
  const rig = projectStudioRigToLocal({
    height,
    linear,
    rectCenterX,
    rectCenterY,
    rig: screenRig,
    width,
  });
  const fullScale = Math.min(
    Math.ceil((screenScale * window.devicePixelRatio) / PIXEL_SCALE_STEP) *
      PIXEL_SCALE_STEP,
    maxPixelScale
  );
  // Never below one backing pixel per CSS pixel, so 1x screens lose nothing.
  const scale =
    frameTime < movingUntil
      ? Math.min(
          fullScale,
          Math.max(
            Math.ceil((fullScale * motionScale) / PIXEL_SCALE_STEP),
            Math.ceil(screenScale / PIXEL_SCALE_STEP)
          ) * PIXEL_SCALE_STEP
        )
      : fullScale;
  const sceneHidden = isLampSceneHidden();
  const entranceStart = getLampEntranceStart();
  const now = performance.now();
  let entranceAlpha: ((itemRoot: Element | null) => number) | undefined;
  if (sceneHidden) {
    entranceAlpha = () => 0;
  } else if (
    entranceStart !== null &&
    now - entranceStart < MAX_RECEIVER_ENTRANCE_MS
  ) {
    const reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    entranceAlpha = (itemRoot) => {
      const delay = reducedMotion ? 0 : readEntranceDelayMs(itemRoot);
      const age = Math.max(0, now - entranceStart - delay);
      return smoothstep(
        (age - RECEIVER_ENTRANCE_DELAY_MS) / RECEIVER_ENTRANCE_FADE_MS
      );
    };
  }
  const shadowQuery =
    receiverTopZ === undefined
      ? EMPTY_RECEIVER_SHADOWS
      : queryReceiverProxies(
          element,
          receiverTopZ,
          width,
          height,
          linear,
          rect,
          screenScale,
          lamp,
          heightPx,
          undefined,
          1.6 + nocturne * 2.2,
          entranceAlpha
        );
  const origin = { x: rect.left, y: rect.top };
  const isUnseen = isOffscreen || sceneHidden;
  return {
    entrancePending: Boolean(shadowQuery.entrancePending) && !sceneHidden,
    isUnseen,
    origin,
    rigSignature: screenRigSignature(screenRig),
    screenScale,
    shadowKey: shadowQuery.key,
    view: {
      height,
      // No one sees an off-screen surface warm up, nor one drawn while the
      // scene waits hidden for its first view, so it draws fully lit. Fading
      // in from the plain DOM look after the scene had risen read as the
      // MacBook and ID-9 dimming in front of you at night.
      intensity: isUnseen
        ? 1
        : easeOutCubic(Math.min(1, (now - fadeStart) / FADE_IN_MS)),
      light: {
        x: width / 2 + (linear.d * awayX - linear.c * awayY) / det,
        y: height / 2 + (-linear.b * awayX + linear.a * awayY) / det,
        z: heightPx / screenScale,
      },
      nocturne,
      nocturneGlow,
      pixelScale: Math.min(
        scale,
        MAX_CANVAS_PIXELS / (Math.max(width, height) + overhang * 2)
      ),
      rig,
      shadows: shadowQuery.proxies,
      viewCenter: {
        x: width / 2 + (linear.d * centerAwayX - linear.c * centerAwayY) / det,
        y:
          height / 2 + (-linear.b * centerAwayX + linear.a * centerAwayY) / det,
      },
      viewOrigin: origin,
      width,
    },
  };
};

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
    let drawn: SurfaceView | null = null;
    let drawnOrigin: { x: number; y: number } | null = null;
    let drawnAt = Number.NEGATIVE_INFINITY;
    let drawnNocturne = -1;
    let drawnNocturneGlow = -1;
    let drawnRigSignature = "";
    let drawnOwn = "";
    let drawnShadows = "";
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
        warmOffscreen && !announced
      );
      if (!measured) {
        pending.delete(owner);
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
        (motionScale < 1 && time < movingUntil)
      ) {
        wakeLamp();
      }
      previousOwn = motionKey;
      const ownKey = own.map((value) => value.toFixed(2)).join();
      const ownAnimating = ownKey !== drawnOwn;
      const shadowChanged = shadowKey !== drawnShadows;
      const nocturneChanged =
        Math.abs(view.nocturne - drawnNocturne) > 0.002 ||
        Math.abs(view.nocturneGlow - drawnNocturneGlow) > 0.005 ||
        rigSignature !== drawnRigSignature;
      const animating = ownAnimating || shadowChanged;
      let staleness = RESHAPED;
      if (
        drawn &&
        drawn.width === view.width &&
        drawn.height === view.height &&
        drawn.pixelScale === view.pixelScale &&
        drawn.intensity.toFixed(2) === view.intensity.toFixed(2)
      ) {
        if (nocturneChanged) {
          staleness = shown > 0 ? RESHAPED : 0;
        } else {
          const cardTravel = drawnOrigin
            ? Math.hypot(origin.x - drawnOrigin.x, origin.y - drawnOrigin.y) /
              Math.max(screenScale, 0.01)
            : 0;
          staleness =
            Math.max(lightStaleness(drawn.light, view), cardTravel * 0.5) *
            shown;
        }
      }
      const priority = (() => {
        if (ownAnimating) {
          return ANIMATING;
        }
        if (shadowChanged && staleness !== RESHAPED) {
          return Math.max(staleness, LIGHT_STEP * 4);
        }
        return staleness;
      })();
      // Skip frames where nothing visible changed: a lamp step under a
      // pixel, or a fraction of a pixel of travel, does not show.
      if (!animating && staleness < LIGHT_STEP) {
        pending.delete(owner);
        return;
      }
      if (
        !animating &&
        staleness !== RESHAPED &&
        time >= drawnAt &&
        time - drawnAt < MIN_STATIC_REDRAW_MS
      ) {
        pending.delete(owner);
        wakeLamp();
        return;
      }
      const allocates =
        staleness === RESHAPED &&
        (drawn?.width !== view.width ||
          drawn.height !== view.height ||
          drawn.pixelScale !== view.pixelScale);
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
          drawn = view;
          drawnOrigin = origin;
          drawnAt = time;
          drawnNocturne = view.nocturne;
          drawnNocturneGlow = view.nocturneGlow;
          drawnRigSignature = rigSignature;
          drawnOwn = ownKey;
          drawnShadows = shadowKey;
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
        Math.round((view.width + overhang * 2) * view.pixelScale) *
          Math.round((view.height + overhang * 2) * view.pixelScale) *
          canvases *
          (allocates ? ALLOCATION_COST : 1),
        allocates
      );
    });
  };

  start().catch(fail);

  return () => {
    abort.abort();
    releaseEntrance();
    resize.disconnect();
    pending.delete(owner);
    unsubscribe?.();
    surface?.destroy();
  };
};
