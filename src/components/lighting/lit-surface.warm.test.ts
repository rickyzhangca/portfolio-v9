import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createElement,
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
});
