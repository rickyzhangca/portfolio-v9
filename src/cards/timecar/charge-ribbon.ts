import type { Point } from "@/lib/flux-charge";

/** A closed tapered ribbon avoids overlapping translucent stroke caps. */
export const traceRibbon = (
  context: CanvasRenderingContext2D,
  points: Point[],
  rootWidth: number,
  tipWidth: number
) => {
  const last = points.length - 1;
  const left: Point[] = [];
  const right: Point[] = [];
  points.forEach((point, index) => {
    const before = points[Math.max(0, index - 1)] as Point;
    const after = points[Math.min(last, index + 1)] as Point;
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.hypot(dx, dy) || 1;
    const half =
      (rootWidth + (tipWidth - rootWidth) * (index / Math.max(1, last))) / 2;
    left.push({
      x: point.x - (dy / length) * half,
      y: point.y + (dx / length) * half,
    });
    right.push({
      x: point.x + (dy / length) * half,
      y: point.y - (dx / length) * half,
    });
  });
  context.beginPath();
  for (const [index, point] of left.entries()) {
    if (index === 0) {
      context.moveTo(point.x, point.y);
    } else {
      context.lineTo(point.x, point.y);
    }
  }
  for (const point of right.reverse()) {
    context.lineTo(point.x, point.y);
  }
  context.closePath();
};
