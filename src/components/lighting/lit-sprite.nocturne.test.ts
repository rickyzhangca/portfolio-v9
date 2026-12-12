import { afterEach, describe, expect, it, vi } from "vitest";
import { getLampShadowClaim, setClaimedLampShadow } from "./lit-shadow";
import {
  cleanups,
  clock,
  frame,
  SHADOW,
  sprite,
} from "./lit-sprite-test-helpers";
import { lamp } from "./lit-sprite-test-lamp";

vi.mock(
  "./desk-lamp",
  async () => (await import("./lit-sprite-test-lamp")).deskLampMock
);

afterEach(() => {
  for (const stop of cleanups.splice(0)) {
    stop();
  }
  lamp.wake.mockClear();
  vi.restoreAllMocks();
});

describe("paper shadow sprites", () => {
  it("defers bitmap redraw while the caster is actively scaling, then redraws at rest", () => {
    const { caster, fill } = sprite();
    document.body.appendChild(caster);
    try {
      caster.style.scale = "0.67";
      frame([caster]);
      expect(fill).toHaveBeenCalledTimes(1);

      // Mid-flight scale changes cross ZOOM_DRIFT but should not redraw while still scaling.
      caster.style.scale = "0.85";
      frame([caster]);
      caster.style.scale = "1";
      frame([caster]);
      expect(fill).toHaveBeenCalledTimes(1);
      expect(lamp.wake).toHaveBeenCalled();

      // Once scale holds steady on the next frame, redraw once at the settled scale.
      frame([caster]);
      expect(fill).toHaveBeenCalledTimes(2);
    } finally {
      caster.remove();
    }
  });

  it("skips layout, style and drawing while DeskShadowPlane owns the caster, then resumes on hand-back", () => {
    const { canvas, caster, fill } = sprite();
    const boundsSpy = vi.spyOn(caster, "getBoundingClientRect");
    const styleSpy = vi.spyOn(window, "getComputedStyle");

    // Simulate "early" phase marking the caster plane-owned before sprite runs.
    setClaimedLampShadow(caster, null, true);
    clock.time += 16;
    const planeWrites = [...lamp.listeners].map((listener) =>
      listener({ x: 0, y: 0 }, clock.time)
    );
    for (const write of planeWrites) {
      write?.();
    }
    expect(boundsSpy).not.toHaveBeenCalled();
    expect(styleSpy).not.toHaveBeenCalled();
    expect(fill).not.toHaveBeenCalled();
    expect(canvas.style.opacity).toBe("0");

    // Flip planeOwned back to false (e.g. folder expands above DOF backdrop).
    setClaimedLampShadow(caster, SHADOW, false);
    clock.time += 16;
    const resumeWrites = [...lamp.listeners].map((listener) =>
      listener({ x: 0, y: 0 }, clock.time)
    );
    for (const write of resumeWrites) {
      write?.();
    }
    expect(boundsSpy).toHaveBeenCalled();
    expect(fill).toHaveBeenCalledTimes(1);
    expect(getLampShadowClaim(caster)?.ready).toBe(true);

    // Next frame displays the drawn sprite cleanly.
    frame([caster]);
    expect(Number(canvas.style.opacity)).toBeGreaterThan(0);
  });

  it("redraws the sprite bitmap in deep obsidian tint and Nocturne depth when entering Nocturne mode", () => {
    const { canvas, caster, context, fill } = sprite();
    frame([caster], SHADOW);
    expect(fill).toHaveBeenCalledTimes(1);
    expect(context.shadowColor).toBe("rgb(28 36 59)");

    frame([caster], SHADOW);
    const lampOpacity = Number(canvas.style.opacity);
    expect(lampOpacity).toBeCloseTo(0.2 * 1.16, 3);

    // Entering Nocturne mode redraws the outline bitmap in rgb(2 4 8) and
    // raises shadow depth to 1.55x (matching DeskShadowPlane & lampShadowFilter).
    frame([caster], { ...SHADOW, nocturne: 1, opacity: 0.4, x: 38 });
    expect(fill).toHaveBeenCalledTimes(2);
    expect(context.shadowColor).toBe("rgb(2 4 8)");
    expect(context.fillStyle).toBe("rgb(2 4 8)");
    expect(Number(canvas.style.opacity)).toBeCloseTo(0.4 * 1.55, 3);
  });
});
