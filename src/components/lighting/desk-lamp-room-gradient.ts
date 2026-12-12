import type { LampConfig } from "@/lib/lamp-config";
import { getRoomGradientStops } from "@/lib/room-gradient";

/** Fixed backing store for the compositor-translated room radial gradient. */
export const ROOM_CANVAS_SIZE = 512;

/**
 * Draws the room's radial dimming gradient into a fixed 512x512 backing store
 * sized large enough to cover the viewport from any lamp position, so pointer
 * motion translates the canvas on the GPU compositor with zero re-rasterization.
 */
export const drawRoomCanvas = (
  canvas: HTMLCanvasElement,
  config: Pick<LampConfig, "kelvin" | "poolRadiusPx" | "roomDim">
) => {
  const size = Math.ceil(
    Math.max(window.innerWidth, window.innerHeight) * 2 +
      config.poolRadiusPx * 2
  );
  const half = size / 2;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  canvas.style.left = `${-half}px`;
  canvas.style.top = `${-half}px`;

  const context = canvas.getContext("2d");
  if (!context) {
    return;
  }
  const stops = getRoomGradientStops(config);
  const center = ROOM_CANVAS_SIZE / 2;
  const radius = Math.max(0, (config.poolRadiusPx / size) * ROOM_CANVAS_SIZE);
  context.clearRect(0, 0, ROOM_CANVAS_SIZE, ROOM_CANVAS_SIZE);
  if (radius > 0) {
    const gradient = context.createRadialGradient(
      center,
      center,
      0,
      center,
      center,
      radius
    );
    for (const { color, offset } of stops) {
      gradient.addColorStop(offset, color);
    }
    context.fillStyle = gradient;
  } else {
    context.fillStyle = stops.at(-1)?.color ?? "rgba(0, 0, 0, 0)";
  }
  context.fillRect(0, 0, ROOM_CANVAS_SIZE, ROOM_CANVAS_SIZE);
};
