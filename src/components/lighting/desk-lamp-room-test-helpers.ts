import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import { setDeskProxies, setDeskShadowPlaneReady } from "./desk-proxies";
import { createTransformCache, LAMP_SHADOW_ATTRIBUTE } from "./lamp-shadows";

type LampListener = (
  lamp: { x: number; y: number },
  time: number,
  elapsed: number
) => (() => void) | undefined;

export const lamp = {
  early: new Set<LampListener>(),
  heightPx: 240,
  held: false,
  hidden: false,
  nocturneMix: 0,
  normal: new Set<LampListener>(),
  setLightingMode: vi.fn(),
  wake: vi.fn(),
};

vi.mock("./desk-lamp", () => ({
  areLampShadowsHeld: () => lamp.held,
  getEffectiveLampHeight: () => lamp.heightPx,
  getFrameTransformCache: () => createTransformCache(),
  getLampConfig: () => DEFAULT_LAMP_CONFIG,
  getLampIntensity: () => 1,
  getLampPointer: () => ({ x: 400, y: 200 }),
  getLampResumeGeneration: () => 0,
  getNocturneMix: () => lamp.nocturneMix,
  isLampSceneHidden: () => lamp.hidden,
  setLampConfig: vi.fn(),
  setRenderPass: vi.fn(),
  setLightingMode: lamp.setLightingMode,
  subscribeLamp: (
    listener: LampListener,
    phase: "early" | "late" | "normal" = "normal"
  ) => {
    const bucket = phase === "early" ? lamp.early : lamp.normal;
    bucket.add(listener);
    return () => bucket.delete(listener);
  },
  wakeLamp: lamp.wake,
}));

vi.mock("./desk-shadow-plane", () => ({
  runDeskShadowPlane: () => () => undefined,
}));

let time = 0;
export let DeskLampRoom: typeof import("./desk-lamp-room").DeskLampRoom;
export const stepFrame = () => {
  time += 16;
  const writes: (() => void)[] = [];
  for (const listener of [...lamp.early, ...lamp.normal]) {
    const write = listener({ x: 400, y: 200 }, time, 1 / 60);
    if (write) {
      writes.push(write);
    }
  }
  for (const write of writes) {
    write();
  }
};

export const createCaster = ({
  height = 12,
  x = 100,
  y = 100,
  zIndex = 1,
}: {
  height?: number;
  x?: number;
  y?: number;
  zIndex?: number;
} = {}) => {
  const wrapper = document.createElement("div");
  wrapper.className = "canvas-entrance-item";
  wrapper.style.zIndex = String(zIndex);
  const caster = document.createElement("div");
  caster.setAttribute(LAMP_SHADOW_ATTRIBUTE, String(height));
  Object.defineProperties(caster, {
    offsetHeight: { configurable: true, value: 80 },
    offsetWidth: { configurable: true, value: 120 },
  });
  caster.getBoundingClientRect = () =>
    DOMRect.fromRect({ height: 80, width: 120, x, y });
  wrapper.appendChild(caster);
  document.body.appendChild(wrapper);
  return { caster, wrapper };
};

export const createCamera = () => {
  const camera = document.createElement("div");
  camera.className = "react-transform-component";
  camera.getBoundingClientRect = () =>
    DOMRect.fromRect({ height: 900, width: 1440, x: 0, y: 0 });
  document.body.appendChild(camera);
  return camera;
};

export const setupRoomTests = () => {
  beforeEach(async () => {
    ({ DeskLampRoom } = await import("./desk-lamp-room"));
    time = 0;
    lamp.early.clear();
    lamp.normal.clear();
    lamp.heightPx = DEFAULT_LAMP_CONFIG.heightPx;
    lamp.held = false;
    lamp.hidden = false;
    lamp.nocturneMix = 0;
    lamp.setLightingMode.mockClear();
    lamp.wake.mockClear();
    setDeskShadowPlaneReady(false);
    setDeskProxies([]);
  });
  afterEach(() => {
    cleanup();
    setDeskShadowPlaneReady(false);
    setDeskProxies([]);
    document.documentElement.classList.remove("dark");
    delete document.documentElement.dataset.lighting;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });
};
