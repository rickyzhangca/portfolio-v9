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

describe("resolution cap, pacing and GPU batching", () => {
  beforeEach(async () => {
    vi.resetModules();
    await import("./gpu");
    ctx.litSurface = await import("./lit-surface");
    ctx.clock = 0;
    lamp.wake.mockClear();
    vi.spyOn(performance, "now").mockImplementation(() => ctx.clock);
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
});
