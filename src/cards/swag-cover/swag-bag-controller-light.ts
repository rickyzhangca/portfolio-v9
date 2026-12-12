import {
  getEffectiveLampHeight,
  getLampIntensity,
  getLampPointer,
  getNocturneMix,
  getStudioRig,
} from "@/components/lighting/desk-lamp";
import {
  DAY_AMBIENT,
  DAY_KEY_COLOR,
  LAMP_KEY_COLOR,
  mix,
  mix3,
  NO_LOOK,
  NO_STRIP,
  NOCTURNE_AMBIENT,
  NOCTURNE_ENV,
  NOCTURNE_KEY_COLOR,
  NOCTURNE_TINT,
  STATIC_KEY,
} from "./swag-bag-controller-config";
import type { BagLight } from "./swag-bag-renderer";

export const computeLight = (
  isLampOn: boolean,
  rect: DOMRect,
  scale: number
): BagLight => {
  const intensity = isLampOn ? getLampIntensity() : 0;
  if (intensity <= 0) {
    return {
      ambient: DAY_AMBIENT,
      env: 1,
      envTint: [1, 1, 1],
      keyColor: DAY_KEY_COLOR,
      keyPosition: STATIC_KEY,
      look: NO_LOOK,
      strip: NO_STRIP,
    };
  }
  const night = getNocturneMix();
  const lamp = getLampPointer();
  const { horizon, nocturneGlow, renderPass, stripTint } = getStudioRig();
  const lampKey = {
    x: (lamp.x - rect.left) / scale,
    y: (lamp.y - rect.top) / scale,
    z: getEffectiveLampHeight() / scale,
  };
  const stripKey = {
    x: (horizon.cx - rect.left) / scale,
    y: (horizon.cy - rect.top) / scale,
    z: horizon.z / scale,
  };
  const lit = {
    x: mix(lampKey.x, stripKey.x, night),
    y: mix(lampKey.y, stripKey.y, night),
    z: mix(lampKey.z, stripKey.z, night),
  };
  const tint = [stripTint.x, stripTint.y, stripTint.z];
  const nightColor = NOCTURNE_KEY_COLOR.map(
    (channel, index) =>
      channel * (tint[index] ?? 1) * (0.6 + 0.4 * nocturneGlow)
  ) as unknown as readonly [number, number, number];
  return {
    ambient: mix3(DAY_AMBIENT, NOCTURNE_AMBIENT, night),
    env: mix(1, NOCTURNE_ENV, night),
    envTint: mix3([1, 1, 1], NOCTURNE_TINT, night),
    keyColor: mix3(
      DAY_KEY_COLOR,
      mix3(LAMP_KEY_COLOR, nightColor, night),
      intensity
    ),
    look: [stripTint.x, stripTint.y, stripTint.z, renderPass],
    keyPosition: {
      x: mix(STATIC_KEY.x, lit.x, intensity),
      y: mix(STATIC_KEY.y, lit.y, intensity),
      z: mix(STATIC_KEY.z, lit.z, intensity),
    },
    strip: {
      a: {
        x: (horizon.ax - rect.left) / scale,
        y: (horizon.ay - rect.top) / scale,
        z: horizon.z / scale,
      },
      b: {
        x: (horizon.bx - rect.left) / scale,
        y: (horizon.by - rect.top) / scale,
        z: horizon.z / scale,
      },
      glow: nocturneGlow,
      night: night * intensity,
      scale,
    },
  };
};
