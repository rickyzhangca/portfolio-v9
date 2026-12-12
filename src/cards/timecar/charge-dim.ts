import { ARRIVAL, DRIVE_END_MS, OPEN_MS, RETURN_MS } from "@/lib/flux-charge";
import { ROOM_DIM } from "./charge-config";
import type { createDimLayer } from "./charge-dim-layer";
import type { Trip } from "./flux-charge";

interface DimFrame {
  departedAt: number;
  dt: number;
  level: number;
  now: number;
  obscured: boolean;
  plasmaActive: boolean;
  plasmaLight: number;
  plasmaShift: number;
  reducedMotion: boolean;
  returnedAt: number;
  trip: Trip;
}

export const createRoomDim = (layer: ReturnType<typeof createDimLayer>) => {
  let dim = 0;
  let dimPool = 0;
  const write = ({
    departedAt,
    dt,
    level,
    now,
    obscured,
    plasmaActive,
    plasmaLight,
    plasmaShift,
    reducedMotion,
    returnedAt,
    trip,
  }: DimFrame) => {
    if (obscured) {
      dim = 0;
      layer.remove();
      layer.raise(false);
      return;
    }
    let target: number;
    if (reducedMotion) {
      target = 0;
    } else if (trip === "departing") {
      target = now - departedAt < OPEN_MS ? 1 : 0;
    } else if (trip === "away") {
      target = 0;
    } else if (trip === "returning") {
      target = now - returnedAt < ROOM_DIM.returnMs ? 1 : 0;
    } else {
      target = level * ROOM_DIM.parked;
    }
    let seconds: number = ROOM_DIM.inSeconds;
    if (target <= dim) {
      seconds =
        trip === "returning" || trip === "parked"
          ? ROOM_DIM.outSeconds
          : ROOM_DIM.liftSeconds;
    }
    dim += (target - dim) * (1 - Math.exp(-dt / seconds));
    if (target === 0 && dim < 0.015) {
      dim = 0;
    }
    layer.raise(
      level > 0 ||
        plasmaActive ||
        trip === "departing" ||
        (trip === "returning" && now - returnedAt < RETURN_MS)
    );
    if (dim === 0) {
      layer.remove();
      return;
    }
    layer.ensure();
    const carStands =
      trip === "parked" ||
      (trip === "departing" && now - departedAt < DRIVE_END_MS) ||
      (trip === "returning" && now - returnedAt >= ARRIVAL.appearMs);
    const poolTarget = Math.min(
      ROOM_DIM.poolMax,
      Math.max(plasmaLight * 1.3, carStands ? ROOM_DIM.carPool : 0)
    );
    dimPool +=
      (poolTarget - dimPool) * (1 - Math.exp(-dt / ROOM_DIM.poolSeconds));
    const dark = dim * ROOM_DIM.outer;
    const flatOpacity = dark * (1 - dimPool);
    const poolOpacity = 1 - (1 - dark) / (1 - flatOpacity);
    layer.write(poolOpacity, flatOpacity, plasmaShift);
  };
  return {
    clear: () => {
      dim = 0;
    },
    isSettled: () => dim === 0,
    write,
  };
};
