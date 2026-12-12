import { describe, expect, it } from "vitest";
import {
  CLOSED_POSE,
  CROSS_FLAT,
  FOLD_COLUMNS,
  getPanelCreaseShading,
  OPEN_POSE,
} from "./map-fold";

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
