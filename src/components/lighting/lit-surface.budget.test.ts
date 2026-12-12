import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ctx,
  frame,
  PAUSE_MS,
  settle,
  startSurface,
} from "./lit-surface-test-helpers";
import { lamp } from "./lit-surface-test-lamp";

vi.mock(
  "./desk-lamp",
  async () => (await import("./lit-surface-test-lamp")).deskLampMock
);

describe("runLitSurface", () => {
  beforeEach(async () => {
    // The draw budget is module state; every test starts from a fresh one.
    vi.resetModules();
    ctx.litSurface = await import("./lit-surface");
    ctx.clock = 0;
    lamp.hidden = false;
    lamp.wake.mockClear();
    vi.spyOn(performance, "now").mockImplementation(() => ctx.clock);
    // Each 100 px surface fills 500 x 500 backing pixels, so the starting
    // budget of a million pixels draws four of them a frame.
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    lamp.listeners.clear();
    document.body.replaceChildren();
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

describe("lightStaleness", () => {
  beforeEach(async () => {
    ctx.litSurface = await import("./lit-surface");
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
    expect(
      ctx.litSurface.lightStaleness({ x: 40, y: 50, z: 240 }, view(50))
    ).toBe(10);
  });

  it("discounts the same travel across the desk", () => {
    const staleness = ctx.litSurface.lightStaleness(
      { x: 830, y: 50, z: 240 },
      view(840)
    );
    expect(staleness).toBeGreaterThan(0);
    expect(staleness).toBeLessThan(1);
  });
});
