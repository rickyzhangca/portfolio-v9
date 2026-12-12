import {
  CHARGE_ORB,
  DEPARTURE,
  getMotePoint,
  type Point,
} from "@/lib/flux-charge";
import { ORB_Y } from "./charge-config";
import type { Mote } from "./charge-motes";
import type { Trip } from "./flux-charge";

interface OrbFrame {
  absorbedMass: number;
  charging: boolean;
  dt: number;
  fedOrb: number;
  height: number;
  impactKick: Point;
  impactSurge: number;
  impactVel: Point;
  level: number;
  motes: Mote[];
  now: number;
  trip: Trip;
}

export const stepOrb = (frame: OrbFrame) => {
  const {
    charging,
    dt,
    height,
    impactKick,
    impactVel,
    level,
    motes,
    now,
    trip,
  } = frame;
  let { absorbedMass, fedOrb, impactSurge } = frame;
  if (trip === "parked") {
    const parkedLead = DEPARTURE.orbLeadPx * CHARGE_ORB.lead;
    for (const mote of motes) {
      const t = (now - mote.born) / mote.life;
      if (!mote.absorbed && t >= 0.78) {
        mote.absorbed = true;
        absorbedMass = Math.min(1.05, absorbedMass + 0.082);
        const to = {
          x: -parkedLead + mote.toOffset.x,
          y: height * ORB_Y + mote.toOffset.y,
        };
        const pBefore = getMotePoint(mote.from, to, mote.bow, 0.66);
        const pHit = getMotePoint(mote.from, to, mote.bow, 0.78);
        const dx = pHit.x - pBefore.x;
        const dy = pHit.y - pBefore.y;
        const len = Math.hypot(dx, dy) || 1;
        impactVel.x += (dx / len) * 78;
        impactVel.y += (dy / len) * 92;
        impactSurge = Math.min(1.1, impactSurge + 0.48);
      }
    }
    const springK = 155;
    const damping = 13;
    impactVel.x += (-springK * impactKick.x - damping * impactVel.x) * dt;
    impactVel.y += (-springK * impactKick.y - damping * impactVel.y) * dt;
    impactKick.x = Math.max(-9, Math.min(9, impactKick.x + impactVel.x * dt));
    impactKick.y = Math.max(-9, Math.min(9, impactKick.y + impactVel.y * dt));
    impactSurge *= Math.exp(-dt * 7.5);
    if (charging) {
      if (level >= CHARGE_ORB.from) {
        const seed = 0.11 * Math.min(1, (level - CHARGE_ORB.from) / 0.07);
        const target = seed + absorbedMass;
        fedOrb += (target - fedOrb) * Math.min(1, dt * 14);
      }
    } else {
      const hasInFlightMote = motes.some(
        (mote) => (now - mote.born) / mote.life < 0.92
      );
      if (hasInFlightMote) {
        fedOrb = Math.max(0.22, fedOrb - dt * 0.18);
      } else {
        fedOrb = Math.max(0, fedOrb - dt / 0.26);
        absorbedMass = Math.max(0, absorbedMass - dt / 0.26);
      }
    }
  } else {
    for (const mote of motes) {
      if (!mote.absorbed && (now - mote.born) / mote.life >= 0.78) {
        mote.absorbed = true;
        impactSurge = Math.min(1.1, impactSurge + 0.3);
      }
    }
    fedOrb = 0;
    absorbedMass = 0;
    impactKick.x = 0;
    impactKick.y = 0;
    impactVel.x = 0;
    impactVel.y = 0;
    impactSurge *= Math.exp(-dt * 10);
  }
  return { absorbedMass, fedOrb, impactSurge };
};
