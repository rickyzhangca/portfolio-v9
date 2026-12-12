import { ARRIVAL, type Point } from "@/lib/flux-charge";
import type { Arc } from "./charge-arcs";
import { FLASH_FORKS, LANDING_ARC_PX, LANDING_BOLTS } from "./charge-config";
import type { Outline } from "./charge-outline";

export const createArrivalBolts = (
  height: number,
  addArc: (now: number, from: Point, to: Point, life?: number) => void
) => {
  let landingThrown = false;
  let forksThrown = 0;
  const throwFlashForks = (now: number, offset: number, returnedAt: number) => {
    const since = now - returnedAt;
    ARRIVAL.flashesMs.forEach((at, index) => {
      const forks = FLASH_FORKS[index];
      if (!forks || since < at || forksThrown > index) {
        return;
      }
      forksThrown = index + 1;
      const middle = { x: ARRIVAL.slidePx - offset, y: height * 0.56 };
      for (let fork = 0; fork < forks.count; fork += 1) {
        const angle = Math.random() * Math.PI * 2;
        const reach = forks.reach * (0.6 + Math.random() * 0.4);
        addArc(
          now,
          middle,
          {
            x: middle.x + Math.cos(angle) * reach,
            y: middle.y + Math.sin(angle) * reach * 0.7,
          },
          60 + Math.random() * 40
        );
      }
    });
  };
  const throwLandingBolts = (
    now: number,
    returnedAt: number,
    emergedMs: number,
    arcs: Arc[],
    outline: Outline
  ) => {
    if (landingThrown || now - returnedAt < emergedMs) {
      return;
    }
    landingThrown = true;
    for (let index = 0; index < LANDING_BOLTS * 4; index += 1) {
      if (arcs.length >= LANDING_BOLTS) {
        break;
      }
      const from =
        outline.edges[Math.floor(Math.random() * outline.edges.length)];
      const to =
        outline.coils[Math.floor(Math.random() * outline.coils.length)];
      const length = from && to ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
      if (
        from &&
        to &&
        length >= LANDING_ARC_PX.min &&
        length <= LANDING_ARC_PX.max
      ) {
        addArc(now, from, to);
      }
    }
  };
  return {
    reset: () => {
      landingThrown = false;
      forksThrown = 0;
    },
    throwFlashForks,
    throwLandingBolts,
  };
};
