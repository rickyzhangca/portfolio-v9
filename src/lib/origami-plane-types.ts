/**
 * Constructive sequential 3D rigid-origami engine for paper airplanes.
 *
 * Every model (`arrowhead` #58 and `basic-dart` #1) is constructed from the
 * exact same uncut US Letter (`8.5 × 11"`, `306 × 396 px` at `36 px/in`) sheet
 * by executing real sequential 3D crease folds (`splitAndFold`).
 *
 * Because each fold step splits polygons strictly along its 3D rotation axis
 * and runs in its own sequential time window `[w0, w1]`, the entire sheet of
 * paper remains a single connected, watertight 2D manifold (`0.000px` tear) at
 * every instant `foldProgress ∈ [0, 1]`.
 */

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

export type PaperPlaneVariant = "arrowhead" | "basic-dart";

export const DEFAULT_PAPER_PLANE_VARIANT: PaperPlaneVariant = "arrowhead";

export const PAPER_PLANE_VARIANTS = [
  { label: "Arrowhead", value: "arrowhead" },
  { label: "Basic dart", value: "basic-dart" },
] as const satisfies readonly { label: string; value: PaperPlaneVariant }[];

/**
 * Physical desk dimensions of our paper airplanes folded from a US Letter
 * (`8.5 × 11"`) sheet at `36 px / inch`:
 *   - Unfolded sheet: `306 × 396 px` (`h = 153`, `L = 396`)
 *   - Arrowhead (#58): `~230 px` long, `~186 px` wingspan, `~69 px` tail height
 *   - Basic Dart (#1): `~388 px` long, `~158 px` wingspan, `~77 px` tail height
 */
export const DART_SHEET_WIDTH = 306;
export const DART_SHEET_LENGTH = 396;
export const DART_HALF_WIDTH = DART_SHEET_WIDTH / 2;
export const INCH_PX = DART_SHEET_LENGTH / 11; // 36 px / inch

/** Local card bounding box comfortably enclosing both folded models in plan view. */
export const PLANE_WIDTH = 416;
export const PLANE_HEIGHT = 232;
export const PLANE_CY = PLANE_HEIGHT / 2;
/** Natural tossed-onto-the-desk resting angle (nose pointing up-right). */
export const PLANE_REST_ROTATE_DEG = -14;

/** Thickness per compressed paper stack rank (in local px) — prevents z-fighting with zero visible gap. */
export const STACK_RANK_THICKNESS_PX = 0.035;

export interface OrigamiStepTransform {
  readonly angleRad: number;
  readonly axis: Vec3;
  /** True for 3D shaping folds (`keel`, `wing`), false for flat 180° folds. */
  readonly is3D: boolean;
  readonly name: string;
  readonly origin: Vec3;
  /** Compressed pre-keel Z stack rank immediately after this flat step finishes. */
  readonly postRank: number;
  readonly window: readonly [number, number];
}

export interface OrigamiPanelDef {
  readonly id: string;
  /** True if this panel sits on the visible outer surface of the folded airplane (top wing, nose cap, or outer keel). */
  readonly isExposed: boolean;
  /** Polygon vertices in unfolded sheet coordinates `(s, t)`: `s ∈ [-h, h]`, `t ∈ [0, L]`. */
  readonly polygon: readonly Vec2[];
  /** Sequential world-space fold steps applied to this panel. */
  readonly steps: readonly OrigamiStepTransform[];
}

export interface OrigamiModel {
  /** Exact centering shift at `foldProgress = 0` (flat sheet). */
  readonly flatOffset: Vec3;
  /** Exact centering & `z = 0` keel-grounding shift at `foldProgress = 1` (folded). */
  readonly foldedBounds: {
    readonly maxX: number;
    readonly maxY: number;
    readonly maxZ: number;
    readonly minX: number;
    readonly minY: number;
    readonly minZ: number;
  };
  readonly foldedOffset: Vec3;
  readonly id: PaperPlaneVariant;
  readonly name: string;
  readonly panels: readonly OrigamiPanelDef[];
  readonly sheetLength: number;
  readonly sheetWidth: number;
}

export interface OrigamiVertex {
  /** Per-vertex ambient occlusion weight at `foldProgress = 1` (0..1). */
  readonly ao: number;
  /** Outer edge highlight weight (0..1). */
  readonly edge: number;
  /** Kept 0 because world-space normal tracks exact front/back sheet orientation continuously. */
  readonly faceSide: 0;
  readonly normal: Vec3;
  readonly position: Vec3;
  readonly uv: Vec2;
}

export interface OrigamiMesh {
  readonly bounds: {
    readonly maxX: number;
    readonly maxY: number;
    readonly maxZ: number;
    readonly minX: number;
    readonly minY: number;
    readonly minZ: number;
  };
  readonly vertices: readonly OrigamiVertex[];
}
