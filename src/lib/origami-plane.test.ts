import { describe, expect, it } from "vitest";
import {
  ARROWHEAD_MODEL,
  BASIC_DART_MESH,
  BASIC_DART_MODEL,
  DART_SHEET_LENGTH,
  DART_SHEET_WIDTH,
  evaluateOrigamiMesh,
  PLANE_HEIGHT,
  PLANE_WIDTH,
} from "./origami-plane";

describe("Basic Dart rigid-origami engine", () => {
  it("unfolds cleanly to a flat 8.5x11 rectangular sheet at foldProgress = 0", () => {
    const flat = evaluateOrigamiMesh(BASIC_DART_MODEL, 0);
    expect(flat.bounds.minZ).toBe(0);
    expect(flat.bounds.maxZ).toBeCloseTo(0, 5);
    expect(flat.bounds.maxX - flat.bounds.minX).toBeCloseTo(
      DART_SHEET_LENGTH,
      2
    );
    expect(flat.bounds.maxY - flat.bounds.minY).toBeCloseTo(
      DART_SHEET_WIDTH,
      2
    );
  });

  it("folds into symmetric Basic Dart proportions inside its local card bounds", () => {
    const { bounds } = BASIC_DART_MESH;
    expect(bounds.minZ).toBe(0);
    expect(bounds.maxZ).toBeGreaterThan(50);
    expect(bounds.minX).toBeGreaterThan(0);
    expect(bounds.maxX).toBeLessThan(PLANE_WIDTH);
    expect(bounds.minY).toBeGreaterThan(0);
    expect(bounds.maxY).toBeLessThan(PLANE_HEIGHT);
    expect((bounds.minY + bounds.maxY) * 0.5).toBeCloseTo(
      PLANE_HEIGHT * 0.5,
      3
    );
  });

  it("folds Arrowhead (#58) from the exact same 8.5x11 sheet with a broader delta span", () => {
    const flat = evaluateOrigamiMesh(ARROWHEAD_MODEL, 0);
    expect(flat.bounds.minZ).toBe(0);
    expect(flat.bounds.maxZ).toBeCloseTo(0, 5);
    expect(flat.bounds.maxX - flat.bounds.minX).toBeCloseTo(
      DART_SHEET_LENGTH,
      2
    );
    expect(flat.bounds.maxY - flat.bounds.minY).toBeCloseTo(
      DART_SHEET_WIDTH,
      2
    );

    const folded = evaluateOrigamiMesh(ARROWHEAD_MODEL, 1);
    const arrowSpan = folded.bounds.maxY - folded.bounds.minY;
    const arrowLen = folded.bounds.maxX - folded.bounds.minX;
    const dartSpan = BASIC_DART_MESH.bounds.maxY - BASIC_DART_MESH.bounds.minY;
    const dartLen = BASIC_DART_MESH.bounds.maxX - BASIC_DART_MESH.bounds.minX;
    expect(arrowSpan).toBeGreaterThan(dartSpan + 18);
    expect(arrowLen).toBeLessThan(dartLen - 60);
    expect(folded.bounds.minZ).toBe(0);
    expect(folded.bounds.maxY).toBeLessThan(PLANE_HEIGHT);
    expect(folded.bounds.maxX).toBeLessThan(PLANE_WIDTH);
  });

  it("stays watertight with zero paper tearing across every intermediate fold step", () => {
    for (const model of [ARROWHEAD_MODEL, BASIC_DART_MODEL]) {
      for (let step = 0; step <= 20; step += 1) {
        const mesh = evaluateOrigamiMesh(model, step / 20);
        for (let i = 0; i < mesh.vertices.length; i += 1) {
          for (let j = i + 1; j < mesh.vertices.length; j += 1) {
            const u1 = mesh.vertices[i].uv;
            const u2 = mesh.vertices[j].uv;
            if (Math.hypot(u1[0] - u2[0], u1[1] - u2[1]) < 1e-5) {
              const p1 = mesh.vertices[i].position;
              const p2 = mesh.vertices[j].position;
              const dist = Math.hypot(
                p1[0] - p2[0],
                p1[1] - p2[1],
                p1[2] - p2[2]
              );
              // Shared flat-sheet vertices may only separate by sub-2px paper thickness, never tear!
              expect(dist).toBeLessThan(2.0);
            }
          }
        }
      }
    }
  });
});
