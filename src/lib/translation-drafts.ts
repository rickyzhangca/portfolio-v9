/**
 * Translation drafts: each paragraph pair split into meaning chunks, so a
 * language switch can play out like a translator at work (read a chunk,
 * draft it word for word with a few candidate phrasings in mind, then
 * reorder and polish). Pure: shared by content validation and the reader.
 */

// Relative, so the Node content tooling can import this module too.
import type { ArticleLocale } from "../types/article";

export interface TranslationDraftChunk {
  /** Final Chinese text of this chunk, punctuation included. */
  cn: string;
  /** Other ways the Chinese could say it, for the drafting flicker. */
  cnAlternates?: string[];
  /** The English chunk rendered word for word into Chinese, English order. */
  cnLiteral: string;
  /** Final English text of this chunk, punctuation included. */
  en: string;
  /** Other ways the English could say it, for the drafting flicker. */
  enAlternates?: string[];
  /** The Chinese chunk rendered word for word into English, Chinese order. */
  enLiteral: string;
  /** Where this chunk falls in the English sentence; chunks are in Chinese order. */
  enOrder: number;
}

export interface TranslationDraftBlock {
  chunks: TranslationDraftChunk[];
}

export interface TranslationDrafts {
  blocks: TranslationDraftBlock[];
}

const WHITESPACE = /\s+/gu;
const HAN = /\p{Script=Han}/u;

/** Text as a reader sees it: whitespace runs collapse, ends trimmed. */
export function normalizeDraftText(text: string) {
  return text.replace(WHITESPACE, " ").trim();
}

/** Joins chunk texts the way each language spaces its words. */
export function joinChunks(locale: ArticleLocale, parts: readonly string[]) {
  return locale === "cn"
    ? parts.join("")
    : parts
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" ");
}

/** Chunks in the order a locale reads them. */
export function orderedChunks(
  block: TranslationDraftBlock,
  locale: ArticleLocale
) {
  return locale === "cn"
    ? block.chunks
    : [...block.chunks].sort((a, b) => a.enOrder - b.enOrder);
}

/** The final text a block assembles to in one locale. */
export function draftText(block: TranslationDraftBlock, locale: ArticleLocale) {
  return normalizeDraftText(
    joinChunks(
      locale,
      orderedChunks(block, locale).map((chunk) => chunk[locale])
    )
  );
}

/** Problems with one block's shape, empty when it is usable. */
export function validateDraftBlock(block: TranslationDraftBlock): string[] {
  const errors: string[] = [];
  if (!Array.isArray(block.chunks) || block.chunks.length === 0) {
    return ["block has no chunks"];
  }
  const orders = block.chunks
    .map((chunk) => chunk.enOrder)
    .sort((a, b) => a - b);
  if (orders.some((order, index) => order !== index)) {
    errors.push("enOrder must number the chunks 0..n-1, each once");
  }
  block.chunks.forEach((chunk, index) => {
    for (const field of ["cn", "en", "cnLiteral", "enLiteral"] as const) {
      if (typeof chunk[field] !== "string" || !chunk[field].trim()) {
        errors.push(`chunk ${index}: ${field} must be non-empty text`);
      }
    }
    // Each draft must be in the language it drafts toward, or the literal
    // step would show the source again.
    if (HAN.test(chunk.cn) && !HAN.test(chunk.cnLiteral)) {
      errors.push(`chunk ${index}: cnLiteral must be Chinese`);
    }
    if (!HAN.test(chunk.en) && HAN.test(chunk.enLiteral)) {
      errors.push(`chunk ${index}: enLiteral must be English`);
    }
    if (
      HAN.test(chunk.cn) &&
      chunk.cnAlternates?.some((item) => !HAN.test(item))
    ) {
      errors.push(`chunk ${index}: cnAlternates must be Chinese`);
    }
    if (
      !HAN.test(chunk.en) &&
      chunk.enAlternates?.some((item) => HAN.test(item))
    ) {
      errors.push(`chunk ${index}: enAlternates must be English`);
    }
    for (const field of ["cnAlternates", "enAlternates"] as const) {
      const value = chunk[field];
      if (
        value !== undefined &&
        !(
          Array.isArray(value) &&
          value.every((item) => typeof item === "string")
        )
      ) {
        errors.push(`chunk ${index}: ${field} must be a list of text`);
      }
    }
  });
  return errors;
}

/** Spacing between Chinese and Latin words varies; matching ignores it. */
const compact = (text: string) => text.replace(WHITESPACE, "");
const key = (en: string, cn: string) => `${compact(en)}\u0000${compact(cn)}`;

/** Drafts by the exact text pair they translate; stale drafts never match. */
export function indexDrafts(drafts: TranslationDrafts) {
  const index = new Map<string, TranslationDraftBlock>();
  for (const block of drafts.blocks) {
    if (validateDraftBlock(block).length === 0) {
      index.set(key(draftText(block, "en"), draftText(block, "cn")), block);
    }
  }
  return index;
}

/** The draft that turns `from` (in `fromLocale`) into `to`, if one exists. */
export function findDraft(
  index: ReadonlyMap<string, TranslationDraftBlock>,
  fromLocale: ArticleLocale,
  from: string,
  to: string
) {
  return fromLocale === "en"
    ? index.get(key(from, to))
    : index.get(key(to, from));
}
