import { cutPolyByPlane } from "./origami-plane-builder-cut";
import type { BuilderPoly } from "./origami-plane-builder-types";
import { finalizeSheetModel } from "./origami-plane-finalize";
import {
  dot3,
  normalize3,
  rotatePointAroundAxis,
  sub3,
} from "./origami-plane-math";
import type {
  OrigamiModel,
  PaperPlaneVariant,
  Vec2,
  Vec3,
} from "./origami-plane-types";

export const createSheetBuilder = (width: number, length: number) => {
  const h = width / 2;
  const L = length;
  // Subtle 2.0px hand-cut / softened sheet corners so 90° corners never look razor-CG,
  // while remaining one single connected, watertight 8-gon at foldProgress = 0!
  const c = 2.0;
  const initialUv: Vec2[] = [
    [-h + c, 0],
    [h - c, 0],
    [h, c],
    [h, L - c],
    [h - c, L],
    [-h + c, L],
    [-h, L - c],
    [-h, c],
  ];
  let polys: BuilderPoly[] = [
    {
      cur: initialUv.map(([s, t]): Vec3 => [L - t, s, 0]),
      side: 0,
      steps: [],
      uv: initialUv,
      zOrder: 0,
    },
  ];
  let maxTop = 0;
  let minBot = 0;

  const splitAndFold = (options: {
    angleRad: number;
    axisDir: Vec3;
    filter?: (poly: BuilderPoly) => boolean;
    is3D?: boolean;
    name: string;
    planeNormal: Vec3;
    planeOrigin: Vec3;
    setSide?: -1 | 0 | 1 | null;
    toTop?: boolean | null;
    window: readonly [number, number];
  }) => {
    const {
      angleRad,
      axisDir,
      filter,
      is3D = false,
      name,
      planeNormal,
      planeOrigin,
      setSide = null,
      toTop = null,
      window,
    } = options;
    const ax = normalize3(axisDir);
    const nrm = normalize3(planeNormal);
    const next: BuilderPoly[] = [];
    const EPS = 1e-4;
    const prevMax = maxTop;
    const prevMin = minBot;

    const computeNextZ = (oldZ: number): number => {
      if (toTop === null) {
        return oldZ;
      }
      if (toTop) {
        const z = prevMax + (prevMax - oldZ) + 1;
        maxTop = Math.max(maxTop, z);
        return z;
      }
      const z = prevMin - (oldZ - prevMin) - 1;
      minBot = Math.min(minBot, z);
      return z;
    };

    for (const p of polys) {
      if (filter && !filter(p)) {
        next.push(p);
        continue;
      }
      const dists = p.cur.map((v) => dot3(sub3(v, planeOrigin), nrm));
      const maxD = Math.max(...dists);
      const minD = Math.min(...dists);
      if (maxD <= EPS) {
        next.push(p);
        continue;
      }
      if (minD >= -EPS) {
        const newZ = computeNextZ(p.zOrder);
        next.push({
          cur: p.cur.map((v) =>
            rotatePointAroundAxis(v, planeOrigin, ax, angleRad)
          ),
          side: setSide ?? p.side,
          steps: [
            ...p.steps,
            {
              angleRad,
              axis: ax,
              is3D,
              name,
              origin: planeOrigin,
              rawZOrder: newZ,
              window,
            },
          ],
          uv: p.uv,
          zOrder: newZ,
        });
        continue;
      }

      const { negCur, negUv, posCur, posUv } = cutPolyByPlane(p, dists, EPS);

      if (negCur.length >= 3) {
        next.push({
          ...p,
          cur: negCur,
          uv: negUv,
        });
      }
      if (posCur.length >= 3) {
        const newZ = computeNextZ(p.zOrder);
        next.push({
          cur: posCur.map((v) =>
            rotatePointAroundAxis(v, planeOrigin, ax, angleRad)
          ),
          side: setSide ?? p.side,
          steps: [
            ...p.steps,
            {
              angleRad,
              axis: ax,
              is3D,
              name,
              origin: planeOrigin,
              rawZOrder: newZ,
              window,
            },
          ],
          uv: posUv,
          zOrder: newZ,
        });
      }
    }
    polys = next;
  };

  const finalize = (
    id: PaperPlaneVariant,
    name: string,
    isExposedFn: (poly: BuilderPoly, minZOrderOnWing: number) => boolean
  ): OrigamiModel =>
    finalizeSheetModel(polys, width, length, id, name, isExposedFn);

  return { finalize, splitAndFold };
};
