import { BAG_HEIGHT, BAG_WIDTH, type BagSticker } from "@/lib/swag-bag";
import {
  context2d,
  createCanvas,
  createStickerBitmap,
  drawPrint,
  MAX_CONTENT_SCALE,
  SHADOW_PAD,
  STICKER_BITMAP_HEIGHT,
  STICKER_SHADOW,
  type StickerBitmap,
} from "./swag-bag-renderer-canvas";
import type { BagProgram } from "./swag-bag-renderer-program";
import type { BagPrint } from "./swag-bag-renderer-types";

/**
 * The print and the pile of stickers, drawn with the 2D canvas and uploaded
 * as textures when the resolution or the pile changes.
 */
export const createBagPile = (
  gl: WebGL2RenderingContext,
  textures: BagProgram["textures"],
  images: readonly CanvasImageSource[],
  aspects: readonly number[],
  print: BagPrint
) => {
  const printCanvas = createCanvas(1, 1);
  const contentsCanvas = createCanvas(1, 1);
  let rasterScale = 0;
  let contentScale = 0;
  let bitmaps: StickerBitmap[] = [];
  let drawnStickersVersion = -1;

  const upload = (
    texture: WebGLTexture,
    unit: number,
    source: HTMLCanvasElement
  ) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  };

  const rasterise = (scale: number) => {
    rasterScale = scale;
    printCanvas.width = Math.round(BAG_WIDTH * scale);
    printCanvas.height = Math.round(BAG_HEIGHT * scale);
    drawPrint(context2d(printCanvas), scale, print);
    upload(textures.print, 2, printCanvas);

    const nextContentScale = Math.min(scale, MAX_CONTENT_SCALE);
    if (nextContentScale !== contentScale) {
      contentScale = nextContentScale;
      contentsCanvas.width = Math.round(BAG_WIDTH * contentScale);
      contentsCanvas.height = Math.round(BAG_HEIGHT * contentScale);
      bitmaps = images.map((image, index) =>
        createStickerBitmap(
          image,
          STICKER_BITMAP_HEIGHT * (aspects[index] ?? 1),
          STICKER_BITMAP_HEIGHT,
          contentScale
        )
      );
      drawnStickersVersion = -1;
    }
  };

  /** One sticker with its shadow, `scale` canvas px per bag px. */
  const drawSticker = (
    target: CanvasRenderingContext2D,
    sticker: BagSticker,
    scale: number,
    offsetY: number
  ) => {
    const bitmap = bitmaps[sticker.image];
    if (!bitmap) {
      return;
    }
    const cos = Math.cos(sticker.angle) * scale;
    const sin = Math.sin(sticker.angle) * scale;
    const width = sticker.halfWidth * 2;
    const height = sticker.halfHeight * 2;
    const unit = height / STICKER_BITMAP_HEIGHT;
    const pad = SHADOW_PAD * unit;
    const y = sticker.y + offsetY;
    // The shadow falls along the desk, whatever the sticker's turn.
    target.setTransform(
      cos,
      sin,
      -sin,
      cos,
      (sticker.x + STICKER_SHADOW.x * unit) * scale,
      (y + STICKER_SHADOW.y * unit) * scale
    );
    target.drawImage(
      bitmap.shadow,
      -width / 2 - pad,
      -height / 2 - pad,
      width + pad * 2,
      height + pad * 2
    );
    target.setTransform(cos, sin, -sin, cos, sticker.x * scale, y * scale);
    target.drawImage(bitmap.color, -width / 2, -height / 2, width, height);
  };

  /** The pile, bottom first: each sticker shades the ones under it. */
  const drawPile = (stickers: readonly BagSticker[]) => {
    const contents = context2d(contentsCanvas);
    contents.setTransform(1, 0, 0, 1, 0, 0);
    contents.clearRect(0, 0, contentsCanvas.width, contentsCanvas.height);
    for (const sticker of stickers) {
      drawSticker(contents, sticker, contentScale, 0);
    }
    upload(textures.contents, 1, contentsCanvas);
  };

  /** Brings the print and the pile up to date with a frame. */
  const update = (
    pixelScale: number,
    stickersVersion: number,
    stickers: readonly BagSticker[]
  ) => {
    if (pixelScale !== rasterScale) {
      rasterise(pixelScale);
    }
    if (stickersVersion !== drawnStickersVersion) {
      drawnStickersVersion = stickersVersion;
      drawPile(stickers);
    }
  };

  return { drawSticker, update };
};
