import {
  type LocalShadowProxy,
  MAX_RECEIVER_PROXIES,
  PROXY_FLOATS,
} from "./desk-proxies-types";

/**
 * Packs up to `MAX_RECEIVER_PROXIES` local proxies into a Float32Array uniform
 * buffer starting at `floatOffset` (each entry = 12 floats = 3 vec4f).
 * Unused slots are zero-filled so the shader exits early on `axes.w <= 0`.
 */
export const packReceiverProxies = (
  proxies: readonly LocalShadowProxy[],
  target: Float32Array,
  floatOffset: number,
  extraOffsetX = 0,
  extraOffsetY = 0
) => {
  for (let i = 0; i < MAX_RECEIVER_PROXIES; i += 1) {
    const base = floatOffset + i * PROXY_FLOATS;
    const p = proxies[i];
    if (!p) {
      target.fill(0, base, base + PROXY_FLOATS);
      continue;
    }
    target[base] = p.cx + extraOffsetX;
    target[base + 1] = p.cy + extraOffsetY;
    target[base + 2] = p.halfW;
    target[base + 3] = p.halfH;
    target[base + 4] = p.cosA;
    target[base + 5] = p.sinA;
    target[base + 6] = p.radius;
    target[base + 7] = p.depthOpacity;
    target[base + 8] = p.bottomZ;
    target[base + 9] = p.topZ;
    target[base + 10] = p.shapeCode;
    target[base + 11] = 0;
  }
};
