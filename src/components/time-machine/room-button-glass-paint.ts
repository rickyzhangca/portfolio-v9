import {
  ROOM_BASE_HEX,
  ROOM_VIGNETTE_CENTER,
  ROOM_VIGNETTE_EDGE,
  SQUIRCLE_HANDLE,
} from "./room-button-glass-constants";
import type { RoomGlassScene } from "./room-button-glass-types";
import { getSampleSource } from "./room-button-glass-scene";

export const traceSquircle = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  if (r < 0.5) {
    ctx.rect(x, y, width, height);
    return;
  }
  const k = r * SQUIRCLE_HANDLE;
  const right = x + width;
  const bottom = y + height;
  ctx.moveTo(x + r, y);
  ctx.lineTo(right - r, y);
  ctx.bezierCurveTo(right - r + k, y, right, y + r - k, right, y + r);
  ctx.lineTo(right, bottom - r);
  ctx.bezierCurveTo(
    right,
    bottom - r + k,
    right - r + k,
    bottom,
    right - r,
    bottom
  );
  ctx.lineTo(x + r, bottom);
  ctx.bezierCurveTo(x + r - k, bottom, x, bottom - r + k, x, bottom - r);
  ctx.lineTo(x, y + r);
  ctx.bezierCurveTo(x, y + r - k, x + r - k, y, x + r, y);
  ctx.closePath();
};

/**
 * Paints the dark room vignette and every intersecting window (the present
 * desk and the archive screenshots) into `ctx`, whose origin maps to viewport
 * `(originX, originY)` in CSS px.
 */
export const paintRoomScene = (
  ctx: CanvasRenderingContext2D,
  scene: RoomGlassScene,
  originX: number,
  originY: number,
  minX: number,
  minY: number,
  width: number,
  height: number
) => {
  ctx.fillStyle = ROOM_BASE_HEX;
  ctx.fillRect(minX, minY, width, height);

  const vw = Math.max(1, scene.viewport.width);
  const vh = Math.max(1, scene.viewport.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(minX, minY, width, height);
  ctx.clip();
  ctx.translate(vw * 0.5 - originX, vh * 0.35 - originY);
  ctx.scale(vw * 1.2, vh * 0.9);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, ROOM_VIGNETTE_CENTER);
  gradient.addColorStop(0.7, ROOM_VIGNETTE_EDGE);
  gradient.addColorStop(1, ROOM_VIGNETTE_EDGE);
  ctx.fillStyle = gradient;
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();

  const viewLeft = originX + minX;
  const viewTop = originY + minY;
  const viewRight = viewLeft + width;
  const viewBottom = viewTop + height;

  for (let i = 0; i < scene.windows.length; i += 1) {
    const win = scene.windows[i];
    if (
      win.width <= 0 ||
      win.height <= 0 ||
      win.x + win.width <= viewLeft ||
      win.x >= viewRight ||
      win.y + win.height <= viewTop ||
      win.y >= viewBottom
    ) {
      continue;
    }
    const wx = win.x - originX;
    const wy = win.y - originY;
    ctx.save();
    traceSquircle(ctx, wx, wy, win.width, win.height, win.radius);
    ctx.clip();
    if (i === 0) {
      ctx.fillStyle = scene.deskColor;
      ctx.fillRect(wx, wy, win.width, win.height);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(wx, wy, win.width, win.height);
      const image = scene.images[i];
      if (
        image?.complete &&
        image.naturalWidth > 0 &&
        image.naturalHeight > 0
      ) {
        const cover = Math.max(
          win.width / image.naturalWidth,
          win.height / image.naturalHeight
        );
        ctx.drawImage(
          getSampleSource(image),
          wx,
          wy,
          image.naturalWidth * cover,
          image.naturalHeight * cover
        );
      }
    }
    if (win.veilOpacity > 1e-3) {
      ctx.fillStyle = `rgb(0 0 0 / ${win.veilOpacity})`;
      ctx.fillRect(wx, wy, win.width, win.height);
    }
    ctx.restore();
  }
};
