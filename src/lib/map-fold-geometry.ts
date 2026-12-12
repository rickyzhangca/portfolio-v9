import {
  CREASES,
  FOLD_COLUMNS,
  FOLD_PARAMS,
  FOLD_ROWS,
  type FoldPose,
  PANEL_HEIGHT,
  PANEL_WIDTH,
  SHEET_WIDTH,
} from "./map-fold-params";
import {
  type Vec3,
  identity,
  multiply,
  rotateX,
  rotateY,
  rotateZ,
  scaling,
  transformPoint,
  translate,
} from "./map-fold-matrix";
import { clamp01, radians } from "./map-fold-timeline";

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

export interface PanelPlacement {
  column: number;
  /** Panel px to the card's sheet space, centred on the booklet. */
  matrix: number[];
  row: number;
}

/**
 * A matrix per panel, row by row. `focusScale` is the sheet's size once
 * held open, relative to the booklet on the desk; `turn` (deg) is how far
 * the open sheet is turned, as it grows, to stand upright on a tall screen;
 * `restTilt` (deg) is how the booklet lies on the desk.
 */
/** How near flat (of the 0-1 fold progress) a hinge snaps to one plane. */
export const CROSS_FLAT = 0.005;

export const getPanelPlacements = (
  pose: FoldPose,
  focusScale: number,
  turn = 0,
  restTilt: number = FOLD_PARAMS.restTilt
): PanelPlacement[] => {
  const { levelPower, liftZ, residual, thickness } = FOLD_PARAMS;
  const gammas = pose.creases.map((open) => 180 + (residual - 180) * open);
  // Accordion chain from column 0. Crease i folds column i + 1 toward the
  // viewer (even i) or away (odd i); its axis sits on that side of the paper
  // by half a thickness, so the folded layers stack instead of overlapping.
  const chain: number[][] = [identity()];
  for (let i = 0; i < CREASES; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = (i + 1) * PANEL_WIDTH;
    const z = (-side * thickness) / 2;
    const hinge = multiply(
      translate(x, 0, z),
      multiply(rotateY(radians(side * gammas[i])), translate(-x, 0, -z))
    );
    chain.push(multiply(chain[i], hinge));
  }
  // The cross fold turns the top row over onto the bottom one, over the
  // stack. Its axis sits on top of the stack only while the stack is
  // closed: once the accordion opens the sheet is one layer, and an axis
  // left up there pulls the rows apart into a visible seam.
  const meanGamma = gammas.reduce((sum, g) => sum + g, 0) / CREASES;
  const closed = clamp01((meanGamma - residual) / (180 - residual));
  const crossZ = ((FOLD_COLUMNS - 1) * thickness + thickness / 2) * closed;
  // Within a hair of flat the rows lie in one plane. Chrome splits faces
  // that are nearly but not quite coplanar and draws the pieces a pixel
  // off, so the cross crease jumped as the spring finally came to rest.
  const cross = Math.abs(1 - pose.cross) < CROSS_FLAT ? 1 : pose.cross;
  const crossFold = multiply(
    translate(0, PANEL_HEIGHT, crossZ),
    multiply(
      rotateX(radians(-180 * (1 - cross))),
      translate(0, -PANEL_HEIGHT, -crossZ)
    )
  );
  // Level the sheet as it opens: the chain leaves column 0 flat, so a half
  // open accordion climbs like a staircase; turn it toward its mean plane.
  const end = transformPoint(chain[FOLD_COLUMNS - 1], [SHEET_WIDTH, 0, 0]);
  const level = clamp01(1 - meanGamma / 180) ** levelPower;
  const leveling = rotateY(Math.atan2(end[2], end[0]) * level);

  const local: PanelPlacement[] = [];
  for (let row = 0; row < FOLD_ROWS; row += 1) {
    for (let column = 0; column < FOLD_COLUMNS; column += 1) {
      let m = multiply(
        chain[column],
        translate(column * PANEL_WIDTH, row * PANEL_HEIGHT, 0)
      );
      if (row === 0) {
        m = multiply(crossFold, m);
      }
      local.push({ column, matrix: multiply(leveling, m), row });
    }
  }
  // Keep the sheet centred and floating `lift` above the desk. A folded
  // stack rests on its lowest point; an open sheet on its mean plane:
  // resting it on its lowest point sank it as its creases relaxed.
  let x0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  let z0 = Number.POSITIVE_INFINITY;
  let zSum = 0;
  let count = 0;
  for (const { matrix } of local) {
    for (const corner of PANEL_CORNERS) {
      const [x, y, z] = transformPoint(matrix, corner);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      z0 = Math.min(z0, z);
      zSum += z;
      count += 1;
    }
  }
  const zBase = closed * z0 + (1 - closed) * (zSum / count);
  const scale = 1 + (focusScale - 1) * pose.grow;
  const root = multiply(
    translate(0, 0, liftZ * pose.lift),
    multiply(
      rotateZ(radians(restTilt * (1 - pose.lift) + turn * pose.grow)),
      multiply(
        scaling(scale),
        translate(-(x0 + x1) / 2, -(y0 + y1) / 2, -zBase)
      )
    )
  );
  return local.map((placement) => ({
    ...placement,
    matrix: multiply(root, placement.matrix),
  }));
};

export const PANEL_CORNERS: readonly Vec3[] = [
  [0, 0, 0],
  [PANEL_WIDTH, 0, 0],
  [PANEL_WIDTH, PANEL_HEIGHT, 0],
  [0, PANEL_HEIGHT, 0],
];

/** Whether two poses are the same moment, within a hair. */
export const isPoseSettled = (pose: FoldPose, target: FoldPose) =>
  Math.abs(pose.cross - target.cross) < 1e-3 &&
  Math.abs(pose.lift - target.lift) < 1e-3 &&
  Math.abs(pose.grow - target.grow) < 1e-3 &&
  pose.creases.every(
    (crease, i) => Math.abs(crease - target.creases[i]) < 1e-3
  );
