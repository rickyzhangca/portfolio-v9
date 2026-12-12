import type { RenderOverlays } from "@/lib/render-pass";
import { drawLabel, LABEL_HEIGHT } from "./render-overlay-label";

/** How long a surface's redraw flash takes to fade. */
export const FLASH_MS = 450;
/** A canvas this much of the screen is the desk's own shadow plane. */
const FULL_SCREEN_SHARE = 0.6;
const FLASH = "255 105 0";
const RES_FULL = "rgb(16 185 129)";
const RES_REDUCED = "rgb(245 158 11)";
const RES_LOW = "rgb(239 68 68)";

/** Screen pixels per GPU pixel, as the label reads it: 1× is full. */
const resolutionOf = (canvas: HTMLCanvasElement, rect: DOMRect) =>
  canvas.width / Math.max(rect.width * (window.devicePixelRatio || 1), 1);

const resolutionColor = (scale: number) => {
  if (scale >= 0.95) {
    return RES_FULL;
  }
  return scale >= 0.6 ? RES_REDUCED : RES_LOW;
};

export const drawSurfaces = (
  context: CanvasRenderingContext2D,
  presented: Map<HTMLCanvasElement, number>,
  overlays: RenderOverlays,
  now: number
) => {
  const { redraws, resolution } = overlays;
  let fading = false;
  for (const [surface, time] of presented) {
    if (!surface.isConnected) {
      presented.delete(surface);
      continue;
    }
    const rect = surface.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) {
      continue;
    }
    const isPlane =
      rect.width * rect.height >
      window.innerWidth * window.innerHeight * FULL_SCREEN_SHARE;
    const age = now - time;
    if (redraws && age < FLASH_MS) {
      fading = true;
      const strength = 1 - age / FLASH_MS;
      context.setLineDash([]);
      context.lineWidth = 2;
      context.strokeStyle = `rgb(${FLASH} / ${0.9 * strength})`;
      context.strokeRect(
        rect.x + 1,
        rect.y + 1,
        rect.width - 2,
        rect.height - 2
      );
      if (!isPlane) {
        context.fillStyle = `rgb(${FLASH} / ${0.12 * strength})`;
        context.fillRect(rect.x, rect.y, rect.width, rect.height);
      }
    }
    if (resolution) {
      // Bottom-left, clear of the proxies' labels on the boxes' tops;
      // the full-screen shadow plane's at the screen's foot.
      const scale = resolutionOf(surface, rect);
      drawLabel(
        context,
        isPlane ? `desk shadows ${scale.toFixed(2)}×` : `${scale.toFixed(2)}×`,
        isPlane ? 16 : rect.x + 4,
        (isPlane ? window.innerHeight - 16 : rect.bottom - 4) - LABEL_HEIGHT,
        resolutionColor(scale)
      );
    }
  }
  return fading;
};
