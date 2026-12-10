import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import type { LampPosition } from "./desk-lamp";
import { createTransformCache } from "./lamp-shadows";
import { computeScreenStudioRig, type LocalStudioRig } from "./lighting-rig";

const lamp = vi.hoisted(() => ({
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
}));

// The lamp's frames are stepped by hand.
vi.mock("./desk-lamp", () => ({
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
}));

type LitSurfaceModule = typeof import("./lit-surface");
let litSurface: LitSurfaceModule;

/** A 100 px square whose top-left corner sits at (left, top) on screen. */
const createElement = (left = 0, top = 0) => {
  const element = document.createElement("div");
  Object.defineProperty(element, "offsetWidth", {
    configurable: true,
    value: 100,
  });
  Object.defineProperty(element, "offsetHeight", {
    configurable: true,
    value: 100,
  });
  element.getBoundingClientRect = () =>
    DOMRect.fromRect({ height: 100, width: 100, x: left, y: top });
  document.body.append(element);
  return element;
};

const startSurface = ({
  canvases,
  element,
  left = 0,
  maxPixelScale,
  motionScale,
  prominence,
  receiverHeight,
  step,
  top = 0,
  warmOffscreen,
}: {
  canvases?: number;
  element?: HTMLElement;
  left?: number;
  maxPixelScale?: number;
  motionScale?: number;
  prominence?: () => number;
  receiverHeight?: number;
  step?: () => readonly number[];
  top?: number;
  warmOffscreen?: boolean;
} = {}) => {
  const draw = vi.fn();
  const onReady = vi.fn();
  const stop = litSurface.runLitSurface({
    attach: () => Promise.resolve({ destroy: vi.fn() }),
    canvases,
    draw,
    element: element ?? createElement(left, top),
    label: "Test surface",
    maxPixelScale,
    motionScale,
    onReady,
    prominence,
    receiverHeight,
    step,
    warmOffscreen,
  });
  return { draw, onReady, stop };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Fade-ins and queue order read this clock; frames set it.
let clock = 0;

const frame = async (
  position: LampPosition,
  time: number,
  pointer: LampPosition = position
) => {
  clock = time;
  lamp.pointer = pointer;
  for (const listener of lamp.listeners) {
    listener(position, time, 1 / 60);
  }
  await settle();
};

// Frames this far apart are pauses, which leave the draw budget alone.
const PAUSE_MS = 1000;

describe("runLitSurface", () => {
  beforeEach(async () => {
    // The draw budget is module state; every test starts from a fresh one.
    vi.resetModules();
    litSurface = await import("./lit-surface");
    clock = 0;
    lamp.hidden = false;
    lamp.wake.mockClear();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    // Each 100 px surface fills 500 x 500 backing pixels, so the starting
    // budget of a million pixels draws four of them a frame.
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    lamp.listeners.clear();
    document.body.replaceChildren();
  });

  it("draws surfaces animating their own parts before relit ones", async () => {
    const relit = Array.from({ length: 5 }, () => startSurface());
    let travel = 0;
    const lifting = startSurface({
      step: () => {
        travel += 1;
        return [travel];
      },
    });
    await settle();

    await frame({ x: 10, y: 10 }, PAUSE_MS);

    // Two first draws a frame (their canvases are allocated, so each counts
    // double): the lifting surface is among them, though it queued last.
    expect(lifting.draw).toHaveBeenCalledTimes(1);
    const drawn = relit.filter(({ draw }) => draw.mock.calls.length > 0);
    expect(drawn).toHaveLength(1);
  });

  it("relights the surface under the lamp before ones across the desk", async () => {
    const across = Array.from({ length: 4 }, (_, index) =>
      startSurface({ left: 400, top: index * 120 })
    );
    const under = startSurface({ left: 0, top: 0 });
    await settle();
    // Everything gets its first frame while the lamp rests.
    for (let index = 1; index <= 5; index += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each frame drains the queue the previous one left
      await frame({ x: 50, y: 50 }, index * PAUSE_MS);
    }
    for (const surface of [...across, under]) {
      expect(surface.draw).toHaveBeenCalledTimes(1);
    }

    await frame({ x: 70, y: 50 }, 6 * PAUSE_MS);

    // Five surfaces want a redraw and four fit; the one under the lamp,
    // which queued last, is not the one left waiting.
    expect(under.draw).toHaveBeenCalledTimes(2);
    expect(
      across.filter(({ draw }) => draw.mock.calls.length === 2)
    ).toHaveLength(3);
  });

  it("skips lamp steps too small to show from where a surface lies", async () => {
    const under = startSurface({ left: 0, top: 0 });
    const far = startSurface({ left: 900, top: 0 });
    await settle();
    await frame({ x: 50, y: 50 }, PAUSE_MS);

    await frame({ x: 60, y: 50 }, 2 * PAUSE_MS);

    expect(under.draw).toHaveBeenCalledTimes(2);
    expect(far.draw).toHaveBeenCalledTimes(1);
  });

  it("draws more per frame while frames arrive on time, fewer after a late one", async () => {
    const surfaces = Array.from({ length: 12 }, () => startSurface());
    await settle();
    const drawsDuring = async (lampX: number, at: number) => {
      const before = surfaces.reduce(
        (sum, { draw }) => sum + draw.mock.calls.length,
        0
      );
      await frame({ x: lampX, y: 50 }, at);
      return (
        surfaces.reduce((sum, { draw }) => sum + draw.mock.calls.length, 0) -
        before
      );
    };

    let time = PAUSE_MS;
    let x = 50;
    expect(await drawsDuring(x, time)).toBe(2);
    // The lamp swings between two points over the surfaces.
    const swing = () => (x === 50 ? 70 : 50);
    for (let index = 0; index < 80; index += 1) {
      time += 16;
      x = swing();
      // biome-ignore lint/performance/noAwaitInLoops: frames arrive one after another
      await drawsDuring(x, time);
    }
    time += 16;
    x = swing();
    expect(await drawsDuring(x, time)).toBe(12);

    // One dropped frame is not the GPU's limit; a second right after is,
    // and halves the budget.
    time += 48;
    x = swing();
    expect(await drawsDuring(x, time)).toBe(12);
    time += 48;
    x = swing();
    expect(await drawsDuring(x, time)).toBeLessThan(12);
  });

  it("keeps the budget through a late frame that drew nothing", async () => {
    const surfaces = Array.from({ length: 12 }, () => startSurface());
    await settle();
    const drawsDuring = async (lampX: number, at: number) => {
      const before = surfaces.reduce(
        (sum, { draw }) => sum + draw.mock.calls.length,
        0
      );
      await frame({ x: lampX, y: 50 }, at);
      return (
        surfaces.reduce((sum, { draw }) => sum + draw.mock.calls.length, 0) -
        before
      );
    };

    let time = PAUSE_MS;
    let x = 50;
    await drawsDuring(x, time);
    const swing = () => (x === 50 ? 70 : 50);
    for (let index = 0; index < 80; index += 1) {
      time += 16;
      x = swing();
      // biome-ignore lint/performance/noAwaitInLoops: frames arrive one after another
      await drawsDuring(x, time);
    }
    // The lamp rests for a frame, and the next one comes late: the page was
    // busy with something else, not with relighting.
    time += 16;
    expect(await drawsDuring(x, time)).toBe(0);
    time += 48;
    expect(await drawsDuring(x, time)).toBe(0);
    time += 16;
    x = swing();
    expect(await drawsDuring(x, time)).toBe(12);
  });

  it("keeps the budget while the lamp rests, so a sweep does not redraw everything at once", async () => {
    const surfaces = Array.from({ length: 12 }, () => startSurface());
    await settle();
    let time = PAUSE_MS;
    // Every surface gets its first frame, then the lamp rests on time.
    for (let index = 0; index < 43; index += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: frames arrive one after another
      await frame({ x: 50, y: 50 }, time);
      time += 16;
    }
    const before = surfaces.reduce(
      (sum, { draw }) => sum + draw.mock.calls.length,
      0
    );

    await frame({ x: 400, y: 50 }, time);

    const drawn =
      surfaces.reduce((sum, { draw }) => sum + draw.mock.calls.length, 0) -
      before;
    // What the budget had grown to while the first frames queued, not all 12.
    expect(drawn).toBe(6);
  });

  it("counts a surface by the pixels it fills, not as one turn", async () => {
    const covers = Array.from({ length: 3 }, () =>
      startSurface({ canvases: 2 })
    );
    await settle();
    for (let index = 1; index <= 3; index += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each frame drains the queue the previous one left
      await frame({ x: 50, y: 50 }, index * PAUSE_MS);
    }
    const drawnBefore = covers.map(({ draw }) => draw.mock.calls.length);

    await frame({ x: 70, y: 50 }, 4 * PAUSE_MS);

    // Two canvases each: two covers fill the budget four sheets would.
    expect(
      covers.filter(
        ({ draw }, index) => draw.mock.calls.length > (drawnBefore[index] ?? 0)
      )
    ).toHaveLength(2);
  });

  it("counts a first draw double, as its canvas is allocated too", async () => {
    const sheets = Array.from({ length: 4 }, () => startSurface());
    await settle();
    const count = () =>
      sheets.reduce((sum, { draw }) => sum + draw.mock.calls.length, 0);

    await frame({ x: 50, y: 50 }, PAUSE_MS);
    expect(count()).toBe(2);
    await frame({ x: 50, y: 50 }, 2 * PAUSE_MS);
    expect(count()).toBe(4);

    // Redrawn, all four fit.
    await frame({ x: 70, y: 50 }, 3 * PAUSE_MS);
    expect(count()).toBe(8);
  });

  it("draws a surface lying off screen once, fully lit, only when it asks to be warmed", async () => {
    const culled = startSurface({ top: 5000 });
    const warmed = startSurface({ top: 5000, warmOffscreen: true });
    await settle();

    // Early in the fade-in, where a surface in view would still be dim.
    await frame({ x: 50, y: 50 }, 100);
    await frame({ x: 90, y: 50 }, 100 + PAUSE_MS);
    await frame({ x: 130, y: 50 }, 100 + 2 * PAUSE_MS);

    expect(culled.draw).not.toHaveBeenCalled();
    expect(culled.onReady).not.toHaveBeenCalled();
    expect(warmed.draw).toHaveBeenCalledTimes(1);
    expect(warmed.draw.mock.calls[0]?.[1].intensity).toBe(1);
    expect(warmed.onReady).toHaveBeenCalledTimes(1);
  });

  it("keeps a warmed surface fully lit when it scrolls in during the fade", async () => {
    const element = createElement(0, 5000);
    const warmed = startSurface({ element, warmOffscreen: true });
    await settle();
    await frame({ x: 50, y: 50 }, 100);
    expect(warmed.draw).toHaveBeenCalledTimes(1);

    element.getBoundingClientRect = () =>
      DOMRect.fromRect({ height: 100, width: 100, x: 0, y: 0 });
    await frame({ x: 50, y: 50 }, 200);

    expect(warmed.draw.mock.calls.length).toBeGreaterThan(1);
    for (const [, view] of warmed.draw.mock.calls) {
      expect(view.intensity).toBe(1);
    }
  });

  it("warms distant paper with its resting receiver shadow and relights it before it enters view", async () => {
    const { setDeskProxies } = await import("./desk-proxies");
    const paper = createElement(0, 5000);
    const caster = createElement(0, 5000);
    setDeskProxies([
      {
        bottomZ: 12,
        cosA: 1,
        cx: 50,
        cy: 5050,
        depth: 1,
        element: caster,
        extraLift: 0,
        halfH: 50,
        halfW: 50,
        itemRoot: caster,
        opacity: 1,
        planeOwned: true,
        radius: 4,
        shape: "folder",
        sinA: 0,
        topZ: 15,
        zIndex: 1,
      },
    ]);
    lamp.hidden = true;
    const warmed = startSurface({
      element: paper,
      receiverHeight: 4,
      warmOffscreen: true,
    });
    await settle();
    await frame({ x: 50, y: 50 }, 100);
    expect(warmed.draw.mock.calls[0]?.[1].shadows).toHaveLength(1);

    lamp.hidden = false;
    setDeskProxies([]);
    await frame({ x: 20, y: 10 }, PAUSE_MS);
    expect(warmed.draw).toHaveBeenCalledTimes(1);
    paper.getBoundingClientRect = () =>
      DOMRect.fromRect({
        height: 100,
        width: 100,
        y: window.innerHeight + 50,
      });
    await frame({ x: 20, y: 10 }, 2 * PAUSE_MS);
    expect(warmed.draw).toHaveBeenCalledTimes(2);
    expect(warmed.draw.mock.calls[1]?.[1].shadows).toHaveLength(0);
  });

  it("draws the stalest surface even when it alone exceeds the budget", async () => {
    const huge = startSurface({ canvases: 8 });
    await settle();

    await frame({ x: 50, y: 50 }, PAUSE_MS);

    expect(huge.draw).toHaveBeenCalledTimes(1);
  });

  it("grows slowly back toward the budget a frame ran late at", async () => {
    const surfaces = Array.from({ length: 40 }, () => startSurface());
    await settle();
    const drawsDuring = async (lampX: number, at: number) => {
      const before = surfaces.reduce(
        (sum, { draw }) => sum + draw.mock.calls.length,
        0
      );
      await frame({ x: lampX, y: 50 }, at);
      return (
        surfaces.reduce((sum, { draw }) => sum + draw.mock.calls.length, 0) -
        before
      );
    };
    let time = PAUSE_MS;
    let x = 50;
    const run = async (frames: number) => {
      let last = 0;
      for (let index = 0; index < frames; index += 1) {
        time += 16;
        x = x === 50 ? 70 : 50;
        // biome-ignore lint/performance/noAwaitInLoops: frames arrive one after another
        last = await drawsDuring(x, time);
      }
      return last;
    };
    await drawsDuring(x, time);
    const before = await run(60);
    // Two late frames at that budget, then more on-time frames than it took
    // to get there: the budget climbs back to most of it, not past it.
    for (let late = 0; late < 2; late += 1) {
      time += 48;
      x = x === 50 ? 70 : 50;
      // biome-ignore lint/performance/noAwaitInLoops: frames arrive one after another
      await drawsDuring(x, time);
    }
    const after = await run(20);

    expect(before).toBeGreaterThan(8);
    expect(after).toBeGreaterThan(before / 2);
    expect(after).toBeLessThan(before);
  });
});

describe("motion resolution", () => {
  beforeEach(async () => {
    vi.resetModules();
    litSurface = await import("./lit-surface");
    clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    lamp.listeners.clear();
    document.body.replaceChildren();
  });

  const lastScale = (draw: ReturnType<typeof vi.fn>) =>
    (draw.mock.calls.at(-1)?.[1] as { pixelScale: number } | undefined)
      ?.pixelScale;

  // The lamp rests, sweeps right 20 px a frame, then rests again. With
  // `pointerStill`, only the light moves (a flare), not the hand's lamp.
  const sweep = async (
    surfaces: { draw: ReturnType<typeof vi.fn> }[],
    pointerStill = false
  ) => {
    let time = PAUSE_MS;
    await frame({ x: 50, y: 50 }, time);
    const resting = surfaces.map(({ draw }) => lastScale(draw));
    let x = 50;
    for (let index = 0; index < 6; index += 1) {
      time += 16;
      x += 20;
      // biome-ignore lint/performance/noAwaitInLoops: frames arrive one after another
      await frame(
        { x, y: 50 },
        time,
        pointerStill ? { x: 50, y: 50 } : undefined
      );
    }
    const moving = surfaces.map(({ draw }) => lastScale(draw));
    for (let index = 0; index < 15; index += 1) {
      time += 16;
      // biome-ignore lint/performance/noAwaitInLoops: frames arrive one after another
      await frame({ x, y: 50 }, time);
    }
    const settled = surfaces.map(({ draw }) => lastScale(draw));
    return { moving, resting, settled };
  };

  it("keeps soft surfaces at full resolution while a sweep leaves none waiting", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(2);
    const soft = startSurface({ motionScale: 0.5 });
    await settle();

    const { moving, resting, settled } = await sweep([soft]);

    expect([resting, moving, settled]).toEqual([[2], [2], [2]]);
  });

  it("draws soft surfaces at half resolution while a sweep leaves surfaces waiting, then restores it", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(2);
    const soft = startSurface({ motionScale: 0.5 });
    const sharp = startSurface();
    // More than a frame's budget redraws.
    for (let index = 0; index < 24; index += 1) {
      startSurface();
    }
    await settle();
    // Their first frames drain before the sweep.
    for (let index = 1; index <= 40; index += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each frame drains the queue the previous one left
      await frame({ x: 50, y: 50 }, index);
    }

    const { moving, resting, settled } = await sweep([soft, sharp]);

    expect(resting).toEqual([2, 2]);
    expect(moving).toEqual([1, 2]);
    expect(settled).toEqual([2, 2]);
  });

  it("keeps full resolution while a flare moves the light but not the lamp", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(2);
    const soft = startSurface({ motionScale: 0.5 });
    await settle();

    const { moving } = await sweep([soft], true);

    expect(moving).toEqual([2]);
  });

  it("keeps full resolution while the lamp glides back after a pause", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(2);
    const soft = startSurface({ motionScale: 0.5 });
    await settle();
    lamp.catchingUp = true;

    const { moving } = await sweep([soft]);
    lamp.catchingUp = false;

    expect(moving).toEqual([2]);
  });

  it("keeps a hidden surface's last frame while the lamp sweeps, and relights it once it shows", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(2);
    let shown = 0;
    const tucked = startSurface({ motionScale: 0.5, prominence: () => shown });
    await settle();

    const { moving, resting, settled } = await sweep([tucked]);

    // Drawn once, at full resolution, and left alone through the sweep.
    expect(tucked.draw).toHaveBeenCalledTimes(1);
    expect([resting, moving, settled]).toEqual([[2], [2], [2]]);

    shown = 1;
    await frame({ x: 170, y: 50 }, PAUSE_MS * 10);
    expect(tucked.draw).toHaveBeenCalledTimes(2);
  });

  it("never draws below one backing pixel per CSS pixel", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(1);
    const soft = startSurface({ motionScale: 0.5 });
    await settle();

    const { moving } = await sweep([soft]);

    expect(moving).toEqual([1]);
  });
});

describe("lightStaleness", () => {
  beforeEach(async () => {
    litSurface = await import("./lit-surface");
  });

  const view = (x: number) => ({
    height: 100,
    intensity: 1,
    light: { x, y: 50, z: 240 },
    pixelScale: 2,
    shadows: [],
    width: 100,
  });

  it("counts lamp travel in full over the surface", () => {
    expect(litSurface.lightStaleness({ x: 40, y: 50, z: 240 }, view(50))).toBe(
      10
    );
  });

  it("discounts the same travel across the desk", () => {
    const staleness = litSurface.lightStaleness(
      { x: 830, y: 50, z: 240 },
      view(840)
    );
    expect(staleness).toBeGreaterThan(0);
    expect(staleness).toBeLessThan(1);
  });
});

describe("resolution cap, pacing and GPU batching", () => {
  type GpuModule = typeof import("./gpu");
  let gpuModule: GpuModule;

  beforeEach(async () => {
    vi.resetModules();
    gpuModule = await import("./gpu");
    litSurface = await import("./lit-surface");
    clock = 0;
    lamp.wake.mockClear();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(3);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    lamp.listeners.clear();
    lamp.heightPx = 240;
    lamp.nocturne = 0;
    lamp.nocturneAngleDeg = 125;
    lamp.nocturneElevationPx = 66;
    lamp.nocturneGlow = 1.15;
    document.body.replaceChildren();
  });

  const createMockGpu = () => {
    const pass = {
      draw: vi.fn(),
      end: vi.fn(),
      setBindGroup: vi.fn(),
      setPipeline: vi.fn(),
    };
    const encoder = {
      beginRenderPass: vi.fn(() => pass),
      finish: vi.fn(() => ({}) as GPUCommandBuffer),
    };
    const device = {
      createCommandEncoder: vi.fn(() => encoder),
      queue: { submit: vi.fn() },
    } as unknown as GPUDevice;
    const context = {
      getCurrentTexture: vi.fn(() => ({ createView: vi.fn(() => ({})) })),
    } as unknown as GPUCanvasContext;
    return {
      context,
      device,
      encoder,
      gpu: { device, format: "bgra8unorm" as GPUTextureFormat },
      pass,
    };
  };

  it("caps pixelScale at maxPixelScale while keeping uncapped surfaces full", async () => {
    const capped = startSurface({ maxPixelScale: 1.5 });
    const uncapped = startSurface();
    await settle();

    await frame({ x: 50, y: 50 }, PAUSE_MS);

    expect(
      (capped.draw.mock.calls[0]?.[1] as { pixelScale: number } | undefined)
        ?.pixelScale
    ).toBe(1.5);
    expect(
      (uncapped.draw.mock.calls[0]?.[1] as { pixelScale: number } | undefined)
        ?.pixelScale
    ).toBe(3);
  });

  it("ignores local lamp shifts below LIGHT_STEP (2.5 px)", async () => {
    const surface = startSurface();
    await settle();
    await frame({ x: 50, y: 50 }, PAUSE_MS);
    expect(surface.draw).toHaveBeenCalledTimes(1);

    await frame({ x: 52, y: 50 }, PAUSE_MS + 32);
    expect(surface.draw).toHaveBeenCalledTimes(1);

    await frame({ x: 53, y: 50 }, PAUSE_MS + 64);
    expect(surface.draw).toHaveBeenCalledTimes(2);
  });

  it("paces static relighting to 60Hz on 120Hz frames and sleeps once settled", async () => {
    const surface = startSurface();
    await settle();
    // Fade-in completes before PAUSE_MS.
    await frame({ x: 50, y: 50 }, PAUSE_MS);
    expect(surface.draw).toHaveBeenCalledTimes(1);

    // 8ms later with a large lamp move: deferred to next frame and wakes lamp.
    lamp.wake.mockClear();
    await frame({ x: 70, y: 50 }, PAUSE_MS + 8);
    expect(surface.draw).toHaveBeenCalledTimes(1);
    expect(lamp.wake).toHaveBeenCalledTimes(1);

    // 16ms after the previous draw: eligible and draws.
    lamp.wake.mockClear();
    await frame({ x: 70, y: 50 }, PAUSE_MS + 16);
    expect(surface.draw).toHaveBeenCalledTimes(2);

    // Settled 8ms later: staleness < LIGHT_STEP cancels pending work and sleeps.
    lamp.wake.mockClear();
    await frame({ x: 70, y: 50 }, PAUSE_MS + 24);
    expect(surface.draw).toHaveBeenCalledTimes(2);
    expect(lamp.wake).not.toHaveBeenCalled();
  });

  it("does not defer animating or reshaped surfaces on 120Hz frames", async () => {
    let part = 0;
    const animating = startSurface({
      step: () => {
        part += 1;
        return [part];
      },
    });
    let width = 100;
    const element = createElement();
    Object.defineProperty(element, "offsetWidth", { get: () => width });
    const reshaped = startSurface({ element });
    await settle();

    await frame({ x: 50, y: 50 }, PAUSE_MS);
    expect(animating.draw).toHaveBeenCalledTimes(1);
    expect(reshaped.draw).toHaveBeenCalledTimes(1);

    width = 120;
    await frame({ x: 70, y: 50 }, PAUSE_MS + 8);
    expect(animating.draw).toHaveBeenCalledTimes(2);
    expect(reshaped.draw).toHaveBeenCalledTimes(2);
  });

  it("batches multiple surface draws in a frame into one encoder and one queue submit", async () => {
    const mock = createMockGpu();
    const pipeline = {} as GPURenderPipeline;
    const bindGroup = {} as GPUBindGroup;
    const drawIntoMock = () => {
      gpuModule.drawQuad(
        mock.gpu,
        document.createElement("canvas"),
        mock.context,
        pipeline,
        bindGroup,
        { height: 64, width: 64 }
      );
    };

    // Outside a batch, each draw creates and submits its own encoder.
    expect(gpuModule.getFrameEncoder(mock.device)).toBeNull();
    drawIntoMock();
    expect(mock.device.createCommandEncoder).toHaveBeenCalledTimes(1);
    expect(mock.device.queue.submit).toHaveBeenCalledTimes(1);

    // Inside runLitSurface's flushDraws, surfaces share one encoder + submit.
    vi.mocked(mock.device.createCommandEncoder).mockClear();
    vi.mocked(mock.device.queue.submit).mockClear();
    mock.encoder.beginRenderPass.mockClear();

    const first = litSurface.runLitSurface({
      attach: () => Promise.resolve({ destroy: vi.fn() }),
      draw: drawIntoMock,
      element: createElement(0, 0),
      label: "First",
      onReady: vi.fn(),
    });
    const second = litSurface.runLitSurface({
      attach: () => Promise.resolve({ destroy: vi.fn() }),
      draw: drawIntoMock,
      element: createElement(120, 0),
      label: "Second",
      onReady: vi.fn(),
    });
    await settle();

    await frame({ x: 50, y: 50 }, PAUSE_MS);

    expect(mock.encoder.beginRenderPass).toHaveBeenCalledTimes(2);
    expect(mock.device.createCommandEncoder).toHaveBeenCalledTimes(1);
    expect(mock.device.queue.submit).toHaveBeenCalledTimes(1);
    expect(gpuModule.getFrameEncoder(mock.device)).toBeNull();
    first();
    second();
  });

  it("does not poison frameInterval on sub-vsync wake steps or halve budget on normal 60Hz jitter", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(5);
    const surfaces = Array.from({ length: 12 }, () => startSurface());
    await settle();
    const drawsDuring = async (lampX: number, at: number) => {
      const before = surfaces.reduce(
        (sum, { draw }) => sum + draw.mock.calls.length,
        0
      );
      await frame({ x: lampX, y: 50 }, at);
      return (
        surfaces.reduce((sum, { draw }) => sum + draw.mock.calls.length, 0) -
        before
      );
    };

    let time = PAUSE_MS;
    let x = 50;
    const swing = () => (x === 50 ? 70 : 50);
    await drawsDuring(x, time);
    for (let index = 0; index < 80; index += 1) {
      time += 16;
      x = swing();
      // biome-ignore lint/performance/noAwaitInLoops: sequential frame pacing
      await drawsDuring(x, time);
    }
    time += 16;
    x = swing();
    expect(await drawsDuring(x, time)).toBe(12);

    // Simulate an idle sleep (88ms) followed by a 4.1ms sub-vsync wake step,
    // then steady 60Hz frames (~15-17ms): budget must remain intact at 12.
    time += 88;
    x += 20;
    await drawsDuring(x, time);
    time += 4.1;
    x += 20;
    await drawsDuring(x, time);
    for (const dt of [17.4, 15.8, 16.9, 15.2, 16.7]) {
      time += dt;
      x += 20;
      // biome-ignore lint/performance/noAwaitInLoops: sequential frame pacing
      expect(await drawsDuring(x, time)).toBe(12);
    }
  });

  it("keeps relighting moving cards across the desk instead of stalling on distant lightStaleness", async () => {
    let cardLeft = 900;
    const element = createElement(cardLeft, 0);
    element.getBoundingClientRect = () =>
      DOMRect.fromRect({ height: 100, width: 100, x: cardLeft, y: 0 });
    const distantCard = startSurface({ element });
    await settle();

    await frame({ x: 50, y: 50 }, PAUSE_MS);
    expect(distantCard.draw).toHaveBeenCalledTimes(1);

    // A 12px card repulsion move at 900px from the lamp has lightStaleness < 1,
    // yet cardTravel crosses LIGHT_STEP and redraws on a 15ms 60Hz frame.
    cardLeft = 888;
    await frame({ x: 50, y: 50 }, PAUSE_MS + 15);
    expect(distantCard.draw).toHaveBeenCalledTimes(2);
  });

  it("propagates nocturne fields on SurfaceView and redraws visible surfaces when mode or glow changes", async () => {
    const visible = startSurface({ left: 100, top: 80 });
    let shown = 0;
    const covered = startSurface({
      left: 300,
      prominence: () => shown,
      top: 80,
    });
    await settle();

    await frame({ x: 50, y: 50 }, PAUSE_MS);
    expect(visible.draw).toHaveBeenCalledTimes(1);
    expect(covered.draw).toHaveBeenCalledTimes(1);
    const firstView = visible.draw.mock.calls[0]?.[1] as {
      nocturne: number;
      nocturneGlow: number;
      rig: LocalStudioRig;
      viewCenter: { x: number; y: number };
      viewOrigin: { x: number; y: number };
    };
    expect(firstView.nocturne).toBe(0);
    expect(firstView.nocturneGlow).toBe(1.15);
    expect(firstView.viewOrigin).toEqual({ x: 100, y: 80 });
    expect(typeof firstView.viewCenter.x).toBe("number");
    expect(firstView.rig.nocturne).toBe(0);
    expect(firstView.rig.glow).toBe(1.15);
    expect(firstView.rig.scale).toBeCloseTo(1, 4);
    expect(
      Math.hypot(
        firstView.rig.softboxDir.x,
        firstView.rig.softboxDir.y,
        firstView.rig.softboxDir.z
      )
    ).toBeCloseTo(1, 5);

    // Transitioning nocturneMix redraws the visible surface without redrawing a covered card.
    lamp.nocturne = 1;
    await frame({ x: 50, y: 50 }, PAUSE_MS + 32);
    expect(visible.draw).toHaveBeenCalledTimes(2);
    expect(covered.draw).toHaveBeenCalledTimes(1);

    // Changing nocturneGlow marks the visible surface stale immediately.
    lamp.nocturneGlow = 1.6;
    await frame({ x: 50, y: 50 }, PAUSE_MS + 64);
    expect(visible.draw).toHaveBeenCalledTimes(3);

    // Rotating the horizon strip angle immediately redraws visible Nocturne surfaces.
    lamp.nocturneAngleDeg = 160;
    await frame({ x: 50, y: 50 }, PAUSE_MS + 96);
    expect(visible.draw).toHaveBeenCalledTimes(4);

    // Steady Nocturne frame does not redraw.
    await frame({ x: 50, y: 50 }, PAUSE_MS + 128);
    expect(visible.draw).toHaveBeenCalledTimes(4);

    // Revealing the covered surface immediately catches it up to Nocturne.
    shown = 1;
    await frame({ x: 50, y: 50 }, PAUSE_MS + 160);
    expect(covered.draw).toHaveBeenCalledTimes(2);

    lamp.nocturne = 0;
    lamp.nocturneAngleDeg = 125;
    lamp.nocturneGlow = 1.15;
  });

  it("affine-projects StudioRig strip endpoints and softboxDir for rotated, scaled cards", async () => {
    const element = createElement(200, 100);
    element.style.transform = "rotate(90deg) scale(2)";
    // Center of rect at (250, 150) with 200x200 bounding box.
    element.getBoundingClientRect = () =>
      DOMRect.fromRect({ height: 200, width: 200, x: 150, y: 50 });

    const rotated = startSurface({ element });
    await settle();
    lamp.nocturne = 1;
    await frame({ x: 350, y: 150 }, PAUSE_MS);

    const view = rotated.draw.mock.calls[0]?.[1] as {
      rig: LocalStudioRig;
    };
    expect(view.rig.scale).toBeCloseTo(2, 4);
    expect(view.rig.stripA.z).toBeCloseTo(66 / 2, 4);
    expect(view.rig.stripB.z).toBeCloseTo(66 / 2, 4);
    // Point lamp at (350, 150) is +100 screen-x from center (250, 150);
    // under rotate(90deg) scale(2), screen +x is local -y at half length -> (50, 0).
    expect(view.rig.pointLamp.x).toBeCloseTo(50, 3);
    expect(view.rig.pointLamp.y).toBeCloseTo(0, 3);
    expect(view.rig.pointLamp.z).toBeCloseTo(120, 3);
    // Softbox direction stays normalized and rotated into local space.
    expect(
      Math.hypot(
        view.rig.softboxDir.x,
        view.rig.softboxDir.y,
        view.rig.softboxDir.z
      )
    ).toBeCloseTo(1, 5);
    expect(view.rig.softboxDir.x).toBeLessThan(0);
    expect(view.rig.softboxDir.y).toBeGreaterThan(0);
    expect(view.rig.softboxDir.z).toBeGreaterThan(0);
  });
});
