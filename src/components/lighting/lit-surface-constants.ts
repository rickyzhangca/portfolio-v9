export const FADE_IN_MS = 700;
export const MAX_CANVAS_PIXELS = 2048;
/** Backing-store scale steps, so zooming does not reallocate every frame. */
export const PIXEL_SCALE_STEP = 0.25;
/**
 * Receiver shadows wait until the overlapping caster is nearly opaque and
 * within a few pixels of its resting place, then deepen smoothly as it lands
 * instead of baking a full resting-position shadow before the entrance starts.
 */
export const RECEIVER_ENTRANCE_DELAY_MS = 260;
export const RECEIVER_ENTRANCE_FADE_MS = 380;
export const MAX_RECEIVER_ENTRANCE_MS = 1600;

/**
 * Lamp speed, in screen px per second, above which `motionScale` surfaces
 * drop resolution, and how long it must stay slower before they restore it.
 * Redrawing costs per pixel, not per surface or shader step: on an Apple GPU
 * at 2x, about 4.5 million canvas pixels a frame. A fast sweep makes every
 * paper and folder stale at once, so at full resolution they took turns and
 * their shadows trailed the lamp in steps; at half they all keep up.
 */
export const MOTION_SPEED = 240;
export const MOTION_REST_MS = 80;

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
export const INITIAL_PIXEL_BUDGET = 1_000_000;
export const MIN_PIXEL_BUDGET = 250_000;
export const MAX_PIXEL_BUDGET = 24_000_000;
/** Growth per frame that arrives on time, as a share of the budget. */
export const BUDGET_GROWTH = 0.1;
/** Growth once within `NEAR_CEILING` of the budget a frame ran late at. */
export const BUDGET_GROWTH_NEAR_CEILING = 0.006;
export const NEAR_CEILING = 0.85;
/**
 * A late frame only counts against the budget when the frame before it drew
 * at least this share of it across more than one surface (the queue always
 * draws at least one surface, so halving on a single-surface frame cannot
 * reduce GPU work and only starves the queue on CPU-bound animation frames).
 */
export const SATURATED_SHARE = 0.5;
/** Two late frames this close together mean the GPU is at its limit. */
export const LATE_AGAIN_MS = 500;
/**
 * Once the budget has grown this far past a recorded ceiling with no late
 * frame, the ceiling was not the GPU's limit, and is forgotten.
 */
export const CEILING_DISPROVED = 1.15;
/**
 * A draw into a new or resized backing store costs this many times its
 * pixels: the texture is allocated as well as filled. A folder that opened
 * right after a sweep still ran two frames late at a budget it had been
 * drawing within, until its fresh canvases were counted double.
 */
export const ALLOCATION_COST = 2;
/** A frame this many display intervals after the last one came late. */
export const LATE_FRAME = 1.5;
/** Longer gaps are pauses (an idle lamp waking up, a hidden tab), not frames. */
export const MAX_FRAME_GAP_MS = 64;
/**
 * Sub-vsync intervals below 120Hz (e.g. an input/wake frame landing 4ms
 * before the next display vsync) are phase alignment, not the refresh rate.
 */
export const MIN_DISPLAY_INTERVAL_MS = 7.5;
/** How quickly the display interval estimate adapts downward and upward. */
export const INTERVAL_FALL = 0.15;
export const INTERVAL_RISE = 0.02;
/**
 * The lamp moves this far, in local px, before a surface right under it
 * redraws; surfaces further from it wait for proportionally more travel.
 */
export const LIGHT_STEP = 2.5;
/**
 * Minimum time between relight draws for a surface that is neither reshaped
 * nor animating its own parts, pacing static relighting to ~60Hz on 120Hz
 * displays (8.3ms odd frames defer; 14-17ms 60Hz frames always draw).
 */
export const MIN_STATIC_REDRAW_MS = 12;
/** Staleness of a surface whose size, zoom or fade-in has changed. */
export const RESHAPED = Number.MAX_VALUE;
/** Staleness of a surface animating its own parts: it always goes first. */
export const ANIMATING = Number.POSITIVE_INFINITY;
