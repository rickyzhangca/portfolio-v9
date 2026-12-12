import { getMotePoint, type Point } from "@/lib/flux-charge";
import { MOTE_LOOK, ORB_Y } from "./charge-config";

export interface Mote {
  absorbed?: boolean;
  born: number;
  bow: number;
  from: Point;
  life: number;
  phase: number;
  scale: number;
  toOffset: Point;
  violet: boolean;
}

const strokeStreamSegment = (
  context: CanvasRenderingContext2D,
  points: Point[],
  reach: number
) => {
  const count = Math.max(2, Math.round(points.length * reach));
  context.beginPath();
  for (let idx = 0; idx < count; idx += 1) {
    const pt = points[idx];
    if (!pt) {
      continue;
    }
    if (idx === 0) {
      context.moveTo(pt.x, pt.y);
    } else {
      context.lineTo(pt.x, pt.y);
    }
  }
  context.stroke();
};

export const drawMotes = (
  context: CanvasRenderingContext2D,
  motes: Mote[],
  height: number,
  focalX: number,
  now: number,
  offset: number
) => {
  const baseTo = { x: focalX - offset, y: height * ORB_Y };
  context.save();
  context.globalCompositeOperation = "lighter";
  context.lineCap = "round";
  context.lineJoin = "round";
  const sampleSteps = 28;
  for (const mote of motes) {
    const t = (now - mote.born) / mote.life;
    const to = {
      x: baseTo.x + mote.toOffset.x,
      y: baseTo.y + mote.toOffset.y,
    };
    const tHead = Math.min(1, t * 1.06);
    const absorb = Math.max(0, (t - 0.8) / 0.2);
    const targetLenPx =
      (15 + 11 * Math.sin(Math.min(1, t) * Math.PI)) *
      mote.scale *
      (1 - 0.7 * absorb);
    const tail: Point[] = [];
    let accLen = 0;
    for (let stepIdx = 0; stepIdx <= sampleSteps; stepIdx += 1) {
      const tAt = Math.max(0, tHead - (stepIdx / sampleSteps) * 0.36);
      const pt = getMotePoint(mote.from, to, mote.bow, tAt);
      const prev = tail.at(-1);
      if (prev) {
        const seg = Math.hypot(pt.x - prev.x, pt.y - prev.y);
        if (seg < 0.2) {
          continue;
        }
        if (accLen + seg >= targetLenPx) {
          const remain = (targetLenPx - accLen) / seg;
          tail.push({
            x: prev.x + (pt.x - prev.x) * remain,
            y: prev.y + (pt.y - prev.y) * remain,
          });
          accLen = targetLenPx;
          break;
        }
        accLen += seg;
      }
      tail.push(pt);
    }
    const [head, behind] = tail;
    if (!(head && behind && accLen > 2.5)) {
      continue;
    }
    const distToCore = Math.hypot(head.x - baseTo.x, head.y - baseTo.y);
    const coreMerge = Math.min(1, Math.max(0.16, (distToCore - 4) / 22));
    const alpha =
      Math.min(1, t / 0.1) * (1 - Math.max(0, (t - 0.82) / 0.18)) * coreMerge;
    if (alpha <= 0.01) {
      continue;
    }
    const sheath = mote.violet
      ? MOTE_LOOK.sheath.violet
      : MOTE_LOOK.sheath.blue;
    const innerTint = mote.violet
      ? MOTE_LOOK.sheath.violetCore
      : MOTE_LOOK.sheath.blueCore;
    const taperCount = MOTE_LOOK.steps;
    for (const [layerIndex, layer] of MOTE_LOOK.layers.entries()) {
      const isInnermost = layerIndex === MOTE_LOOK.layers.length - 1;
      const stepAlpha = (layer.opacity * alpha) / taperCount;
      if (stepAlpha <= 0.002) {
        continue;
      }
      for (let step = 1; step <= taperCount; step += 1) {
        const reach = step / taperCount;
        const widthShare = 1 - 0.58 * ((step - 1) / (taperCount - 1)) ** 1.05;
        let rgb: string = sheath;
        if (isInnermost) {
          rgb = step <= 5 ? "255, 255, 255" : innerTint;
        } else if (layer.core) {
          rgb = step <= 4 ? innerTint : sheath;
        }
        context.strokeStyle = `rgba(${rgb}, ${stepAlpha.toFixed(4)})`;
        context.lineWidth = layer.width * widthShare * mote.scale;
        strokeStreamSegment(context, tail, reach);
      }
    }
  }
  context.restore();
};
