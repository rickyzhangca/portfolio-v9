import type { getStudioRig } from "./desk-lamp";
import { DEFAULT_GLASS_CAUSTIC, type DeskProxy } from "./desk-proxies";
import {
  CASTER_FLOATS,
  ENTRANCE_RISE_OFFSET_PX,
  ENTRANCE_RISE_SCALE_DELTA,
  type EntranceMeta,
  HEADER_FLOATS,
  MAX_CASTERS,
} from "./desk-shadow-plane-entrance";

export const writeShadowCaster = (
  data: Float32Array,
  count: number,
  cameraOrigin: { left: number; top: number },
  cameraScale: number,
  proxy: DeskProxy,
  fadeAlpha: number,
  riseLift: number,
  riseRemaining: number,
  meta: EntranceMeta
): string | null => {
  if (count >= MAX_CASTERS || fadeAlpha <= 0.002) {
    return null;
  }
  const base = HEADER_FLOATS + count * CASTER_FLOATS;
  const depthOpacity = proxy.opacity * proxy.depth * fadeAlpha;
  const bottomZ = proxy.bottomZ + riseLift;
  const topZ = proxy.topZ + riseLift;
  const extraLift = proxy.extraLift + riseLift;
  const glass = proxy.glass ? 1 : 0;
  const hasExplicitCaustic =
    proxy.causticR !== undefined &&
    proxy.causticG !== undefined &&
    proxy.causticB !== undefined;
  let causticR = 0;
  let causticG = 0;
  let causticB = 0;
  let causticStrength = 0;
  if (hasExplicitCaustic) {
    causticR = proxy.causticR ?? 0;
    causticG = proxy.causticG ?? 0;
    causticB = proxy.causticB ?? 0;
    causticStrength = causticR + causticG + causticB > 0.001 ? 1 : 0;
  } else if (proxy.glass) {
    [causticR, causticG, causticB] = DEFAULT_GLASS_CAUSTIC;
    causticStrength = 1;
  }
  let { cx, cy, halfW, halfH, cosA, sinA, radius } = proxy;
  if (riseRemaining > 1e-4) {
    const s = 1 - ENTRANCE_RISE_SCALE_DELTA * riseRemaining;
    const theta = meta.tiltRad * riseRemaining;
    const c = Math.cos(theta);
    const sn = Math.sin(theta);
    const ox = meta.hasOrigin
      ? cameraOrigin.left + meta.originX * cameraScale
      : cx;
    const oy = meta.hasOrigin
      ? cameraOrigin.top + meta.originY * cameraScale
      : cy;
    const dx = cx - ox;
    const dy = cy - oy;
    cx = ox + (dx * c - dy * sn) * s;
    cy =
      oy +
      (dx * sn + dy * c) * s +
      ENTRANCE_RISE_OFFSET_PX * riseRemaining * cameraScale;
    halfW *= s;
    halfH *= s;
    radius *= s;
    const nextCos = cosA * c - sinA * sn;
    const nextSin = cosA * sn + sinA * c;
    cosA = nextCos;
    sinA = nextSin;
  }
  data[base] = cx;
  data[base + 1] = cy;
  data[base + 2] = halfW;
  data[base + 3] = halfH;
  data[base + 4] = cosA;
  data[base + 5] = sinA;
  data[base + 6] = radius;
  data[base + 7] = depthOpacity;
  data[base + 8] = bottomZ;
  data[base + 9] = topZ;
  data[base + 10] = extraLift;
  data[base + 11] = glass;
  data[base + 12] = causticR;
  data[base + 13] = causticG;
  data[base + 14] = causticB;
  data[base + 15] = causticStrength;
  return `${Math.round(cx * 4)},${Math.round(cy * 4)},${Math.round(halfW * 4)},${Math.round(halfH * 4)},${Math.round(cosA * 100)},${Math.round(bottomZ * 4)},${Math.round(topZ * 4)},${Math.round(depthOpacity * 100)},${glass},${Math.round(causticR * 255)},${Math.round(causticG * 255)},${Math.round(causticB * 255)};`;
};

export const writeShadowHeader = (
  data: Float32Array,
  {
    cameraOrigin,
    cameraScale,
    count,
    heightPx,
    intensity,
    lamp,
    nocturneGlow,
    nocturneMix,
    studioRig,
    vh,
    vw,
  }: {
    cameraOrigin: { left: number; top: number };
    cameraScale: number;
    count: number;
    heightPx: number;
    intensity: number;
    lamp: { x: number; y: number };
    nocturneGlow: number;
    nocturneMix: number;
    studioRig: ReturnType<typeof getStudioRig>;
    vh: number;
    vw: number;
  }
) => {
  data[0] = vw;
  data[1] = vh;
  data[2] = count;
  data[3] = intensity;
  data[4] = lamp.x;
  data[5] = lamp.y;
  data[6] = heightPx;
  data[7] = cameraScale;
  data[8] = nocturneMix;
  data[9] = nocturneGlow;
  data[10] = studioRig.horizon.angleRad;
  data[11] = studioRig.renderPass;
  data[12] = cameraOrigin.left;
  data[13] = cameraOrigin.top;
  data[14] = studioRig.stripTint.x;
  data[15] = studioRig.stripTint.y;
  data[16] = studioRig.horizon.ax;
  data[17] = studioRig.horizon.ay;
  data[18] = studioRig.horizon.z;
  data[19] = studioRig.stripTint.z;
  data[20] = studioRig.horizon.bx;
  data[21] = studioRig.horizon.by;
  data[22] = studioRig.horizon.z;
  data[23] = 0;
};
