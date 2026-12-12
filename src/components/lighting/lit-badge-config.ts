import type { MotionValue } from "framer-motion";
import type { RefObject } from "react";
import type { BadgeShape, BadgeSurface } from "./badge-renderer";

export interface LitBadgeProps {
  /** The photo on the front face; the next one is on the back. */
  indexRef: RefObject<number>;
  onReady: () => void;
  photos: string[];
  preparePhotoRef: RefObject<BadgeSurface["preparePhoto"] | null>;
  requestedPhotoRef: RefObject<number>;
  /** The flip, in degrees, as CSS rotateY. */
  rotation: MotionValue<number>;
}

/** Room around the badge for its shadow, in local px (covers 3.8x Nocturne reach). */
export const SHADOW_MARGIN = 108;

/** Matches the DOM flip's CSS perspective. */
export const PERSPECTIVE = 1000;

/** Shadows expand only on flips/wobbles, not stationary hover. */
export const HOVER_LIFT = 0;

/** Tossed up as it flips: extra height when side on. */
export const FLIP_LIFT = 22;

/** How quickly it rises or settles, per second. */
export const LIFT_RATE = 14;

/** A pin badge about 7mm thick, with the DOM image's 6px white border. */
export const badgeShape = (width: number): BadgeShape => ({
  dome: 2.5,
  halfThickness: 3,
  radius: width / 2,
  rim: 6,
});
