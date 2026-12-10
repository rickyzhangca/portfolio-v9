import { cleanup, render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lightingModeAtom } from "@/context/atoms";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import { DeskLampRoom } from "./desk-lamp-room";
import {
  getDeskProxies,
  LAMP_CAUSTIC_ATTRIBUTE,
  setDeskProxies,
  setDeskShadowPlaneReady,
} from "./desk-proxies";
import { createTransformCache, LAMP_SHADOW_ATTRIBUTE } from "./lamp-shadows";
import { claimLampShadow, isClaimedPlaneOwned } from "./lit-shadow";

type LampListener = (
  lamp: { x: number; y: number },
  time: number,
  elapsed: number
) => (() => void) | undefined;

const lamp = vi.hoisted(() => ({
  early: new Set<LampListener>(),
  heightPx: 240,
  held: false,
  hidden: false,
  nocturneMix: 0,
  normal: new Set<LampListener>(),
  setLightingMode: vi.fn(),
  wake: vi.fn(),
}));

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

const stepFrame = () => {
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

const createCaster = ({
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

const createCamera = () => {
  const camera = document.createElement("div");
  camera.className = "react-transform-component";
  camera.getBoundingClientRect = () =>
    DOMRect.fromRect({ height: 900, width: 1440, x: 0, y: 0 });
  document.body.appendChild(camera);
  return camera;
};

describe("DeskLampRoom shadow loop", () => {
  beforeEach(() => {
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

  it("caches casters and metadata across steady frames and refreshes on DOM mutations", () => {
    const camera = createCamera();
    const { caster, wrapper } = createCaster({ zIndex: 10 });
    const onShadowsCast = vi.fn();

    const { unmount } = render(<DeskLampRoom onShadowsCast={onShadowsCast} />);

    const queryAllSpy = vi.spyOn(document, "querySelectorAll");
    const querySpy = vi.spyOn(document, "querySelector");
    const closestSpy = vi.spyOn(caster, "closest");
    const matchesSpy = vi.spyOn(caster, "matches");
    const casterQueries = () =>
      queryAllSpy.mock.calls.filter(
        ([selector]) => selector === `[${LAMP_SHADOW_ATTRIBUTE}]`
      ).length;

    // First frame populates caches and reports first cast.
    stepFrame();
    expect(onShadowsCast).toHaveBeenCalledTimes(1);
    expect(casterQueries()).toBe(1);
    const initialQueryCount = querySpy.mock.calls.length;
    const initialClosests = closestSpy.mock.calls.length;
    expect(matchesSpy).not.toHaveBeenCalled();

    // Steady frames skip querySelectorAll, querySelector and per-element closest() calls.
    stepFrame();
    stepFrame();
    expect(casterQueries()).toBe(1);
    expect(querySpy).toHaveBeenCalledTimes(initialQueryCount);
    expect(closestSpy).toHaveBeenCalledTimes(initialClosests);
    expect(matchesSpy).not.toHaveBeenCalled();
    expect(onShadowsCast).toHaveBeenCalledTimes(1);

    // Mutating an observed attribute invalidates the cache on the next frame.
    wrapper.setAttribute("data-lamp-dragging", "");
    stepFrame();
    expect(casterQueries()).toBe(2);
    expect(closestSpy.mock.calls.length).toBeGreaterThan(initialClosests);

    // Subsequent steady frame does not re-query.
    stepFrame();
    expect(casterQueries()).toBe(2);

    unmount();
    camera.remove();
    wrapper.remove();
  });

  it("brings an initially distant folder's shadow into view on a pan during the entrance", () => {
    const camera = createCamera();
    const { caster } = createCaster({ y: 4000 });
    caster.setAttribute("data-lamp-shape", "folder");
    setDeskShadowPlaneReady(true);
    lamp.hidden = true;
    render(<DeskLampRoom />);
    stepFrame();
    stepFrame();
    expect(caster.style.filter).toBe("none");
    expect(getDeskProxies()[0]).toMatchObject({ cy: 4040, planeOwned: true });

    lamp.hidden = false;
    lamp.held = true;
    camera.getBoundingClientRect = () => DOMRect.fromRect({ y: -3900 });
    stepFrame();
    expect(getDeskProxies()[0]).toMatchObject({ cy: 140, planeOwned: true });

    lamp.held = false;
    camera.getBoundingClientRect = () => DOMRect.fromRect({ y: 0 });
    stepFrame();
    expect(getDeskProxies()).toHaveLength(0);
  });

  it("hands planeOwned state to claimed sprites and flips it when above a DOF backdrop", () => {
    const camera = createCamera();
    const { caster, wrapper } = createCaster({ zIndex: 20 });
    const release = claimLampShadow(caster, { inside: false, ready: true });
    setDeskShadowPlaneReady(true);

    const { unmount } = render(<DeskLampRoom />);

    stepFrame();
    expect(isClaimedPlaneOwned(caster)).toBe(true);
    expect(getDeskProxies()).toHaveLength(1);
    expect(getDeskProxies()[0]?.planeOwned).toBe(true);

    // Adding a DOF backdrop below zIndex=20 hands shadow ownership back to the sprite.
    const backdrop = document.createElement("div");
    backdrop.setAttribute("data-dof-backdrop", "");
    backdrop.style.zIndex = "15";
    document.body.appendChild(backdrop);

    stepFrame();
    expect(isClaimedPlaneOwned(caster)).toBe(false);
    expect(getDeskProxies()[0]?.planeOwned).toBe(false);

    // Removing the DOF backdrop returns shadow ownership to DeskShadowPlane.
    backdrop.remove();
    stepFrame();
    expect(isClaimedPlaneOwned(caster)).toBe(true);
    expect(getDeskProxies()[0]?.planeOwned).toBe(true);

    unmount();
    release();
    camera.remove();
    wrapper.remove();
  });

  it("smoothly fades stack card shadows as cards tuck behind their folder cover and hides tucked shadows above DOF", () => {
    const camera = createCamera();
    const wrapper = document.createElement("div");
    wrapper.className = "canvas-entrance-item";
    wrapper.style.zIndex = "20";

    const cover = document.createElement("div");
    cover.setAttribute(LAMP_SHADOW_ATTRIBUTE, "12");
    cover.setAttribute("data-lamp-shape", "folder");
    Object.defineProperties(cover, {
      offsetHeight: { configurable: true, value: 340 },
      offsetWidth: { configurable: true, value: 240 },
    });
    cover.getBoundingClientRect = () =>
      DOMRect.fromRect({ height: 340, width: 240, x: 100, y: 100 });

    let cardX = 420;
    const cardSlot = document.createElement("div");
    cardSlot.setAttribute("data-lamp-stack-card", "");
    const cardCaster = document.createElement("div");
    cardCaster.setAttribute(LAMP_SHADOW_ATTRIBUTE, "12");
    Object.defineProperties(cardCaster, {
      offsetHeight: { configurable: true, value: 240 },
      offsetWidth: { configurable: true, value: 240 },
    });
    cardCaster.getBoundingClientRect = () =>
      DOMRect.fromRect({ height: 240, width: 240, x: cardX, y: 120 });
    cardSlot.appendChild(cardCaster);
    wrapper.append(cover, cardSlot);
    document.body.appendChild(wrapper);

    const backdrop = document.createElement("div");
    backdrop.setAttribute("data-dof-backdrop", "");
    backdrop.style.zIndex = "19";
    document.body.appendChild(backdrop);
    setDeskShadowPlaneReady(true);

    const { unmount } = render(<DeskLampRoom />);

    // Fully fanned out to the right of the cover: full shadow opacity.
    stepFrame();
    const fannedProxy = getDeskProxies().find((p) => p.element === cardCaster);
    expect(fannedProxy?.opacity).toBe(1);
    expect(cardCaster.style.filter).not.toBe("none");

    // Halfway tucked into the cover (protrusion = 54px): attenuated shadow.
    cardX = 154;
    stepFrame();
    const midProxy = getDeskProxies().find((p) => p.element === cardCaster);
    expect(midProxy?.opacity).toBeGreaterThan(0.1);
    expect(midProxy?.opacity).toBeLessThan(0.9);

    // Tucked inside the cover (protrusion <= 20px): zero proxy and filter off,
    // even while the DOF backdrop is still mounted during close.
    cardX = 112;
    stepFrame();
    expect(
      getDeskProxies().find((p) => p.element === cardCaster)
    ).toBeUndefined();
    expect(cardCaster.style.filter).toBe("none");

    unmount();
    backdrop.remove();
    camera.remove();
    wrapper.remove();
  });

  it("syncs .dark class, data-lighting, caustic proxies, and hides the 2D room overlay in Nocturne mode", () => {
    const camera = createCamera();
    const { caster, wrapper } = createCaster({ zIndex: 10 });
    caster.setAttribute(LAMP_CAUSTIC_ATTRIBUTE, "#10b981");

    const store = createStore();
    store.set(lightingModeAtom, "nocturne");
    lamp.nocturneMix = 1;
    lamp.heightPx = DEFAULT_LAMP_CONFIG.nocturneElevationPx;

    const { container, unmount } = render(
      <Provider store={store}>
        <DeskLampRoom />
      </Provider>
    );

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.lighting).toBe("nocturne");
    expect(lamp.setLightingMode).toHaveBeenCalledWith("nocturne");

    stepFrame();
    const proxy = getDeskProxies().find((entry) => entry.element === caster);
    expect(proxy?.causticR).toBeCloseTo(16 / 255, 4);
    expect(proxy?.causticG).toBeCloseTo(185 / 255, 4);
    expect(proxy?.causticB).toBeCloseTo(129 / 255, 4);

    const overlayCanvas = container.querySelector("canvas");
    expect(overlayCanvas?.style.display).toBe("none");
    expect(overlayCanvas?.style.opacity).toBe("0");

    unmount();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.lighting).toBe("off");
    camera.remove();
    wrapper.remove();
  });
});
