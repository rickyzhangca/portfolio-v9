export {
  areLampShadowsHeld,
  getLampEntranceStart,
  getLampResumeGeneration,
  hideLampScene,
  holdLampShadows,
  isLampCatchingUp,
  isLampPaused,
  isLampSceneHidden,
  pauseLamp,
  syncPausedLampNow,
} from "./desk-lamp-lifecycle";
export type { LampPhase, LampPosition } from "./desk-lamp-listeners";
export { getFrameTransformCache } from "./desk-lamp-listeners";
export {
  getEffectiveLampHeight,
  getLampConfig,
  getLampIntensity,
  getLampPointer,
  getLightingMode,
  getNocturneMix,
  getRenderPass,
  getStudioRig,
  setLampConfig,
  setLampFlare,
  setLightingMode,
  setRenderPass,
} from "./desk-lamp-rig";
export {
  subscribeLamp,
  syncLampTransform,
  wakeLamp,
} from "./desk-lamp-scheduler";
export { isDeskLampSupported } from "./desk-lamp-support";
