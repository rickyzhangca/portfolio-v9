import { describe, expect, it } from "vitest";
import {
  CLOSED_POSE,
  CROSS_FLAT,
  FOLD_COLUMNS,
  FOLD_PARAMS,
  getCloseDuration,
  getClosePose,
  getFaceTint,
  getLightDirection,
  getOpenDuration,
  getOpenPose,
  getPanelCreaseShading,
  getPanelPlacements,
  isPoseSettled,
  OPEN_POSE,
  PANEL_CORNERS,
  PANEL_HEIGHT,
  PANEL_WIDTH,
  type PanelPlacement,
  SHEET_HEIGHT,
  SHEET_WIDTH,
  transformPoint,
} from "./map-fold";

const bounds = (placements: PanelPlacement[]) => {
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

const ALPHA = /,([\d.]+)\)$/u;
const DARK = /^rgba\(18,14,10/u;
const LIGHT = /^rgba\(246/u;

describe("map fold timeline", () => {
  it("starts opening from the booklet and ends held open", () => {
    expect(getOpenPose(0)).toEqual(CLOSED_POSE);
    expect(isPoseSettled(getOpenPose(getOpenDuration() + 0.6), OPEN_POSE)).toBe(
      true
    );
  });

  it("closes from the open sheet back onto the desk", () => {
    expect(getClosePose(0)).toEqual(OPEN_POSE);
    expect(isPoseSettled(getClosePose(getCloseDuration()), CLOSED_POSE)).toBe(
      true
    );
  });

  it("continues from wherever an interrupted motion left the sheet", () => {
    const halfOpen = getOpenPose(0.6);
    expect(getClosePose(0, halfOpen)).toEqual(halfOpen);
    const halfClosed = getClosePose(0.5);
    expect(getOpenPose(0, halfClosed)).toEqual(halfClosed);
    // Already mostly open, it does not wait for the creases' first pull.
    const resumed = getOpenPose(0.1, getOpenPose(1));
    expect(resumed.creases[0]).toBeGreaterThan(getOpenPose(1).creases[0]);
  });
});

describe("map fold geometry", () => {
  it("stacks every panel into one booklet-sized footprint when folded", () => {
    const box = bounds(getPanelPlacements(CLOSED_POSE, 1.4));
    const tilt = Math.abs((FOLD_PARAMS.restTilt * Math.PI) / 180);
    const width = PANEL_WIDTH * Math.cos(tilt) + PANEL_HEIGHT * Math.sin(tilt);
    const height = PANEL_HEIGHT * Math.cos(tilt) + PANEL_WIDTH * Math.sin(tilt);
    expect(box.width).toBeCloseTo(width, 0);
    expect(box.height).toBeCloseTo(height, 0);
    expect(box.x).toBeCloseTo(0, 3);
    expect(box.y).toBeCloseTo(0, 3);
  });

  it("lays the open sheet out at its focused size, centred", () => {
    const scale = 1.4;
    const box = bounds(getPanelPlacements(OPEN_POSE, scale));
    const residual = (FOLD_PARAMS.residual * Math.PI) / 180;
    expect(box.width).toBeGreaterThan(
      SHEET_WIDTH * scale * Math.cos(residual) - 2
    );
    expect(box.width).toBeLessThanOrEqual(SHEET_WIDTH * scale + 0.01);
    expect(box.height).toBeCloseTo(SHEET_HEIGHT * scale, 0);
    expect(box.x).toBeCloseTo(0, 3);
    expect(box.y).toBeCloseTo(0, 3);
  });

  it("stands the open sheet upright when turned, and only once open", () => {
    const open = bounds(getPanelPlacements(OPEN_POSE, 1, 90));
    expect(open.height).toBeGreaterThan(SHEET_WIDTH - 2);
    expect(open.width).toBeCloseTo(SHEET_HEIGHT, 0);
    // The first column's top-left corner ends top right.
    const [first] = getPanelPlacements(OPEN_POSE, 1, 90);
    const [x, y] = transformPoint(first.matrix, [0, 0, 0]);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeLessThan(0);
    // The booklet on the desk is not turned.
    expect(getPanelPlacements(CLOSED_POSE, 1, 90)).toEqual(
      getPanelPlacements(CLOSED_POSE, 1)
    );
  });

  it("lays the rows in one plane once the cross fold is all but flat", () => {
    const flat = getPanelPlacements(OPEN_POSE, 1.4);
    expect(getPanelPlacements({ ...OPEN_POSE, cross: 1.003 }, 1.4)).toEqual(
      flat
    );
    expect(getPanelPlacements({ ...OPEN_POSE, cross: 0.9 }, 1.4)).not.toEqual(
      flat
    );
  });

  it("keeps the folded panels in reading order", () => {
    const placements = getPanelPlacements(OPEN_POSE, 1);
    const first = transformPoint(placements[0].matrix, [0, 0, 0]);
    const last = transformPoint(placements.at(-1)?.matrix ?? [], [
      PANEL_WIDTH,
      PANEL_HEIGHT,
      0,
    ]);
    expect(first[0]).toBeLessThan(last[0]);
    expect(first[1]).toBeLessThan(last[1]);
  });
});

describe("map fold light", () => {
  it("barely tints flat paper and darkens a face turned away", () => {
    const light = getLightDirection([0, 0, 0], [500, 0, 600]);
    const flat = getFaceTint([0, 0, 1], light, true);
    expect(Number(flat.match(ALPHA)?.[1])).toBeLessThan(0.02);
    expect(getFaceTint([-0.8, 0, 0.6], light, true)).toMatch(DARK);
    // Facing the lamp, it catches more light than the flat paper.
    expect(getFaceTint([0.6, 0, 0.8], light, true)).toMatch(LIGHT);
  });
});

describe("map fold V-groove crease shading", () => {
  const zeroEdge = { bounce: 0, occlusion: 0, valleyDepth: 0 };

  it("returns exact zero occlusion and warm bounce on every edge when flat", () => {
    const poses = [
      OPEN_POSE,
      {
        ...OPEN_POSE,
        creases: OPEN_POSE.creases.map(() => 1 - CROSS_FLAT * 0.5),
        cross: 1 + CROSS_FLAT * 0.5,
      },
    ];
    for (const pose of poses) {
      const panels = getPanelCreaseShading(pose);
      expect(panels).toHaveLength(16);
      for (const panel of panels) {
        for (const face of [panel.front, panel.back]) {
          expect(face.left).toEqual(zeroEdge);
          expect(face.right).toEqual(zeroEdge);
          expect(face.top).toEqual(zeroEdge);
          expect(face.bottom).toEqual(zeroEdge);
        }
      }
    }
  });

  it("alternates mountain and valley parity across accordion creases", () => {
    const panels = getPanelCreaseShading({
      ...OPEN_POSE,
      creases: new Array<number>(FOLD_COLUMNS - 1).fill(0.5),
    });
    const at = (row: number, column: number) =>
      panels[row * FOLD_COLUMNS + column];

    for (let row = 0; row < 2; row += 1) {
      // Outer vertical sheet borders never have valley shading.
      expect(at(row, 0).front.left).toEqual(zeroEdge);
      expect(at(row, 0).back.left).toEqual(zeroEdge);
      expect(at(row, FOLD_COLUMNS - 1).front.right).toEqual(zeroEdge);
      expect(at(row, FOLD_COLUMNS - 1).back.right).toEqual(zeroEdge);

      for (let crease = 0; crease < FOLD_COLUMNS - 1; crease += 1) {
        const leftPanel = at(row, crease);
        const rightPanel = at(row, crease + 1);
        // Both panels sharing a hinge receive identical shading along it.
        expect(leftPanel.front.right).toEqual(rightPanel.front.left);
        expect(leftPanel.back.right).toEqual(rightPanel.back.left);

        if (crease % 2 === 0) {
          expect(leftPanel.front.right.valleyDepth).toBeCloseTo(0.5, 6);
          expect(leftPanel.front.right.occlusion).toBeGreaterThan(0);
          expect(leftPanel.front.right.bounce).toBeGreaterThan(0);
          expect(leftPanel.back.right).toEqual(zeroEdge);
        } else {
          expect(leftPanel.front.right).toEqual(zeroEdge);
          expect(leftPanel.back.right.valleyDepth).toBeCloseTo(0.5, 6);
          expect(leftPanel.back.right.occlusion).toBeGreaterThan(0);
          expect(leftPanel.back.right.bounce).toBeGreaterThan(0);
        }
      }
    }
  });

  it("increases valley depth, occlusion and warm bounce monotonically as folds close", () => {
    const openings = [1, 0.8, 0.5, 0.2, 0];
    const vertical = openings.map(
      (open) =>
        getPanelCreaseShading({
          ...OPEN_POSE,
          creases: new Array<number>(FOLD_COLUMNS - 1).fill(open),
        })[0].front.right
    );
    const cross = openings.map(
      (open) =>
        getPanelCreaseShading({ ...OPEN_POSE, cross: open })[0].front.bottom
    );

    for (const samples of [vertical, cross]) {
      expect(samples[0]).toEqual(zeroEdge);
      expect(samples.at(-1)?.valleyDepth).toBeCloseTo(1, 6);
      for (let i = 1; i < samples.length; i += 1) {
        expect(samples[i].valleyDepth).toBeGreaterThan(
          samples[i - 1].valleyDepth
        );
        expect(samples[i].occlusion).toBeGreaterThan(samples[i - 1].occlusion);
        expect(samples[i].bounce).toBeGreaterThan(samples[i - 1].bounce);
      }
    }
  });

  it("keeps cross-fold valley shading symmetric across rows and tracks accordion orientation", () => {
    const openAccordion = getPanelCreaseShading({ ...OPEN_POSE, cross: 0.5 });
    const at = (
      panels: ReturnType<typeof getPanelCreaseShading>,
      r: number,
      c: number
    ) => panels[r * FOLD_COLUMNS + c];

    for (let column = 0; column < FOLD_COLUMNS; column += 1) {
      const top = at(openAccordion, 0, column);
      const bottom = at(openAccordion, 1, column);
      expect(top.front.top).toEqual(zeroEdge);
      expect(top.back.top).toEqual(zeroEdge);
      expect(bottom.front.bottom).toEqual(zeroEdge);
      expect(bottom.back.bottom).toEqual(zeroEdge);
      // With the accordion open, every column folds front-to-front symmetrically.
      expect(top.front.bottom).toEqual(bottom.front.top);
      expect(top.front.bottom.valleyDepth).toBeCloseTo(0.5, 6);
      expect(top.back.bottom).toEqual(zeroEdge);
      expect(bottom.back.top).toEqual(zeroEdge);
    }

    // With the accordion folded shut, odd columns (including the visible Legend
    // stack on column 7) open back-to-back as a valley while even columns (the
    // outer cover spine on column 0) stay a mountain on their back face.
    const foldedAccordion = getPanelCreaseShading({
      ...CLOSED_POSE,
      cross: 0.5,
    });
    for (let column = 0; column < FOLD_COLUMNS; column += 1) {
      const top = at(foldedAccordion, 0, column);
      const bottom = at(foldedAccordion, 1, column);
      expect(top.front.bottom).toEqual(bottom.front.top);
      expect(top.back.bottom).toEqual(bottom.back.top);
      if (column % 2 === 0) {
        expect(top.front.bottom.valleyDepth).toBeCloseTo(0.5, 6);
        expect(top.back.bottom).toEqual(zeroEdge);
      } else {
        expect(top.front.bottom).toEqual(zeroEdge);
        expect(top.back.bottom.valleyDepth).toBeCloseTo(0.5, 6);
      }
    }
  });
});
