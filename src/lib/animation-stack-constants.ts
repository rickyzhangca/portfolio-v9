/** Which way a folder's cards are travelling: out of the folder, or back in. */
export type StackFlight = "in" | "out";

/**
 * Cards leave one after another, top sheet first, and return in reverse. The
 * whole stagger is capped, so a folder of 14 cards does not keep its top card
 * waiting half a second.
 */
export const FLIGHT_BASE_DELAY_S = 0.015;
export const FLIGHT_STAGGER_S = 0.022;
export const MAX_FLIGHT_STAGGER_S = 0.12;
/** Closing should feel quicker than opening. */
export const MAX_RETURN_STAGGER_S = 0.05;
/**
 * Fallback fade delay when no path is given; with a path, each hidden card
 * fades once its own x spring slips behind the cover.
 */
export const RETURN_FADE_DELAY_S = 0.14;
/** Long enough for every returning card to land before it unmounts. */
export const STACK_RETURN_MS = 600;
/**
 * Opening springs: nearly critically damped so cards glide out as one
 * continuous gesture without rubbery overshoot or mid-flight stalls.
 */
export const FLIGHT_LEAD = {
  type: "spring",
  stiffness: 520,
  damping: 43,
  mass: 1,
} as const;
export const FLIGHT_TRAIL = {
  type: "spring",
  stiffness: 380,
  damping: 36,
  mass: 1,
} as const;
export const FLIGHT_SCALE_SPRING = {
  type: "spring",
  stiffness: 380,
  damping: 37,
  mass: 1,
} as const;
/**
 * Closing springs: brisk and nearly critically damped so cards tuck cleanly
 * back under the cover without bouncing back out.
 */
export const RETURN_LEAD = {
  type: "spring",
  stiffness: 640,
  damping: 49,
  mass: 1,
} as const;
export const RETURN_TRAIL = {
  type: "spring",
  stiffness: 540,
  damping: 45,
  mass: 1,
} as const;
export const RETURN_SCALE_SPRING = {
  type: "spring",
  stiffness: 620,
  damping: 48,
  mass: 1,
} as const;
export const FLIGHT_TRAIL_DELAY_S = 0.03;
/**
 * Slight head start for x before scale unfolds on open for row-0 cards,
 * so the first card grows smoothly in motion instead of inflating after stop.
 */
export const FLIGHT_SCALE_DELAY_S = 0.02;
/**
 * Lower-row cards start scaling once they have crossed this share of their
 * exit time, keeping their height inside the folder pocket while x < coverWidth.
 */
export const LOWER_ROW_SCALE_DELAY_RATIO = 0.68;
/** Long enough for the last card to land; then hover moves go back to snappy. */
export const STACK_FLIGHT_MS = 700;

export interface SpringConfig {
  damping: number;
  mass: number;
  stiffness: number;
}

/** How close to the collapsed row y must rise before x enters the cover wall. */
export const RETURN_WALL_MARGIN_PX = 18;
/** Share of shrink a returning card finishes by the time x reaches coverWidth. */
export const RETURN_SHRINK_AT_WALL = 0.92;
/** Share of cover width a hidden returning card passes before fading out. */
export const RETURN_COVER_ENTRY_RATIO = 0.6;
/** Rows closer than this are not worth waiting for. */
export const MIN_SEQUENCED_TRAVEL_PX = 24;

/** Where one card's flight starts and ends, in the folder's own px. */
export interface StackFlightPath {
  /** The folder cover's width: a card is clear of it once past this x. */
  coverWidth: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/** Extra beat past coverWidth so a caption pill clears even the rounded corner. */
export const CAPTION_CLEAR_BUFFER_S = 0.02;
