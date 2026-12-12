import {
  ALLOCATION_COST,
  ANIMATING,
  LIGHT_STEP,
  MIN_STATIC_REDRAW_MS,
  RESHAPED,
} from "./lit-surface-constants";
import { lightStaleness } from "./lit-surface-staleness";
import type { measure } from "./lit-surface-measure";
import type { SurfaceView } from "./lit-surface-types";

type Measured = NonNullable<ReturnType<typeof measure>>;

interface StalenessInput {
  drawn: SurfaceView | null;
  drawnOrigin: { x: number; y: number } | null;
  nocturneChanged: boolean;
  origin: { x: number; y: number };
  screenScale: number;
  shown: number;
  view: SurfaceView;
}

/** How far the drawn frame is from the one this frame would draw. */
export const computeStaleness = ({
  drawn,
  drawnOrigin,
  nocturneChanged,
  origin,
  screenScale,
  shown,
  view,
}: StalenessInput) => {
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
        Math.max(lightStaleness(drawn.light, view), cardTravel * 0.5) * shown;
    }
  }
  return staleness;
};

/** Where in the queue a draw goes: animating surfaces first. */
export const drawPriority = (
  ownAnimating: boolean,
  shadowChanged: boolean,
  staleness: number
) => {
  if (ownAnimating) {
    return ANIMATING;
  }
  if (shadowChanged && staleness !== RESHAPED) {
    return Math.max(staleness, LIGHT_STEP * 4);
  }
  return staleness;
};

/** What the last draw of a surface was made from. */
export interface DrawnState {
  at: number;
  glow: number;
  nocturne: number;
  origin: { x: number; y: number } | null;
  own: string;
  rigSignature: string;
  shadows: string;
  view: SurfaceView | null;
}

export const createDrawnState = (): DrawnState => ({
  at: Number.NEGATIVE_INFINITY,
  glow: -1,
  nocturne: -1,
  origin: null,
  own: "",
  rigSignature: "",
  shadows: "",
  view: null,
});

/** Notes what a draw was made from, once it has been drawn. */
export const recordDrawn = (
  state: DrawnState,
  { origin, rigSignature, shadowKey, view }: Measured,
  time: number,
  ownKey: string
) => {
  state.view = view;
  state.origin = origin;
  state.at = time;
  state.nocturne = view.nocturne;
  state.glow = view.nocturneGlow;
  state.rigSignature = rigSignature;
  state.own = ownKey;
  state.shadows = shadowKey;
};

/** Whether the night's blend or the strip's place moved since the last draw. */
export const hasNocturneChanged = (
  state: DrawnState,
  view: SurfaceView,
  rigSignature: string
) =>
  Math.abs(view.nocturne - state.nocturne) > 0.002 ||
  Math.abs(view.nocturneGlow - state.glow) > 0.005 ||
  rigSignature !== state.rigSignature;

/**
 * Whether a frame skips drawing: "idle" when nothing visible changed (a lamp
 * step under a pixel, or a fraction of a pixel of travel, does not show), and
 * "paced" when a static relight came too soon after the last one.
 */
export const skipKind = (
  animating: boolean,
  staleness: number,
  time: number,
  drawnAt: number
) => {
  if (!animating && staleness < LIGHT_STEP) {
    return "idle";
  }
  if (
    !animating &&
    staleness !== RESHAPED &&
    time >= drawnAt &&
    time - drawnAt < MIN_STATIC_REDRAW_MS
  ) {
    return "paced";
  }
  return null;
};

/** Whether drawing the view allocates a new or resized backing store. */
export const allocatesBacking = (
  drawn: SurfaceView | null,
  view: SurfaceView,
  staleness: number
) =>
  staleness === RESHAPED &&
  (drawn?.width !== view.width ||
    drawn.height !== view.height ||
    drawn.pixelScale !== view.pixelScale);

/** Backing pixels a draw fills, counted against the frame's budget. */
export const drawCost = (
  view: SurfaceView,
  overhang: number,
  canvases: number,
  allocates: boolean
) =>
  Math.round((view.width + overhang * 2) * view.pixelScale) *
  Math.round((view.height + overhang * 2) * view.pixelScale) *
  canvases *
  (allocates ? ALLOCATION_COST : 1);
