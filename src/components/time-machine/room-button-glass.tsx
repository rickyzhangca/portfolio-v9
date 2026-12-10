import { useEffect, useRef } from "react";
import {
  DESIGN_HEIGHT,
  type GlassView,
  getGlassEngine,
  type Rgb,
} from "@/components/liquid-glass/engine";
import { GlassStyles } from "@/components/liquid-glass/glass-layer";
import type { Size } from "@/lib/time-machine";

export type RoomGlassButtonId = "close" | "newer" | "older";

export interface RoomWindowFrame {
  height: number;
  radius: number;
  veilOpacity: number;
  width: number;
  x: number;
  y: number;
}

export interface RoomButtonFrame {
  /** Optional half-width in CSS px; defaults to the 56px button's radius. */
  hx?: number;
  visible: boolean;
  x: number;
  y: number;
}

/**
 * Shared frame state between the time-machine camera writer and the three
 * clear Liquid Glass controls. Mutated in place inside the camera's rAF
 * writer so updating refraction and rim reflection every frame allocates
 * nothing and never touches the DOM.
 */
export interface RoomGlassScene {
  buttons: Record<RoomGlassButtonId, RoomButtonFrame>;
  deskColor: string;
  images: (HTMLImageElement | null)[];
  notify: () => void;
  registerView: (id: RoomGlassButtonId, view: GlassView | null) => void;
  version: number;
  viewport: Size;
  windows: RoomWindowFrame[];
}

/** Squircle (superellipse, exponent 4) handle length, matching `time-machine.ts`. */
const SQUIRCLE_HANDLE = 0.909;

/** Side of each room control button, in CSS px. */
const BUTTON_PX = 56;
/**
 * Optical reference height in CSS px: taller than the 56px button so the rim
 * mirror (`MIRROR.reach * 96 ≈ 53px`) reaches across the gap to the window
 * edge above it without enlarging the button itself.
 */
const REST_HEIGHT_PX = 96;
const UNIT = REST_HEIGHT_PX / DESIGN_HEIGHT;
const PAD_X = 8;
/**
 * Extra horizontal canvas margin for the close button, which morphs between a
 * wider horizontal pill (~88px, matching the date label) and the 56px circle
 * without resizing its canvas mid-animation.
 */
const CLOSE_PAD_X = 28;
const PAD_TOP = 10;
/** Matches GlassLayer's bottom shadow room for `restHeight = 96, swell = false`. */
const PAD_BOTTOM = 81;
const CANVAS_HEIGHT = BUTTON_PX + PAD_TOP + PAD_BOTTOM;

/** Room base colour near the bottom edge where the controls sit (`#0d0f13`). */
const ROOM_SURFACE: Rgb = [13 / 255, 15 / 255, 19 / 255];
const DARK_TINT: Rgb = [0, 0, 0];

const ROOM_BASE_HEX = "#17191f";
const ROOM_VIGNETTE_CENTER = "#22252e";
const ROOM_VIGNETTE_EDGE = "#0d0f13";

/**
 * Downsampled screenshot width for 2D refraction/reflection blits. Each archive
 * screenshot is ~2720×1640; downsampling it once keeps per-frame blits in the
 * tens of microseconds while staying sharper than the 56px glass lens needs.
 */
const MAX_SAMPLE_WIDTH = 340;

interface CachedSample {
  canvas: HTMLCanvasElement;
  height: number;
  src: string;
  width: number;
}

const sampleCache = new WeakMap<HTMLImageElement, CachedSample>();

const getSampleSource = (image: HTMLImageElement): CanvasImageSource => {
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

const traceSquircle = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  if (r < 0.5) {
    ctx.rect(x, y, width, height);
    return;
  }
  const k = r * SQUIRCLE_HANDLE;
  const right = x + width;
  const bottom = y + height;
  ctx.moveTo(x + r, y);
  ctx.lineTo(right - r, y);
  ctx.bezierCurveTo(right - r + k, y, right, y + r - k, right, y + r);
  ctx.lineTo(right, bottom - r);
  ctx.bezierCurveTo(
    right,
    bottom - r + k,
    right - r + k,
    bottom,
    right - r,
    bottom
  );
  ctx.lineTo(x + r, bottom);
  ctx.bezierCurveTo(x + r - k, bottom, x, bottom - r + k, x, bottom - r);
  ctx.lineTo(x, y + r);
  ctx.bezierCurveTo(x, y + r - k, x + r - k, y, x + r, y);
  ctx.closePath();
};

/**
 * Paints the dark room vignette and every intersecting window (the present
 * desk and the archive screenshots) into `ctx`, whose origin maps to viewport
 * `(originX, originY)` in CSS px.
 */
const paintRoomScene = (
  ctx: CanvasRenderingContext2D,
  scene: RoomGlassScene,
  originX: number,
  originY: number,
  minX: number,
  minY: number,
  width: number,
  height: number
) => {
  ctx.fillStyle = ROOM_BASE_HEX;
  ctx.fillRect(minX, minY, width, height);

  const vw = Math.max(1, scene.viewport.width);
  const vh = Math.max(1, scene.viewport.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(minX, minY, width, height);
  ctx.clip();
  ctx.translate(vw * 0.5 - originX, vh * 0.35 - originY);
  ctx.scale(vw * 1.2, vh * 0.9);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, ROOM_VIGNETTE_CENTER);
  gradient.addColorStop(0.7, ROOM_VIGNETTE_EDGE);
  gradient.addColorStop(1, ROOM_VIGNETTE_EDGE);
  ctx.fillStyle = gradient;
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();

  const viewLeft = originX + minX;
  const viewTop = originY + minY;
  const viewRight = viewLeft + width;
  const viewBottom = viewTop + height;

  for (let i = 0; i < scene.windows.length; i += 1) {
    const win = scene.windows[i];
    if (
      win.width <= 0 ||
      win.height <= 0 ||
      win.x + win.width <= viewLeft ||
      win.x >= viewRight ||
      win.y + win.height <= viewTop ||
      win.y >= viewBottom
    ) {
      continue;
    }
    const wx = win.x - originX;
    const wy = win.y - originY;
    ctx.save();
    traceSquircle(ctx, wx, wy, win.width, win.height, win.radius);
    ctx.clip();
    if (i === 0) {
      ctx.fillStyle = scene.deskColor;
      ctx.fillRect(wx, wy, win.width, win.height);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(wx, wy, win.width, win.height);
      const image = scene.images[i];
      if (
        image?.complete &&
        image.naturalWidth > 0 &&
        image.naturalHeight > 0
      ) {
        const cover = Math.max(
          win.width / image.naturalWidth,
          win.height / image.naturalHeight
        );
        ctx.drawImage(
          getSampleSource(image),
          wx,
          wy,
          image.naturalWidth * cover,
          image.naturalHeight * cover
        );
      }
    }
    if (win.veilOpacity > 1e-3) {
      ctx.fillStyle = `rgb(0 0 0 / ${win.veilOpacity})`;
      ctx.fillRect(wx, wy, win.width, win.height);
    }
    ctx.restore();
  }
};

interface RoomButtonGlassProps {
  id: RoomGlassButtonId;
  scene: RoomGlassScene;
}

/**
 * Untinted, frost-free Liquid Glass layer for a time-machine room control.
 * Registers a live `GlassView` directly with the shared WebGL2 glass engine
 * and paints from `scene` so refraction and rim mirror follow every camera
 * frame at display rate and sleep completely at rest.
 */
export const RoomButtonGlass = ({ id, scene }: RoomButtonGlassProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    const engine = getGlassEngine();
    if (!(canvas && host && ctx && engine)) {
      return;
    }

    let ready = false;
    let lastPaintedVersion = -1;
    let lastBackWidth = 0;
    let lastBackHeight = 0;
    const padX = id === "close" ? CLOSE_PAD_X : PAD_X;
    const canvasWidth = BUTTON_PX + padX * 2;

    const view: GlassView = {
      button: false,
      canvas,
      ctx,
      dirty: true,
      drawn: () => {
        if (ready) {
          return;
        }
        ready = true;
        host.dataset.glassReady = "";
      },
      lens: () => {
        const button = scene.buttons[id];
        if (!button.visible) {
          return null;
        }
        const originX = button.x - padX;
        const originY = button.y - PAD_TOP;
        return {
          bevel: DESIGN_HEIGHT * 0.42,
          bodyX: 0,
          color: DARK_TINT,
          cursorLight: true,
          cx: padX + BUTTON_PX / 2,
          cy: PAD_TOP + BUTTON_PX / 2,
          edgeClear: 0.2,
          height: CANVAS_HEIGHT,
          hx: button.hx ?? BUTTON_PX / 2,
          hy: BUTTON_PX / 2,
          left: -padX - host.clientLeft,
          pointerLight: true,
          radius: 999,
          reflection: {
            height: REST_HEIGHT_PX,
            live: true,
            paint: (around, reach) => {
              paintRoomScene(
                around,
                scene,
                originX,
                originY,
                -reach,
                -reach,
                canvasWidth + reach * 2,
                CANVAS_HEIGHT + reach * 2
              );
            },
          },
          refraction: {
            blur: 0,
            blurCenter: 0,
            blurEdge: 0,
            dispersion: 0.12,
            frost: 0,
            magnify: 0,
            paint: (back) => {
              const target = back.canvas;
              if (
                lastPaintedVersion === scene.version &&
                lastBackWidth === target.width &&
                lastBackHeight === target.height
              ) {
                return false;
              }
              lastPaintedVersion = scene.version;
              lastBackWidth = target.width;
              lastBackHeight = target.height;
              paintRoomScene(
                back,
                scene,
                originX,
                originY,
                0,
                0,
                canvasWidth,
                CANVAS_HEIGHT
              );
              return true;
            },
            refract: 44,
          },
          scale: 1,
          screenX: button.x + BUTTON_PX / 2,
          screenY: button.y + BUTTON_PX / 2,
          shadow: 0.12 * 0.55,
          shadowOffset: 22 * 0.5,
          shadowSoftness: 34 * 0.6,
          strength: 1,
          surface: ROOM_SURFACE,
          top: -PAD_TOP - host.clientTop,
          tune: { mirror: 1 },
          unit: UNIT,
          width: canvasWidth,
        };
      },
      lost: () => {
        ready = false;
        lastPaintedVersion = -1;
        delete host.dataset.glassReady;
      },
      step: () => false,
      visible: scene.buttons[id].visible,
    };

    scene.registerView(id, view);
    engine.add(view);

    return () => {
      scene.registerView(id, null);
      engine.remove(view);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      delete host.dataset.glassReady;
    };
  }, [id, scene]);

  return (
    <>
      <GlassStyles />
      <canvas
        aria-hidden
        ref={canvasRef}
        style={{
          height: 0,
          maxWidth: "none",
          pointerEvents: "none",
          position: "absolute",
          width: 0,
          zIndex: -1,
        }}
      />
    </>
  );
};
