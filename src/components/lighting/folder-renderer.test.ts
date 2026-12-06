import { describe, expect, it } from "vitest";
import {
  computeLightmapColorMatrix,
  parseCssTransform2D,
  readCoverOpenAngle,
  readLiveCardInverseMatrices,
} from "./folder-renderer";

const applyMat3 = (
  m: readonly number[],
  rgb: readonly [number, number, number]
): [number, number, number] => [
  (m[0] ?? 0) * rgb[0] + (m[1] ?? 0) * rgb[1] + (m[2] ?? 0) * rgb[2],
  (m[3] ?? 0) * rgb[0] + (m[4] ?? 0) * rgb[1] + (m[5] ?? 0) * rgb[2],
  (m[6] ?? 0) * rgb[0] + (m[7] ?? 0) * rgb[1] + (m[8] ?? 0) * rgb[2],
];

const evalCardUv = (
  matrices: Float32Array,
  slot: number,
  x: number,
  y: number
) => {
  const base = slot * 8;
  return {
    opacity: matrices[base + 3] ?? 0,
    u:
      (matrices[base] ?? 0) * x +
      (matrices[base + 1] ?? 0) * y +
      (matrices[base + 2] ?? 0),
    v:
      (matrices[base + 4] ?? 0) * x +
      (matrices[base + 5] ?? 0) * y +
      (matrices[base + 6] ?? 0),
    valid: matrices[base + 7] ?? 0,
  };
};

describe("computeLightmapColorMatrix", () => {
  it("preserves neutral ivory spine values across all 6 folder tints", () => {
    const tints = [
      "#2b3036",
      "#877b68",
      "#2a6460",
      "#4a68a6",
      "#5eb693",
      "#d9a344",
    ];
    for (const tint of tints) {
      const mat = computeLightmapColorMatrix(tint);
      const [r, g, b] = applyMat3(mat, [0.94, 0.94, 0.94]);
      expect(r).toBeCloseTo(0.94, 5);
      expect(g).toBeCloseTo(0.94, 5);
      expect(b).toBeCloseTo(0.94, 5);
    }
  });

  it("maps canonical 188° cyan-teal near identity and shifts amber/cobalt hues cleanly", () => {
    // 188° cyan-teal with sat ≈ 0.45 is #46aab9 (H = 187.8°, S = 0.451, L = 0.50).
    const base = computeLightmapColorMatrix("#46aab9");
    expect(base[0]).toBeCloseTo(1, 1);
    expect(base[4]).toBeCloseTo(1, 1);
    expect(base[8]).toBeCloseTo(1, 1);

    // Warm sunlit amber (#cc8638) rotates the cyan-teal edge halo [19/255, 39/255, 46/255] to warm red > blue.
    const amber = computeLightmapColorMatrix("#cc8638");
    const [ar, , ab] = applyMat3(amber, [19 / 255, 39 / 255, 46 / 255]);
    expect(ar).toBeGreaterThan(ab);

    // Royal cobalt (#4a68a6) keeps blue dominant over red on the edge halo.
    const cobalt = computeLightmapColorMatrix("#4a68a6");
    const [cr, , cb] = applyMat3(cobalt, [19 / 255, 39 / 255, 46 / 255]);
    expect(cb).toBeGreaterThan(cr);
  });
});

describe("parseCssTransform2D & readLiveCardInverseMatrices", () => {
  it("parses Framer Motion transform strings accurately around top-left", () => {
    const m = parseCssTransform2D(
      "translateX(24px) translateY(16px) scale(0.6) rotate(90deg) translateZ(0)"
    );
    expect(m[0]).toBeCloseTo(0, 5);
    expect(m[1]).toBeCloseTo(0.6, 5);
    expect(m[2]).toBeCloseTo(-0.6, 5);
    expect(m[3]).toBeCloseTo(0, 5);
    expect(m[4]).toBeCloseTo(24, 5);
    expect(m[5]).toBeCloseTo(16, 5);
  });

  it("inverts live card transforms and relative repulsion offsets exactly into card UV space", () => {
    const stackRoot = document.createElement("div");
    const coverRep = document.createElement("div");
    coverRep.style.transform = "translateX(-10px) translateY(5px)";
    stackRoot.appendChild(coverRep);

    const card0Rep = document.createElement("div");
    card0Rep.style.transform = "translateX(6px) translateY(-3px)";
    const card0 = document.createElement("div");
    card0.dataset.folderCard = "0";
    card0.dataset.folderCardSize = "350,350";
    card0.style.transform =
      "translateX(24px) translateY(16px) scale(0.61) rotate(1.6deg)";
    card0.style.opacity = "0.95";
    card0Rep.appendChild(card0);
    stackRoot.appendChild(card0Rep);

    // Hidden card (opacity 0) must be skipped cleanly.
    const card1Rep = document.createElement("div");
    const card1 = document.createElement("div");
    card1.dataset.folderCard = "1";
    card1.dataset.folderCardSize = "350,350";
    card1.style.transform = "translateX(22px) translateY(102px) scale(0.6)";
    card1.style.opacity = "0";
    card1Rep.appendChild(card1);
    stackRoot.appendChild(card1Rep);

    // Degenerate zero-scale card must be skipped cleanly without NaN.
    const card2Rep = document.createElement("div");
    const card2 = document.createElement("div");
    card2.dataset.folderCard = "2";
    card2.dataset.folderCardSize = "350,350";
    card2.style.transform = "scale(0)";
    card2Rep.appendChild(card2);
    stackRoot.appendChild(card2Rep);

    const { count, matrices } = readLiveCardInverseMatrices(
      stackRoot,
      coverRep,
      { height: 340, width: 240 }
    );
    expect(count).toBe(1);

    // Net top-left origin in cover space: (24 + (6 - -10), 16 + (-3 - 5)) = (40, 8).
    const rad = (1.6 * Math.PI) / 180;
    const s = 0.61;
    const c = Math.cos(rad);
    const sn = Math.sin(rad);
    const origin = evalCardUv(matrices, 0, 40, 8);
    expect(origin.valid).toBe(1);
    expect(origin.opacity).toBeCloseTo(0.95, 5);
    expect(origin.u).toBeCloseTo(0, 5);
    expect(origin.v).toBeCloseTo(0, 5);

    const topRight = evalCardUv(
      matrices,
      0,
      40 + 350 * s * c,
      8 + 350 * s * sn
    );
    expect(topRight.u).toBeCloseTo(1, 5);
    expect(topRight.v).toBeCloseTo(0, 5);

    const bottomRight = evalCardUv(
      matrices,
      0,
      40 + 350 * s * (c - sn),
      8 + 350 * s * (sn + c)
    );
    expect(bottomRight.u).toBeCloseTo(1, 5);
    expect(bottomRight.v).toBeCloseTo(1, 5);

    // Slot 1 (opacity 0) and Slot 2 (degenerate scale) stay inactive.
    expect(evalCardUv(matrices, 1, 50, 120).valid).toBe(0);
    expect(evalCardUv(matrices, 2, 50, 120).valid).toBe(0);
  });
});

describe("readCoverOpenAngle", () => {
  it("reads the cover's lift from Motion's rotateY, free edge up only", () => {
    const el = document.createElement("div");
    el.style.transform = "perspective(700px) rotateY(-10deg)";
    expect(readCoverOpenAngle(el)).toBeCloseTo((10 * Math.PI) / 180, 5);
    el.style.transform = "perspective(700px) rotateY(4deg)";
    expect(readCoverOpenAngle(el)).toBe(0);
    el.style.transform = "none";
    expect(readCoverOpenAngle(el)).toBe(0);
    expect(readCoverOpenAngle(null)).toBe(0);
  });
});
