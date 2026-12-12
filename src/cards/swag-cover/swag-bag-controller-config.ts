import type { BagPrint } from "./swag-bag-renderer";

/** Daylight with no lamp: a window high to the upper left. */
export const STATIC_KEY = { x: -260, y: -340, z: 900 } as const;
export const DAY_KEY_COLOR = [1, 0.99, 0.97] as const;
export const LAMP_KEY_COLOR = [1.06, 1, 0.92] as const;
export const NOCTURNE_KEY_COLOR = [0.95, 0.98, 1.08] as const;
/** Diffuse fill by day, as the shader had it built in. */
export const DAY_AMBIENT = [0.34, 0.34, 0.34] as const;
/**
 * The room at night. The foil is a mirror: lit by so little it went as dark
 * as the ink on it, so the bag keeps a little more of the room.
 */
export const NOCTURNE_ENV = 0.24;
export const NOCTURNE_TINT = [0.86, 0.91, 1] as const;
/**
 * The stickers' fill at night. The same stickers leave the bag as DOM images
 * dimmed only to 84% (`swag-image.tsx`), so the window keeps them near that
 * (about 80% in sRGB through the film): at the studio rig's fill they sat at
 * half the brightness of the ones outside and jumped as they came out.
 */
export const NOCTURNE_AMBIENT = [0.49, 0.495, 0.5] as const;
export const NO_STRIP = {
  a: { x: 0, y: 0, z: 1 },
  b: { x: 1, y: 0, z: 1 },
  glow: 0,
  night: 0,
  scale: 1,
} as const;
export const NO_LOOK = [1, 1, 1, 0] as const;
export const MAX_PIXEL_SCALE = 3;
/** As baked by `tools/blender/swag-bag-wrinkles.py`. */
export const FOLD_CELL = 1.5;
export const FOLD_LEVELS = 40;
/** Resolution changes smaller than this keep the current backing store. */
export const PIXEL_SCALE_HYSTERESIS = 0.12;
/** Keep reading the bag's motion this long after release: it springs into place. */
export const DRAG_TAIL_MS = 500;
export const ACCELERATION_SMOOTHING = 0.35;
export const ZOOM_SETTLE_MS = 160;

export interface SwagBagOptions {
  canvas: HTMLCanvasElement;
  isOpen: boolean;
  /** The GPU dropped the context: show the DOM bag instead. */
  onLost: () => void;
  onReady: () => void;
  print: BagPrint;
  /** The element the bag covers; it is measured and listens for the pointer. */
  root: HTMLElement;
  /** Pictures the pile may show in the window: text-free stickers only. */
  srcs: readonly string[];
}

export interface SwagBagController {
  destroy: () => void;
  /** The canvas under the loose stickers, for the strip above the zip. */
  setBackCanvas: (canvas: HTMLCanvasElement | null) => void;
  setLamp: (isOn: boolean) => void;
  setOpen: (isOpen: boolean) => void;
  setPeek: (isPeeking: boolean) => void;
}

export const loadImage = async (src: string) => {
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  await image.decode();
  return image;
};

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const mix3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)] as const;

export const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const isOnScreen = (rect: DOMRect) =>
  rect.right > 0 &&
  rect.bottom > 0 &&
  rect.left < window.innerWidth &&
  rect.top < window.innerHeight;

/** The backing-store scale for a bag `scale` times its design size. */
export const choosePixelScale = (pixelScale: number, scale: number) => {
  const target = Math.min(
    MAX_PIXEL_SCALE,
    Math.max(1, Math.round(scale * (window.devicePixelRatio || 1) * 4) / 4)
  );
  if (
    pixelScale === 0 ||
    Math.abs(target - pixelScale) / pixelScale > PIXEL_SCALE_HYSTERESIS
  ) {
    return target;
  }
  return pixelScale;
};
