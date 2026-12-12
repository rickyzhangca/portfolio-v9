import { lampShadowRgb } from "@/lib/lamp-shadow";
import type { Shape } from "./lit-sprite-shape";

/**
 * Backing px per screen px: the outline is blurred a few px, so a coarse
 * bitmap holds it, a sixteenth of the sticker's pixels on a 2x screen.
 */
export const RESOLUTION = 0.5;
/** The bitmap reaches this many blur deviations past the outline. */
export const BLUR_REACH = 3;
/**
 * The bitmap holds one blur and one resolution; it is drawn again once the
 * camera zooms this far, or the blur drifts this far. A sticker's blur
 * varies by up to 28% with how far the lamp throws its shadow; redrawn at
 * a quarter, every sticker the lamp swept past drew its bitmap again.
 */
export const ZOOM_DRIFT = 0.2;
export const BLUR_DRIFT = 0.35;
/** Redraw the shadow bitmap as Nocturne tint eases between Desk Lamp and Nocturne. */
export const NOCTURNE_DRIFT = 0.08;
/** Scale change per frame above which a caster is mid-scale (skip bitmap redraw). */
export const ACTIVE_SCALE_DELTA = 0.002;
/** Steps too small to show, in screen px, leave the sprite where it is. */
export const SHADOW_STEP = 0.25;
export const OPACITY_STEP = 0.002;
/**
 * Bitmaps drawn per frame across every sticker. Opening the collection
 * mounts a hundred at once; drawn in one frame they held it for 100 ms, and
 * six a frame still made two frames late. Those waiting keep their filter
 * meanwhile, so the last stickers hand over half a second after landing.
 */
const OUTLINES_PER_FRAME = 4;

let outlineFrame = -1;
let outlinesDrawn = 0;

/** Takes one of this frame's bitmap turns, if any are left. */
export const takeOutlineTurn = (time: number) => {
  if (time !== outlineFrame) {
    outlineFrame = time;
    outlinesDrawn = 0;
  }
  if (outlinesDrawn >= OUTLINES_PER_FRAME) {
    return false;
  }
  outlinesDrawn += 1;
  return true;
};

export interface Drawn {
  blur: number;
  height: number;
  /** Bitmap's left and top within the caster, in its own px. */
  left: number;
  /** Nocturne blend baked into the bitmap's shadow colour (0 = Lamp, 1 = Nocturne). */
  nocturne: number;
  /** Screen px per own px when it was drawn. */
  screenScale: number;
  top: number;
  width: number;
}

/**
 * Draws the outline blurred into the canvas, in the shadow's tint. The blur
 * is a canvas shadow cast from a shape drawn off the bitmap: WebKit ignores
 * a 2D context's `filter`, and `shadowBlur` is twice the Gaussian's
 * deviation in both engines.
 */
export const drawOutline = (
  canvas: HTMLCanvasElement,
  shape: Shape,
  blur: number,
  pixelScale: number,
  nocturne: number
): Drawn | null => {
  if (!(shape.width && shape.height)) {
    return null;
  }
  const margin = Math.ceil(blur * BLUR_REACH) + 1;
  const width = shape.width + margin * 2;
  const height = shape.height + margin * 2;
  canvas.width = Math.max(1, Math.round(width * pixelScale));
  canvas.height = Math.max(1, Math.round(height * pixelScale));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const context = canvas.getContext("2d");
  if (!context) {
    return null;
  }
  const away = canvas.width + shape.width * pixelScale;
  const color = lampShadowRgb(nocturne);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.shadowColor = color;
  context.shadowBlur = blur * 2 * pixelScale;
  context.shadowOffsetX = away;
  context.fillStyle = color;
  context.save();
  context.translate(margin * pixelScale - away, margin * pixelScale);
  context.scale(pixelScale, pixelScale);
  shape.fill(context);
  context.restore();
  return {
    blur,
    height: shape.height,
    left: shape.left - margin,
    nocturne,
    screenScale: pixelScale / RESOLUTION,
    top: shape.top - margin,
    width: shape.width,
  };
};
