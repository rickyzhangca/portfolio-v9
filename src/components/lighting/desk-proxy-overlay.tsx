import { useEffect, useRef } from "react";
import {
  getEffectiveLampHeight,
  getNocturneMix,
  getStudioRig,
  type LampPosition,
  subscribeLamp,
} from "./desk-lamp";
import { type DeskProxy, getDeskProxies } from "./desk-proxies";

/** How long without a lamp frame before the loop reads as asleep. */
const IDLE_AFTER_MS = 250;
/** How often the status line refreshes. */
const STATUS_INTERVAL_MS = 200;
/** Frames counted for the live rate. */
const RATE_WINDOW_MS = 1000;

const BOX = "rgb(14 165 233)";
const SHADOW = "rgb(14 165 233 / 0.55)";
const RAY = "rgb(245 158 11 / 0.35)";
const LAMP = "rgb(245 158 11)";
const LABEL_FONT =
  "500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

type Point = readonly [number, number];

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
  context.font = LABEL_FONT;
  const width = context.measureText(label).width + 8;
  context.fillStyle = BOX;
  context.fillRect(labelX, labelY - 15, width, 14);
  context.fillStyle = "white";
  context.fillText(label, labelX + 4, labelY - 5);
};

const drawLight = (
  context: CanvasRenderingContext2D,
  light: LampPosition,
  height: number
) => {
  const night = getNocturneMix();
  if (night > 0.01) {
    const { horizon } = getStudioRig();
    context.globalAlpha = night;
    context.strokeStyle = LAMP;
    context.lineWidth = 3;
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(horizon.ax, horizon.ay);
    context.lineTo(horizon.bx, horizon.by);
    context.stroke();
    context.globalAlpha = 1;
  }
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
  const label = `${night > 0.5 ? "strip" : "lamp"} h ${Math.round(height)}px`;
  context.font = LABEL_FONT;
  const width = context.measureText(label).width + 8;
  context.fillStyle = LAMP;
  context.fillRect(light.x + 14, light.y + 8, width, 14);
  context.fillStyle = "white";
  context.fillText(label, light.x + 18, light.y + 18);
};

/**
 * The Render tab's Proxies pass: every caster the lamp knows (`desk-proxies`)
 * as its box, the column its height throws and where top and bottom land on
 * the desk; the light and its rays; and whether the lamp loop is running at
 * all. It draws only inside the lamp's own frames, so when the loop sleeps
 * the overlay holds still and the status reads idle: it never wakes the loop
 * to watch it.
 */
export const DeskProxyOverlay = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const status = statusRef.current;
    const context = canvas?.getContext("2d");
    if (!(canvas && status && context)) {
      return;
    }
    const frames: number[] = [];
    let proxyCount = 0;

    const draw = (light: LampPosition) => {
      const dpr = window.devicePixelRatio || 1;
      const width = Math.round(window.innerWidth * dpr);
      const height = Math.round(window.innerHeight * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const lampHeight = getEffectiveLampHeight();
      const proxies = getDeskProxies().filter(
        (proxy) => !proxy.planeOnly && proxy.opacity > 0.01
      );
      proxyCount = proxies.length;
      for (const proxy of proxies) {
        drawProxy(context, proxy, light, lampHeight);
      }
      drawLight(context, light, lampHeight);
    };

    const unsubscribe = subscribeLamp((lamp) => {
      frames.push(performance.now());
      const light = { x: lamp.x, y: lamp.y };
      return () => draw(light);
    }, "late");

    const refreshStatus = () => {
      const now = performance.now();
      while (frames.length && (frames[0] ?? 0) < now - RATE_WINDOW_MS) {
        frames.shift();
      }
      const last = frames.at(-1) ?? 0;
      const isIdle = now - last > IDLE_AFTER_MS;
      status.dataset.state = isIdle ? "idle" : "live";
      status.textContent = isIdle
        ? `Lamp loop · IDLE · 0 fps · ${proxyCount} proxies`
        : `Lamp loop · LIVE · ${frames.length} fps · ${proxyCount} proxies`;
    };
    refreshStatus();
    const interval = window.setInterval(refreshStatus, STATUS_INTERVAL_MS);

    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40"
      data-glass-skip=""
      data-proxy-overlay=""
    >
      <canvas className="absolute inset-0 h-full w-full" ref={canvasRef} />
      <div
        className="absolute top-4 left-4 rounded-full bg-neutral-900/80 px-3 py-1.5 font-mono text-[11px] font-medium tracking-tight text-white tabular-nums data-[state=idle]:text-neutral-400 data-[state=live]:text-emerald-300"
        ref={statusRef}
      />
    </div>
  );
};
