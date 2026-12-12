import { PANEL_CORNERS, type PanelPlacement, transformPoint } from "./map-fold";

export const bounds = (placements: PanelPlacement[]) => {
  let x0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const { matrix } of placements) {
    for (const corner of PANEL_CORNERS) {
      const [x, y] = transformPoint(matrix, corner);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  return {
    height: y1 - y0,
    width: x1 - x0,
    x: (x0 + x1) / 2,
    y: (y0 + y1) / 2,
  };
};

export const ALPHA = /,([\d.]+)\)$/u;
export const DARK = /^rgba\(18,14,10/u;
export const LIGHT = /^rgba\(246/u;
