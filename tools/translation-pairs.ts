import { readFileSync } from "node:fs";
import path from "node:path";
import type { RootContent } from "mdast";
import { normalizeDraftText } from "../src/lib/translation-drafts.ts";
import { ARTICLE_DIRECTORY, processor, text } from "./articles.ts";

export interface TextPair {
  cn: string;
  en: string;
}

/** Leaf text blocks in reading order: the units the reader animates. */
function leafTexts(nodes: readonly RootContent[]): string[] {
  return nodes.flatMap((node) => {
    if (node.type === "paragraph" || node.type === "heading") {
      return [normalizeDraftText(text(node))];
    }
    if (
      node.type === "list" ||
      node.type === "listItem" ||
      node.type === "blockquote"
    ) {
      return leafTexts(node.children as RootContent[]);
    }
    return [];
  });
}

function articleTexts(slug: string, locale: "en" | "cn", directory: string) {
  const file = path.join(directory, slug, `${locale}.mdx`);
  return leafTexts(processor.parse(readFileSync(file, "utf8")).children);
}

/** The English and Chinese text of every block, paired by position. */
export function textPairs(slug: string, directory = ARTICLE_DIRECTORY) {
  const meta = JSON.parse(
    readFileSync(path.join(directory, slug, "meta.json"), "utf8")
  ) as { title: Record<string, string> };
  const en = articleTexts(slug, "en", directory);
  const cn = articleTexts(slug, "cn", directory);
  if (en.length !== cn.length) {
    throw new Error(
      `${slug}: ${en.length} English blocks but ${cn.length} Chinese blocks`
    );
  }
  const pairs: TextPair[] = [];
  if (meta.title.en && meta.title.cn) {
    pairs.push({ cn: meta.title.cn, en: meta.title.en });
  }
  en.forEach((english, index) => {
    pairs.push({ cn: cn[index] ?? "", en: english });
  });
  return pairs;
}
