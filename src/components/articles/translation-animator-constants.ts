import type { ArticleLocale } from "@/types/article";

export type TranslationPhase = "read" | "literal" | "settle";

/** Gap between chunks starting to be read, at most; long blocks read faster. */
export const CHUNK_STEP_MS = 60;
export const READ_SPAN_MS = 650;
export const READ_MS = 180;
/** A quick scramble between two wordings of the same chunk. */
export const SWAP_MS = 140;
export const LITERAL_HOLD_MS = 260;
export const CANDIDATE_MS = 190;
export const CANDIDATE_COUNT = 2;
/** Glide into the target's order, with the ink darkening alongside. */
export const REORDER_MS = 520;
/** Darkening alone, for a block whose order already reads right. */
export const INK_MS = 260;
export const GLYPH_RATE_MS = 45;
/** Ink of a draft still being worked on. */
export const DRAFT_OPACITY = 0.3;
/** A candidate this much wider than the final wording is left out. */
export const CANDIDATE_SLACK = 1.05;
/**
 * A block's drafts together run no wider than its final text, so they
 * never need a line the finished paragraph does not have.
 */
export const DRAFT_BUDGET = 1;
/** Symmetric, so words neither lurch off nor creep into place. */
export const SETTLE_EASING = "cubic-bezier(0.65, 0, 0.35, 1)";
export const HAN = /\p{Script=Han}/u;
/** Characters that sit flush against their neighbours, without a space. */
export const FLUSH = /[\p{Script=Han}，。、；：？！（）《》「」]/u;
export const SPACE = /^\s/u;
/** Spaces beside Chinese, which word-for-word Chinese drafts are full of. */
export const HAN_SPACE =
  /(?<=[\p{Script=Han}，。、；：？！）》」])\s+|\s+(?=[\p{Script=Han}，。、；：？！（《「])/gu;
export const LANGUAGE_TAGS = { cn: "zh-CN", en: "en" } as const;

/** The `lang` a locale's text is marked with. */
export function languageTag(locale: ArticleLocale) {
  return LANGUAGE_TAGS[locale];
}
/** Words, single Han characters (with any punctuation after), and spaces. */
export const TOKEN =
  /\s+|\p{Script=Han}[，。、；：？！）》」]*|[^\s\p{Script=Han}]+[，。、；：？！）》」]*/gu;

/** The same curve as `SETTLE_EASING`, for what JavaScript draws. */
export function easeInOut(progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}
