import {
  CANDIDATE_MS,
  DRAFT_OPACITY,
  LITERAL_HOLD_MS,
  SWAP_MS,
  easeInOut,
} from "./translation-animator-constants";
import type { LiveChunk } from "./translation-animator-plan";

export function chunkWording(
  chunk: LiveChunk,
  elapsed: number,
  settleAt: number
) {
  if (elapsed >= settleAt) {
    return chunk.final;
  }
  const drafted = elapsed - chunk.draftAt;
  if (drafted < 0) {
    return chunk.source;
  }
  const cycling = drafted - SWAP_MS - LITERAL_HOLD_MS;
  if (cycling < 0 || chunk.candidates.length === 0) {
    return chunk.literal;
  }
  const turn = Math.floor(cycling / CANDIDATE_MS);
  return chunk.candidates[turn % chunk.candidates.length] ?? chunk.literal;
}

export function chunkPhase(
  chunk: LiveChunk,
  elapsed: number,
  settleAt: number
): LiveChunk["phase"] {
  if (elapsed >= settleAt) {
    return "settle";
  }
  if (elapsed >= chunk.draftAt) {
    return "literal";
  }
  return elapsed >= chunk.readAt ? "read" : "waiting";
}

/** Full ink while read, pale while drafted, back to full as it settles. */
export function chunkOpacity(
  chunk: LiveChunk,
  elapsed: number,
  settleAt: number,
  settleMs: number
) {
  if (elapsed >= settleAt) {
    const progress = easeInOut((elapsed - settleAt) / settleMs);
    return DRAFT_OPACITY + (1 - DRAFT_OPACITY) * progress;
  }
  const fading = (elapsed - chunk.draftAt) / SWAP_MS;
  return 1 - (1 - DRAFT_OPACITY) * Math.min(1, Math.max(0, fading));
}
