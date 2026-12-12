import { makeArc, type Point } from "@/lib/flux-charge";
import {
  ARC_LIFE_MS,
  AURA,
  AURA_RGB,
  BOLT_WIDTH,
  JAG_MS,
  STROBE,
} from "./charge-config";
import { traceRibbon } from "./charge-ribbon";
import type { ChargeState } from "./charge-state";

export interface Arc {
  born: number;
  dark: boolean;
  forkPath?: Point[];
  forks?: Point;
  from: Point;
  jaggedAt: number;
  jagMs: number;
  life: number;
  path: Point[];
  to: Point;
  violet: boolean;
}

export const between = (range: { max: number; min: number }) =>
  range.min + Math.random() * (range.max - range.min);

export const createArcAdder =
  (state: ChargeState) =>
  (now: number, from: Point, to: Point, life = between(ARC_LIFE_MS)) => {
    const forkAngle = Math.random() * Math.PI * 2;
    const forkLength = 8 + Math.random() * 18;
    state.arcs.push({
      born: now,
      dark: false,
      forks:
        Math.random() < 0.4
          ? {
              x: Math.cos(forkAngle) * forkLength,
              y: Math.sin(forkAngle) * forkLength,
            }
          : undefined,
      from,
      jaggedAt: Number.NEGATIVE_INFINITY,
      jagMs: between(JAG_MS),
      life,
      path: [],
      to,
      violet: Math.random() < 0.12,
    });
  };

const hugBody = (
  path: Point[],
  alpha: Uint8Array | undefined,
  width: number,
  height: number
) => {
  const isOnBody = (point: Point) => {
    const x = Math.round(point.x);
    const y = Math.round(point.y);
    return (
      x >= 0 &&
      y >= 0 &&
      x < width &&
      y < height &&
      (alpha?.[y * width + x] ?? 0) >= 128
    );
  };
  const [first] = path;
  const end = path.at(-1);
  if (!(alpha && first && end && isOnBody(end))) {
    return path;
  }
  return path.map((point, index) => {
    if (isOnBody(point)) {
      return point;
    }
    const t = index / Math.max(1, path.length - 1);
    const chord = {
      x: first.x + (end.x - first.x) * t,
      y: first.y + (end.y - first.y) * t,
    };
    return {
      x: chord.x + (point.x - chord.x) * 0.25,
      y: chord.y + (point.y - chord.y) * 0.25,
    };
  });
};

export const fillAura = (
  target: CanvasRenderingContext2D,
  layers: readonly (readonly [number, number])[],
  path: Point[],
  alpha: number,
  aura: string
) => {
  for (const [widthScale, opacity] of layers) {
    traceRibbon(
      target,
      path,
      BOLT_WIDTH.root * widthScale,
      BOLT_WIDTH.tip * widthScale
    );
    target.fillStyle = `rgba(${aura}, ${opacity * alpha})`;
    target.fill();
  }
};

const fillBolt = (
  context: CanvasRenderingContext2D,
  path: Point[],
  alpha: number,
  rootWidth: number,
  tipWidth: number,
  aura: string
) => {
  fillAura(context, AURA, path, alpha, aura);
  traceRibbon(context, path, rootWidth, tipWidth);
  context.fillStyle = `rgba(250, 252, 255, ${alpha})`;
  context.fill();
};

export const drawArc = (
  context: CanvasRenderingContext2D,
  arc: Arc,
  now: number,
  bodyAlpha: Uint8Array | undefined,
  width: number,
  height: number
) => {
  const fade = 1 - (now - arc.born) / arc.life;
  if (now - arc.jaggedAt >= arc.jagMs) {
    arc.jaggedAt = now;
    arc.dark =
      !arc.dark && arc.path.length > 0 && Math.random() < STROBE.chance;
    arc.jagMs = arc.dark ? between(STROBE) : between(JAG_MS);
    if (arc.dark) {
      return;
    }
    arc.path = hugBody(
      makeArc(arc.from, arc.to, Math.random, 0.36, 5),
      bodyAlpha,
      width,
      height
    );
    const fork = arc.path[Math.floor(arc.path.length / 2)];
    arc.forkPath =
      fork && arc.forks
        ? makeArc(
            fork,
            { x: fork.x + arc.forks.x, y: fork.y + arc.forks.y },
            Math.random,
            0.3,
            4
          )
        : undefined;
  }
  if (arc.dark) {
    return;
  }
  const alpha = Math.sqrt(fade) * (0.8 + Math.random() * 0.2);
  const aura = arc.violet ? AURA_RGB.violet : AURA_RGB.blue;
  context.save();
  context.globalCompositeOperation = "lighter";
  fillBolt(context, arc.path, alpha, BOLT_WIDTH.root, BOLT_WIDTH.tip, aura);
  if (arc.forkPath) {
    const middle = (BOLT_WIDTH.root + BOLT_WIDTH.tip) / 2;
    fillBolt(context, arc.forkPath, alpha * 0.78, middle, BOLT_WIDTH.tip, aura);
  }
  context.restore();
};
