import { MOSS_FLOOR } from "./moss-floor-manifest";
import type { MossCamera, MossFloorV3Manifest } from "./moss-floor-types";

/** Below this CSS width the iPad fills the width rather than the height. */
export const MOSS_NARROW_VIEWPORT = 900;
/**
 * Resting world span on desktop: the iPad (704 × 539 world px) carries the
 * screenshot, the project's text and the dock on its screen, so it fills most
 * of the view, leaving room below for the Close button.
 */
const WIDE_FIT_WIDTH = 940;
const WIDE_FIT_HEIGHT = 720;
/** Resting world span on narrow viewports: the iPad nearly edge to edge. */
const NARROW_FIT_WIDTH = 740;
const NARROW_FIT_HEIGHT = 820;
/** Where the iPad's centre lands in resting view, as a fraction of viewport size. */
export const MOSS_WIDE_ANCHOR = { x: 0.5, y: 0.465 } as const;
export const MOSS_NARROW_ANCHOR = { x: 0.5, y: 0.45 } as const;
/** Minimum allowed zoom floor (further raised if aspect ratio needs more to cover the world). */
export const MOSS_MIN_ZOOM_FLOOR = 0.66;
/** Maximum allowed zoom multiplier over `getBaseMossScale`. */
export const MOSS_MAX_ZOOM = 1.45;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const safeDim = (value: number): number =>
  Number.isFinite(value) && value > 0 ? value : 1;

/** Minimum CSS px per world px required so the viewport never exceeds world bounds. */
export const getMinCoverScale = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): number => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  return Math.max(vw / floor.world.width, vh / floor.world.height);
};

/**
 * Resting CSS px per world px (`zoom = 1.0`).
 * On wide viewports (`>= 900px`) fits ~940 x 720 world px (the iPad ~75% of
 * the viewport height), while always staying at or above the world-cover
 * minimum so zero out-of-bounds margins ever appear.
 */
export const getBaseMossScale = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): number => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const isNarrow = vw < MOSS_NARROW_VIEWPORT;
  const fitWidth = isNarrow ? NARROW_FIT_WIDTH : WIDE_FIT_WIDTH;
  const fitHeight = isNarrow ? NARROW_FIT_HEIGHT : WIDE_FIT_HEIGHT;
  const fit = Math.min(vw / fitWidth, vh / fitHeight);
  return Math.max(fit, getMinCoverScale(vw, vh, floor));
};

/** Minimum safe zoom factor for a viewport so zooming out never exposes black borders. */
export const getMinMossZoom = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): number => {
  const baseScale = getBaseMossScale(viewportWidth, viewportHeight, floor);
  const minCover = getMinCoverScale(viewportWidth, viewportHeight, floor);
  return clamp(
    Math.max(MOSS_MIN_ZOOM_FLOOR, minCover / baseScale),
    MOSS_MIN_ZOOM_FLOOR,
    MOSS_MAX_ZOOM
  );
};

/** Effective CSS px per world px for a camera state. */
export const getMossCameraScale = (
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): number =>
  camera.zoom * getBaseMossScale(viewportWidth, viewportHeight, floor);

/** Clamps zoom to `[minZoom, MAX_ZOOM]` and camera bounds strictly inside `[0, world]`. */
export const clampMossCamera = (
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossCamera => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const baseScale = getBaseMossScale(vw, vh, floor);
  const minZoom = getMinMossZoom(vw, vh, floor);
  const zoom = clamp(
    Number.isFinite(camera.zoom) ? camera.zoom : 1,
    minZoom,
    MOSS_MAX_ZOOM
  );
  const scale = zoom * baseScale;
  const halfW = vw / (2 * scale);
  const halfH = vh / (2 * scale);
  const { height, width } = floor.world;
  const rawX = Number.isFinite(camera.centerX) ? camera.centerX : width / 2;
  const rawY = Number.isFinite(camera.centerY) ? camera.centerY : height / 2;
  const centerX =
    halfW >= width / 2 ? width / 2 : clamp(rawX, halfW, width - halfW);
  const centerY =
    halfH >= height / 2 ? height / 2 : clamp(rawY, halfH, height - halfH);
  return { centerX, centerY, zoom };
};

/**
 * Default resting camera (`zoom = 1.0`): centres the iPad, a little above the
 * middle so the Close button fits below it.
 */
export const getDefaultMossCamera = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossCamera => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const baseScale = getBaseMossScale(vw, vh, floor);
  const anchor =
    vw < MOSS_NARROW_VIEWPORT ? MOSS_NARROW_ANCHOR : MOSS_WIDE_ANCHOR;
  const centerX = floor.ipad.x + ((0.5 - anchor.x) * vw) / baseScale;
  const centerY = floor.ipad.y + ((0.5 - anchor.y) * vh) / baseScale;
  return clampMossCamera({ centerX, centerY, zoom: 1 }, vw, vh, floor);
};
