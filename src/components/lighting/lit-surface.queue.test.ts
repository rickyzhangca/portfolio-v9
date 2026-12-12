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
});
