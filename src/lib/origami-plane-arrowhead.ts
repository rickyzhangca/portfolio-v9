import { createSheetBuilder } from "./origami-plane-builder";
import { DEG, rotateVecAroundAxis } from "./origami-plane-math";
import type { OrigamiModel } from "./origami-plane-types";
import {
  DART_HALF_WIDTH,
  DART_SHEET_LENGTH,
  DART_SHEET_WIDTH,
  INCH_PX,
} from "./origami-plane-types";

// ---------------------------------------------------------------------------
// Model 1: Fold'N Fly #58 — Arrowhead (12 real sequential steps, 0.000px tear!)
// ---------------------------------------------------------------------------
export const buildArrowheadModel = (): OrigamiModel => {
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
