import { evalPanelPointRaw } from "./origami-plane-eval";
import { clamp, cross3, dot3, smoothstep, sub3 } from "./origami-plane-math";
import { ARROWHEAD_MODEL, BASIC_DART_MODEL } from "./origami-plane-models";
import type {
  OrigamiMesh,
  OrigamiModel,
  OrigamiVertex,
  Vec2,
  Vec3,
} from "./origami-plane-types";

/**
 * Evaluates an `OrigamiModel` at `foldProgress ∈ [0, 1]` into a 3D triangle
 * mesh with smooth centering interpolation (zero bounding-box velocity kinks!)
 * and exact `z >= 0` desk grounding.
 */
export const evaluateOrigamiMesh = (
  model: OrigamiModel,
  foldProgress = 1
): OrigamiMesh => {
  const L = model.sheetLength;
  const W = model.sheetWidth;
  const halfW = W / 2;
  const p = clamp(foldProgress, 0, 1);

  // Smooth C^1 interpolation from flat-sheet center (at p = 0) to folded center
  // (at p = 1) so the paper never jumps or wobbles as flaps swing through 90°.
  const centerBlend = smoothstep(0.0, 1.0, p);
  const shiftX =
    model.flatOffset[0] +
    (model.foldedOffset[0] - model.flatOffset[0]) * centerBlend;
  const shiftY =
    model.flatOffset[1] +
    (model.foldedOffset[1] - model.flatOffset[1]) * centerBlend;

  interface EvalPoly {
    normal: Vec3;
    positions: Vec3[];
    uvs: Vec2[];
  }

  const evaluated: EvalPoly[] = [];
  let rawMinZ = Number.POSITIVE_INFINITY;

  for (const panel of model.panels) {
    const positions: Vec3[] = [];
    const uvs: Vec2[] = [];
    let normal: Vec3 = [0, 0, 1];

    for (let i = 0; i < panel.polygon.length; i += 1) {
      const [s, t] = panel.polygon[i];
      const { normal: resNormal, pos: resPos } = evalPanelPointRaw(
        panel,
        s,
        t,
        L,
        p
      );
      if (i === 0) {
        normal = resNormal;
      }
      const shifted: Vec3 = [resPos[0] + shiftX, resPos[1] + shiftY, resPos[2]];
      positions.push(shifted);
      uvs.push([(s + halfW) / W, t / L]);
      rawMinZ = Math.min(rawMinZ, shifted[2]);
    }
    evaluated.push({ normal, positions, uvs });
  }

  const shiftZ = -rawMinZ;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  const vertices: OrigamiVertex[] = [];

  for (const raw of evaluated) {
    const grounded: Vec3[] = [];
    for (const [gx, gy, rawGz] of raw.positions) {
      const gz = rawGz + shiftZ;
      minX = Math.min(minX, gx);
      maxX = Math.max(maxX, gx);
      minY = Math.min(minY, gy);
      maxY = Math.max(maxY, gy);
      maxZ = Math.max(maxZ, gz);
      grounded.push([gx, gy, gz]);
    }

    for (let i = 1; i < grounded.length - 1; i += 1) {
      const idx = [0, i, i + 1];
      const e1 = sub3(grounded[idx[1]], grounded[idx[0]]);
      const e2 = sub3(grounded[idx[2]], grounded[idx[0]]);
      const triN = cross3(e1, e2);
      if (dot3(triN, raw.normal) < 0) {
        const [, second, third] = idx;
        idx[1] = third;
        idx[2] = second;
      }

      for (const k of idx) {
        vertices.push({
          ao: 1.0,
          edge: 1.0,
          faceSide: 0,
          normal: raw.normal,
          position: grounded[k],
          uv: raw.uvs[k],
        });
      }
    }
  }

  return {
    bounds: {
      maxX,
      maxY,
      maxZ,
      minX,
      minY,
      minZ: 0,
    },
    vertices,
  };
};

export const ARROWHEAD_MESH: OrigamiMesh = evaluateOrigamiMesh(
  ARROWHEAD_MODEL,
  1
);
export const BASIC_DART_MESH: OrigamiMesh = evaluateOrigamiMesh(
  BASIC_DART_MODEL,
  1
);
