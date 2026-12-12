/**
 * Full-viewport Liquid Glass distortion wave transition between the Desk and
 * Moss World. Built on the vendored Distortion Waves model and WebGL2 renderer
 * (`glass-wave-model.ts`, `glass-wave-renderer.ts`) without modifying files in
 * `src/components/liquid-glass/`.
 */

export { captureDeskSnapshot } from "./moss-sweep-snapshot";
export { cancelMossSweep, playMossSweep } from "./moss-sweep-play";
export type {
  CaptureDeskSnapshotOptions,
  MossSweepDirection,
  MossSweepHandle,
  MossSweepOptions,
  MossWaveMaskMode,
} from "./moss-sweep-types";
