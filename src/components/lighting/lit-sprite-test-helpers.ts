import { vi } from "vitest";
import { lamp } from "./lit-sprite-test-lamp";
import { setClaimedLampShadow } from "./lit-shadow";
import { runLampSprite } from "./lit-sprite";

export const SHADOW = {
  blur: 4,
  contact: { blur: 3, opacity: 0.2 },
  opacity: 0.2,
  x: 4,
  y: 5,
};
export const cleanups: (() => void)[] = [];
export const clock = { time: 0 };

export const sprite = (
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

export const frame = (
  casters: HTMLElement[],
  shadow: (typeof SHADOW & { nocturne?: number }) | null = SHADOW
) => {
  clock.time += 16;
  const writes = [...lamp.listeners].map((listener) =>
    listener({ x: 0, y: 0 }, clock.time)
  );
  // The room may read after the sprite: all claims must arrive before writes.
  for (const caster of casters) {
    setClaimedLampShadow(caster, shadow);
  }
  for (const write of writes) {
    write?.();
  }
};

/** A child box of the caster, as a print or its label tab. */
export const addBox = (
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
