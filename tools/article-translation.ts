import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import GithubSlugger from "github-slugger";
import type { RootContent } from "mdast";
import type {
  ArticleLocale,
  ArticlePreviewBlock,
  ArticleTranslation,
} from "../src/types/article.ts";
import { getPreviewImageScope } from "./article-preview-images.ts";
import { previewBlocks } from "./article-preview.ts";
import { processor, text } from "./article-text.ts";

const IMPORT_PATTERN = /\bimport\s+\w+\s+from\s+["'](\.\.?\/[^"']+)["']/gu;
// Search results show roughly 155 Latin or 80 Han characters of a description.
const DESCRIPTION_LIMIT: Record<ArticleLocale, number> = { cn: 80, en: 155 };
const SENTENCE_END = /[.!?](?=\s)|[。！？]/gu;
const HAN_CHARACTER = /\p{Script=Han}/u;
const TRAILING_PUNCTUATION = /[\s,.;:!?，。；：！？、]+$/u;

export interface ValidatedTranslation extends ArticleTranslation {
  headings: { id: string; title: string; depth: number }[];
  preview: ArticlePreviewBlock[];
}

export function record(value: unknown, file: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${file}: expected an object`);
  }
  return value as Record<string, unknown>;
}

function localizedField(
  meta: Record<string, unknown>,
  field: string,
  locale: ArticleLocale,
  file: string
): string {
  const localized = record(meta[field], `${file}: ${field}`);
  const value = localized[locale];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${file}: ${field}.${locale} must be a non-empty string`);
  }
  return value.trim();
}

function optionalLocalizedField(
  meta: Record<string, unknown>,
  field: string,
  locale: ArticleLocale,
  file: string
): string | undefined {
  return meta[field] === undefined
    ? undefined
    : localizedField(meta, field, locale, file);
}

/** Opening prose, cut at a word boundary, for search and sharing snippets. */
export function describeParagraphs(
  paragraphs: string[],
  locale: ArticleLocale
): string {
  const limit = DESCRIPTION_LIMIT[locale];
  const characters = Array.from(
    paragraphs
      .map((paragraph) => paragraph.replace(/\s+/gu, " ").trim())
      .filter(Boolean)
      .join(" ")
  );
  if (characters.length <= limit) {
    return characters.join("");
  }
  let cut = characters.slice(0, limit - 1).join("");
  const sentences = [...cut.matchAll(SENTENCE_END)];
  const lastSentence = sentences.at(-1);
  if (
    lastSentence?.index !== undefined &&
    lastSentence.index > cut.length / 2
  ) {
    return cut.slice(0, lastSentence.index + 1);
  }
  const space = cut.lastIndexOf(" ");
  if (!HAN_CHARACTER.test(characters[limit - 1] ?? "") && space > limit / 2) {
    cut = cut.slice(0, space);
  }
  return `${cut.replace(TRAILING_PUNCTUATION, "")}…`;
}

/** Paragraphs before the first heading, or the first paragraph without one. */
function introduction(nodes: RootContent[]): RootContent[] {
  const firstHeading = nodes.findIndex((node) => node.type === "heading");
  const intro = (
    firstHeading === -1 ? nodes : nodes.slice(0, firstHeading)
  ).filter((node) => node.type === "paragraph");
  return intro.length
    ? intro
    : nodes.filter((node) => node.type === "paragraph").slice(0, 1);
}

export function translation(
  file: string,
  meta: Record<string, unknown>,
  locale: ArticleLocale
): ValidatedTranslation {
  const source = readFileSync(file, "utf8");
  const tree = processor.parse(source);
  const paragraphs = tree.children.filter((node) => node.type === "paragraph");
  const prose = tree.children
    .filter((node) => node.type !== "mdxjsEsm")
    .map(text)
    .join(" ");
  const chineseCharacters = (prose.match(/\p{Script=Han}/gu) ?? []).length;
  const words = (
    prose.replace(/\p{Script=Han}/gu, " ").match(/[\p{L}\p{N}]+/gu) ?? []
  ).length;
  const slugger = new GithubSlugger();
  const headings = tree.children
    .filter((node) => node.type === "heading")
    .map((node) => ({
      depth: node.depth,
      id: slugger.slug(text(node)),
      title: text(node),
    }));
  if (headings.some((heading) => heading.depth === 1)) {
    throw new Error(`${file}: use h2-h6; the reader supplies the article h1`);
  }
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    if (!existsSync(path.resolve(path.dirname(file), match[1]))) {
      throw new Error(`${file}: missing imported asset ${match[1]}`);
    }
  }
  if (!paragraphs.length) {
    throw new Error(`${file}: article must contain a paragraph`);
  }
  return {
    description:
      optionalLocalizedField(meta, "description", locale, file) ??
      describeParagraphs(introduction(tree.children).map(text), locale),
    headings,
    preview: previewBlocks(
      tree.children,
      getPreviewImageScope(file, tree.children)
    ),
    readingMinutes: Math.max(
      1,
      Math.ceil(chineseCharacters / 450 + words / 220)
    ),
    title: localizedField(meta, "title", locale, file),
  };
}
