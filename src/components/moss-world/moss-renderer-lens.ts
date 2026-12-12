import type { MossGlassLens } from "./moss-renderer-types";

export const writeLens = (
  f: Float32Array,
  rectOffset: number,
  styleOffset: number,
  lens: MossGlassLens | null | undefined,
  defaultBevel: number,
  defaultRefract: number
) => {
  if (!lens || lens.width <= 1 || lens.height <= 1) {
    f[rectOffset] = 0;
    f[rectOffset + 1] = 0;
    f[rectOffset + 2] = 0;
    f[rectOffset + 3] = 0;
    f[styleOffset] = 0;
    f[styleOffset + 1] = 0;
    f[styleOffset + 2] = 0;
    f[styleOffset + 3] = 0;
    return false;
  }
  f[rectOffset] = lens.x;
  f[rectOffset + 1] = lens.y;
  f[rectOffset + 2] = lens.width;
  f[rectOffset + 3] = lens.height;
  f[styleOffset] = lens.cornerRadius;
  f[styleOffset + 1] = lens.bevelWidth ?? defaultBevel;
  f[styleOffset + 2] = lens.refractStrength ?? defaultRefract;
  f[styleOffset + 3] = 1 + Math.min(1, Math.max(0, lens.glow ?? 0));
  return true;
};
