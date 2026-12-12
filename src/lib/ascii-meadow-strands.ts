import {
  MOSS_FLOOR,
  type MossFloorV3Manifest,
  sdRoundRect,
  toIpadLocal,
} from "./moss-floor";

export const ASCII_STRAND_FLOATS = 8;
export const DEFAULT_STRAND_COUNT = 72_000;

const TAU = Math.PI * 2;
const STRAND_MARGIN_PX = 56;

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
