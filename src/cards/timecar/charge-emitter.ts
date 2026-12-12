import { getArcRate, getReach, MICRO_ARC, type Point } from "@/lib/flux-charge";
import { between } from "./charge-arcs";
import type { Twinkle } from "./charge-lights";

export const createChargeEmitter = (
  width: number,
  height: number,
  addArc: (now: number, from: Point, to: Point, life: number) => void
) => {
  let arcBudget = 0;
  let twinkleBudget = 0;
  return (
    now: number,
    dt: number,
    level: number,
    coils: Point[],
    twinkles: Twinkle[]
  ) => {
    arcBudget += getArcRate(level) * dt;
    const reach = getReach(level) * width;
    const reachable =
      arcBudget >= 1 || twinkleBudget >= 1
        ? coils.filter((point) => point.x <= reach)
        : [];
    while (arcBudget >= 1) {
      arcBudget -= 1;
      const from = reachable[Math.floor(Math.random() * reachable.length)];
      if (!from) {
        continue;
      }
      let to: Point | undefined;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate =
          reachable[Math.floor(Math.random() * reachable.length)];
        if (!candidate) {
          continue;
        }
        const dist = Math.hypot(candidate.x - from.x, candidate.y - from.y);
        if (
          dist >= MICRO_ARC.length.min &&
          dist <= MICRO_ARC.length.max * 1.45
        ) {
          to = candidate;
          break;
        }
      }
      if (!to) {
        const length = between(MICRO_ARC.length);
        const signY = from.y < height * 0.5 ? -1 : 1;
        const angle = Math.PI + (Math.random() - 0.5) * 1.1 - signY * 0.25;
        to = {
          x: from.x + Math.cos(angle) * length,
          y: from.y + Math.sin(angle) * length * 0.65,
        };
      }
      addArc(now, from, to, between(MICRO_ARC.life));
    }
    twinkleBudget += (level > 0.12 ? 18 * level : 0) * dt;
    while (twinkleBudget >= 1) {
      twinkleBudget -= 1;
      const point = reachable[Math.floor(Math.random() * reachable.length)];
      if (point) {
        const side = point.y < height * 0.5 ? -1 : 1;
        twinkles.push({
          born: now,
          size: 1.8 + Math.random() * 2.4,
          violet: Math.random() < 0.3,
          vx: -12 - Math.random() * 26,
          vy: side * (4 + Math.random() * 14),
          x: point.x + (Math.random() - 0.5) * 3,
          y: point.y + (Math.random() - 0.5) * 3,
        });
      }
    }
  };
};
