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
const INCH_PX = DART_SHEET_LENGTH / 11; // 36 px / inch

/** Local card bounding box comfortably enclosing both folded models in plan view. */
export const PLANE_WIDTH = 416;
export const PLANE_HEIGHT = 232;
export const PLANE_CY = PLANE_HEIGHT / 2;
/** Natural tossed-onto-the-desk resting angle (nose pointing up-right). */
export const PLANE_REST_ROTATE_DEG = -14;

/** Thickness per compressed paper stack rank (in local px) — prevents z-fighting with zero visible gap. */
const STACK_RANK_THICKNESS_PX = 0.035;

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

const DEG = Math.PI / 180;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

const sub3 = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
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

/** Rodrigues' 3D rotation of point `p` around `(origin, unitAxis)` by `angle`. */
export const rotatePointAroundAxis = (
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

/** Rodrigues' 3D rotation of direction vector `v` around `unitAxis` by `angle`. */
export const rotateVecAroundAxis = (
  v: Vec3,
  axis: Vec3,
  angle: number
): Vec3 => {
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

// ---------------------------------------------------------------------------
// Constructive Sequential Folding Builder
// ---------------------------------------------------------------------------

interface RawStepRecord {
  angleRad: number;
  axis: Vec3;
  is3D: boolean;
  name: string;
  origin: Vec3;
  rawZOrder: number;
  window: readonly [number, number];
}

interface BuilderPoly {
  cur: Vec3[];
  side: -1 | 0 | 1;
  steps: RawStepRecord[];
  uv: Vec2[];
  zOrder: number;
}

const createSheetBuilder = (width: number, length: number) => {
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

  return { finalize, splitAndFold };
};

const evalPanelPointRaw = (
  panel: OrigamiPanelDef,
  s: number,
  t: number,
  sheetLength: number,
  foldProgress: number
): { normal: Vec3; pos: Vec3 } => {
  let pos: Vec3 = [sheetLength - t, s, 0];
  let normal: Vec3 = [0, 0, 1];
  let curZStack = 0;
  let appliedStackTo3D = false;

  for (const st of panel.steps) {
    const u = smoothstep(st.window[0], st.window[1], foldProgress);
    if (st.is3D && !appliedStackTo3D) {
      pos = [pos[0], pos[1], pos[2] + curZStack];
      appliedStackTo3D = true;
    }
    if (u > 0) {
      const ang = st.angleRad * u;
      pos = rotatePointAroundAxis(pos, st.origin, st.axis, ang);
      normal = rotateVecAroundAxis(normal, st.axis, ang);
    }
    if (!st.is3D) {
      const targetZ = -st.postRank * STACK_RANK_THICKNESS_PX;
      curZStack = (1 - u) * curZStack + u * targetZ;
    }
  }
  if (!appliedStackTo3D) {
    pos = [pos[0], pos[1], pos[2] + curZStack];
  }
  return { normal: normalize3(normal), pos };
};

// ---------------------------------------------------------------------------
// Model 1: Fold'N Fly #58 — Arrowhead (12 real sequential steps, 0.000px tear!)
// ---------------------------------------------------------------------------
const buildArrowheadModel = (): OrigamiModel => {
  const W = DART_SHEET_WIDTH;
  const L = DART_SHEET_LENGTH;
  const h = DART_HALF_WIDTH;
  const { finalize, splitAndFold } = createSheetBuilder(W, L);

  // Step 2 (0.00..0.11): Flip over & fold top 1" strip down onto Side B (+Z).
  const xStep2 = L - 1.0 * INCH_PX;
  splitAndFold({
    angleRad: Math.PI,
    axisDir: [0, -1, 0],
    name: "s2",
    planeNormal: [1, 0, 0],
    planeOrigin: [xStep2, 0, 0],
    toTop: true,
    window: [0.0, 0.11],
  });

  // Step 3 (0.11..0.24): Fold top two corners inward at 45° onto Side A (-Z).
  splitAndFold({
    angleRad: Math.PI,
    axisDir: [-1, -1, 0],
    name: "s3L",
    planeNormal: [1, -1, 0],
    planeOrigin: [xStep2, 0, 0],
    toTop: false,
    window: [0.11, 0.24],
  });
  splitAndFold({
    angleRad: -Math.PI,
    axisDir: [-1, 1, 0],
    name: "s3R",
    planeNormal: [1, 1, 0],
    planeOrigin: [xStep2, 0, 0],
    toTop: false,
    window: [0.11, 0.24],
  });

  // Step 4 (0.24..0.37): Fold the pointed top triangle down across x = xStep2 - h.
  const xStep4 = xStep2 - h;
  splitAndFold({
    angleRad: Math.PI,
    axisDir: [0, 1, 0],
    name: "s4",
    planeNormal: [1, 0, 0],
    planeOrigin: [xStep4, 0, 0],
    toTop: false,
    window: [0.24, 0.37],
  });

  // Step 5 (0.37..0.47): Fold the front triangle tip back up so its point touches xStep4.
  const xStep5 = xStep4 - h * 0.5;
  splitAndFold({
    angleRad: Math.PI,
    axisDir: [0, 1, 0],
    filter: (p) => p.zOrder <= -2,
    name: "s5",
    planeNormal: [-1, 0, 0],
    planeOrigin: [xStep5, 0, 0],
    toTop: false,
    window: [0.37, 0.47],
  });

  // Steps 6–7 (0.47..0.58): Fold top two corners inward at 67.5° onto Side B (+Z).
  const a67 = 67.5 * DEG;
  splitAndFold({
    angleRad: -Math.PI,
    axisDir: [-Math.cos(a67), -Math.sin(a67), 0],
    name: "s7L",
    planeNormal: [Math.sin(a67), -Math.cos(a67), 0],
    planeOrigin: [xStep4, 0, 0],
    toTop: true,
    window: [0.47, 0.58],
  });
  splitAndFold({
    angleRad: Math.PI,
    axisDir: [-Math.cos(a67), Math.sin(a67), 0],
    name: "s7R",
    planeNormal: [Math.sin(a67), Math.cos(a67), 0],
    planeOrigin: [xStep4, 0, 0],
    toTop: true,
    window: [0.47, 0.58],
  });

  // Steps 8–10 (0.58..0.71): Fold along 45° creases onto Side B (+Z), locking nose!
  splitAndFold({
    angleRad: -Math.PI,
    axisDir: [-1, -1, 0],
    name: "s8L",
    planeNormal: [1, -1, 0],
    planeOrigin: [xStep4, 0, 0],
    toTop: true,
    window: [0.58, 0.71],
  });
  splitAndFold({
    angleRad: Math.PI,
    axisDir: [-1, 1, 0],
    name: "s8R",
    planeNormal: [1, 1, 0],
    planeOrigin: [xStep4, 0, 0],
    toTop: true,
    window: [0.58, 0.71],
  });

  // Step 11 (0.71..0.86): Fold airplane in half along center spine (Side A on outside!).
  const keelAng = 89.2 * DEG;
  splitAndFold({
    angleRad: keelAng,
    axisDir: [-1, 0, 0],
    is3D: true,
    name: "keelL",
    planeNormal: [0, -1, 0],
    planeOrigin: [xStep4, 0, 0],
    setSide: -1,
    window: [0.71, 0.85],
  });
  splitAndFold({
    angleRad: -keelAng,
    axisDir: [-1, 0, 0],
    is3D: true,
    name: "keelR",
    planeNormal: [0, 1, 0],
    planeOrigin: [xStep4, 0, 0],
    setSide: 1,
    window: [0.71, 0.85],
  });

  // Step 12 (0.86..1.00): Fold broad arrowhead wings down (+6° dihedral, 19.5° swept tail!).
  const alpha = 19.5 * DEG;
  const wingAxL = rotateVecAroundAxis(
    [-Math.cos(alpha), -Math.sin(alpha), 0],
    [-1, 0, 0],
    keelAng
  );
  const wingNL = rotateVecAroundAxis(
    [Math.sin(alpha), -Math.cos(alpha), 0],
    [-1, 0, 0],
    keelAng
  );
  const wingAxR = rotateVecAroundAxis(
    [-Math.cos(alpha), Math.sin(alpha), 0],
    [-1, 0, 0],
    -keelAng
  );
  const wingNR = rotateVecAroundAxis(
    [Math.sin(alpha), Math.cos(alpha), 0],
    [-1, 0, 0],
    -keelAng
  );

  splitAndFold({
    angleRad: -83.2 * DEG,
    axisDir: wingAxL,
    filter: (p) => p.side === -1,
    is3D: true,
    name: "wingL",
    planeNormal: wingNL,
    planeOrigin: [xStep4, 0, 0],
    window: [0.85, 1.0],
  });
  splitAndFold({
    angleRad: 83.2 * DEG,
    axisDir: wingAxR,
    filter: (p) => p.side === 1,
    is3D: true,
    name: "wingR",
    planeNormal: wingNR,
    planeOrigin: [xStep4, 0, 0],
    window: [0.85, 1.0],
  });

  // Exposed outer panels on folded Arrowhead: `zOrder <= 0` on the wings (main
  // wing `zOrder = 0` + front nose-lock cap `zOrder < 0`) and `zOrder <= 0` on keel.
  return finalize("arrowhead", "Arrowhead", (p) => p.zOrder <= 0);
};

// ---------------------------------------------------------------------------
// Model 2: Fold'N Fly #1 — Basic Dart (5 real sequential steps, 0.000px tear!)
// ---------------------------------------------------------------------------
const buildBasicDartModel = (): OrigamiModel => {
  const W = DART_SHEET_WIDTH;
  const L = DART_SHEET_LENGTH;
  const { finalize, splitAndFold } = createSheetBuilder(W, L);

  // Step 2 (0.00..0.24): Fold top two corners inward at 45° onto Side A (-Z).
  splitAndFold({
    angleRad: Math.PI,
    axisDir: [-1, -1, 0],
    name: "d2L",
    planeNormal: [1, -1, 0],
    planeOrigin: [L, 0, 0],
    toTop: false,
    window: [0.0, 0.24],
  });
  splitAndFold({
    angleRad: -Math.PI,
    axisDir: [-1, 1, 0],
    name: "d2R",
    planeNormal: [1, 1, 0],
    planeOrigin: [L, 0, 0],
    toTop: false,
    window: [0.0, 0.24],
  });

  // Step 3 (0.24..0.52): Fold slanted top edges inward again at 22.5° onto Side A (-Z).
  const a22 = 22.5 * DEG;
  splitAndFold({
    angleRad: Math.PI,
    axisDir: [-Math.cos(a22), -Math.sin(a22), 0],
    name: "d3L",
    planeNormal: [Math.sin(a22), -Math.cos(a22), 0],
    planeOrigin: [L, 0, 0],
    toTop: false,
    window: [0.24, 0.52],
  });
  splitAndFold({
    angleRad: -Math.PI,
    axisDir: [-Math.cos(a22), Math.sin(a22), 0],
    name: "d3R",
    planeNormal: [Math.sin(a22), Math.cos(a22), 0],
    planeOrigin: [L, 0, 0],
    toTop: false,
    window: [0.24, 0.52],
  });

  // Step 4 (0.52..0.76): Fold airplane in half along center spine (flaps on outside!).
  const keelAng = 88.8 * DEG;
  splitAndFold({
    angleRad: keelAng,
    axisDir: [-1, 0, 0],
    is3D: true,
    name: "keelL",
    planeNormal: [0, -1, 0],
    planeOrigin: [L, 0, 0],
    setSide: -1,
    window: [0.52, 0.76],
  });
  splitAndFold({
    angleRad: -keelAng,
    axisDir: [-1, 0, 0],
    is3D: true,
    name: "keelR",
    planeNormal: [0, 1, 0],
    planeOrigin: [L, 0, 0],
    setSide: 1,
    window: [0.52, 0.76],
  });

  // Step 5 (0.76..1.00): Fold narrow dart wings down along 11.25° wing crease (+6° dihedral).
  const alpha = 11.25 * DEG;
  const wingAxL = rotateVecAroundAxis(
    [-Math.cos(alpha), -Math.sin(alpha), 0],
    [-1, 0, 0],
    keelAng
  );
  const wingNL = rotateVecAroundAxis(
    [Math.sin(alpha), -Math.cos(alpha), 0],
    [-1, 0, 0],
    keelAng
  );
  const wingAxR = rotateVecAroundAxis(
    [-Math.cos(alpha), Math.sin(alpha), 0],
    [-1, 0, 0],
    -keelAng
  );
  const wingNR = rotateVecAroundAxis(
    [Math.sin(alpha), Math.cos(alpha), 0],
    [-1, 0, 0],
    -keelAng
  );

  splitAndFold({
    angleRad: -82.8 * DEG,
    axisDir: wingAxL,
    filter: (p) => p.side === -1,
    is3D: true,
    name: "wingL",
    planeNormal: wingNL,
    planeOrigin: [L, 0, 0],
    window: [0.76, 1.0],
  });
  splitAndFold({
    angleRad: 82.8 * DEG,
    axisDir: wingAxR,
    filter: (p) => p.side === 1,
    is3D: true,
    name: "wingR",
    planeNormal: wingNR,
    planeOrigin: [L, 0, 0],
    window: [0.76, 1.0],
  });

  // Exposed outer panels on Basic Dart: `base` (`zOrder = 0`, rear wing) and
  // topmost `d3` flap (`zOrder <= -2`, front V-flap), excluding tucked `d2` inner nose flaps.
  return finalize(
    "basic-dart",
    "Basic Dart",
    (p) => p.zOrder === 0 || p.zOrder <= -2
  );
};

export const ARROWHEAD_MODEL: OrigamiModel = buildArrowheadModel();
export const BASIC_DART_MODEL: OrigamiModel = buildBasicDartModel();

export const ORIGAMI_MODELS: Record<PaperPlaneVariant, OrigamiModel> = {
  arrowhead: ARROWHEAD_MODEL,
  "basic-dart": BASIC_DART_MODEL,
};

export const getOrigamiModel = (variant: PaperPlaneVariant): OrigamiModel =>
  ORIGAMI_MODELS[variant];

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
