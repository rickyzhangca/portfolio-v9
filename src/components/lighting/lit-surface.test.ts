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
});
