import {
  type GlassView,
  getGlassEngine,
} from "@/components/liquid-glass/engine";
import type { Size } from "@/lib/time-machine";
import { MAX_SAMPLE_WIDTH } from "./room-button-glass-constants";
import type {
  RoomGlassButtonId,
  RoomGlassScene,
} from "./room-button-glass-types";

interface CachedSample {
  canvas: HTMLCanvasElement;
  height: number;
  src: string;
  width: number;
}

const sampleCache = new WeakMap<HTMLImageElement, CachedSample>();

export const getSampleSource = (image: HTMLImageElement): CanvasImageSource => {
  if (image.naturalWidth <= MAX_SAMPLE_WIDTH) {
    return image;
  }
  const src = image.currentSrc || image.src;
  const cached = sampleCache.get(image);
  if (
    cached &&
    cached.src === src &&
    cached.width === image.naturalWidth &&
    cached.height === image.naturalHeight
  ) {
    return cached.canvas;
  }
  const scale = MAX_SAMPLE_WIDTH / image.naturalWidth;
  const canvas = document.createElement("canvas");
  canvas.width = MAX_SAMPLE_WIDTH;
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return image;
  }
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  sampleCache.set(image, {
    canvas,
    height: image.naturalHeight,
    src,
    width: image.naturalWidth,
  });
  return canvas;
};

export const createRoomGlassScene = (
  windowCount: number,
  viewport: Size,
  deskColor: string
): RoomGlassScene => {
  const views = new Map<RoomGlassButtonId, GlassView>();
  const scene: RoomGlassScene = {
    buttons: {
      close: { visible: false, x: 0, y: 0 },
      newer: { visible: false, x: 0, y: 0 },
      older: { visible: false, x: 0, y: 0 },
    },
    deskColor,
    images: Array.from({ length: windowCount }, () => null),
    notify: () => {
      scene.version += 1;
      const engine = getGlassEngine();
      let woke = false;
      for (const [id, view] of views) {
        const nextVisible = scene.buttons[id].visible;
        view.visible = nextVisible;
        if (nextVisible) {
          view.repaint = true;
          woke = true;
        }
      }
      if (woke) {
        engine?.wake();
      }
    },
    registerView: (id, view) => {
      if (view) {
        views.set(id, view);
      } else {
        views.delete(id);
      }
    },
    version: 0,
    viewport: { ...viewport },
    windows: Array.from({ length: windowCount }, () => ({
      height: 0,
      radius: 0,
      veilOpacity: 0,
      width: 0,
      x: 0,
      y: 0,
    })),
  };
  return scene;
};
