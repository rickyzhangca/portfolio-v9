import { MOSS_DOCK_GAP, MOSS_DOCK_ICON } from "./moss-screen-layout";

/** The icon under the pointer grows to this many times its size. */
export const MOSS_DOCK_MAX_SCALE = 2;
/** Icons within this distance of the pointer (CSS px) grow with it. */
export const MOSS_DOCK_REACH = 3.4 * (MOSS_DOCK_ICON + MOSS_DOCK_GAP);

/**
 * One icon's slot at `scale`: macOS magnifies the whole slot, so the gaps on
 * either side of an icon (half a gap each) grow with it.
 */
export const getMossDockSlot = (scale: number) => ({
  height: MOSS_DOCK_ICON * scale,
  paddingInline: (MOSS_DOCK_GAP / 2) * scale,
  width: (MOSS_DOCK_ICON + MOSS_DOCK_GAP) * scale,
});

/**
 * macOS dock magnification, fitted to measured macOS docks: a raised cosine
 * of the resting distance to the pointer, back to 1 about 3.4 slots away.
 */
export const getDockMagnification = (distance: number): number =>
  distance >= MOSS_DOCK_REACH
    ? 1
    : 1 +
      ((MOSS_DOCK_MAX_SCALE - 1) *
        (Math.cos((Math.PI * distance) / MOSS_DOCK_REACH) + 1)) /
        2;
