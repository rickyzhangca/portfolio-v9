import { makeArc, type Point } from "@/lib/flux-charge";
import { between, fillAura } from "./charge-arcs";
import {
  AURA,
  AURA_RGB,
  ORB_Y,
  SLICE_BOLTS,
  SLICE_JAG_MS,
} from "./charge-config";
import { traceRibbon } from "./charge-ribbon";
import type { getRift } from "./charge-rift";

export interface SliceBolt {
  endX: number;
  forkAt: number;
  forkOffset: Point;
  forkShape?: Point[];
  jaggedAt: number;
  jagMs: number;
  shape: Point[];
  spread: number;
}

export const drawSliceBolts = (
  context: CanvasRenderingContext2D,
  sliceBolts: SliceBolt[],
  edge: Point[] | undefined,
  height: number,
  rift: ReturnType<typeof getRift>,
  now: number,
  offset: number
) => {
  if (!edge || edge.length === 0) {
    return;
  }
  const target = { x: rift.x - offset, y: height * ORB_Y };
  const { open } = rift;
  const strength = Math.min(1, rift.orb * 1.55 + open);
  context.save();
  context.globalCompositeOperation = "lighter";
  SLICE_BOLTS.forEach((share, index) => {
    let bolt = sliceBolts[index];
    if (!bolt || now - bolt.jaggedAt >= bolt.jagMs) {
      const shape = makeArc(
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        Math.random,
        0.22,
        4
      );
      bolt = {
        endX: 8 + Math.random() * 12,
        forkAt: 0,
        forkOffset: { x: 0, y: 0 },
        jaggedAt: now,
        jagMs: between(SLICE_JAG_MS),
        shape,
        spread: (Math.random() - 0.5) * (16 + 26 * open),
      };
      sliceBolts[index] = bolt;
    }
    const from = edge[Math.round(share * (edge.length - 1))] as Point;
    const to = { x: target.x + bolt.endX, y: target.y + bolt.spread };
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (dx > -4) {
      return;
    }
    const path = bolt.shape.map((point) => ({
      x: from.x + dx * point.x - dy * point.y,
      y: from.y + dy * point.x + dx * point.y,
    }));
    const alpha = (0.22 + Math.random() * 0.14) * strength;
    const isViolet = index === 1;
    fillAura(
      context,
      AURA,
      path,
      alpha,
      isViolet ? AURA_RGB.magenta : AURA_RGB.blue
    );
    traceRibbon(context, path, 0.7 * strength, 0.25);
    context.fillStyle = `rgba(250, 253, 255, ${0.75 * alpha})`;
    context.fill();
  });
  context.restore();
};
