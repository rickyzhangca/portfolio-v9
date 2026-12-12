import type { BuilderPoly } from "./origami-plane-builder-types";
import type { Vec2, Vec3 } from "./origami-plane-types";

/** Splits a polygon along a plane given its vertices' signed distances. */
export const cutPolyByPlane = (
  p: BuilderPoly,
  dists: number[],
  EPS: number
) => {
  const posUv: Vec2[] = [];
  const posCur: Vec3[] = [];
  const negUv: Vec2[] = [];
  const negCur: Vec3[] = [];
  const count = p.cur.length;

  for (let i = 0; i < count; i += 1) {
    const j = (i + 1) % count;
    const di = dists[i];
    const dj = dists[j];
    const uvi = p.uv[i];
    const uvj = p.uv[j];
    const curi = p.cur[i];
    const curj = p.cur[j];

    if (di >= -EPS) {
      posUv.push(uvi);
      posCur.push(curi);
    }
    if (di <= EPS) {
      negUv.push(uvi);
      negCur.push(curi);
    }
    if ((di > EPS && dj < -EPS) || (di < -EPS && dj > EPS)) {
      const frac = di / (di - dj);
      const midUv: Vec2 = [
        uvi[0] + frac * (uvj[0] - uvi[0]),
        uvi[1] + frac * (uvj[1] - uvi[1]),
      ];
      const midCur: Vec3 = [
        curi[0] + frac * (curj[0] - curi[0]),
        curi[1] + frac * (curj[1] - curi[1]),
        curi[2] + frac * (curj[2] - curi[2]),
      ];
      posUv.push(midUv);
      posCur.push(midCur);
      negUv.push(midUv);
      negCur.push(midCur);
    }
  }
  return { negCur, negUv, posCur, posUv };
};
