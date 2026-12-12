import {
  ARROWHEAD_MESH,
  ARROWHEAD_MODEL,
  DART_SHEET_LENGTH,
  DART_SHEET_WIDTH,
  type Vec2,
} from "@/lib/origami-plane";

const computeTriangleAffine = (
  src: readonly [Vec2, Vec2, Vec2],
  dst: readonly [Vec2, Vec2, Vec2]
): readonly [number, number, number, number, number, number] => {
  const [s0, s1, s2] = src;
  const [d0, d1, d2] = dst;
  const sx1 = s1[0] - s0[0];
  const sy1 = s1[1] - s0[1];
  const sx2 = s2[0] - s0[0];
  const sy2 = s2[1] - s0[1];
  const det = sx1 * sy2 - sx2 * sy1;
  if (Math.abs(det) < 1e-6) {
    return [1, 0, 0, 1, 0, 0];
  }
  const dx1 = d1[0] - d0[0];
  const dy1 = d1[1] - d0[1];
  const dx2 = d2[0] - d0[0];
  const dy2 = d2[1] - d0[1];

  const a = (dx1 * sy2 - dx2 * sy1) / det;
  const c = (sx1 * dx2 - sx2 * dx1) / det;
  const b = (dy1 * sy2 - dy2 * sy1) / det;
  const d = (sx1 * dy2 - sx2 * dy1) / det;
  const e = d0[0] - a * s0[0] - c * s0[1];
  const f = d0[1] - b * s0[0] - d * s0[1];
  return [a, b, c, d, e, f];
};

/** Finds the affine mapping from Arrowhead's folded upper wing onto the flat sheet. */
export const getArrowheadUpperWingAffine = (): readonly [
  number,
  number,
  number,
  number,
  number,
  number,
] => {
  let vertexIndex = 0;
  for (const panel of ARROWHEAD_MODEL.panels) {
    const triCount = panel.polygon.length - 2;
    const panelVerts = ARROWHEAD_MESH.vertices.slice(
      vertexIndex,
      vertexIndex + triCount * 3
    );
    vertexIndex += triCount * 3;
    const [firstVert] = panelVerts;
    if (!(firstVert && panel.isExposed)) {
      continue;
    }
    const minX = Math.min(...panelVerts.map((v) => v.position[0]));
    const minY = Math.min(...panelVerts.map((v) => v.position[1]));
    if (minX < 105 && minY < 45) {
      let vNose = firstVert;
      let vTip = firstVert;
      let vNotch = firstVert;
      let bestScore = Number.NEGATIVE_INFINITY;
      for (const v of panelVerts) {
        if (v.position[0] > vNose.position[0]) {
          vNose = v;
        }
        if (v.position[1] < vTip.position[1]) {
          vTip = v;
        }
        const score = v.position[1] - 0.35 * v.position[0];
        if (score > bestScore) {
          bestScore = score;
          vNotch = v;
        }
      }
      return computeTriangleAffine(
        [
          [vNose.position[0], vNose.position[1]],
          [vTip.position[0], vTip.position[1]],
          [vNotch.position[0], vNotch.position[1]],
        ],
        [
          [vNose.uv[0] * DART_SHEET_WIDTH, vNose.uv[1] * DART_SHEET_LENGTH],
          [vTip.uv[0] * DART_SHEET_WIDTH, vTip.uv[1] * DART_SHEET_LENGTH],
          [vNotch.uv[0] * DART_SHEET_WIDTH, vNotch.uv[1] * DART_SHEET_LENGTH],
        ]
      );
    }
  }
  return [1, 0, 0, 1, 0, 0];
};
