import type { MacbookSticker } from "@/cards/registry";
import type { SurfaceView } from "./lit-surface";
import {
  CANVAS_MARGIN,
  LID_PAD,
  STICKER_LIFT,
  STICKER_PAD,
} from "./lit-macbook-support";
import type { LitQuad, MacbookRenderer } from "./macbook-renderer";

/** Draws one frame: the lid filling the card, then each sticker on it. */
export const drawMacbook = (
  renderer: MacbookRenderer,
  { height, intensity, light, pixelScale, rig, shadows, width }: SurfaceView,
  stickers: MacbookSticker[],
  lidLift: number,
  stickerLifts: number[]
) => {
  // The lid image fills the card, like the DOM image (object-fill).
  const quads: LitQuad[] = [
    {
      height,
      lift: lidLift,
      pad: LID_PAD,
      width,
      x: CANVAS_MARGIN,
      y: CANVAS_MARGIN,
    },
    ...stickers.map((sticker, index) => ({
      height: sticker.height,
      lift: stickerLifts[index] ?? STICKER_LIFT,
      pad: STICKER_PAD,
      width: sticker.width,
      x: CANVAS_MARGIN + (sticker.x / 100) * width - sticker.width / 2,
      y: CANVAS_MARGIN + (sticker.y / 100) * height - sticker.height / 2,
    })),
  ];
  const canvasWidth = width + CANVAS_MARGIN * 2;
  const canvasHeight = height + CANVAS_MARGIN * 2;
  renderer.render({
    drawDeskShadow: true,
    height: canvasHeight,
    intensity,
    light: {
      x: light.x + CANVAS_MARGIN,
      y: light.y + CANVAS_MARGIN,
      z: light.z,
    },
    pixelHeight: Math.round(canvasHeight * pixelScale),
    pixelWidth: Math.round(canvasWidth * pixelScale),
    quads,
    receiverZ: lidLift,
    rig: {
      ...rig,
      pointLamp: {
        x: rig.pointLamp.x + CANVAS_MARGIN,
        y: rig.pointLamp.y + CANVAS_MARGIN,
        z: rig.pointLamp.z,
      },
      stripA: {
        x: rig.stripA.x + CANVAS_MARGIN,
        y: rig.stripA.y + CANVAS_MARGIN,
        z: rig.stripA.z,
      },
      stripB: {
        x: rig.stripB.x + CANVAS_MARGIN,
        y: rig.stripB.y + CANVAS_MARGIN,
        z: rig.stripB.z,
      },
    },
    shadowOffset: CANVAS_MARGIN,
    shadows,
    width: canvasWidth,
  });
};
