import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import {
  getEffectiveLampHeight,
  getFrameTransformCache,
  getLampConfig,
  getLampEntranceStart,
  getNocturneMix,
  getStudioRig,
  isLampSceneHidden,
  type LampPosition,
} from "./desk-lamp";
import { EMPTY_RECEIVER_SHADOWS, queryReceiverProxies } from "./desk-proxies";
import { isLampVisible, screenBounds, screenLinear } from "./lamp-shadows";
import { projectStudioRigToLocal, type ScreenStudioRig } from "./lighting-rig";
import {
  FADE_IN_MS,
  MAX_CANVAS_PIXELS,
  MAX_RECEIVER_ENTRANCE_MS,
  PIXEL_SCALE_STEP,
  RECEIVER_ENTRANCE_DELAY_MS,
  RECEIVER_ENTRANCE_FADE_MS,
} from "./lit-surface-constants";
import {
  easeOutCubic,
  readEntranceDelayMs,
  smoothstep,
} from "./lit-surface-entrance";
import { isLampMovingFast } from "./lit-surface-pacing";
import type { SurfaceView } from "./lit-surface-types";

/**
 * What of the rig, beyond the lamp, changes a drawn surface: the render pass
 * in any mode, and at night the strip's place and colour temperature.
 */
const screenRigSignature = (rig: ScreenStudioRig): string => {
  const pass = `${rig.renderPass}`;
  if (rig.nocturne <= 0.001) {
    return pass;
  }
  const { horizon, stripTint } = rig;
  return `${pass}|${Math.round(horizon.ax * 2)},${Math.round(horizon.ay * 2)},${Math.round(horizon.bx * 2)},${Math.round(horizon.by * 2)},${Math.round(horizon.z * 2)}|${stripTint.x.toFixed(3)},${stripTint.y.toFixed(3)},${stripTint.z.toFixed(3)}`;
};

export const measure = (
  element: HTMLElement,
  lamp: LampPosition,
  fadeStart: number,
  overhang: number,
  motionScale: number,
  maxPixelScale: number,
  receiverTopZ: number | undefined,
  warmOffscreen: boolean,
  firstDraw: boolean
): {
  /** True while an overlapping caster's entrance shadow is still fading in. */
  entrancePending: boolean;
  /** Off screen, or the whole scene still hidden before its first view. */
  isUnseen: boolean;
  origin: { x: number; y: number };
  rigSignature: string;
  screenScale: number;
  shadowKey: string;
  view: SurfaceView;
} | null => {
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  const rect = screenBounds(element, getFrameTransformCache());
  const isOffscreen = !isLampVisible(rect, 0);
  if (
    !(width && height) ||
    (isOffscreen && !(warmOffscreen && (firstDraw || isLampVisible(rect))))
  ) {
    return null;
  }
  const linear = screenLinear(element, getFrameTransformCache());
  const det = linear.a * linear.d - linear.b * linear.c;
  if (Math.abs(det) < 1e-4) {
    return null;
  }
  const screenScale = Math.sqrt(Math.abs(det));

  // The bounding box's center is the element's center under any affine
  // transform, so the lamp and viewport center map into the element's own space.
  const rectCenterX = rect.left + rect.width / 2;
  const rectCenterY = rect.top + rect.height / 2;
  const awayX = lamp.x - rectCenterX;
  const awayY = lamp.y - rectCenterY;
  const centerAwayX = window.innerWidth * 0.5 - rectCenterX;
  const centerAwayY = window.innerHeight * 0.5 - rectCenterY;
  const lampConfig = getLampConfig();
  const nocturne = getNocturneMix();
  const nocturneGlow =
    lampConfig.nocturneGlow ?? DEFAULT_LAMP_CONFIG.nocturneGlow;
  const heightPx = getEffectiveLampHeight();
  const screenRig = getStudioRig();
  const rig = projectStudioRigToLocal({
    height,
    linear,
    rectCenterX,
    rectCenterY,
    rig: screenRig,
    width,
  });
  const fullScale = Math.min(
    Math.ceil((screenScale * window.devicePixelRatio) / PIXEL_SCALE_STEP) *
      PIXEL_SCALE_STEP,
    maxPixelScale
  );
  // Never below one backing pixel per CSS pixel, so 1x screens lose nothing.
  const scale = isLampMovingFast()
    ? Math.min(
        fullScale,
        Math.max(
          Math.ceil((fullScale * motionScale) / PIXEL_SCALE_STEP),
          Math.ceil(screenScale / PIXEL_SCALE_STEP)
        ) * PIXEL_SCALE_STEP
      )
    : fullScale;
  const sceneHidden = isLampSceneHidden();
  const entranceStart = getLampEntranceStart();
  const now = performance.now();
  let entranceAlpha: ((itemRoot: Element | null) => number) | undefined;
  if (sceneHidden && !isOffscreen) {
    entranceAlpha = () => 0;
  } else if (
    !isOffscreen &&
    entranceStart !== null &&
    now - entranceStart < MAX_RECEIVER_ENTRANCE_MS
  ) {
    const reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    entranceAlpha = (itemRoot) => {
      const delay = reducedMotion ? 0 : readEntranceDelayMs(itemRoot);
      const age = Math.max(0, now - entranceStart - delay);
      return smoothstep(
        (age - RECEIVER_ENTRANCE_DELAY_MS) / RECEIVER_ENTRANCE_FADE_MS
      );
    };
  }
  const shadowQuery =
    receiverTopZ === undefined
      ? EMPTY_RECEIVER_SHADOWS
      : queryReceiverProxies(
          element,
          receiverTopZ,
          width,
          height,
          linear,
          rect,
          screenScale,
          lamp,
          heightPx,
          undefined,
          1.6 + nocturne * 2.2,
          entranceAlpha
        );
  const origin = { x: rect.left, y: rect.top };
  const isUnseen = isOffscreen || sceneHidden;
  return {
    entrancePending: Boolean(shadowQuery.entrancePending) && !sceneHidden,
    isUnseen,
    origin,
    rigSignature: screenRigSignature(screenRig),
    screenScale,
    shadowKey: shadowQuery.key,
    view: {
      height,
      // No one sees an off-screen surface warm up, nor one drawn while the
      // scene waits hidden for its first view, so it draws fully lit. Fading
      // in from the plain DOM look after the scene had risen read as the
      // MacBook and ID-9 dimming in front of you at night.
      intensity: isUnseen
        ? 1
        : easeOutCubic(Math.min(1, (now - fadeStart) / FADE_IN_MS)),
      light: {
        x: width / 2 + (linear.d * awayX - linear.c * awayY) / det,
        y: height / 2 + (-linear.b * awayX + linear.a * awayY) / det,
        z: heightPx / screenScale,
      },
      nocturne,
      nocturneGlow,
      pixelScale: Math.min(
        scale,
        MAX_CANVAS_PIXELS / (Math.max(width, height) + overhang * 2)
      ),
      rig,
      shadows: shadowQuery.proxies,
      viewCenter: {
        x: width / 2 + (linear.d * centerAwayX - linear.c * centerAwayY) / det,
        y:
          height / 2 + (-linear.b * centerAwayX + linear.a * centerAwayY) / det,
      },
      viewOrigin: origin,
      width,
    },
  };
};
