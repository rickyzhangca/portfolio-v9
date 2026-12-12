import {
  orderedChunks,
  type TranslationDraftBlock,
} from "@/lib/translation-drafts";
import type { ArticleLocale } from "@/types/article";
import { glyphWidth, splitGraphemes } from "@/lib/text-scramble";
import {
  CANDIDATE_SLACK,
  CHUNK_STEP_MS,
  DRAFT_BUDGET,
  READ_MS,
  READ_SPAN_MS,
  HAN_SPACE,
  type TranslationPhase,
} from "./translation-animator-constants";

/** Word-for-word Chinese, set solid: spaced out, it ran a line too long. */
export function tighten(text: string) {
  return text.trim().replace(HAN_SPACE, "");
}

export function textWidth(text: string) {
  return splitGraphemes(text).reduce(
    (sum, character) => sum + glyphWidth(character),
    0
  );
}

/**
 * Keeps a block's drafts within its final text's width: the chunks whose
 * literal draft runs longest show their shortest phrasing instead, until
 * the block fits.
 */
export function fitDrafts(plans: ChunkPlan[]) {
  const budget =
    plans.reduce((sum, plan) => sum + textWidth(plan.final), 0) * DRAFT_BUDGET;
  let total = plans.reduce((sum, plan) => sum + textWidth(plan.literal), 0);
  const shortest = (plan: ChunkPlan) =>
    [...plan.candidates, plan.final].reduce((best, text) =>
      textWidth(text) < textWidth(best) ? text : best
    );
  const savings = plans
    .map((plan) => ({
      plan,
      saving: textWidth(plan.literal) - textWidth(shortest(plan)),
    }))
    .filter(({ saving }) => saving > 0)
    .sort((a, b) => b.saving - a.saving);
  for (const { plan, saving } of savings) {
    if (total <= budget) {
      break;
    }
    plan.literal = shortest(plan);
    total -= saving;
  }
}

export interface ChunkPlan {
  candidates: string[];
  draftAt: number;
  final: string;
  literal: string;
  readAt: number;
  source: string;
  /** Position in the target language's order. */
  targetIndex: number;
}

export interface ShownText {
  /** Wording it is scrambling away from, until `since + SWAP_MS`. */
  from: string;
  since: number;
  to: string;
}

export interface LiveChunk extends ChunkPlan {
  element: HTMLSpanElement;
  /** Its text is in this language until it is first drafted. */
  sourceLang: string;
  targetLang: string;
  opacity: number;
  phase: TranslationPhase | "waiting";
  shown: ShownText;
}

export function planChunks(
  block: TranslationDraftBlock,
  from: ArticleLocale,
  to: ArticleLocale
) {
  const source = orderedChunks(block, from);
  const targetOrder = orderedChunks(block, to);
  const step = Math.min(CHUNK_STEP_MS, READ_SPAN_MS / source.length);
  const plans: ChunkPlan[] = source.map((chunk, index) => {
    const final = chunk[to].trim();
    // Long candidates would add a line only to take it away again.
    const widest = textWidth(final) * CANDIDATE_SLACK;
    return {
      candidates: (
        (to === "en" ? chunk.enAlternates : chunk.cnAlternates) ?? []
      )
        .map(tighten)
        .filter((candidate) => textWidth(candidate) <= widest),
      draftAt: index * step + READ_MS,
      final,
      literal: tighten(to === "en" ? chunk.enLiteral : chunk.cnLiteral),
      readAt: index * step,
      source: chunk[from].trim(),
      targetIndex: targetOrder.indexOf(chunk),
    };
  });
  fitDrafts(plans);
  const lastRead = (source.length - 1) * step;
  return { lastRead, plans };
}
