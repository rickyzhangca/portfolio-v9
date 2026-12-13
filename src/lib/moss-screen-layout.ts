import { getMossCameraScale, safeDim } from "./moss-floor-camera";
import { MOSS_FLOOR } from "./moss-floor-manifest";
import type { MossCamera, MossFloorV3Manifest } from "./moss-floor-types";

/**
 * The iPad screen's own layout. The screenshot fills the top; the year and
 * title (left, as wide as they need) and a one-line blurb (right) share the strip
 * below. Sizes are CSS px at rest: the text reads at 14px on any viewport,
 * so in world px (from the screen's top-left) the boxes depend on the
 * resting scale. The WebGPU screen shader draws the screenshot into
 * `getMossMediaBox` and the DOM overlay lays the text out to match.
 */
export const MOSS_SCREEN_WIDTH = MOSS_FLOOR.ipad.screenHalf[0] * 2;
export const MOSS_SCREEN_HEIGHT = MOSS_FLOOR.ipad.screenHalf[1] * 2;
/** Inset from the screen's edges (CSS px at rest). */
export const MOSS_SCREEN_PAD_PX = 20;
/** Gap between the screenshot and the text strip (CSS px at rest). */
export const MOSS_INFO_GAP_PX = 16;
/** Room the strip keeps: one 14px line (19px tall). */
export const MOSS_INFO_HEIGHT_PX = 19;
export const MOSS_MEDIA_RADIUS = 10;

export interface MossMediaBox {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** The screenshot's box in screen world px at resting scale `restScale`. */
export const getMossMediaBox = (restScale: number): MossMediaBox => {
  const toWorld = 1 / Math.max(restScale, 0.01);
  const pad = MOSS_SCREEN_PAD_PX * toWorld;
  const below = (MOSS_INFO_GAP_PX + MOSS_INFO_HEIGHT_PX) * toWorld;
  const height = Math.max(
    MOSS_SCREEN_HEIGHT * 0.35,
    MOSS_SCREEN_HEIGHT - pad * 2 - below
  );
  return { height, width: MOSS_SCREEN_WIDTH - pad * 2, x: pad, y: pad };
};

/**
 * The app dock beside the Close button at the foot of the viewport, in CSS
 * px: 44px icons 10px apart and 10px in, so it stands 64px tall beside the
 * 56px Close button, the two sharing one centre line.
 */
export const MOSS_DOCK_ICON = 44;
export const MOSS_DOCK_GAP = 10;
export const MOSS_DOCK_PAD = 10;
export const MOSS_DOCK_HEIGHT = MOSS_DOCK_ICON + MOSS_DOCK_PAD * 2;
/** Matches the corners drawn into the icons themselves (~26% of a side). */
export const MOSS_DOCK_ICON_RADIUS = MOSS_DOCK_ICON * 0.263;
/** Concentric with the icons' corners. */
export const MOSS_DOCK_RADIUS = MOSS_DOCK_ICON_RADIUS + MOSS_DOCK_PAD;

/** The resting dock's width for `count` icons. */
export const getMossDockWidth = (count: number): number =>
  count * MOSS_DOCK_ICON + (count - 1) * MOSS_DOCK_GAP + MOSS_DOCK_PAD * 2;

/** Text on the iPad screen reads at this size (CSS px) while it rests. */
export const MOSS_SCREEN_TEXT_PX = 14;

/** Whether a screen hit (`u`, `v` in 0..1) lands on the screenshot. */
export const isInMossMedia = (
  u: number,
  v: number,
  box: MossMediaBox
): boolean =>
  u * MOSS_SCREEN_WIDTH >= box.x &&
  u * MOSS_SCREEN_WIDTH <= box.x + box.width &&
  v * MOSS_SCREEN_HEIGHT >= box.y &&
  v * MOSS_SCREEN_HEIGHT <= box.y + box.height;

export interface MossScreenFlight {
  /** World px the iPad is pushed sideways and down while flying. */
  offsetX: number;
  offsetY: number;
  /** The iPad's scale about its centre while flying. */
  scale: number;
}

export interface MossScreenPlacement {
  /** CSS px per screen world px. */
  scale: number;
  /** Viewport CSS px of the screen's top-left corner. */
  x: number;
  y: number;
}

/**
 * Where the iPad screen sits in the viewport for a camera, so a DOM layer of
 * `MOSS_SCREEN_WIDTH × MOSS_SCREEN_HEIGHT` scaled from its top-left covers it.
 * Flight pitch and perspective are ignored; the layer fades out before they
 * become visible.
 */
export const getMossScreenPlacement = (
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  flight: MossScreenFlight | null = null,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossScreenPlacement => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const cameraScale = getMossCameraScale(camera, vw, vh, floor);
  const ipadScale = flight?.scale ?? 1;
  const centerX = floor.ipad.x + (flight?.offsetX ?? 0);
  const centerY = floor.ipad.y + (flight?.offsetY ?? 0);
  const [halfW, halfH] = floor.ipad.screenHalf;
  const left = centerX - halfW * ipadScale;
  const top = centerY - halfH * ipadScale;
  return {
    scale: cameraScale * ipadScale,
    x: vw / 2 + (left - camera.centerX) * cameraScale,
    y: vh / 2 + (top - camera.centerY) * cameraScale,
  };
};
