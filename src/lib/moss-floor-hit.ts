import { clamp, getMossCameraScale, safeDim } from "./moss-floor-camera";
import { MOSS_FLOOR } from "./moss-floor-manifest";
import type {
  MossCamera,
  MossFloorIpad,
  MossFloorV3Manifest,
  MossIpadScreenHit,
} from "./moss-floor-types";

/** Maps a viewport CSS px coordinate to world px. */
export const viewportToWorld = (
  x: number,
  y: number,
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): { x: number; y: number } => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const scale = getMossCameraScale(camera, vw, vh, floor);
  return {
    x: camera.centerX + (x - vw / 2) / scale,
    y: camera.centerY + (y - vh / 2) / scale,
  };
};

/** Maps a world px coordinate to viewport CSS px. */
export const worldToViewport = (
  worldX: number,
  worldY: number,
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): { x: number; y: number } => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const scale = getMossCameraScale(camera, vw, vh, floor);
  return {
    x: vw / 2 + (worldX - camera.centerX) * scale,
    y: vh / 2 + (worldY - camera.centerY) * scale,
  };
};

/** Transforms a world point into the iPad's unrotated local frame (px from centre). */
export const toIpadLocal = (
  ipad: Pick<MossFloorIpad, "rotationDeg" | "x" | "y">,
  x: number,
  y: number
): { x: number; y: number } => {
  const angle = (ipad.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = x - ipad.x;
  const dy = y - ipad.y;
  // Clockwise screen rotation (+y down).
  return {
    x: dx * cos + dy * sin,
    y: -dx * sin + dy * cos,
  };
};

/** Signed distance to a centered rounded rectangle (negative inside, positive outside). */
export const sdRoundRect = (
  x: number,
  y: number,
  halfW: number,
  halfH: number,
  radius: number
): number => {
  const r = clamp(radius, 0, Math.min(halfW, halfH));
  const qx = Math.abs(x) - (halfW - r);
  const qy = Math.abs(y) - (halfH - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
};

/**
 * Tests whether `(worldX, worldY)` lands inside the single iPad Pro's active
 * rounded-rect screen, returning normalized `{ u, v }` in `[0..1]^2` or `null`.
 */
export const hitTestMossIpadScreen = (
  worldX: number,
  worldY: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossIpadScreenHit | null => {
  const { ipad } = floor;
  const local = toIpadLocal(ipad, worldX, worldY);
  const [halfW, halfH] = ipad.screenHalf;
  if (sdRoundRect(local.x, local.y, halfW, halfH, ipad.screenCornerPx) > 0) {
    return null;
  }
  return {
    u: clamp((local.x + halfW) / (2 * halfW), 0, 1),
    v: clamp((local.y + halfH) / (2 * halfH), 0, 1),
  };
};
