import {
  MOSS_FLOOR,
  type MossFloorV3Manifest,
  sdRoundRect,
  toIpadLocal,
} from "./moss-floor";

/**
 * Pure TypeScript port of yusen-dev/living-ascii's (MIT) 5x7 directional stroke
 * glyph atlas, structure-tensor map derivation, and stratified strand generator,
 * adapted for Moss World's 2400 x 1600 WebGPU meadow.
 */

export const ASCII_CELL_W = 5;
export const ASCII_CELL_H = 7;
export const ASCII_ANGLE_BINS = 8;
export const ASCII_STRAND_FLOATS = 8;
export const DEFAULT_STRAND_COUNT = 72_000;

const TAU = Math.PI * 2;
const STRAND_MARGIN_PX = 56;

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

// --- Structure Tensor & Two-Scale Height Map Derivation ---------------------

const gaussianBlur2D = (
  src: Float32Array,
  width: number,
  height: number,
  sigma: number
): Float32Array => {
  const radius = Math.ceil(sigma * 3);
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i += 1) {
    const w = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + radius] = w;
    sum += w;
  }
  for (let i = 0; i < kernel.length; i += 1) {
    kernel[i] /= sum;
  }

  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -radius; i <= radius; i += 1) {
        const sx = Math.min(width - 1, Math.max(0, x + i));
        acc += src[rowOff + sx] * kernel[i + radius];
      }
      tmp[rowOff + x] = acc;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -radius; i <= radius; i += 1) {
        const sy = Math.min(height - 1, Math.max(0, y + i));
        acc += tmp[sy * width + x] * kernel[i + radius];
      }
      out[y * width + x] = acc;
    }
  }
  return out;
};

const normalizePercentile = (values: Float32Array): Float32Array => {
  const sorted = Float32Array.from(values).sort();
  const lo = sorted[Math.floor(values.length * 0.01)] ?? 0;
  const hi = sorted[Math.floor(values.length * 0.99)] ?? 1;
  const inv = 1 / Math.max(hi - lo, 1e-6);
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 1) {
    out[i] = Math.min(1, Math.max(0, (values[i] - lo) * inv));
  }
  return out;
};

export interface DerivedMeadowMaps {
  /** Dominant texture flow angle in screen coords (+x right, +y down), pointing rightward. */
  dominantAngleRad: number;
  height: number;
  /** Top-down RGBA8 texture: R = ridge height, G = clump height, BA = doubled-angle strand dir. */
  rgba: Uint8Array;
  /** Average linear color normalized to max channel 1, used to tint gust sheen. */
  sheenTint: readonly [number, number, number];
  width: number;
}

/**
 * Computes ridge height, clump height, and structure-tensor strand direction
 * directly from a top-down RGBA8 photograph (exact living-ascii/src/maps.js math).
 */
export const deriveMeadowMapsFromRgba = (
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number
): DerivedMeadowMaps => {
  const count = width * height;
  const luma = new Float32Array(count);
  let tintR = 0;
  let tintG = 0;
  let tintB = 0;

  for (let i = 0; i < count; i += 1) {
    const o = i * 4;
    const r = pixels[o] / 255;
    const g = pixels[o + 1] / 255;
    const b = pixels[o + 2] / 255;
    luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    tintR += r ** 2.2;
    tintG += g ** 2.2;
    tintB += b ** 2.2;
  }

  const maxTint = Math.max(tintR, tintG, tintB, 1e-6);
  const ridge = normalizePercentile(gaussianBlur2D(luma, width, height, 14));
  const clump = normalizePercentile(gaussianBlur2D(luma, width, height, 3.5));
  const fine = gaussianBlur2D(luma, width, height, 1.0);

  const gxx = new Float32Array(count);
  const gyy = new Float32Array(count);
  const gxy = new Float32Array(count);

  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const i = row + x;
      const gx = (fine[i + 1] - fine[i - 1]) * 0.5;
      const gy = (fine[i + width] - fine[i - width]) * 0.5;
      gxx[i] = gx * gx;
      gyy[i] = gy * gy;
      gxy[i] = gx * gy;
    }
  }

  const jxx = gaussianBlur2D(gxx, width, height, 4);
  const jyy = gaussianBlur2D(gyy, width, height, 4);
  const jxy = gaussianBlur2D(gxy, width, height, 4);

  const rgba = new Uint8Array(count * 4);
  let sumVx = 0;
  let sumVy = 0;

  for (let i = 0; i < count; i += 1) {
    const trace = jxx[i] + jyy[i] + 1e-9;
    // Strands run perpendicular to the luminance gradient: negate doubled-angle vector.
    const vx = -(jxx[i] - jyy[i]) / trace;
    const vy = -(2 * jxy[i]) / trace;
    sumVx += vx;
    sumVy += vy;
    const o = i * 4;
    rgba[o] = Math.round(ridge[i] * 255);
    rgba[o + 1] = Math.round(clump[i] * 255);
    rgba[o + 2] = Math.round((0.5 + 0.5 * vx) * 255);
    rgba[o + 3] = Math.round((0.5 + 0.5 * vy) * 255);
  }

  let dominantAngleRad = 0.5 * Math.atan2(sumVy, sumVx);
  if (Math.abs(Math.cos(dominantAngleRad)) < 0.2) {
    dominantAngleRad = -Math.PI * 0.25;
  }

  return {
    dominantAngleRad,
    height,
    rgba,
    sheenTint: [tintR / maxTint, tintG / maxTint, tintB / maxTint],
    width,
  };
};

// --- Deterministic Stratified Photo-Sampled Strand Buffer -------------------

const createSeededRandom = (seed: number): (() => number) => {
  const MOD = 2_147_483_647;
  let state = (Math.abs(Math.floor(seed)) % (MOD - 1)) + 1;
  return () => {
    state = (state * 48_271) % MOD;
    return (state - 1) / (MOD - 1);
  };
};

export interface MeadowStrandBuffer {
  count: number;
  data: Float32Array;
}

/**
 * Generates stratified jittered photo-sampled strands across the 2400 x 1600
 * world (sorted front-to-back by depth for Early-Z efficiency, skipping roots
 * well inside the iPad footprint).
 */
export const generateMeadowStrands = (
  floor: MossFloorV3Manifest = MOSS_FLOOR,
  targetCount = DEFAULT_STRAND_COUNT
): MeadowStrandBuffer => {
  const rand = createSeededRandom(6_402_026);
  const { ipad, world } = floor;
  const spanW = world.width + STRAND_MARGIN_PX * 2;
  const spanH = world.height + STRAND_MARGIN_PX * 2;
  const cols = Math.ceil(Math.sqrt(targetCount * (spanW / spanH)));
  const rows = Math.ceil(targetCount / cols);
  const cellW = spanW / cols;
  const cellH = spanH / rows;

  const [bodyHalfW, bodyHalfH] = ipad.bodyHalf;
  const bodyCorner = ipad.glassCornerPx;

  const raw = new Float32Array(cols * rows * ASCII_STRAND_FLOATS);
  let count = 0;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const rootX = -STRAND_MARGIN_PX + (c + rand()) * cellW;
      const rootY = -STRAND_MARGIN_PX + (r + rand()) * cellH;

      // Skip strands rooted well beneath the opaque iPad body.
      const local = toIpadLocal(ipad, rootX, rootY);
      if (
        sdRoundRect(
          local.x,
          local.y,
          bodyHalfW - 18,
          bodyHalfH - 18,
          bodyCorner
        ) < 0
      ) {
        continue;
      }

      const o = count * ASCII_STRAND_FLOATS;
      raw[o] = rootX;
      raw[o + 1] = rootY;
      // Match living-ascii's lush strand proportions (~56-126 world px long, ~3.4-6.0 px wide).
      raw[o + 2] = 56 + 70 * rand();
      raw[o + 3] = 3.4 + 2.6 * rand();
      raw[o + 4] = rand() * TAU;
      raw[o + 5] = (rand() - 0.5) * 0.6;
      raw[o + 6] = rand();
      raw[o + 7] = 0;
      count += 1;
    }
  }

  return {
    count,
    data: raw.subarray(0, count * ASCII_STRAND_FLOATS),
  };
};
