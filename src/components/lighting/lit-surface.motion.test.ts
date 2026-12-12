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

describe("motion resolution", () => {
  beforeEach(async () => {
    vi.resetModules();
    ctx.litSurface = await import("./lit-surface");
    ctx.clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => ctx.clock);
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
