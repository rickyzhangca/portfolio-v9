import { parseSimpleMarkdownInline } from "./simple-markdown-inline";
import type {
  SimpleMarkdownBlock,
  SimpleMarkdownInline,
} from "./simple-markdown-types";

export { parseSimpleMarkdownInline } from "./simple-markdown-inline";
export { isSafeHref } from "./simple-markdown-scan";
export type {
  SimpleMarkdownBlock,
  SimpleMarkdownInline,
} from "./simple-markdown-types";

const HEADING_REGEX = /^(#{1,3})\s+(.+)$/u;
const TRAILING_HASHES_REGEX = /\s+#+\s*$/u;
const LIST_ITEM_REGEX = /^[-*]\s+(.+)$/u;

export function parseSimpleMarkdown(markdown: string): SimpleMarkdownBlock[] {
  const normalized = markdown.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
  const lines = normalized.split("\n");
  const blocks: SimpleMarkdownBlock[] = [];
  let paragraphLines: string[] = [];
  let listItems: SimpleMarkdownInline[][] | null = null;

  const flushParagraph = () => {
    if (paragraphLines.length === 0) {
      return;
    }
    const text = paragraphLines.join(" ").trim();
    if (text.length > 0) {
      blocks.push({
        children: parseSimpleMarkdownInline(text),
        type: "paragraph",
      });
    }
    paragraphLines = [];
  };

  const flushList = () => {
    if (!listItems || listItems.length === 0) {
      return;
    }
    blocks.push({ items: listItems, type: "list" });
    listItems = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.length === 0) {
      flushParagraph();
      flushList();
      continue;
    }

    const headingMatch = HEADING_REGEX.exec(trimmed);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length as 1 | 2 | 3;
      const content = headingMatch[2].replace(TRAILING_HASHES_REGEX, "").trim();
      blocks.push({
        children: parseSimpleMarkdownInline(content),
        level,
        type: "heading",
      });
      continue;
    }

    const listMatch = LIST_ITEM_REGEX.exec(trimmed);
    if (listMatch) {
      flushParagraph();
      if (!listItems) {
        listItems = [];
      }
      listItems.push(parseSimpleMarkdownInline(listMatch[1].trim()));
      continue;
    }

    flushList();
    paragraphLines.push(trimmed);
  }

  flushParagraph();
  flushList();

  return blocks;
}
