import { afterEach, describe, expect, it, vi } from "vitest";
import { createTransformCache } from "./lamp-shadows";
import { getLampShadowClaim, setClaimedLampShadow } from "./lit-shadow";
import { runLampSprite } from "./lit-sprite";

const lamp = vi.hoisted(() => ({
  listeners: new Set<
    (
      position: { x: number; y: number },
      time: number
    ) => (() => void) | undefined
  >(),
  wake: vi.fn(),
}));
vi.mock("./desk-lamp", () => ({
  getFrameTransformCache: () => createTransformCache(),
  subscribeLamp: (
    listener: (
      position: { x: number; y: number },
      time: number
    ) => (() => void) | undefined
  ) => {
    lamp.listeners.add(listener);
    return () => lamp.listeners.delete(listener);
  },
  wakeLamp: lamp.wake,
}));

const SHADOW = {
  blur: 4,
  contact: { blur: 3, opacity: 0.2 },
  opacity: 0.2,
  x: 4,
  y: 5,
};
const cleanups: (() => void)[] = [];
let time = 0;

const sprite = (
  x = 0,
  outline: Parameters<typeof runLampSprite>[0]["outline"] = { radius: 4 }
) => {
  const caster = document.createElement("div");
  Object.defineProperties(caster, {
    offsetHeight: { configurable: true, value: 80 },
    offsetWidth: { configurable: true, value: 100 },
  });
  caster.getBoundingClientRect = () =>
    DOMRect.fromRect({ height: 80, width: 100, x, y: 0 });
  const canvas = document.createElement("canvas");
  const fill = vi.fn();
  const context: Partial<CanvasRenderingContext2D> = {
    beginPath: vi.fn(),
    clearRect: vi.fn(),
    fill,
    restore: vi.fn(),
    roundRect: vi.fn(),
    save: vi.fn(),
    scale: vi.fn(),
    translate: vi.fn(),
  };
  vi.spyOn(canvas, "getContext").mockReturnValue(
    context as CanvasRenderingContext2D
  );
  cleanups.push(runLampSprite({ canvas, caster, inside: false, outline }));
  return { canvas, caster, context, fill };
};

const frame = (
  casters: HTMLElement[],
  shadow: (typeof SHADOW & { nocturne?: number }) | null = SHADOW
) => {
  time += 16;
  const writes = [...lamp.listeners].map((listener) =>
    listener({ x: 0, y: 0 }, time)
  );
  // The room may read after the sprite: all claims must arrive before writes.
  for (const caster of casters) {
    setClaimedLampShadow(caster, shadow);
  }
  for (const write of writes) {
    write?.();
  }
};

afterEach(() => {
  for (const stop of cleanups.splice(0)) {
    stop();
  }
  lamp.wake.mockClear();
  vi.restoreAllMocks();
});

/** A child box of the caster, as a print or its label tab. */
const addBox = (
  caster: HTMLElement,
  box: { height: number; left: number; top: number; width: number },
  [topLeft, topRight, bottomRight, bottomLeft]: number[]
) => {
  const child = document.createElement("div");
  child.style.borderTopLeftRadius = `${topLeft}px`;
  child.style.borderTopRightRadius = `${topRight}px`;
  child.style.borderBottomRightRadius = `${bottomRight}px`;
  child.style.borderBottomLeftRadius = `${bottomLeft}px`;
  Object.defineProperties(child, {
    offsetHeight: { value: box.height },
    offsetLeft: { value: box.left },
    offsetTop: { value: box.top },
    offsetWidth: { value: box.width },
  });
  caster.append(child);
};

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
    time += 16;
    const planeWrites = [...lamp.listeners].map((listener) =>
      listener({ x: 0, y: 0 }, time)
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
    time += 16;
    const resumeWrites = [...lamp.listeners].map((listener) =>
      listener({ x: 0, y: 0 }, time)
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
