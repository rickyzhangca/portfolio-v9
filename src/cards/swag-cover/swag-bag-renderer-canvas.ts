import { BAG_TITLE_BASELINE, BAG_TITLE_SIZE, BAG_WINDOW } from "@/lib/swag-bag";
import type { BagPrint } from "./swag-bag-renderer-types";

/** Contents are drawn at most this many device px per local px. */
export const MAX_CONTENT_SCALE = 2;
/** Pictures are drawn this tall, then scaled to each pile sticker. */
export const STICKER_BITMAP_HEIGHT = 60;
/**
 * Loose stickers lie on each other with almost no gap: each casts a small,
 * soft shadow onto what lies under it, down and right like the key light.
 * In bitmap px (60 tall), so it scales with the sticker.
 */
export const STICKER_SHADOW = {
  alpha: 0.34,
  blur: 2.2,
  x: 0.7,
  y: 1.2,
} as const;
const TITLE_MIN_SIZE = 11;
const TITLE_TRACKING = "-0.35px";
const INK = "#121212";

type Canvas2D = CanvasRenderingContext2D;

export const createCanvas = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

export const context2d = (canvas: HTMLCanvasElement) => {
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("2D canvas unavailable");
  }
  return context;
};

const setLetterSpacing = (context: Canvas2D, spacing: string) => {
  if ("letterSpacing" in context) {
    (context as Canvas2D & { letterSpacing: string }).letterSpacing = spacing;
  }
};

/** Rasterises the title, ink on transparent: alpha is where the ink lies. */
export const drawPrint = (
  context: Canvas2D,
  scale: number,
  { title }: BagPrint
) => {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.textBaseline = "alphabetic";
  context.fillStyle = INK;
  setLetterSpacing(context, TITLE_TRACKING);
  let size = BAG_TITLE_SIZE;
  const font = () => `700 ${size}px Allo, sans-serif`;
  context.font = font();
  while (
    size > TITLE_MIN_SIZE &&
    context.measureText(title).width > BAG_WINDOW.width
  ) {
    size -= 0.5;
    context.font = font();
  }
  context.fillText(title, BAG_WINDOW.x, BAG_TITLE_BASELINE);
  setLetterSpacing(context, "0px");
};

export interface StickerBitmap {
  color: HTMLCanvasElement;
  /** The soft shadow, padded by `pad` bitmap px all round. */
  shadow: HTMLCanvasElement;
}

export const SHADOW_PAD = STICKER_SHADOW.blur * 3;

export const createStickerBitmap = (
  image: CanvasImageSource,
  width: number,
  height: number,
  scale: number
): StickerBitmap => {
  const color = createCanvas(width * scale, height * scale);
  const colorContext = context2d(color);
  colorContext.imageSmoothingQuality = "high";
  colorContext.drawImage(image, 0, 0, color.width, color.height);
  // The silhouette is drawn far off the canvas and casts its shadow back
  // into place: canvas filters are not everywhere yet.
  const shadow = createCanvas(
    (width + SHADOW_PAD * 2) * scale,
    (height + SHADOW_PAD * 2) * scale
  );
  const shadowContext = context2d(shadow);
  const away = shadow.width + 64;
  shadowContext.shadowColor = `rgba(0,0,0,${STICKER_SHADOW.alpha})`;
  shadowContext.shadowBlur = STICKER_SHADOW.blur * scale * 2;
  shadowContext.shadowOffsetX = away;
  shadowContext.drawImage(
    color,
    SHADOW_PAD * scale - away,
    SHADOW_PAD * scale,
    color.width,
    color.height
  );
  return { color, shadow };
};
