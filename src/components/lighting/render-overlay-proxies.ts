import type { LampPosition } from "./desk-lamp";
import type { DeskProxy } from "./desk-proxies";
import { drawLabel } from "./render-overlay-label";

const BOX = "rgb(14 165 233)";
const SHADOW = "rgb(14 165 233 / 0.55)";
const RAY = "rgb(245 158 11 / 0.35)";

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

export const drawProxy = (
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
