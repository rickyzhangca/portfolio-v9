/**
 * Translation drafts for the reader's language switch (see
 * `src/lib/translation-drafts.ts`). Drafts are written once, by hand or by
 * an agent, into `src/content/articles/<slug>/drafts.json` and committed.
 *
 *   node tools/translation-drafts.ts pairs <slug>          text pairs to draft
 *   node tools/translation-drafts.ts check <slug> [file]   validate drafts
 */

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { RootContent } from "mdast";
import {
  draftText,
  normalizeDraftText,
  type TranslationDraftBlock,
  type TranslationDrafts,
  validateDraftBlock,
} from "../src/lib/translation-drafts.ts";
import { ARTICLE_DIRECTORY, processor, text } from "./articles.ts";
import { writeChanged } from "./files.ts";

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

export interface DraftReport {
  /** Pairs no draft covers; the reader scrambles these instead. */
  missing: TextPair[];
  /** Drafts whose text no longer matches the article. */
  stale: number[];
  total: number;
}

const compact = (value: string) => value.replace(/\s+/gu, "");

/**
 * Throws on malformed drafts; reports stale and missing ones, which only
 * cost the effect (those blocks fall back to the plain scramble).
 */
export function checkDrafts(
  slug: string,
  drafts: TranslationDrafts,
  directory = ARTICLE_DIRECTORY
): DraftReport {
  if (!Array.isArray(drafts.blocks)) {
    throw new Error(`${slug}/drafts.json: expected { "blocks": [...] }`);
  }
  const errors = drafts.blocks.flatMap((block, index) =>
    validateDraftBlock(block).map((error) => `block ${index}: ${error}`)
  );
  if (errors.length) {
    throw new Error(`${slug}/drafts.json:\n  ${errors.join("\n  ")}`);
  }
  const pairs = textPairs(slug, directory);
  const pairKey = (pair: TextPair) => `${compact(pair.en)}|${compact(pair.cn)}`;
  const covered = new Set(
    drafts.blocks.map((block: TranslationDraftBlock) =>
      pairKey({ cn: draftText(block, "cn"), en: draftText(block, "en") })
    )
  );
  const wanted = new Set(pairs.map(pairKey));
  return {
    missing: pairs.filter((pair) => !covered.has(pairKey(pair))),
    stale: drafts.blocks.flatMap((block, index) =>
      wanted.has(
        pairKey({ cn: draftText(block, "cn"), en: draftText(block, "en") })
      )
        ? []
        : [index]
    ),
    total: pairs.length,
  };
}

export function draftsFile(slug: string, directory = ARTICLE_DIRECTORY) {
  return path.join(directory, slug, "drafts.json");
}

export function readDrafts(file: string): TranslationDrafts {
  return JSON.parse(readFileSync(file, "utf8")) as TranslationDrafts;
}

function explainStale(drafts: TranslationDrafts, slug: string, index: number) {
  const block = drafts.blocks[index];
  if (!block) {
    return "";
  }
  const pairs = textPairs(slug);
  const en = draftText(block, "en");
  const nearest = pairs.find(
    (pair) =>
      compact(pair.en) === compact(en) ||
      compact(pair.cn) === compact(draftText(block, "cn"))
  );
  return [
    `  block ${index}`,
    `    en draft: ${en}`,
    `    cn draft: ${draftText(block, "cn")}`,
    nearest
      ? `    en real:  ${nearest.en}\n    cn real:  ${nearest.cn}`
      : "    (no block shares either text)",
  ].join("\n");
}

/**
 * Validates every article's drafts and writes one lazily loaded module per
 * article, plus the loader map the reader imports. Stale or missing drafts
 * only warn: those blocks fall back to the plain scramble.
 */
export function generateDraftModules(
  slugs: readonly string[],
  generatedDirectory: string,
  directory = ARTICLE_DIRECTORY
) {
  const output = path.join(generatedDirectory, "drafts");
  mkdirSync(output, { recursive: true });
  const drafted: string[] = [];
  for (const slug of slugs) {
    const file = draftsFile(slug, directory);
    if (!existsSync(file)) {
      continue;
    }
    const drafts = readDrafts(file);
    const report = checkDrafts(slug, drafts, directory);
    if (report.stale.length || report.missing.length) {
      console.warn(
        `${slug}/drafts.json: ${report.stale.length} stale, ${report.missing.length} of ${report.total} blocks undrafted (run node tools/translation-drafts.ts check ${slug})`
      );
    }
    drafted.push(slug);
    writeChanged(
      path.join(output, `${slug}.ts`),
      `// Generated by tools/translation-drafts.ts; do not edit.\nimport type { TranslationDrafts } from "@/lib/translation-drafts";\nexport const drafts: TranslationDrafts = ${JSON.stringify({ blocks: drafts.blocks })};\n`
    );
  }
  writeChanged(
    path.join(generatedDirectory, "draft-loaders.ts"),
    `// Generated by tools/translation-drafts.ts; do not edit.\nimport type { TranslationDrafts } from "@/lib/translation-drafts";\nexport const draftLoaders: Record<string, () => Promise<TranslationDrafts>> = {${drafted
      .map(
        (slug) =>
          `\n  ${JSON.stringify(slug)}: () => import(${JSON.stringify(`./drafts/${slug}`)}).then((module) => module.drafts),`
      )
      .join("")}\n};\n`
  );
}

if (import.meta.main) {
  const [command, slug, file] = process.argv.slice(2);
  if (!(slug && (command === "pairs" || command === "check"))) {
    console.error(
      "usage: node tools/translation-drafts.ts pairs|check <slug> [file]"
    );
    process.exit(1);
  }
  if (command === "pairs") {
    console.info(JSON.stringify(textPairs(slug), null, 2));
  } else {
    const target = file ?? draftsFile(slug);
    if (!existsSync(target)) {
      console.error(`${target}: not found`);
      process.exit(1);
    }
    const drafts = readDrafts(target);
    const report = checkDrafts(slug, drafts);
    for (const index of report.stale) {
      console.info(explainStale(drafts, slug, index));
    }
    console.info(
      `${slug}: ${report.total - report.missing.length}/${report.total} blocks drafted, ${report.stale.length} stale`
    );
    process.exit(report.stale.length ? 2 : 0);
  }
}
