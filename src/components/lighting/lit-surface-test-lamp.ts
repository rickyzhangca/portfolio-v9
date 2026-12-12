import { vi } from "vitest";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import type { LampPosition } from "./desk-lamp";
import { createTransformCache } from "./lamp-shadows";
import { computeScreenStudioRig } from "./lighting-rig";

const createLamp = () => ({
  catchingUp: false,
  heightPx: 240,
  hidden: false,
  listeners: new Set<
    (position: LampPosition, time: number, elapsed: number) => void
  >(),
  nocturne: 0,
  nocturneAngleDeg: 125,
  nocturneElevationPx: 66,
  nocturneGlow: 1.15,
  pointer: { x: 0, y: 0 } as LampPosition,
  wake: vi.fn(),
});

// `vi.resetModules` evaluates this module again; the lamp the tests hold must
// stay the one the mock reads, so it lives on the global object.
const shared = globalThis as {
  litSurfaceTestLamp?: ReturnType<typeof createLamp>;
};
export const lamp = shared.litSurfaceTestLamp ?? createLamp();
shared.litSurfaceTestLamp = lamp;

// The lamp's frames are stepped by hand.
export const deskLampMock = {
  getEffectiveLampHeight: () => lamp.heightPx,
  getFrameTransformCache: () => createTransformCache(),
  getLampConfig: () => ({
    ...DEFAULT_LAMP_CONFIG,
    heightPx: lamp.heightPx,
    nocturneAngleDeg: lamp.nocturneAngleDeg,
    nocturneElevationPx: lamp.nocturneElevationPx,
    nocturneGlow: lamp.nocturneGlow,
  }),
  getLampEntranceStart: () => null,
  getLampPointer: () => lamp.pointer,
  getNocturneMix: () => lamp.nocturne,
  getStudioRig: () =>
    computeScreenStudioRig({
      config: {
        ...DEFAULT_LAMP_CONFIG,
        heightPx: lamp.heightPx,
        nocturneAngleDeg: lamp.nocturneAngleDeg,
        nocturneElevationPx: lamp.nocturneElevationPx,
        nocturneGlow: lamp.nocturneGlow,
      },
      lamp: lamp.pointer,
      nocturne: lamp.nocturne,
      viewportHeight: window.innerHeight || 900,
      viewportWidth: window.innerWidth || 1440,
    }),
  isLampCatchingUp: () => lamp.catchingUp,
  isLampSceneHidden: () => lamp.hidden,
  subscribeLamp: (
    listener: (position: LampPosition, time: number, elapsed: number) => void
  ) => {
    lamp.listeners.add(listener);
    return () => lamp.listeners.delete(listener);
  },
  wakeLamp: () => lamp.wake(),
};
