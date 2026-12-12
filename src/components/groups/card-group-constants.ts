import { FOLDER_CORNER_RADIUS } from "@/lib/folder-shape";

/** Matches the crisp physical stationery folder silhouette for shadow casting. */
export const FOLDER_OUTLINE = { radius: FOLDER_CORNER_RADIUS } as const;
export const ZERO_REPULSION_OFFSET = { x: 0, y: 0 } as const;
/** How far a folder gives under a press, and how quickly. */
export const COVER_PRESS_SCALE = 0.975;
export const COVER_PRESS = {
  damping: 50,
  stiffness: 700,
  type: "spring",
} as const;
/** FolderCoverCard's warm sunlit amber colour, for its fallback back panel. */
export const FOLDER_COVER_COLOR = "#cc8638";
/** The camera move after a toggle, plus time for the cards to settle. */
export const PEEK_LOCK_AFTER_TOGGLE_MS = 700;
/**
 * Hovering a closed folder opens it a little: the cover turns on its left
 * spine in perspective, its free edge rising toward the viewer, and what is
 * inside slides out to the right, the front card furthest. A flat scaleX read
 * as a cheap squash; the perspective's taller free edge is what reads as a lift.
 * The folder shader reads the live angle (`readCoverOpenAngle`) and bends the
 * spine, lights the lifted sheet at its real height, and lets the frost grow
 * with distance from the papers.
 */
export const COVER_PEEK_TILT_DEG = -10;
/**
 * Opening a folder flings the cover wide for a moment, as a hand does pulling
 * the papers out, then lets it fall back to rest just ajar while the papers
 * lie out. Hovering the open folder lifts it a little further.
 */
export const COVER_OPEN_BURST_DEG = -24;
export const COVER_OPEN_REST_DEG = -5;
export const COVER_OPEN_HOVER_DEG = -12;
/**
 * How long the cover stays wide once the folder has opened: from a key, the
 * whole fling; from a press, the cover is already wide in the hand, so only
 * a beat before it lets go.
 */
export const COVER_OPEN_BURST_MS = 240;
export const COVER_OPEN_RELEASE_HOLD_MS = 120;
export const COVER_PEEK_PERSPECTIVE_PX = 2400;
export const COLLAPSED_HOVER_SLIDE_X = [30, 22] as const;
/**
 * Paper dragged out by one edge turns a little against the friction of the
 * paper under it.
 */
export const COLLAPSED_HOVER_DRAG_ROTATE = [0.7, -0.45] as const;
/**
 * Polypropylene is springy: the cover overshoots its lift slightly and
 * settles, unlike the damped papers.
 */
export const COVER_PEEK_SPRING = {
  damping: 15,
  mass: 0.9,
  restDelta: 0.005,
  restSpeed: 0.02,
  stiffness: 240,
  type: "spring",
} as const;
/**
 * Cause before effect: opening, the cover lifts before the papers can slide;
 * closing, the papers slide home before the cover drops onto them.
 */
export const COVER_CLOSE_DELAY_S = 0.07;
/**
 * Falling back from the fling to rest ajar: damped harder than the hover, so
 * it does not swing nearly shut on the way.
 */
export const COVER_SETTLE_SPRING = {
  damping: 22,
  mass: 0.9,
  restDelta: 0.005,
  restSpeed: 0.02,
  stiffness: 260,
  type: "spring",
} as const;
/**
 * The fling follows the press: wide within ~80ms of pointer down, so it
 * answers the hand rather than the click that comes after it.
 */
export const COVER_FLING_SPRING = {
  damping: 28,
  mass: 0.9,
  restDelta: 0.005,
  restSpeed: 0.02,
  stiffness: 560,
  type: "spring",
} as const;
/** Occlusion under the lifted free edge, falling off over the papers. */
export const COVER_EDGE_SHADOW =
  "linear-gradient(90deg, rgb(12 18 24 / 0.30) 0%, rgb(12 18 24 / 0.16) 28%, rgb(12 18 24 / 0.05) 62%, transparent 100%)";
export const COVER_EDGE_SHADOW_MASK =
  "linear-gradient(180deg, transparent 0%, black 9%, black 91%, transparent 100%)";
export const COVER_EDGE_SHADOW_INSET = 6;
export const COVER_EDGE_SHADOW_WIDTH = 44;
export const PAPER_SLIDE_DELAY_S = 0.06;
export const PAPER_SLIDE_STAGGER_S = 0.04;
/** Resting poses placing tucked project prints behind the 235px cover with exposed white borders. */
export const TUCKED_PROJECT_POSES = [
  { rotate: 1.6, scaleFactor: 0.89, x: 24, y: 16 },
  { rotate: -1.8, scaleFactor: 0.88, x: 22, y: 102 },
] as const;
/** Smooth damped spring for calm physical folder hover peeks (zero twitch/bounce). */
export const FOLDER_PEEK_SPRING = {
  damping: 32,
  mass: 1,
  stiffness: 260,
  type: "spring",
} as const;
