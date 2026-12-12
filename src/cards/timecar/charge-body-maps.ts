import {
  CAR_LIGHT,
  CAR_LIGHT_TILES,
  getCutBlend,
  getLightBlend,
  type LightShare,
} from "@/lib/flux-charge";
import type { Arc } from "./charge-arcs";
import { CAR_LIGHT_GAIN, RIM_BOLTS } from "./charge-config";
import type { getRift } from "./charge-rift";

export const createBodyMapRenderer = (
  lightContext: CanvasRenderingContext2D | null,
  width: number,
  height: number
) => {
  const drawMaps = (
    maps: HTMLCanvasElement[],
    first: number,
    shares: LightShare[],
    strength: number
  ) => {
    if (!lightContext) {
      return;
    }
    for (const [index, weight] of shares) {
      const map = maps[first + index];
      const alpha = Math.min(1, strength * weight);
      if (map && alpha > 0.004) {
        lightContext.globalAlpha = alpha;
        lightContext.drawImage(map, 0, 0, width, height);
      }
    }
    lightContext.globalAlpha = 1;
  };
  const drawRiftLight = (
    maps: HTMLCanvasElement[],
    rift: ReturnType<typeof getRift>,
    offset: number,
    returning: boolean
  ) => {
    const carPx = CAR_LIGHT.metres * CAR_LIGHT.pxPerMetre;
    const nose = (width - carPx) / 2;
    const at = rift.x - offset;
    const flicker = 0.9 + Math.random() * 0.1;
    if (returning) {
      const strength = Math.max(rift.heat, rift.open);
      drawMaps(
        maps,
        CAR_LIGHT_TILES.exit,
        getCutBlend(CAR_LIGHT.exitAt, (at - nose) / carPx, false),
        strength * CAR_LIGHT_GAIN.slice * flicker
      );
      return;
    }
    if (at <= nose) {
      const strength = Math.min(1, rift.orb * 1.6 + rift.open);
      drawMaps(
        maps,
        CAR_LIGHT_TILES.orb,
        getLightBlend(CAR_LIGHT.orbAhead, (nose - at) / CAR_LIGHT.pxPerMetre),
        strength * CAR_LIGHT_GAIN.orb * flicker
      );
      return;
    }
    const strength = Math.max(rift.heat, rift.open, rift.orb);
    drawMaps(
      maps,
      CAR_LIGHT_TILES.slice,
      getCutBlend(CAR_LIGHT.sliceAt, (at - nose) / carPx, true),
      strength * CAR_LIGHT_GAIN.slice * flicker
    );
  };
  const drawRimLight = (
    maps: HTMLCanvasElement[],
    arcs: Arc[],
    now: number
  ) => {
    let front = 0;
    let back = 0;
    for (const arc of arcs) {
      if (arc.dark) {
        continue;
      }
      const fade = Math.sqrt(Math.max(0, 1 - (now - arc.born) / arc.life));
      if ((arc.from.x + arc.to.x) / 2 < width / 2) {
        front += fade;
      } else {
        back += fade;
      }
    }
    drawMaps(
      maps,
      CAR_LIGHT_TILES.rimFront,
      [[0, Math.min(1, front / RIM_BOLTS)]],
      CAR_LIGHT_GAIN.rim
    );
    drawMaps(
      maps,
      CAR_LIGHT_TILES.rimRear,
      [[0, Math.min(1, back / RIM_BOLTS)]],
      CAR_LIGHT_GAIN.rim
    );
  };
  return { drawRiftLight, drawRimLight };
};
