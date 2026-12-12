import type { BuilderPoly } from "./origami-plane-builder-types";
import { evalPanelPointRaw } from "./origami-plane-eval";
import type {
  OrigamiModel,
  OrigamiPanelDef,
  PaperPlaneVariant,
  Vec3,
} from "./origami-plane-types";
import { PLANE_CY, PLANE_WIDTH } from "./origami-plane-types";

export const finalizeSheetModel = (
  polys: BuilderPoly[],
  width: number,
  length: number,
  id: PaperPlaneVariant,
  name: string,
  isExposedFn: (poly: BuilderPoly, minZOrderOnWing: number) => boolean
): OrigamiModel => {
  // Compress all raw zOrders appearing across any step into compact centered ranks.
  const allRawZ = new Set<number>([0]);
  for (const p of polys) {
    allRawZ.add(p.zOrder);
    for (const st of p.steps) {
      allRawZ.add(st.rawZOrder);
    }
  }
  const sortedZ = [...allRawZ].sort((a, b) => a - b);
  const zeroIdx = sortedZ.indexOf(0);
  const rankOf = (raw: number): number => sortedZ.indexOf(raw) - zeroIdx;

  const wingPolys = polys.filter((p) =>
    p.steps.some((st) => st.name.startsWith("wing"))
  );
  const minWingZOrder = wingPolys.reduce(
    (acc, p) => Math.min(acc, p.zOrder),
    0
  );

  const panels: OrigamiPanelDef[] = polys.map((p, idx) => ({
    id: `${id}-p${idx}`,
    isExposed: isExposedFn(p, minWingZOrder),
    polygon: p.uv,
    steps: p.steps.map((st) => ({
      angleRad: st.angleRad,
      axis: st.axis,
      is3D: st.is3D,
      name: st.name,
      origin: st.origin,
      postRank: rankOf(st.rawZOrder),
      window: st.window,
    })),
  }));

  const flatOffset: Vec3 = [(PLANE_WIDTH - length) * 0.5, PLANE_CY, 0];

  // Measure raw folded bounds at foldProgress = 1 to compute exact foldedOffset.
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (const panel of panels) {
    for (const [s, t] of panel.polygon) {
      const {
        pos: [px, py, pz],
      } = evalPanelPointRaw(panel, s, t, length, 1);
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
      minZ = Math.min(minZ, pz);
      maxZ = Math.max(maxZ, pz);
    }
  }

  const foldedOffset: Vec3 = [
    (PLANE_WIDTH - (maxX - minX)) * 0.5 - minX,
    PLANE_CY - (minY + maxY) * 0.5,
    -minZ,
  ];

  return {
    flatOffset,
    foldedBounds: {
      maxX: maxX + foldedOffset[0],
      maxY: maxY + foldedOffset[1],
      maxZ: maxZ + foldedOffset[2],
      minX: minX + foldedOffset[0],
      minY: minY + foldedOffset[1],
      minZ: 0,
    },
    foldedOffset,
    id,
    name,
    panels,
    sheetLength: length,
    sheetWidth: width,
  };
};
