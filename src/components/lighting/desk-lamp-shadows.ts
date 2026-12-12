import {
  areLampShadowsHeld,
  getEffectiveLampHeight,
  getFrameTransformCache,
  getLampIntensity,
  getLampResumeGeneration,
  getNocturneMix,
  isLampSceneHidden,
  subscribeLamp,
  wakeLamp,
} from "./desk-lamp";
import { collectDomCasters } from "./desk-lamp-shadow-casters";
import { collectRegisteredCasters } from "./desk-lamp-shadow-registered";
import { restoreCaster, watchShadowScene } from "./desk-lamp-shadow-scene";
import type { ShadowFrame, ShadowWrites } from "./desk-lamp-shadow-types";
import {
  followDeskProxiesCamera,
  isDeskShadowPlaneReady,
  setDeskProxies,
} from "./desk-proxies";
import { LAMP_SHADOW_MARGIN } from "./lamp-shadows";

const ROOM_FADE_MS = 700;
const RELEASE_EASE_MS = 400;
const LIFT_RATE = 14;

/** Publishes shadows and proxies in the early phase, before surface reads. */
export const startLampShadows = (
  onCast: () => void,
  onCameraTransform: (
    scale: number,
    origin: { left: number; top: number }
  ) => void,
  isPlaneSettled: () => boolean
) => {
  const scene = watchShadowScene(onCameraTransform);
  const { states, registeredMotion } = scene;
  let held = false;
  let hasCast = false;
  let lastResumeGen = getLampResumeGeneration();
  let easeUntil = performance.now() + ROOM_FADE_MS;
  let easeTransition = `filter ${ROOM_FADE_MS}ms ease-out`;
  let appliedTransition = "";
  const unsubscribe = subscribeLamp((lamp, _time, frameElapsed) => {
    if (areLampShadowsHeld()) {
      held = true;
      followDeskProxiesCamera(scene.readCamera().camera);
      return;
    }
    const now = performance.now();
    const resumeGen = getLampResumeGeneration();
    if (resumeGen !== lastResumeGen) {
      lastResumeGen = resumeGen;
      for (const state of states.values()) {
        state.position = null;
        state.speed = 0;
      }
      for (const motion of registeredMotion.values()) {
        motion.position = null;
        motion.speed = 0;
      }
    }
    if (held) {
      held = false;
      easeUntil = now + RELEASE_EASE_MS;
      easeTransition = `filter ${RELEASE_EASE_MS}ms ease-out`;
      for (const state of states.values()) {
        state.position = null;
      }
    }
    if (isLampSceneHidden()) {
      easeUntil = 0;
    }
    const isSyncOnly = frameElapsed <= 0;
    const elapsed = Math.max(frameElapsed, 1 / 240);
    const follow = isSyncOnly ? 0 : 1 - Math.exp(-elapsed * LIFT_RATE);
    const transition = now < easeUntil ? easeTransition : "none";
    const retransition = transition !== appliedTransition;
    appliedTransition = transition;
    const {
      casters,
      dofBackdrop: cachedDofBackdrop,
      metadataVersion,
      removed,
    } = scene.refresh();
    const cache = getFrameTransformCache();
    const { camera, cameraOrigin, cameraScale } = scene.readCamera();
    const casterMargin =
      isLampSceneHidden() || !hasCast
        ? Number.POSITIVE_INFINITY
        : LAMP_SHADOW_MARGIN * 3 * cameraScale;
    const heightPx = getEffectiveLampHeight();
    const nocturneMix = getNocturneMix();
    const intensity = getLampIntensity();
    const dofBackdrop = cachedDofBackdrop?.isConnected
      ? cachedDofBackdrop
      : null;
    const dofZ = dofBackdrop
      ? Number(dofBackdrop.style.zIndex) || 0
      : Number.POSITIVE_INFINITY;
    const planeActive = isDeskShadowPlaneReady();
    const dofMix = dofBackdrop
      ? Math.min(1, Math.max(0, Number(getComputedStyle(dofBackdrop).opacity)))
      : 0;
    if (dofMix > 0 && dofMix < 1) {
      wakeLamp();
    }
    const frame: ShadowFrame = {
      cache,
      cameraOrigin,
      cameraScale,
      casterMargin,
      dofBackdrop,
      dofMix,
      dofZ,
      elapsed,
      follow,
      heightPx,
      intensity,
      isSyncOnly,
      lamp,
      metadataVersion,
      nocturneMix,
      planeActive,
      proxies: [],
    };
    const writes: ShadowWrites = { added: [], contacts: [], filters: [] };
    collectDomCasters(frame, casters, states, writes);
    collectRegisteredCasters(frame, registeredMotion);
    setDeskProxies(frame.proxies, camera);
    return () => {
      for (const [element, state] of removed) {
        restoreCaster(element, state);
      }
      for (const [element, willChange] of writes.added) {
        element.style.willChange = willChange;
      }
      for (const element of retransition
        ? states.keys()
        : writes.added.map(([caster]) => caster)) {
        element.style.transition = transition;
      }
      for (const [element, filter] of writes.filters) {
        element.style.filter = filter;
      }
      for (const [element, contact] of writes.contacts) {
        element.style.boxShadow = contact;
      }
      if (!hasCast && isPlaneSettled()) {
        hasCast = true;
        onCast();
      }
    };
  }, "early");
  return () => {
    scene.disconnect();
    unsubscribe();
    setDeskProxies([]);
    scene.dispose();
  };
};
