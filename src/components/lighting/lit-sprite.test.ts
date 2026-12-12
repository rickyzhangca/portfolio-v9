import { afterEach, describe, expect, it, vi } from "vitest";
import { getLampShadowClaim } from "./lit-shadow";
import {
  addBox,
  cleanups,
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
  it("joins a print and its label tab into one outline", () => {
    const { caster, canvas, context } = sprite(0, "boxes");
    // Attached, so the children's corners resolve.
    document.body.append(caster);
    cleanups.push(() => caster.remove());
    caster.append(document.createElement("canvas"));
    addBox(caster, { height: 60, left: 0, top: 0, width: 100 }, [4, 4, 4, 4]);
    addBox(caster, { height: 20, left: 0, top: 55, width: 40 }, [0, 0, 4, 4]);
    frame([caster]);
    // Both boxes in one path, under the union's bounds, filled once.
    expect(context.roundRect).toHaveBeenCalledTimes(2);
    expect(context.roundRect).toHaveBeenCalledWith(0, 55, 40, 20, [0, 0, 4, 4]);
    expect(context.fill).toHaveBeenCalledTimes(1);
    expect(Number.parseFloat(canvas.style.height)).toBeGreaterThan(75);
  });

  it("draws one bounded bitmap, then only moves it during a lamp sweep", () => {
    const { canvas, caster, fill } = sprite();
    frame([caster]);
    expect(getLampShadowClaim(caster)?.ready).toBe(true);
    expect(canvas.style.opacity).toBe("0");
    expect(canvas.width).toBeLessThan(80);
    expect(canvas.height).toBeLessThan(70);
    frame([caster]);
    expect(Number(canvas.style.opacity)).toBeGreaterThan(0);
    const first = canvas.style.transform;
    frame([caster], { ...SHADOW, blur: 4.5, x: 12 });
    expect(canvas.style.transform).not.toBe(first);
    expect(fill).toHaveBeenCalledTimes(1);
    frame([caster], { ...SHADOW, blur: 9 });
    expect(fill).toHaveBeenCalledTimes(2);
  });

  it("keeps the lamp awake until queued outlines have all handed over", () => {
    const sprites = Array.from({ length: 10 }, () => sprite());
    const casters = sprites.map(({ caster }) => caster);
    frame(casters);
    expect(
      sprites.filter(({ fill }) => fill.mock.calls.length > 0)
    ).toHaveLength(4);
    expect(lamp.wake).toHaveBeenCalled();
    frame(casters);
    frame(casters);
    frame(casters);
    expect(
      sprites.every(({ canvas }) => Number(canvas.style.opacity) > 0)
    ).toBe(true);
  });

  it("hides during filter fallback and cleanup, then redraws changed geometry", () => {
    const { canvas, caster, fill } = sprite();
    frame([caster]);
    frame([caster]);
    frame([caster], null);
    expect(canvas.style.opacity).toBe("0");
    Object.defineProperty(caster, "offsetWidth", { value: 150 });
    frame([caster]);
    expect(fill).toHaveBeenCalledTimes(2);
    expect(Number(canvas.style.opacity)).toBeGreaterThan(0);
    cleanups.pop()?.();
    expect(canvas.style.opacity).toBe("0");
    expect(getLampShadowClaim(caster)).toBeUndefined();
  });

  it("culls off-screen casters before transform reads or drawing", () => {
    const { caster, fill } = sprite(-1000);
    const style = vi.spyOn(window, "getComputedStyle");
    frame([caster]);
    expect(style).not.toHaveBeenCalled();
    expect(fill).not.toHaveBeenCalled();
  });
});
