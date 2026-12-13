import ipadProMeta from "@/assets/moss-world/ipad-pro.json";
import { getMossCameraScale, MOSS_FLOOR } from "@/lib/moss-floor";
import { MOSS_MEDIA_ASPECT, MOSS_MEDIA_BOX } from "@/lib/moss-screen-layout";
import type { CloudTargets, SharedMossGpu } from "./moss-renderer-gpu-types";
import { writeLens } from "./moss-renderer-lens";
import type { SlideSlot } from "./moss-renderer-media";
import type {
  MossRenderFrameState,
  MossSlideSource,
} from "./moss-renderer-types";
import { FRAME, WAKE_GRID_H, WAKE_GRID_W } from "./moss-shaders";

const EXPOSURE = 1.24;
const SCREEN_BRIGHTNESS = 0.96;
const SCREEN_GLOW = 0.22;
const WIND_ANGLE_RAD = (24 * Math.PI) / 180;
const WIND_DIR_X = Math.cos(WIND_ANGLE_RAD);
const WIND_DIR_Y = Math.sin(WIND_ANGLE_RAD);

interface FrameOptions {
  cssHeight: number;
  cssWidth: number;
  curSlot: SlideSlot;
  curSource: MossSlideSource | null;
  dpr: number;
  f: Float32Array;
  isVolumetricMode: boolean;
  prevSlot: SlideSlot;
  reduced: boolean;
  shared: SharedMossGpu;
  state: MossRenderFrameState;
  targets: CloudTargets;
}

/** Texture-space scale that covers the media box with `slot`, cropping. */
const fitCover = (slot: SlideSlot, screenAspect: number): [number, number] => {
  if (!(slot.width && slot.height)) {
    return [1, 1];
  }
  const aspect = slot.width / slot.height;
  return aspect > screenAspect
    ? [screenAspect / aspect, 1]
    : [1, aspect / screenAspect];
};

export const writeMossFrame = ({
  cssHeight,
  cssWidth,
  curSlot,
  curSource,
  dpr,
  f,
  isVolumetricMode,
  prevSlot,
  reduced,
  shared,
  state,
  targets: rt,
}: FrameOptions) => {
  const floor = MOSS_FLOOR;
  const { ipad, sun } = floor;
  const ipadRad = (ipad.rotationDeg * Math.PI) / 180;
  const [screenHalfW, screenHalfH] = ipad.screenHalf;
  const [glassHalfW, glassHalfH] = ipad.glassHalf;
  const [bodyHalfW, bodyHalfH] = ipad.bodyHalf;
  const cameraScale = getMossCameraScale(
    state.camera,
    cssWidth,
    cssHeight,
    floor
  );
  const glowColor = curSource?.glowColor ?? [0.42, 0.72, 1.0];
  const media = MOSS_MEDIA_BOX;
  const fitCur = fitCover(curSlot, MOSS_MEDIA_ASPECT);
  const fitPrev = fitCover(
    prevSlot.texture ? prevSlot : curSlot,
    MOSS_MEDIA_ASPECT
  );
  const tr = state.transition;
  const skyProgress = tr ? tr.skyProgress : 1;
  const ipadOpacity = tr ? tr.ipadOpacity : 1;
  const tiltX = reduced ? 0 : (tr?.ipadExtraPitch ?? 0);
  const tiltY = 0;
  f[FRAME.viewportCam] = rt.cloudWidth;
  f[FRAME.viewportCam + 1] = rt.cloudHeight;
  f[FRAME.viewportCam + 2] = state.camera.centerX;
  f[FRAME.viewportCam + 3] = state.camera.centerY;
  f[FRAME.scaleTime] = cameraScale * (rt.cloudWidth / Math.max(1, cssWidth));
  f[FRAME.scaleTime + 1] = reduced ? 0 : state.timeSeconds;
  f[FRAME.scaleTime + 2] = dpr;
  f[FRAME.scaleTime + 3] = reduced ? 1 : 0;
  f[FRAME.worldSun] = floor.world.width;
  f[FRAME.worldSun + 1] = floor.world.height;
  f[FRAME.worldSun + 2] = sun.screenDir[0];
  f[FRAME.worldSun + 3] = sun.screenDir[1];
  f[FRAME.windDt] = WIND_DIR_X;
  f[FRAME.windDt + 1] = WIND_DIR_Y;
  f[FRAME.windDt + 2] = Math.min(
    0.033,
    Math.max(0.002, state.dtSeconds ?? 1 / 60)
  );
  f[FRAME.windDt + 3] = EXPOSURE;
  f[FRAME.pointerNorm] = reduced ? 0 : state.pointerX;
  f[FRAME.pointerNorm + 1] = reduced ? 0 : state.pointerY;
  f[FRAME.pointerNorm + 2] = !reduced && state.pointerActive ? 1 : 0;
  f[FRAME.pointerNorm + 3] = isVolumetricMode ? 1 : 0;
  f[FRAME.pointerWorld] = state.pointerWorldX ?? -10_000;
  f[FRAME.pointerWorld + 1] = state.pointerWorldY ?? -10_000;
  f[FRAME.pointerWorld + 2] = state.pointerVelWorldX ?? 0;
  f[FRAME.pointerWorld + 3] = state.pointerVelWorldY ?? 0;
  const ripple = !reduced && state.ripple ? state.ripple : null;
  f[FRAME.ripple] = ripple ? ripple.x : 0;
  f[FRAME.ripple + 1] = ripple ? ripple.y : 0;
  f[FRAME.ripple + 2] = ripple ? ripple.ageSeconds : 10;
  f[FRAME.ripple + 3] = ripple ? ripple.strength : 0;
  f[FRAME.ipadTransform] = ipad.x;
  f[FRAME.ipadTransform + 1] = ipad.y;
  f[FRAME.ipadTransform + 2] = Math.cos(ipadRad);
  f[FRAME.ipadTransform + 3] = Math.sin(ipadRad);
  f[FRAME.ipadHalf] = screenHalfW;
  f[FRAME.ipadHalf + 1] = screenHalfH;
  f[FRAME.ipadHalf + 2] = glassHalfW;
  f[FRAME.ipadHalf + 3] = glassHalfH;
  f[FRAME.ipadBody] = bodyHalfW;
  f[FRAME.ipadBody + 1] = bodyHalfH;
  f[FRAME.ipadBody + 2] = ipad.screenCornerPx;
  f[FRAME.ipadBody + 3] = ipad.glassCornerPx;
  f[FRAME.ipadSprite] = ipadProMeta.spriteHalf[0] ?? bodyHalfW + 16;
  f[FRAME.ipadSprite + 1] = ipadProMeta.spriteHalf[1] ?? bodyHalfH + 16;
  f[FRAME.ipadSprite + 2] = reduced ? 0 : (tr?.ipadOffsetX ?? 0);
  f[FRAME.ipadSprite + 3] = 0;
  f[FRAME.ipadTilt] = tiltX;
  f[FRAME.ipadTilt + 1] = tiltY;
  f[FRAME.ipadTilt + 2] = tr ? tr.ipadScale : 1;
  f[FRAME.ipadTilt + 3] = ipadOpacity;
  f[FRAME.transition] = skyProgress;
  f[FRAME.transition + 1] = tr ? tr.cloudRush : 0;
  f[FRAME.transition + 2] = tr ? tr.ascentZ : 0;
  f[FRAME.transition + 3] = reduced ? 0 : (tr?.ipadOffsetY ?? 0);
  f[FRAME.glow] = glowColor[0];
  f[FRAME.glow + 1] = glowColor[1];
  f[FRAME.glow + 2] = glowColor[2];
  f[FRAME.glow + 3] = curSlot.texture ? SCREEN_GLOW : 0.06;
  f[FRAME.slide] = fitCur[0];
  f[FRAME.slide + 1] = fitCur[1];
  f[FRAME.slide + 2] = fitPrev[0];
  f[FRAME.slide + 3] = fitPrev[1];
  f[FRAME.screenFlags] = curSlot.texture ? 1 : 0;
  // No previous picture draws nothing there: a swipe past the last project
  // pulls the current one aside with an empty slot beside it.
  f[FRAME.screenFlags + 1] = prevSlot.texture ? 1 : 0;
  f[FRAME.screenFlags + 2] = state.slideMix ?? 1;
  f[FRAME.screenFlags + 3] = state.slideDir ?? 0;
  f[FRAME.screenStyle] = SCREEN_BRIGHTNESS;
  f[FRAME.screenStyle + 1] = WAKE_GRID_W;
  f[FRAME.screenStyle + 2] = WAKE_GRID_H;
  f[FRAME.screenStyle + 3] = shared.ipadTexReady;
  f[FRAME.asciiGrid] = rt.cellCols;
  f[FRAME.asciiGrid + 1] = rt.cellRows;
  f[FRAME.asciiGrid + 2] = shared.atlas.glyphCount;
  f[FRAME.asciiGrid + 3] = shared.atlas.rampCount;
  f[FRAME.theme] = state.night ? 1 : 0;
  // The screenshot's box on the screen (world px): its inset and its foot.
  f[FRAME.theme + 1] = media.x;
  f[FRAME.theme + 2] = media.y + media.height;
  writeLens(
    f,
    FRAME.lens0Rect,
    FRAME.lens0Style,
    skyProgress > 0.96 ? state.glassLenses?.[0] : null,
    26,
    30
  );
  writeLens(
    f,
    FRAME.lens1Rect,
    FRAME.lens1Style,
    state.glassLenses?.[1],
    14,
    18
  );
  return {
    ipadOpacity,
    sceneBackingScale: cameraScale * dpr,
    tiltX,
    tiltY,
  };
};
