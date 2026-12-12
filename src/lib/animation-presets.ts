export const SPRING_PRESETS = {
  snappy: { type: "spring", stiffness: 800, damping: 50, mass: 1 },
  smooth: { type: "spring", stiffness: 250, damping: 30, mass: 0.9 },
  quick: { type: "spring", stiffness: 400, damping: 35, mass: 0.8 },
} as const;

export const TRANSITIONS = {
  opacity: { duration: 0.18 },
  none: { type: "tween", duration: 0 },
} as const;

/**
 * Keeps multi-axis transform springs (`x`, `y`, `scale`, `rotate`) on Motion's
 * synchronized frame loop instead of `motion-dom@14`'s WAAPI TransformAnimation.
 * When staggered transform tracks finish on different frames, TransformAnimation
 * can commit stale pre-animation inline values for 1-2 frames (e.g. snapping
 * a folder's first card back to `rotate(3deg)` or a sticker toward its origin).
 */
export const KEEP_TRANSFORM_ON_MAIN_THREAD = (
  _latest: unknown,
  generated: string
) => generated;

/**
 * Matches `AUTO_PAN_DURATION_MS` (360ms) and `AUTO_PAN_EASING` (easeOutCubic)
 * with a 1-frame alignment delay for `panTo`'s rAF so camera pan and item
 * repulsion compose into one straight, monotonic trajectory without reversals.
 */
export const REPULSION_TRANSITION = {
  delay: 0.016,
  duration: 0.36,
  ease: [0.33, 1, 0.68, 1],
} as const;
