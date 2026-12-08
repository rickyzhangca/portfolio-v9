import {
  getEffectiveLampHeight,
  getLampIntensity,
  getLampPointer,
  getNocturneMix,
  getStudioRig,
  subscribeLamp,
} from "@/components/lighting/desk-lamp";
import foldsUrl from "@/assets/swag/bag-wrinkles.png";
import {
  BAG_WIDTH,
  type BagSimulation,
  createBagSimulation,
  getVisibleBagStickers,
} from "@/lib/swag-bag";
import {
  type BagLight,
  type BagPrint,
  createSwagBagRenderer,
  type SwagBagRenderer,
} from "./swag-bag-renderer";

/** Daylight with no lamp: a window high to the upper left. */
const STATIC_KEY = { x: -260, y: -340, z: 900 } as const;
const DAY_KEY_COLOR = [1, 0.99, 0.97] as const;
const LAMP_KEY_COLOR = [1.06, 1, 0.92] as const;
const NOCTURNE_KEY_COLOR = [0.95, 0.98, 1.08] as const;
/** Diffuse fill by day, as the shader had it built in. */
const DAY_AMBIENT = [0.34, 0.34, 0.34] as const;
/**
 * The room at night. The foil is a mirror: lit by so little it went as dark
 * as the ink on it, so the bag keeps a little more of the room.
 */
const NOCTURNE_ENV = 0.24;
const NOCTURNE_TINT = [0.86, 0.91, 1] as const;
/**
 * The stickers' fill at night. The same stickers leave the bag as DOM images
 * dimmed only to 84% (`swag-image.tsx`), so the window keeps them near that
 * (about 80% in sRGB through the film): at the studio rig's fill they sat at
 * half the brightness of the ones outside and jumped as they came out.
 */
const NOCTURNE_AMBIENT = [0.49, 0.495, 0.5] as const;
const NO_STRIP = {
  a: { x: 0, y: 0, z: 1 },
  b: { x: 1, y: 0, z: 1 },
  glow: 0,
  night: 0,
  scale: 1,
} as const;
const NO_LOOK = [1, 1, 1, 0] as const;
const MAX_PIXEL_SCALE = 3;
/** As baked by `tools/blender/swag-bag-wrinkles.py`. */
const FOLD_CELL = 1.5;
const FOLD_LEVELS = 40;
/** Resolution changes smaller than this keep the current backing store. */
const PIXEL_SCALE_HYSTERESIS = 0.12;
/** Keep reading the bag's motion this long after release: it springs into place. */
const DRAG_TAIL_MS = 500;
const ACCELERATION_SMOOTHING = 0.35;
const ZOOM_SETTLE_MS = 160;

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

const loadImage = async (src: string) => {
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  await image.decode();
  return image;
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const mix3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)] as const;

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Runs the swag bag: loads its stickers, simulates the film and the pile,
 * and draws it with WebGL2 whenever something moved or the light changed.
 * It sleeps once everything settles. Rejects where WebGL2 is unavailable.
 */
export const startSwagBag = async ({
  canvas,
  isOpen,
  onLost,
  onReady,
  print,
  root,
  srcs,
}: SwagBagOptions): Promise<SwagBagController> => {
  const [foldImage, ...images] = await Promise.all([
    loadImage(foldsUrl),
    ...srcs.map(loadImage),
  ]);
  if (!foldImage) {
    throw new Error("Folds unavailable");
  }
  const aspects = images.map((image) =>
    image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1
  );
  const renderer: SwagBagRenderer | null = createSwagBagRenderer(
    canvas,
    images,
    aspects,
    print,
    { cell: FOLD_CELL, image: foldImage, levels: FOLD_LEVELS }
  );
  if (!renderer) {
    throw new Error("WebGL2 unavailable");
  }
  const simulation: BagSimulation = createBagSimulation(aspects, {
    open: isOpen,
  });
  const reducedMotion = prefersReducedMotion();

  let destroyed = false;
  let frame = 0;
  let lastTime = 0;
  let pixelScale = 0;
  let isStale = true;
  let isReady = false;
  let isLampOn = false;
  let unsubscribeLamp: (() => void) | null = null;

  let back: HTMLCanvasElement | null = null;
  let isPressed = false;
  let pointer: { x: number; y: number } | null = null;
  let dragUntil = 0;
  let lastWorld: { x: number; y: number } | null = null;
  let lastVelocity = { x: 0, y: 0 };
  let acceleration = { x: 0, y: 0 };
  const world =
    root.closest<HTMLElement>(".react-transform-component") ??
    root.ownerDocument.body;

  const measure = () => {
    const rect = root.getBoundingClientRect();
    return { rect, scale: rect.width > 0 ? rect.width / BAG_WIDTH : 1 };
  };

  const isOnScreen = (rect: DOMRect) =>
    rect.right > 0 &&
    rect.bottom > 0 &&
    rect.left < window.innerWidth &&
    rect.top < window.innerHeight;

  const computeLight = (rect: DOMRect, scale: number): BagLight => {
    const intensity = isLampOn ? getLampIntensity() : 0;
    if (intensity <= 0) {
      return {
        ambient: DAY_AMBIENT,
        env: 1,
        envTint: [1, 1, 1],
        keyColor: DAY_KEY_COLOR,
        keyPosition: STATIC_KEY,
        look: NO_LOOK,
        strip: NO_STRIP,
      };
    }
    const night = getNocturneMix();
    const lamp = getLampPointer();
    const { horizon, nocturneGlow, renderPass, stripTint } = getStudioRig();
    const lampKey = {
      x: (lamp.x - rect.left) / scale,
      y: (lamp.y - rect.top) / scale,
      z: getEffectiveLampHeight() / scale,
    };
    const stripKey = {
      x: (horizon.cx - rect.left) / scale,
      y: (horizon.cy - rect.top) / scale,
      z: horizon.z / scale,
    };
    const lit = {
      x: mix(lampKey.x, stripKey.x, night),
      y: mix(lampKey.y, stripKey.y, night),
      z: mix(lampKey.z, stripKey.z, night),
    };
    const tint = [stripTint.x, stripTint.y, stripTint.z];
    const nightColor = NOCTURNE_KEY_COLOR.map(
      (channel, index) =>
        channel * (tint[index] ?? 1) * (0.6 + 0.4 * nocturneGlow)
    ) as unknown as readonly [number, number, number];
    return {
      ambient: mix3(DAY_AMBIENT, NOCTURNE_AMBIENT, night),
      env: mix(1, NOCTURNE_ENV, night),
      envTint: mix3([1, 1, 1], NOCTURNE_TINT, night),
      keyColor: mix3(
        DAY_KEY_COLOR,
        mix3(LAMP_KEY_COLOR, nightColor, night),
        intensity
      ),
      look: [stripTint.x, stripTint.y, stripTint.z, renderPass],
      keyPosition: {
        x: mix(STATIC_KEY.x, lit.x, intensity),
        y: mix(STATIC_KEY.y, lit.y, intensity),
        z: mix(STATIC_KEY.z, lit.z, intensity),
      },
      strip: {
        a: {
          x: (horizon.ax - rect.left) / scale,
          y: (horizon.ay - rect.top) / scale,
          z: horizon.z / scale,
        },
        b: {
          x: (horizon.bx - rect.left) / scale,
          y: (horizon.by - rect.top) / scale,
          z: horizon.z / scale,
        },
        glow: nocturneGlow,
        night: night * intensity,
        scale,
      },
    };
  };

  const pickPixelScale = (scale: number) => {
    const target = Math.min(
      MAX_PIXEL_SCALE,
      Math.max(1, Math.round(scale * (window.devicePixelRatio || 1) * 4) / 4)
    );
    if (
      pixelScale === 0 ||
      Math.abs(target - pixelScale) / pixelScale > PIXEL_SCALE_HYSTERESIS
    ) {
      pixelScale = target;
    }
    return pixelScale;
  };

  let hasReportedLoss = false;
  const draw = () => {
    if (destroyed) {
      return;
    }
    if (renderer.isLost()) {
      if (!hasReportedLoss) {
        hasReportedLoss = true;
        onLost();
      }
      return;
    }
    const { rect, scale } = measure();
    if (!isOnScreen(rect) && isReady) {
      isStale = true;
      return;
    }
    isStale = false;
    renderer.render({
      back,
      film: simulation.film,
      fill: simulation.fill,
      finger: simulation.finger,
      light: computeLight(rect, scale),
      pixelScale: pickPixelScale(scale),
      stickers: getVisibleBagStickers(simulation.stickers),
      stickersVersion: simulation.stickersVersion,
      zipProfile: simulation.zipProfile,
    });
    if (!isReady) {
      isReady = true;
      onReady();
    }
  };

  /** The bag's own acceleration on the desk while it is dragged or springs home. */
  const sampleDrag = (time: number, dt: number) => {
    if (time > dragUntil) {
      lastWorld = null;
      return;
    }
    const rect = root.getBoundingClientRect();
    const worldRect = world.getBoundingClientRect();
    const scale = rect.width > 0 ? rect.width / BAG_WIDTH : 1;
    const position = {
      x: (rect.left - worldRect.left) / scale,
      y: (rect.top - worldRect.top) / scale,
    };
    if (lastWorld && dt > 0) {
      const velocity = {
        x: (position.x - lastWorld.x) / dt,
        y: (position.y - lastWorld.y) / dt,
      };
      acceleration = {
        x: mix(
          acceleration.x,
          (velocity.x - lastVelocity.x) / dt,
          ACCELERATION_SMOOTHING
        ),
        y: mix(
          acceleration.y,
          (velocity.y - lastVelocity.y) / dt,
          ACCELERATION_SMOOTHING
        ),
      };
      lastVelocity = velocity;
      simulation.setAcceleration(acceleration.x, acceleration.y);
    } else {
      lastVelocity = { x: 0, y: 0 };
      acceleration = { x: 0, y: 0 };
    }
    lastWorld = position;
  };

  const tick = (time: number) => {
    frame = 0;
    if (destroyed) {
      return;
    }
    const dt = lastTime ? (time - lastTime) / 1000 : 1 / 60;
    lastTime = time;
    sampleDrag(time, dt);
    simulation.step(dt);
    draw();
    if (simulation.isActive() || time < dragUntil) {
      wake();
    } else {
      lastTime = 0;
    }
  };

  function wake() {
    if (!(frame || destroyed)) {
      frame = requestAnimationFrame(tick);
    }
  }

  const toLocal = (event: PointerEvent) => {
    const { rect, scale } = measure();
    return {
      x: (event.clientX - rect.left) / scale,
      y: (event.clientY - rect.top) / scale,
    };
  };

  // Only a press dents the film: a hovering pointer leaves the bag alone,
  // and the pressed fingertip follows the pointer while it is held.
  const fingerTarget = () => (isPressed && !reducedMotion ? 1 : 0);

  const handlePointerMove = (event: PointerEvent) => {
    if (!isPressed) {
      return;
    }
    pointer = toLocal(event);
    simulation.setFinger(pointer.x, pointer.y, fingerTarget());
    wake();
  };

  const handlePointerDown = (event: PointerEvent) => {
    isPressed = true;
    pointer = toLocal(event);
    simulation.setFinger(pointer.x, pointer.y, fingerTarget());
    dragUntil = Number.POSITIVE_INFINITY;
    lastWorld = null;
    window.addEventListener("pointermove", handlePointerMove, true);
    window.addEventListener("pointerup", handlePointerUp, true);
    window.addEventListener("pointercancel", handlePointerUp, true);
    wake();
  };

  function handlePointerUp() {
    isPressed = false;
    window.removeEventListener("pointermove", handlePointerMove, true);
    window.removeEventListener("pointerup", handlePointerUp, true);
    window.removeEventListener("pointercancel", handlePointerUp, true);
    dragUntil = performance.now() + DRAG_TAIL_MS;
    if (pointer) {
      simulation.setFinger(pointer.x, pointer.y, fingerTarget());
    }
    wake();
  }

  // A zoom changes how many device px the bag covers: redraw once it settles.
  let zoomTimer = 0;
  const handleWheel = () => {
    window.clearTimeout(zoomTimer);
    zoomTimer = window.setTimeout(() => {
      const before = pixelScale;
      if (pickPixelScale(measure().scale) !== before) {
        wake();
      }
    }, ZOOM_SETTLE_MS);
  };

  const visibility =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries) => {
          if (entries.some((entry) => entry.isIntersecting) && isStale) {
            wake();
          }
        });
  visibility?.observe(root);

  root.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("wheel", handleWheel, { passive: true });

  draw();

  return {
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(zoomTimer);
      unsubscribeLamp?.();
      visibility?.disconnect();
      root.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("pointermove", handlePointerMove, true);
      window.removeEventListener("pointerup", handlePointerUp, true);
      window.removeEventListener("pointercancel", handlePointerUp, true);
      renderer.destroy();
    },
    setBackCanvas: (next) => {
      if (next === back) {
        return;
      }
      back?.getContext("2d")?.clearRect(0, 0, back.width, back.height);
      back = next;
      isStale = true;
      draw();
    },
    setLamp: (isOn) => {
      if (isOn === isLampOn) {
        return;
      }
      isLampOn = isOn;
      unsubscribeLamp?.();
      unsubscribeLamp = null;
      if (isOn) {
        // The lamp's own frame: redraw with it unless our loop is about to.
        unsubscribeLamp = subscribeLamp(() => {
          if (!frame) {
            draw();
          }
        });
      }
      wake();
    },
    setOpen: (next) => {
      simulation.setOpen(next, { immediate: reducedMotion });
      wake();
    },
    setPeek: (next) => {
      simulation.setPeek(next);
      wake();
    },
  };
};
