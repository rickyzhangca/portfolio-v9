import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalStudioRig } from "./lighting-rig";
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
