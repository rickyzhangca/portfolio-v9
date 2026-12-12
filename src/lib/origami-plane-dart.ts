import { createSheetBuilder } from "./origami-plane-builder";
import { DEG, rotateVecAroundAxis } from "./origami-plane-math";
import type { OrigamiModel } from "./origami-plane-types";
import { DART_SHEET_LENGTH, DART_SHEET_WIDTH } from "./origami-plane-types";

// ---------------------------------------------------------------------------
// Model 2: Fold'N Fly #1 — Basic Dart (5 real sequential steps, 0.000px tear!)
// ---------------------------------------------------------------------------
export const buildBasicDartModel = (): OrigamiModel => {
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
