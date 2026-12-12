import { subscribeLamp } from "@/components/lighting/desk-lamp";
import { BAG_WIDTH, getVisibleBagStickers } from "@/lib/swag-bag";
import {
  isOnScreen,
  prefersReducedMotion,
  type SwagBagController,
  type SwagBagOptions,
  ZOOM_SETTLE_MS,
} from "./swag-bag-controller-config";
import { choosePixelScale } from "./swag-bag-controller-config";
import { computeLight } from "./swag-bag-controller-light";
import { prepareBag } from "./swag-bag-controller-prepare";
import { createBagPointer } from "./swag-bag-controller-pointer";

export type {
  SwagBagController,
  SwagBagOptions,
} from "./swag-bag-controller-config";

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
  const { renderer, simulation } = await prepareBag(
    canvas,
    srcs,
    print,
    isOpen
  );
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
  const measure = () => {
    const rect = root.getBoundingClientRect();
    return { rect, scale: rect.width > 0 ? rect.width / BAG_WIDTH : 1 };
  };

  const pickPixelScale = (scale: number) => {
    pixelScale = choosePixelScale(pixelScale, scale);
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
      light: computeLight(isLampOn, rect, scale),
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

  const tick = (time: number) => {
    frame = 0;
    if (destroyed) {
      return;
    }
    const dt = lastTime ? (time - lastTime) / 1000 : 1 / 60;
    lastTime = time;
    pointer.sampleDrag(time, dt);
    simulation.step(dt);
    draw();
    if (simulation.isActive() || pointer.isDragging(time)) {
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

  const pointer = createBagPointer({
    measure,
    reducedMotion,
    root,
    simulation,
    wake,
  });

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
  window.addEventListener("wheel", handleWheel, { passive: true });

  draw();

  return {
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(zoomTimer);
      unsubscribeLamp?.();
      visibility?.disconnect();
      pointer.destroy();
      window.removeEventListener("wheel", handleWheel);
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
