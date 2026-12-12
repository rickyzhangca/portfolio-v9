/**
 * Pure TypeScript port of yusen-dev/living-ascii's (MIT) 5x7 directional stroke
 * glyph atlas, structure-tensor map derivation, and stratified strand generator,
 * adapted for Moss World's 2400 x 1600 WebGPU meadow.
 */

export const ASCII_CELL_W = 5;
export const ASCII_CELL_H = 7;
export const ASCII_ANGLE_BINS = 8;

// Hand-drawn 5x7 bitmap glyphs (darkest -> brightest) for low-coherence gaps & shadow hollows.
// Rows are top-down; last column and bottom row stay blank as crisp letter spacing.
const RAMP_CHARS = [" ", ".", ":", "-", "+", "=", "o", "*", "#", "@"] as const;

const RAMP_GLYPHS: Record<(typeof RAMP_CHARS)[number], readonly string[]> = {
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  "#": [".....", ".#.#.", "#####", ".#.#.", "#####", ".#.#.", "....."],
  "*": [".....", "..#..", "#.#.#", ".###.", "#.#.#", "..#..", "....."],
  "+": [".....", ".....", "..#..", ".###.", "..#..", ".....", "....."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", "..#..", "....."],
  ":": [".....", ".....", "..#..", ".....", ".....", "..#..", "....."],
  "=": [".....", ".....", ".###.", ".....", ".###.", ".....", "....."],
  "@": ["..##.", ".#..#", ".#.##", ".#.##", ".#...", "..###", "....."],
  o: [".....", ".....", "..##.", ".#..#", ".#..#", "..##.", "....."],
};

// [target half-length, target lit pixels out of 4x6 active box], light -> heavy
const STROKE_WEIGHTS: readonly (readonly [number, number])[] = [
  [1.6, 3],
  [3.6, 6],
  [3.6, 10],
  [3.6, 14],
];

export const ASCII_RAMP_COUNT = RAMP_CHARS.length;
export const ASCII_GLYPH_COUNT =
  ASCII_RAMP_COUNT + STROKE_WEIGHTS.length * ASCII_ANGLE_BINS;

/** Rasterizes one 5x7 directional stroke inside the top-left 4x6 active box (rows top-down). */
const rasterizeStroke = (
  theta: number,
  halfLen: number,
  halfThick: number
): string[] => {
  const rows: string[] = [];
  const dx = Math.cos(theta);
  const dy = Math.sin(theta);
  // Centered on pixel (col 1.5, row 2.5) in top-down screen coords (+y down).
  const cx = 1.5;
  const cy = 2.5;
  for (let y = 0; y < ASCII_CELL_H; y += 1) {
    let row = "";
    for (let x = 0; x < ASCII_CELL_W; x += 1) {
      let hits = 0;
      if (x < ASCII_CELL_W - 1 && y < ASCII_CELL_H - 1) {
        for (let sy = 0; sy < 4; sy += 1) {
          for (let sx = 0; sx < 4; sx += 1) {
            const px = x + (sx + 0.5) / 4 - cx;
            const py = y + (sy + 0.5) / 4 - cy;
            const along = px * dx + py * dy;
            const across = Math.abs(-px * dy + py * dx);
            if (across <= halfThick && Math.abs(along) <= halfLen) {
              hits += 1;
            }
          }
        }
      }
      row += hits >= 5 ? "#" : ".";
    }
    rows.push(row);
  }
  return rows;
};

const countLitPixels = (rows: readonly string[]): number => {
  let count = 0;
  for (const row of rows) {
    for (const ch of row) {
      if (ch === "#") {
        count += 1;
      }
    }
  }
  return count;
};

const fitStrokeGlyph = (
  theta: number,
  targetHalfLen: number,
  targetLit: number
): string[] => {
  let best: string[] = rasterizeStroke(theta, targetHalfLen, 0.5);
  let bestCost = Number.POSITIVE_INFINITY;
  for (let hl = 0.8; hl <= 4.6; hl += 0.1) {
    for (let ht = 0.2; ht <= hl * 0.5; ht += 0.05) {
      const glyph = rasterizeStroke(theta, hl, ht);
      const cost =
        Math.abs(countLitPixels(glyph) - targetLit) * 10 +
        Math.abs(hl - targetHalfLen) +
        ht * 0.1;
      if (cost < bestCost) {
        best = glyph;
        bestCost = cost;
      }
    }
  }
  return best;
};

export interface AsciiGlyphAtlas {
  /** Fraction of the 5x7 cell lit by each glyph (length = 42, padded to 44 for vec4f alignment). */
  covers: Float32Array;
  glyphCount: number;
  height: number;
  rampCount: number;
  /** Top-down RGBA8 texture strip of size `(glyphCount * 5) x 7`. */
  rgba: Uint8Array;
  width: number;
}

let cachedAtlas: AsciiGlyphAtlas | null = null;

/** Builds (and memoizes) the crisp 42-glyph 5x7 nearest-neighbor bitmap atlas. */
export const buildAsciiGlyphAtlas = (): AsciiGlyphAtlas => {
  if (cachedAtlas) {
    return cachedAtlas;
  }

  const glyphs: (readonly string[])[] = [];
  for (const ch of RAMP_CHARS) {
    glyphs.push(RAMP_GLYPHS[ch]);
  }
  for (const [halfLen, targetLit] of STROKE_WEIGHTS) {
    for (let bin = 0; bin < ASCII_ANGLE_BINS; bin += 1) {
      // Angle in screen coordinates (+x right, +y down) in [0, π).
      const theta = (bin / ASCII_ANGLE_BINS) * Math.PI;
      glyphs.push(fitStrokeGlyph(theta, halfLen, targetLit));
    }
  }

  const glyphCount = glyphs.length;
  const width = glyphCount * ASCII_CELL_W;
  const height = ASCII_CELL_H;
  const rgba = new Uint8Array(width * height * 4);
  const covers = new Float32Array(Math.ceil(glyphCount / 4) * 4);

  for (let gi = 0; gi < glyphCount; gi += 1) {
    const glyph = glyphs[gi];
    covers[gi] = countLitPixels(glyph) / (ASCII_CELL_W * ASCII_CELL_H);
    for (let y = 0; y < height; y += 1) {
      const row = glyph[y];
      for (let x = 0; x < ASCII_CELL_W; x += 1) {
        if (row[x] !== "#") {
          continue;
        }
        const off = (y * width + gi * ASCII_CELL_W + x) * 4;
        rgba[off] = 255;
        rgba[off + 1] = 255;
        rgba[off + 2] = 255;
        rgba[off + 3] = 255;
      }
    }
  }

  cachedAtlas = {
    covers,
    glyphCount,
    height,
    rampCount: ASCII_RAMP_COUNT,
    rgba,
    width,
  };
  return cachedAtlas;
};
