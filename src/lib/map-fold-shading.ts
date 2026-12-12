import {
  CREASES,
  FOLD_COLUMNS,
  FOLD_ROWS,
  type FoldPose,
} from "./map-fold-params";
import { type Vec3, dot, normalize } from "./map-fold-matrix";
import { clamp01, radians } from "./map-fold-timeline";
import { CROSS_FLAT } from "./map-fold-geometry";

// ---------------------------------------------------------------------------
// Light
// ---------------------------------------------------------------------------

/** Light falling on the desk from the upper left when no lamp is on. */
export const AMBIENT_LIGHT: Vec3 = normalize([-0.25, -0.45, 1]);

/** Direction from `point` toward the light: the lamp's position, or ambient. */
export const getLightDirection = (point: Vec3, lamp: Vec3 | null): Vec3 =>
  lamp
    ? normalize([lamp[0] - point[0], lamp[1] - point[1], lamp[2] - point[2]])
    : AMBIENT_LIGHT;

export const SHADE_STRENGTH = 1.1;
/** Uncoated paper scatters: only a faint, broad sheen, never a hot spot. */
export const SHEEN = 0.02;
export const SHEEN_POWER = 6;
/** Facing the light brightens paper only a little; it never glows. */
export const MAX_LIGHTEN = 0.1;

/**
 * The tint over a face whose visible side points along `normal`: how much
 * darker or lighter it is than flat paper under the same light, plus a
 * faint sheen where it mirrors the light toward the viewer. A sharp
 * specular highlight made the sheet read as plastic.
 */
export const getFaceTint = (normal: Vec3, light: Vec3, lampOn: boolean) => {
  const diffuse = Math.max(0, dot(normal, light));
  const ratio = diffuse / Math.max(0.15, light[2]);
  const half = normalize([light[0], light[1], light[2] + 1]);
  const sheen =
    Math.max(0, dot(normal, half)) ** SHEEN_POWER * SHEEN * (lampOn ? 1 : 0.4);
  const strength = SHADE_STRENGTH * (lampOn ? 1 : 0.8);
  const dark = Math.min(0.85, Math.max(0, (1 - ratio) * strength * 0.7));
  const lighten = Math.min(
    MAX_LIGHTEN,
    Math.max(0, (ratio - 1) * strength * 0.3) + sheen
  );
  return lighten > dark
    ? `rgba(246,242,232,${(lighten - dark).toFixed(3)})`
    : `rgba(18,14,10,${(dark - lighten).toFixed(3)})`;
};

// ---------------------------------------------------------------------------
// V-groove crease self-occlusion and paper-to-paper interreflection
// ---------------------------------------------------------------------------

/** Peak ambient occlusion alpha at the root of a fully closed valley fold. */
export const MAX_CREASE_OCCLUSION = 0.44;
/** Peak 1-bounce warm paper interreflection alpha outside a closed valley root. */
export const MAX_CREASE_BOUNCE = 0.14;

/** V-groove shading along one interior hinge of a panel face. */
export interface CreaseEdgeShading {
  /** Warm paper-to-paper 1-bounce indirect light intensity in [0, 1]. */
  bounce: number;
  /** Ambient occlusion intensity in the valley crease root in [0, 1]. */
  occlusion: number;
  /** Smooth valley closure in [0, 1]: 0 when flat or mountain, 1 when shut. */
  valleyDepth: number;
}

/**
 * Per-edge valley shading in panel-edge coordinates (`left` meets column - 1,
 * `right` meets column + 1, `top` meets row 0, `bottom` meets row 1).
 */
export interface FaceCreaseShading {
  bottom: CreaseEdgeShading;
  left: CreaseEdgeShading;
  right: CreaseEdgeShading;
  top: CreaseEdgeShading;
}

export interface PanelCreaseShading {
  back: FaceCreaseShading;
  column: number;
  front: FaceCreaseShading;
  row: number;
}

export const ZERO_CREASE_EDGE: CreaseEdgeShading = Object.freeze({
  bounce: 0,
  occlusion: 0,
  valleyDepth: 0,
});

export const getCreaseClosure = (open: number) =>
  Math.abs(1 - open) < CROSS_FLAT ? 0 : clamp01(1 - open);

/**
 * Maps a Lambertian V-groove sky-occlusion factor (`sin^2(phi / 2)`) into
 * crease-root occlusion and 1-bounce warm paper interreflection.
 */
export const makeCreaseEdge = (valleyDepth: number): CreaseEdgeShading => {
  const depth = clamp01(valleyDepth);
  if (depth <= 0) {
    return ZERO_CREASE_EDGE;
  }
  return {
    bounce: MAX_CREASE_BOUNCE * depth ** 0.85,
    occlusion: MAX_CREASE_OCCLUSION * depth ** 1.15,
    valleyDepth: depth,
  };
};

/**
 * Computes per-panel V-groove valley occlusion and warm paper-to-paper bounce
 * for all 16 panels in the same row-major order as `getPanelPlacements`.
 *
 * Vertical accordion hinges alternate valley/mountain across columns (even
 * creases fold front-to-front; odd creases fold back-to-back). The center
 * cross-fold flips front vs back valley parity with each column's cumulative
 * accordion orientation (`cos(alpha)`), weighted by `cos^2(alpha)` from the
 * exact 3D normal dot product `1 - (1 - cos(phi)) * cos^2(alpha)`.
 *
 * Returns exact 0 on every edge when the sheet is flat (`OPEN_POSE` or within
 * `CROSS_FLAT` of open).
 */
export const getPanelCreaseShading = (pose: FoldPose): PanelCreaseShading[] => {
  const creaseClosures = new Array<number>(CREASES);
  const frontVertical = new Array<CreaseEdgeShading>(CREASES);
  const backVertical = new Array<CreaseEdgeShading>(CREASES);
  const columnAngles = new Array<number>(FOLD_COLUMNS);
  columnAngles[0] = 0;

  for (let i = 0; i < CREASES; i += 1) {
    const closure = getCreaseClosure(pose.creases[i] ?? 1);
    creaseClosures[i] = closure;
    const depth = Math.sin((Math.PI * closure) / 2) ** 2;
    const edge = makeCreaseEdge(depth);
    const frontValley = i % 2 === 0;
    frontVertical[i] = frontValley ? edge : ZERO_CREASE_EDGE;
    backVertical[i] = frontValley ? ZERO_CREASE_EDGE : edge;
    const side = frontValley ? -1 : 1;
    columnAngles[i + 1] = columnAngles[i] + side * 180 * closure;
  }

  const crossClosure = getCreaseClosure(pose.cross);
  const baseCrossDepth = Math.sin((Math.PI * crossClosure) / 2) ** 2;
  const frontCross = new Array<CreaseEdgeShading>(FOLD_COLUMNS);
  const backCross = new Array<CreaseEdgeShading>(FOLD_COLUMNS);

  for (let column = 0; column < FOLD_COLUMNS; column += 1) {
    const rawCos = Math.cos(radians(columnAngles[column]));
    const facing = Math.abs(rawCos) < 1e-6 ? 0 : rawCos;
    const crossEdge = makeCreaseEdge(baseCrossDepth * facing * facing);
    frontCross[column] = facing > 0 ? crossEdge : ZERO_CREASE_EDGE;
    backCross[column] = facing < 0 ? crossEdge : ZERO_CREASE_EDGE;
  }

  const panels: PanelCreaseShading[] = [];
  for (let row = 0; row < FOLD_ROWS; row += 1) {
    for (let column = 0; column < FOLD_COLUMNS; column += 1) {
      panels.push({
        back: {
          bottom: row === 0 ? backCross[column] : ZERO_CREASE_EDGE,
          left: column > 0 ? backVertical[column - 1] : ZERO_CREASE_EDGE,
          right: column < CREASES ? backVertical[column] : ZERO_CREASE_EDGE,
          top: row === 1 ? backCross[column] : ZERO_CREASE_EDGE,
        },
        column,
        front: {
          bottom: row === 0 ? frontCross[column] : ZERO_CREASE_EDGE,
          left: column > 0 ? frontVertical[column - 1] : ZERO_CREASE_EDGE,
          right: column < CREASES ? frontVertical[column] : ZERO_CREASE_EDGE,
          top: row === 1 ? frontCross[column] : ZERO_CREASE_EDGE,
        },
        row,
      });
    }
  }
  return panels;
};
