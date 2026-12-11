/**
 * Rigid-origami 3D fold engine for paper airplanes.
 *
 * Models a paper airplane as a flat rectangular sheet partitioned into
 * polygonal panels connected by hierarchical hinge creases. Evaluating the
 * model at `foldProgress = 0` yields the flat unfolded sheet; `foldProgress = 1`
 * yields the physically folded 3D plane (with micro-layer offsets along panel
 * normals so stacked paper layers never z-fight).
 *
 * Adding future Fold'N Fly models only requires defining another `OrigamiModel`
 * crease tree and animating `foldProgress` 1 -> 0 -> 1.
 */

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

/** One hinge rotation step in a panel's fold chain, in unfolded sheet space. */
export interface OrigamiHinge {
  /** Final fold angle in radians at `foldProgress = 1` (right-hand rule around `axis`). */
  readonly angleRad: number;
  /** Unit axis direction of the crease line in the flat sheet's XY plane. */
  readonly axis: Vec3;
  /** Point on the crease line in the flat sheet's XY plane. */
  readonly origin: Vec3;
  /** Fractional [start, end] window within `foldProgress ∈ [0, 1]` for this step. */
  readonly window: readonly [number, number];
}

export interface OrigamiPanelDef {
  /** Base ambient-occlusion weight inside tight folds (0.85..1.0). */
  readonly ao: number;
  /** Ordered hinge chain applied from outermost (first fold) to innermost (last fold). */
  readonly hinges: readonly OrigamiHinge[];
  readonly id: string;
  /** Micro-thickness layer offset (local px) along the panel's folded normal so stacked layers separate cleanly. */
  readonly layerOffset: number;
  /** Outer silhouette edge bitmask per vertex (1 if edge i -> i+1 is an outer cut/fold edge). */
  readonly outerEdges: readonly number[];
  /** Polygon vertices in unfolded sheet coordinates `(s, t)`: `s ∈ [-h, h]`, `t ∈ [0, L]`. */
  readonly polygon: readonly Vec2[];
  /** 0 = left/upper half (`s <= 0`), 1 = right/lower half (`s >= 0`). */
  readonly side: 0 | 1;
}

export interface OrigamiModel {
  readonly id: string;
  readonly name: string;
  readonly panels: readonly OrigamiPanelDef[];
  /** Unfolded sheet length (nose to tail) in local px. */
  readonly sheetLength: number;
  /** Unfolded sheet width (edge to edge) in local px. */
  readonly sheetWidth: number;
}

export interface OrigamiVertex {
  /** Per-vertex ambient occlusion (0..1). */
  readonly ao: number;
  /** Distance-like outer-edge highlight weight (0..1). */
  readonly edge: number;
  /** 1 if the panel's original back face is facing outward along `normal`. */
  readonly faceSide: 0 | 1;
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
  /** Triangle list (3 vertices per triangle). */
  readonly vertices: readonly OrigamiVertex[];
}

/**
 * Physical desk dimensions of Fold'N Fly #1: Basic Dart folded from a US Letter
 * (`8.5 × 11`) sheet at `24 px / inch`:
 *   - Unfolded sheet: `204 × 264 px` (`h = 102`, `L = 264`)
 *   - Folded length: `264 px`
 *   - Folded wingspan: `~106 px`
 *   - Folded tail keel height: `~52 px`
 */
export const DART_SHEET_WIDTH = 204;
export const DART_SHEET_LENGTH = 264;
export const DART_HALF_WIDTH = DART_SHEET_WIDTH / 2;

/** Local card bounding box enclosing the folded Basic Dart in 90° plan view. */
export const PLANE_WIDTH = 276;
export const PLANE_HEIGHT = 124;
export const PLANE_CY = PLANE_HEIGHT / 2;
/** Natural tossed-onto-the-desk resting angle (nose pointing up-right). */
export const PLANE_REST_ROTATE_DEG = -14;

const DEG = Math.PI / 180;
const TAN_11_25 = Math.tan(11.25 * DEG);
const TAN_22_5 = Math.tan(22.5 * DEG);
const TAN_33_75 = Math.tan(33.75 * DEG);
const TAN_56_25 = Math.tan(56.25 * DEG);
const TAN_67_5 = Math.tan(67.5 * DEG);
const TAN_78_75 = Math.tan(78.75 * DEG);

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const sub3 = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const add3 = (a: Vec3, b: Vec3): Vec3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
const scale3 = (v: Vec3, s: number): Vec3 => [v[0] * s, v[1] * s, v[2] * s];
const dot3 = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalize3 = (v: Vec3): Vec3 => {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) {
    return [0, 0, 1];
  }
  return [v[0] / len, v[1] / len, v[2] / len];
};

/** Rodrigues' 3D rotation of point `p` around axis `(origin, unitAxis)` by `angle`. */
const rotatePointAroundAxis = (
  p: Vec3,
  origin: Vec3,
  axis: Vec3,
  angle: number
): Vec3 => {
  if (Math.abs(angle) < 1e-8) {
    return p;
  }
  const rel = sub3(p, origin);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const axRel = cross3(axis, rel);
  const adRel = dot3(axis, rel);
  return [
    origin[0] + rel[0] * c + axRel[0] * s + axis[0] * adRel * (1 - c),
    origin[1] + rel[1] * c + axRel[1] * s + axis[1] * adRel * (1 - c),
    origin[2] + rel[2] * c + axRel[2] * s + axis[2] * adRel * (1 - c),
  ];
};

/** Rodrigues' 3D rotation of a direction vector around `unitAxis` by `angle`. */
const rotateVecAroundAxis = (v: Vec3, axis: Vec3, angle: number): Vec3 => {
  if (Math.abs(angle) < 1e-8) {
    return v;
  }
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const axV = cross3(axis, v);
  const adV = dot3(axis, v);
  return [
    v[0] * c + axV[0] * s + axis[0] * adV * (1 - c),
    v[1] * c + axV[1] * s + axis[1] * adV * (1 - c),
    v[2] * c + axV[2] * s + axis[2] * adV * (1 - c),
  ];
};

/**
 * Builds the exact 16-panel rigid-origami crease tree for Fold'N Fly #1
 * Basic Dart on an `8.5 × 11` sheet (`h = 102`, `L = 264`).
 *
 * Unfolded sheet coordinates:
 *   - `s ∈ [-h, +h]` across sheet width (`s < 0` becomes upper wing on screen,
 *     `s > 0` becomes lower wing on screen).
 *   - `t ∈ [0, L]` from nose (`t = 0`) to tail (`t = L`).
 *
 * In 3D plane-local coordinates before card centering:
 *   - `x = L - t` (nose at `+L`, tail at `0`, so nose points along `+x`)
 *   - `y = s` (`-y` upper wing, `+y` lower wing)
 *   - `z = 0` on the flat sheet, `+z` toward the viewer.
 */
const buildBasicDartModel = (): OrigamiModel => {
  const h = DART_HALF_WIDTH;
  const L = DART_SHEET_LENGTH;

  // Exact crease intersections along the right half edge `s = h` and tail `t = L`:
  // All 8 sectors radiate from the nose `(0, 0)` at exact 11.25° increments!
  const tP1 = h / TAN_78_75; // 78.75°
  const tB = h / TAN_67_5; // 67.5°  (C3 reflected across C2)
  const tP2 = h / TAN_56_25; // 56.25°
  const tC = h; // 45.0°  (C2)
  const tM = h / TAN_33_75; // 33.75° (C5 reflected across C3)
  const tD = h / TAN_22_5; // 22.5°  (C3 — outer wingtip corner!)
  const sF = L * TAN_11_25; // 11.25° (C5 — wing root at tail!)

  const panels: OrigamiPanelDef[] = [];

  for (const sign of [-1, 1] as const) {
    const side: 0 | 1 = sign < 0 ? 0 : 1;
    const pt = (s: number, t: number): Vec2 => [sign * s, t];
    // For the mirrored `-1` half, reverse polygon winding so both halves have
    // consistent +z upward normals when flat.
    const poly = (pts: readonly Vec2[]): readonly Vec2[] =>
      sign > 0 ? pts : [...pts].reverse();
    const edges = (flags: readonly number[]): readonly number[] =>
      sign > 0 ? flags : [...flags].reverse();

    // Crease axes in plane-local `(x = L - t, y = s, z = 0)` coordinates:
    // Each crease passes through the nose `(L, 0, 0)`.
    const nose3: Vec3 = [L, 0, 0];
    const creaseAxis = (angleDeg: number): Vec3 => {
      const a = angleDeg * DEG;
      // Vector pointing from nose `(L, 0)` along crease toward tail `(-cos a, sign * sin a)`.
      return normalize3([-Math.cos(a), sign * Math.sin(a), 0]);
    };

    // Fold angles in child-to-parent (flat-sheet) kinematic order:
    //   [Step 2 (C2), Step 3 (C3), Step 5 (C5), Step 4 (C1)]
    // Because every hinge is defined in the flat sheet's XY plane, applying
    // child hinges before parent hinges produces exact rigid-origami 3D forward
    // kinematics for every `foldProgress ∈ [0, 1]`!
    //
    // Orientation: C1 (centerline s = 0) stays at the bottom of the keel (z = 0),
    // Step 4 folds both halves UP (+87.5°) so the keel stands upright (+z),
    // Step 5 folds each wing OUTWARD (-81.5°) back to horizontal with +6° flight
    // dihedral, and Steps 2 & 3 fold the dart flaps onto the OUTSIDE/TOP of the
    // wings — matching Fold'N Fly #1 Basic Dart exactly!
    const hingeStep2: OrigamiHinge = {
      angleRad: sign * 180.0 * DEG,
      axis: creaseAxis(45),
      origin: nose3,
      window: [0.05, 0.3],
    };
    const hingeStep3: OrigamiHinge = {
      angleRad: sign * 180.0 * DEG,
      axis: creaseAxis(22.5),
      origin: nose3,
      window: [0.3, 0.56],
    };
    const hingeStep4: OrigamiHinge = {
      angleRad: -sign * 87.5 * DEG,
      axis: creaseAxis(0),
      origin: nose3,
      window: [0.56, 0.78],
    };
    const hingeStep5: OrigamiHinge = {
      angleRad: sign * 81.5 * DEG,
      axis: creaseAxis(11.25),
      origin: nose3,
      window: [0.78, 1.0],
    };

    // Realistic hand-folded paper never meets at a 0.00mm mathematical needle:
    // truncate the nose apex `O` into a tiny ~2.2px multi-layer blunted paper
    // tip with ~0.45px natural layer stagger (matching real folded 90gsm stock),
    // and softly clip the sharp outer wingtip corners by ~1.4px.
    const tNoseBase = 4.6;
    const tNoseTop = 5.4;
    const nEdge = (tTip: number, deg: number): Vec2 =>
      pt(tTip * Math.tan(deg * DEG), tTip);

    const O0 = pt(0, tNoseBase);
    const O11 = nEdge(tNoseBase, 11.25);
    const O22 = nEdge(tNoseBase, 22.5);
    const O22Top = nEdge(tNoseTop, 22.5);
    const O33Top = nEdge(tNoseTop, 33.75);
    const O33 = nEdge(tNoseBase + 0.6, 33.75);
    const O45 = nEdge(tNoseBase + 0.6, 45.0);
    const O56 = nEdge(tNoseBase + 1.0, 56.25);
    const O67 = nEdge(tNoseBase + 1.0, 67.5);
    const O78 = nEdge(tNoseBase + 1.2, 78.75);

    const A = pt(h, 0);
    const P1 = pt(h, tP1);
    const B = pt(h, tB);
    const P2 = pt(h, tP2);
    const C = pt(h, tC);
    const M = pt(h, tM);
    // Softly beveled outer wingtip corners (~1.6px hand-folded paper corner).
    const D1 = pt(h - 1.2, tD - 2.2);
    const D2 = pt(h, tD + 1.6);
    const E1 = pt(h, L - 1.6);
    const E2 = pt(h - 1.6, L);
    const F = pt(sF, L);
    const G = pt(0, L);

    // Sector 0 (0°..11.25°): Vertical fuselage keel (base layer).
    panels.push({
      ao: 0.92,
      hinges: [hingeStep4],
      id: `${side === 0 ? "L" : "R"}-keel-base`,
      layerOffset: 0.0,
      outerEdges: edges([1, 1, 1, 1]),
      polygon: poly([O0, O11, F, G]),
      side,
    });

    // Sector 1 (11.25°..22.5°): Main wing base (visible on back 32% of wing!).
    panels.push({
      ao: 0.99,
      hinges: [hingeStep5, hingeStep4],
      id: `${side === 0 ? "L" : "R"}-wing-base`,
      layerOffset: 0.0,
      outerEdges: edges([1, 1, 1, 1, 1, 1, 0]),
      polygon: poly([O11, O22, D1, D2, E1, E2, F]),
      side,
    });

    // Sector 2 (22.5°..33.75°): Iconic top wing flap (Step 3 -> Step 5 -> Step 4)!
    // Sits physically on top of Sector 1, forming the classic Basic Dart V-step.
    panels.push({
      ao: 1.0,
      hinges: [hingeStep3, hingeStep5, hingeStep4],
      id: `${side === 0 ? "L" : "R"}-wing-top`,
      layerOffset: 0.72,
      outerEdges: edges([1, 1, 1, 1, 1]),
      polygon: poly([O22Top, O33Top, M, D1, D2]),
      side,
    });

    // Sector 3 (33.75°..45°): Mid keel layer folded in Step 3 (stacks on outside of keel).
    panels.push({
      ao: 0.93,
      hinges: [hingeStep3, hingeStep4],
      id: `${side === 0 ? "L" : "R"}-keel-mid`,
      layerOffset: -0.42,
      outerEdges: edges([0, 0, 1, 0]),
      polygon: poly([O33, O45, C, M]),
      side,
    });

    // Sector 4 (45°..56.25°): Tucked inner nose keel layer (Step 2 -> 3 -> 4).
    panels.push({
      ao: 0.9,
      hinges: [hingeStep2, hingeStep3, hingeStep4],
      id: `${side === 0 ? "L" : "R"}-nose-keel-upper`,
      layerOffset: -0.26,
      outerEdges: edges([0, 0, 0, 0]),
      polygon: poly([O45, O56, P2, C]),
      side,
    });

    // Sector 5 (56.25°..67.5°): Tucked inner nose wing layer (Step 2 -> 3 -> 5 -> 4).
    panels.push({
      ao: 0.95,
      hinges: [hingeStep2, hingeStep3, hingeStep5, hingeStep4],
      id: `${side === 0 ? "L" : "R"}-nose-wing-upper`,
      layerOffset: 0.28,
      outerEdges: edges([0, 0, 0, 0]),
      polygon: poly([O56, O67, B, P2]),
      side,
    });

    // Sector 6 (67.5°..78.75°): Lower tucked inner nose wing layer (Step 2 -> 5 -> 4).
    panels.push({
      ao: 0.92,
      hinges: [hingeStep2, hingeStep5, hingeStep4],
      id: `${side === 0 ? "L" : "R"}-nose-wing-lower`,
      layerOffset: 0.14,
      outerEdges: edges([0, 0, 0, 0]),
      polygon: poly([O67, O78, P1, B]),
      side,
    });

    // Sector 7 (78.75°..90°): Deepest tucked inner nose keel layer (Step 2 -> 4).
    panels.push({
      ao: 0.89,
      hinges: [hingeStep2, hingeStep4],
      id: `${side === 0 ? "L" : "R"}-nose-keel-lower`,
      layerOffset: -0.14,
      outerEdges: edges([0, 0, 0, 0]),
      polygon: poly([O78, A, P1]),
      side,
    });
  }

  return {
    id: "basic-dart",
    name: "Basic Dart",
    panels,
    sheetLength: L,
    sheetWidth: DART_SHEET_WIDTH,
  };
};

export const BASIC_DART_MODEL: OrigamiModel = buildBasicDartModel();

/**
 * Evaluates an `OrigamiModel` at `foldProgress ∈ [0, 1]` into a 3D triangle
 * mesh grounded at `z = 0` (bottom of keel rests cleanly on the desk) and
 * centered inside the card box `(0..PLANE_WIDTH, 0..PLANE_HEIGHT)`.
 */
export const evaluateOrigamiMesh = (
  model: OrigamiModel,
  foldProgress = 1
): OrigamiMesh => {
  const L = model.sheetLength;
  const W = model.sheetWidth;
  const halfW = W / 2;

  interface RawPanel {
    ao: number;
    edgeFlags: readonly number[];
    faceSide: 0 | 1;
    normal: Vec3;
    positions: Vec3[];
    uvs: Vec2[];
  }

  const rawPanels: RawPanel[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (const panel of model.panels) {
    // Evaluate each hinge angle at `foldProgress`.
    const activeHinges = panel.hinges.map((hinge) => ({
      angle:
        hinge.angleRad *
        smoothstep(hinge.window[0], hinge.window[1], foldProgress),
      axis: hinge.axis,
      origin: hinge.origin,
    }));

    // Track whether the original top face flipped onto the underside.
    // Even number of ~180° flips -> front face (0), odd -> back face (1).
    let flips = 0;
    for (const h of activeHinges) {
      if (Math.abs(h.angle) > Math.PI * 0.65) {
        flips += 1;
      }
    }
    const faceSide: 0 | 1 = flips % 2 === 1 ? 1 : 0;

    // Transform each vertex through the sequential hinge chain.
    // Each subsequent hinge rotates around its crease in the flat/intermediate
    // space — since all Basic Dart creases share `origin = nose` and later
    // hinges (Step 4, Step 5) act on the already-folded assembly in world space,
    // applying them in order [Step 2, Step 3, Step 4, Step 5] is exact!
    let normal: Vec3 = [0, 0, 1];
    for (const h of activeHinges) {
      normal = rotateVecAroundAxis(normal, h.axis, h.angle);
    }
    normal = normalize3(normal);

    // Orient normal outward on the visible folded surface when flipped 180°.
    const outwardNormal: Vec3 = faceSide === 1 ? scale3(normal, -1) : normal;

    const positions: Vec3[] = [];
    const uvs: Vec2[] = [];

    for (const [s, t] of panel.polygon) {
      let pos: Vec3 = [L - t, s, 0];
      for (const h of activeHinges) {
        pos = rotatePointAroundAxis(pos, h.origin, h.axis, h.angle);
      }
      // Micro-offset along outward normal so stacked paper layers separate cleanly.
      if (panel.layerOffset !== 0) {
        pos = add3(
          pos,
          scale3(outwardNormal, panel.layerOffset * foldProgress)
        );
      }
      positions.push(pos);
      uvs.push([(s + halfW) / W, t / L]);

      const [px, py, pz] = pos;
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
      minZ = Math.min(minZ, pz);
      maxZ = Math.max(maxZ, pz);
    }

    rawPanels.push({
      ao: panel.ao,
      edgeFlags: panel.outerEdges,
      faceSide,
      normal: outwardNormal,
      positions,
      uvs,
    });
  }

  // Ground the lowest point (keel bottom) on z = 0, and center horizontally
  // inside `(PLANE_WIDTH, PLANE_HEIGHT)`.
  const offsetX = (PLANE_WIDTH - (maxX - minX)) * 0.5 - minX;
  const offsetY = PLANE_CY - (minY + maxY) * 0.5;
  const offsetZ = -minZ;

  const vertices: OrigamiVertex[] = [];
  for (const raw of rawPanels) {
    const shifted = raw.positions.map(
      (p): Vec3 => [p[0] + offsetX, p[1] + offsetY, p[2] + offsetZ]
    );

    // Fan-triangulate the convex polygon (3 or 4 vertices).
    // Ensure triangle winding matches `raw.normal`.
    for (let i = 1; i < shifted.length - 1; i += 1) {
      const idx = [0, i, i + 1];
      const e1 = sub3(shifted[idx[1]], shifted[idx[0]]);
      const e2 = sub3(shifted[idx[2]], shifted[idx[0]]);
      const triN = cross3(e1, e2);
      if (dot3(triN, raw.normal) < 0) {
        const [, second, third] = idx;
        idx[1] = third;
        idx[2] = second;
      }

      for (const k of idx) {
        const prevEdge =
          raw.edgeFlags[(k - 1 + shifted.length) % shifted.length] ?? 0;
        const currEdge = raw.edgeFlags[k] ?? 0;
        vertices.push({
          ao: raw.ao,
          edge: Math.max(prevEdge, currEdge),
          faceSide: raw.faceSide,
          normal: raw.normal,
          position: shifted[k],
          uv: raw.uvs[k],
        });
      }
    }
  }

  return {
    bounds: {
      maxX: maxX + offsetX,
      maxY: maxY + offsetY,
      maxZ: maxZ + offsetZ,
      minX: minX + offsetX,
      minY: minY + offsetY,
      minZ: 0,
    },
    vertices,
  };
};

/** Pre-evaluated resting Basic Dart mesh (foldProgress = 1). */
export const BASIC_DART_MESH: OrigamiMesh = evaluateOrigamiMesh(
  BASIC_DART_MODEL,
  1
);

/**
 * Exact 2D plan silhouette of the folded Basic Dart in local card coordinates
 * (used for the silky analytical desk shadow and DOM fallback).
 */
export const BASIC_DART_PLAN = (() => {
  const { bounds } = BASIC_DART_MESH;
  const noseX = bounds.maxX;
  const tailX = bounds.minX;
  const halfSpan = (bounds.maxY - bounds.minY) * 0.5;
  // Where the clipped outer wingtip corner sits along x (~85% back from nose).
  const tipCornerX = noseX - (noseX - tailX) * 0.92;
  // Where the trailing wingtip sits (swept forward by 11.25°).
  const tipBackX = tailX + halfSpan * Math.tan(11.25 * DEG);
  return {
    halfSpan,
    noseX,
    ridgeMaxZ: bounds.maxZ,
    tailX,
    tipBackX,
    tipCornerX,
  };
})();
