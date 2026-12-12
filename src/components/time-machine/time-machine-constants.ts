import { springCss } from "@/lib/spring-css";
import { EARLIER_VERSIONS } from "./versions";

export const CAMERA_KEYS = ["crop", "open", "push", "scale", "x", "y"] as const;

/** One spring for every value, so the row moves as one camera. */
export const CAMERA_SPRING = {
  damping: 30,
  mass: 1,
  stiffness: 230,
  type: "spring",
} as const;
export const LINE_HEIGHT_PX = 16;
/**
 * The room is cool charcoal from the first frame the canvas shrinks away from,
 * then deepens into its vignette: fading in from transparent showed the
 * desk's near-white first, a jump from almost white to almost black.
 */
export const ROOM_FADE_MS = 450;
export const FADE_MS = 200;
/** A page has painted shortly after its load event; then it covers the shot. */
export const FRAME_SETTLE_MS = 150;
/**
 * The camera's spring is critically damped and within 1% of an opened
 * window by then: its screenshot fades out once the window has landed.
 */
export const FRAME_REVEAL_AFTER_OPEN_MS = 450;
/** Start the arrival flashes roughly 320ms ahead of landing. */
export const APPROACH_SCALE = 0.68;
/** Closing past this zoom, the canvas is close enough to hand back. */
export const LANDING_SCALE = 0.99;

/**
 * A window one click opens rises under the pointer: it grows by this share
 * about its centre and lifts this many screen px, casting a deeper shadow.
 */
export const LIFT_SCALE = 0.025;
export const LIFT_PX = 6;
/** Pressed, a lifted window gives back down to this much of its lift. */
export const PRESSED_LIFT = 0.4;
/** Quicker than the camera, so the window answers the pointer at once. */
export const LIFT_SPRING = {
  damping: 32,
  mass: 1,
  stiffness: 500,
  type: "spring",
} as const;
/**
 * On the timeline every window sits under a faint dark veil; the lifted one
 * lights up as its veil clears and a rim of light catches its edge.
 */
export const VEIL_OPACITY = 0.05;
/**
 * Windows lift only once the row has settled: sliding under a still
 * pointer, each one rose and fell as it passed. The row counts as moving
 * while the camera pans faster than this (screen px/s) or zooms, and for a
 * while after the last native scroll, whose jumps carry no velocity.
 */
export const SETTLED_SPEED_PX = 40;
export const SETTLED_ZOOM_SPEED = 0.05;
export const SCROLL_SETTLE_MS = 120;

/**
 * Depth of field on the timeline: the window in the middle is in focus and
 * the row goes soft towards the screen's sides. Each side stacks blurred
 * backdrops, each reaching less far in from the edge than the one before
 * and blurring more, under a gradient mask, so the blur grows smoothly
 * outwards. `reach` is the share of the side, from the screen's edge, a
 * layer covers; its last `fade` share eases out. Backdrop filters are the
 * one blur that sees the live canvas and the cross-origin frames.
 */
export const DEPTH_LAYERS = [
  { blur: 3, fade: 0.5, reach: 1 },
  { blur: 10, fade: 0.35, reach: 0.5 },
] as const;
/**
 * Above and below the row of windows and labels, the sides' reach: enough
 * for a lifted window, its shadow's core and the blur's own bleed. The rest
 * of the screen is bare room, and every backdrop px is redrawn each frame.
 */
export const DEPTH_BAND_MARGIN_PX = 40;
/**
 * The sides blur only within this share of the timeline's zoom: redrawn
 * every frame of a zoom over the moving canvas, they cost a 5K screen about
 * a dozen late frames each way, and nobody reads the sides mid-flight.
 */
export const DEPTH_ZOOM_RANGE = 0.02;
export const RIM_OPACITY = 0.25;

/** Side of the step and close buttons, in screen px. */
export const STEP_BUTTON_PX = 56;
/**
 * On the timeline, between a window's bottom edge and the row of its label
 * and the step buttons beside it.
 */
export const TIMELINE_CONTROLS_GAP_PX = 18;
/**
 * Starting horizontal pill half-width (88×56px, full button height kept
 * constant) for the close button's liquid morph out of and back into the
 * centred date label slot.
 */
export const CLOSE_PILL_HX = 44;
/** Extra hit padding around a window's date label, in CSS px. */
export const LABEL_HIT_PAD_X = 4;
export const LABEL_HIT_PAD_Y = 6;

export const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * The step and close buttons. A step that has run out shrinks away rather
 * than dimming, and every press gives under the finger.
 */
export const STEP_BUTTON_CLASS =
  "pointer-events-auto flex size-14 cursor-pointer items-center justify-center rounded-full border border-white/35 bg-white/5 text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white data-[morphing]:outline-transparent motion-safe:active:scale-90 disabled:pointer-events-none disabled:scale-50 disabled:opacity-0 data-[away]:pointer-events-none data-[away]:scale-50 data-[away]:opacity-0";
/** A little overshoot as a button comes back or is let go. */
export const BUTTON_SPRING = springCss(620, 26);
export const STEP_BUTTON_STYLE = {
  transition: `background-color 150ms ease, opacity 160ms ease, outline-color 120ms ease, scale ${BUTTON_SPRING.duration}ms ${BUTTON_SPRING.easing}`,
} as const;

/** Newest first: the timeline runs from the present into the past. */
export const TIMELINE = [...EARLIER_VERSIONS].reverse();
export const WINDOW_COUNT = TIMELINE.length + 1;
export const INITIAL_INDEX = TIMELINE.length > 0 ? 1 : 0;
