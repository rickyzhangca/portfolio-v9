import type { CarGlow } from "@/components/lighting/car-glow";
import { wakeLamp } from "@/components/lighting/desk-lamp";
import { ARRIVAL, DEPARTURE, getFlameIntensity } from "@/lib/flux-charge";
import type { Arc } from "./charge-arcs";
import { GLARE_MS, GLOW, ORB_Y } from "./charge-config";
import type { getRift as readRift } from "./charge-rift";
import type { Trip } from "./flux-charge";
import type { TripTrails } from "./trip-renderer";

interface GlowFrame {
  arcs: Arc[];
  getBumperGlow: () => number;
  getPulse: () => number;
  getRift: () => ReturnType<typeof readRift>;
  height: number;
  igniteAt: number;
  level: number;
  lightMaps: HTMLCanvasElement[] | undefined;
  now: number;
  offset: number;
  returnedAt: number;
  trails: TripTrails[];
  trip: Trip;
  width: number;
}

export const writeGlow = (glow: CarGlow, frame: GlowFrame) => {
  const {
    arcs,
    getBumperGlow,
    getPulse,
    getRift,
    height,
    igniteAt,
    level,
    lightMaps,
    now,
    offset,
    returnedAt,
    trails,
    trip,
    width,
  } = frame;
  const [cold, warm] = glow.lights;
  const prevCold = cold.intensity;
  const prevWarm = warm.intensity;
  let sumX = 0;
  let sumY = 0;
  for (const arc of arcs) {
    sumX += (arc.from.x + arc.to.x) / 2;
    sumY += (arc.from.y + arc.to.y) / 2;
  }
  const bumperGlow = getBumperGlow();
  const chargeGlow =
    trip === "parked" && level > 0.05
      ? Math.max(level * 0.38, bumperGlow * 0.55)
      : 0;
  const bolts = Math.max(
    chargeGlow,
    arcs.length > 0
      ? Math.min(GLOW.bolts.max, arcs.length * GLOW.bolts.perArc) *
          (0.7 + Math.random() * 0.3)
      : 0
  );
  const rift = getRift();
  const riftLight =
    Math.max(rift.open, rift.heat, rift.orb * 0.7) *
    GLOW.flash.strength *
    (lightMaps ? 0.5 : 1);
  const landed = now - returnedAt - ARRIVAL.appearMs;
  const glare =
    trip === "returning" && landed >= 0
      ? Math.max(0, 1 - landed / GLARE_MS)
      : 0;
  const flash = glare * GLOW.flash.strength;
  if (riftLight > Math.max(bolts, flash)) {
    const isSlice = rift.open > 0 || rift.heat > 0;
    Object.assign(cold, {
      color: isSlice ? GLOW.flash.color : GLOW.plasma.color,
      intensity: riftLight * Math.min(1.2, getPulse()),
      x: rift.x - offset,
      y: height * ORB_Y,
      z: GLOW.bolts.z,
    });
  } else if (flash > bolts) {
    Object.assign(cold, {
      color: GLOW.flash.color,
      intensity: flash,
      x: width / 2,
      y: height * 0.56,
      z: GLOW.flash.z,
    });
  } else {
    const noseWeight = bumperGlow * 1.5;
    const totalWeight = arcs.length + noseWeight;
    Object.assign(cold, {
      color: GLOW.bolts.color,
      intensity: bolts,
      x:
        totalWeight > 0
          ? (sumX + width * 0.14 * noseWeight) / totalWeight
          : width * 0.14,
      y:
        totalWeight > 0
          ? (sumY + height * ORB_Y * noseWeight) / totalWeight
          : height * ORB_Y,
      z: GLOW.bolts.z,
    });
  }
  let fire = { intensity: 0, x: 0, y: 0 };
  for (const trail of trails) {
    const intensity = getFlameIntensity(trail.elapsed - igniteAt);
    const x = trail.shift.x - DEPARTURE.slicePx - offset;
    const near = intensity * Math.exp(-Math.max(0, -x) / 120);
    if (near > fire.intensity) {
      fire = { intensity: near, x, y: height * 0.55 + trail.shift.y };
    }
  }
  const flicker = 0.8 + 0.2 * Math.sin(now * 0.031) * Math.sin(now * 0.017);
  Object.assign(warm, {
    color: GLOW.fire.color,
    intensity: fire.intensity * GLOW.fire.strength * flicker,
    x: fire.x,
    y: fire.y,
    z: GLOW.fire.z,
  });
  if (
    cold.intensity > 0 ||
    warm.intensity > 0 ||
    prevCold > 0 ||
    prevWarm > 0
  ) {
    wakeLamp();
  }
};
