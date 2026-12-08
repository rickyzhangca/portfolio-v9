import { useEffect, useRef } from "react";
import type { RenderOverlays } from "@/lib/render-pass";
import {
  getEffectiveLampHeight,
  getNocturneMix,
  getStudioRig,
  type LampPosition,
  subscribeLamp,
} from "./desk-lamp";
import { type DeskProxy, getDeskProxies } from "./desk-proxies";
import { watchGpuFrames } from "./gpu-frame-probe";

/** How long without a lamp frame before the loop reads as asleep. */
const IDLE_AFTER_MS = 250;
/** How often the status label is checked. */
const STATUS_INTERVAL_MS = 200;
/** Frames counted for the live rate. */
const RATE_WINDOW_MS = 1000;
/** How long a surface's redraw flash takes to fade. */
const FLASH_MS = 450;
/** A canvas this much of the screen is the desk's own shadow plane. */
const FULL_SCREEN_SHARE = 0.6;

const BOX = "rgb(14 165 233)";
const SHADOW = "rgb(14 165 233 / 0.55)";
const RAY = "rgb(245 158 11 / 0.35)";
const LAMP = "rgb(245 158 11)";
const LAMP_FAINT = "rgb(245 158 11 / 0.45)";
const STRIP_COOL = "rgb(125 211 252)";
const STRIP_WARM = "rgb(253 186 116)";
const STATUS_LIVE = "rgb(16 185 129)";
const STATUS_IDLE = "rgb(163 163 163)";
const FLASH = "255 105 0";
const RES_FULL = "rgb(16 185 129)";
const RES_REDUCED = "rgb(245 158 11)";
const RES_LOW = "rgb(239 68 68)";
const LABEL_FONT =
  "500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const LABEL_HEIGHT = 14;

type Point = readonly [number, number];

interface LoopStatus {
  isIdle: boolean;
  text: string;
}

/** A filled label: its colour, then white text, its top-left at (x, y). */
const drawLabel = (
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string
) => {
  context.font = LABEL_FONT;
  const width = context.measureText(text).width + 8;
  context.fillStyle = fill;
  context.fillRect(x, y, width, LABEL_HEIGHT);
  context.fillStyle = "white";
  context.fillText(text, x + 4, y + 10);
};

/** The proxy's corners at its own place on screen (as seen from above). */
const cornersOf = (proxy: DeskProxy): Point[] => {
  const { cosA, cx, cy, halfH, halfW, sinA } = proxy;
  return [
    [-halfW, -halfH],
    [halfW, -halfH],
    [halfW, halfH],
    [-halfW, halfH],
  ].map(([x = 0, y = 0]) => [
    cx + x * cosA - y * sinA,
    cy + x * sinA + y * cosA,
  ]);
};

/**
 * Where a point seen at `point` and standing `z` above the desk lands on the
 * desk along the ray from a light at `light`, `height` above it.
 */
const projectToDesk = (
  point: Point,
  z: number,
  light: LampPosition,
  height: number
): Point => {
  const k = height / Math.max(height - z, 1);
  return [
    light.x + (point[0] - light.x) * k,
    light.y + (point[1] - light.y) * k,
  ];
};

const tracePolygon = (context: CanvasRenderingContext2D, points: Point[]) => {
  context.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  });
  context.closePath();
};

const drawProxy = (
  context: CanvasRenderingContext2D,
  proxy: DeskProxy,
  light: LampPosition,
  height: number
) => {
  const top = cornersOf(proxy);
  const shadowTop = top.map((corner) =>
    projectToDesk(corner, proxy.topZ, light, height)
  );
  const shadowBottom = top.map((corner) =>
    projectToDesk(corner, proxy.bottomZ, light, height)
  );

  // The ray from the light through the box's centre.
  context.strokeStyle = RAY;
  context.setLineDash([]);
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(light.x, light.y);
  context.lineTo(
    ...projectToDesk([proxy.cx, proxy.cy], proxy.topZ, light, height)
  );
  context.stroke();

  // The extruded column between the box's top and its shadow.
  context.strokeStyle = SHADOW;
  context.setLineDash([2, 3]);
  context.beginPath();
  top.forEach((corner, index) => {
    const end = shadowTop[index];
    if (end) {
      context.moveTo(...corner);
      context.lineTo(...end);
    }
  });
  context.stroke();

  // Where the top and the bottom face land on the desk.
  context.fillStyle = "rgb(14 165 233 / 0.07)";
  tracePolygon(context, shadowTop);
  context.fill();
  context.stroke();
  if (proxy.bottomZ > 0.5) {
    context.setLineDash([1, 3]);
    tracePolygon(context, shadowBottom);
    context.stroke();
  }

  // The box itself, as the camera sees its top face.
  context.setLineDash([]);
  context.strokeStyle = BOX;
  context.lineWidth = 1.25;
  tracePolygon(context, top);
  context.stroke();

  const [labelX, labelY] = top[0] ?? [proxy.cx, proxy.cy];
  const label = `z ${Math.round(proxy.bottomZ)}–${Math.round(proxy.topZ)}${
    proxy.glass ? " glass" : ""
  }`;
  drawLabel(context, label, labelX, labelY - 15, BOX);
};

/**
 * The rig as the shaders see it: the lamp's falloff (half and a fifth of
 * its light, `1 / (1 + (d / span)²)` with the day span of 1.9 × its
 * height), the softbox's direction, and at night the horizon strip from its
 * cool end to its warm one.
 */
const drawRig = (
  context: CanvasRenderingContext2D,
  light: LampPosition,
  height: number
) => {
  const night = getNocturneMix();
  const rig = getStudioRig();
  const span = height * 1.9;
  context.lineWidth = 1;
  context.strokeStyle = LAMP_FAINT;
  context.setLineDash([4, 4]);
  for (const [radius, label] of [
    [span, "50%"],
    [span * 2, "20%"],
  ] as const) {
    context.globalAlpha = 1 - night;
    context.beginPath();
    context.arc(light.x, light.y, radius, 0, Math.PI * 2);
    context.stroke();
    if (night < 0.5) {
      drawLabel(
        context,
        label,
        light.x + radius * Math.SQRT1_2,
        light.y - radius * Math.SQRT1_2 - LABEL_HEIGHT,
        LAMP_FAINT
      );
    }
    context.globalAlpha = 1;
  }

  // The softbox is a direction, not a place: an arrow from the light toward
  // where it comes from.
  const { x: sx, y: sy } = rig.softboxDir;
  const length = Math.hypot(sx, sy);
  if (length > 0.01) {
    const reach = 70;
    const tipX = light.x + (sx / length) * reach;
    const tipY = light.y + (sy / length) * reach;
    context.setLineDash([]);
    context.strokeStyle = LAMP;
    context.beginPath();
    context.moveTo(light.x, light.y);
    context.lineTo(tipX, tipY);
    const angle = Math.atan2(sy, sx);
    for (const side of [-1, 1]) {
      context.moveTo(tipX, tipY);
      context.lineTo(
        tipX - 8 * Math.cos(angle + side * 0.45),
        tipY - 8 * Math.sin(angle + side * 0.45)
      );
    }
    context.stroke();
    drawLabel(context, "softbox", tipX + 4, tipY - 7, LAMP);
  }

  if (night > 0.01) {
    const { horizon } = rig;
    context.globalAlpha = night;
    const gradient = context.createLinearGradient(
      horizon.ax,
      horizon.ay,
      horizon.bx,
      horizon.by
    );
    gradient.addColorStop(0, STRIP_COOL);
    gradient.addColorStop(1, STRIP_WARM);
    context.strokeStyle = gradient;
    context.lineWidth = 4;
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(horizon.ax, horizon.ay);
    context.lineTo(horizon.bx, horizon.by);
    context.stroke();
    context.globalAlpha = 1;
    drawLabel(
      context,
      `strip ${Math.round(horizon.z)}px · ${Math.round((horizon.angleRad * 180) / Math.PI)}°`,
      horizon.cx + 8,
      horizon.cy + 8,
      LAMP
    );
  }
};

/** The light's crosshair, its height, and under it the lamp loop's state. */
const drawLight = (
  context: CanvasRenderingContext2D,
  light: LampPosition,
  height: number,
  status: LoopStatus
) => {
  context.strokeStyle = LAMP;
  context.lineWidth = 1.5;
  context.setLineDash([]);
  context.beginPath();
  context.arc(light.x, light.y, 9, 0, Math.PI * 2);
  context.moveTo(light.x - 15, light.y);
  context.lineTo(light.x + 15, light.y);
  context.moveTo(light.x, light.y - 15);
  context.lineTo(light.x, light.y + 15);
  context.stroke();
  const kind = getNocturneMix() > 0.5 ? "strip" : "lamp";
  drawLabel(
    context,
    `${kind} h ${Math.round(height)}px`,
    light.x + 14,
    light.y + 8,
    LAMP
  );
  drawLabel(
    context,
    status.text,
    light.x + 14,
    light.y + 24,
    status.isIdle ? STATUS_IDLE : STATUS_LIVE
  );
};

/** Screen pixels per GPU pixel, as the label reads it: 1× is full. */
const resolutionOf = (canvas: HTMLCanvasElement, rect: DOMRect) =>
  canvas.width / Math.max(rect.width * (window.devicePixelRatio || 1), 1);

const resolutionColor = (scale: number) => {
  if (scale >= 0.95) {
    return RES_FULL;
  }
  return scale >= 0.6 ? RES_REDUCED : RES_LOW;
};

/**
 * Only the desk's own surfaces: the lit cards inside the camera's scene and
 * the canvases the lamp keeps out of the glass's picture (the shadow plane,
 * the lit MacBook). The playground's own glass draws with WebGL2 too.
 */
const isDeskSurface = (canvas: HTMLCanvasElement) =>
  canvas.hasAttribute("data-glass-skip") ||
  canvas.closest(".react-transform-component") !== null;

interface RenderOverlayProps {
  overlays: RenderOverlays;
}

/**
 * The Render tab's overlays, on one canvas over the desk, any together:
 * - Proxies: every caster the lamp knows (`desk-proxies`) as its box, the
 *   column its height throws and where top and bottom land on the desk.
 * - Light rig: the falloff, the softbox and the horizon strip.
 * - Redraws: each GPU surface flashing as it presents a frame.
 * - Resolution: each GPU surface's pixels per screen pixel.
 * Under any of them, the light's crosshair, its height and the lamp loop's
 * state (live with its rate, or idle). The overlay never wakes the loop: it
 * draws in the lamp's own frames, after a surface presents, and from a timer
 * when the loop's state changes, and only ever changes this canvas's
 * pixels, since a DOM mutation would wake the loop it reports on.
 */
export const RenderOverlay = ({ overlays }: RenderOverlayProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlaysRef = useRef(overlays);
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    overlaysRef.current = overlays;
    redrawRef.current?.();
  }, [overlays]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!(canvas && context)) {
      return;
    }
    const frames: number[] = [];
    const presented = new Map<HTMLCanvasElement, number>();
    let proxyCount = 0;
    let lastLight: LampPosition | null = null;
    let shownStatus = "";
    let scheduled = 0;

    const readStatus = (): LoopStatus => {
      const now = performance.now();
      while (frames.length && (frames[0] ?? 0) < now - RATE_WINDOW_MS) {
        frames.shift();
      }
      const isIdle = now - (frames.at(-1) ?? 0) > IDLE_AFTER_MS;
      const parts = [
        isIdle ? "idle" : "live",
        `${isIdle ? 0 : frames.length} fps`,
        `${proxyCount} proxies`,
      ];
      if (overlaysRef.current.redraws) {
        let recent = 0;
        for (const time of presented.values()) {
          if (now - time < FLASH_MS) {
            recent += 1;
          }
        }
        parts.push(`${recent} redrawing`);
      }
      return { isIdle, text: parts.join(" · ") };
    };

    const drawSurfaces = (now: number) => {
      const { redraws, resolution } = overlaysRef.current;
      let fading = false;
      for (const [surface, time] of presented) {
        if (!surface.isConnected) {
          presented.delete(surface);
          continue;
        }
        const rect = surface.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) {
          continue;
        }
        const isPlane =
          rect.width * rect.height >
          window.innerWidth * window.innerHeight * FULL_SCREEN_SHARE;
        const age = now - time;
        if (redraws && age < FLASH_MS) {
          fading = true;
          const strength = 1 - age / FLASH_MS;
          context.setLineDash([]);
          context.lineWidth = 2;
          context.strokeStyle = `rgb(${FLASH} / ${0.9 * strength})`;
          context.strokeRect(
            rect.x + 1,
            rect.y + 1,
            rect.width - 2,
            rect.height - 2
          );
          if (!isPlane) {
            context.fillStyle = `rgb(${FLASH} / ${0.12 * strength})`;
            context.fillRect(rect.x, rect.y, rect.width, rect.height);
          }
        }
        if (resolution) {
          // Bottom-left, clear of the proxies' labels on the boxes' tops;
          // the full-screen shadow plane's at the screen's foot.
          const scale = resolutionOf(surface, rect);
          drawLabel(
            context,
            isPlane
              ? `desk shadows ${scale.toFixed(2)}×`
              : `${scale.toFixed(2)}×`,
            isPlane ? 16 : rect.x + 4,
            (isPlane ? window.innerHeight - 16 : rect.bottom - 4) -
              LABEL_HEIGHT,
            resolutionColor(scale)
          );
        }
      }
      return fading;
    };

    const draw = () => {
      const now = performance.now();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.round(window.innerWidth * dpr);
      const height = Math.round(window.innerHeight * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const { proxies: showProxies, rig } = overlaysRef.current;
      const fading = drawSurfaces(now);
      const lampHeight = getEffectiveLampHeight();
      const proxies = getDeskProxies().filter(
        (proxy) => !proxy.planeOnly && proxy.opacity > 0.01
      );
      proxyCount = proxies.length;
      if (lastLight) {
        if (rig) {
          drawRig(context, lastLight, lampHeight);
        }
        if (showProxies) {
          for (const proxy of proxies) {
            drawProxy(context, proxy, lastLight, lampHeight);
          }
        }
        const status = readStatus();
        shownStatus = status.text;
        drawLight(context, lastLight, lampHeight, status);
      }
      if (fading) {
        schedule();
      }
    };

    const runScheduled = () => {
      scheduled = 0;
      draw();
    };
    const schedule = () => {
      scheduled ||= requestAnimationFrame(runScheduled);
    };
    redrawRef.current = schedule;

    const unsubscribe = subscribeLamp((lamp) => {
      frames.push(performance.now());
      lastLight = { x: lamp.x, y: lamp.y };
      return draw;
    }, "late");

    const unwatch = watchGpuFrames((surface) => {
      if (!isDeskSurface(surface)) {
        return;
      }
      presented.set(surface, performance.now());
      if (overlaysRef.current.redraws || overlaysRef.current.resolution) {
        schedule();
      }
    });

    // Once the loop sleeps no frame comes to say so: check on a timer.
    const interval = window.setInterval(() => {
      if (readStatus().text !== shownStatus) {
        schedule();
      }
    }, STATUS_INTERVAL_MS);
    window.addEventListener("resize", schedule);

    return () => {
      redrawRef.current = null;
      unsubscribe();
      unwatch();
      cancelAnimationFrame(scheduled);
      window.clearInterval(interval);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <canvas
      className="pointer-events-none fixed inset-0 z-40 h-full w-full"
      data-glass-skip=""
      data-render-overlay=""
      ref={canvasRef}
    />
  );
};
