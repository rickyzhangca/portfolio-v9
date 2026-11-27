export type SimpleMarkdownInline =
  | { type: "text"; value: string }
  | { type: "strong"; children: SimpleMarkdownInline[] }
  | { type: "em"; children: SimpleMarkdownInline[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; children: SimpleMarkdownInline[] };

export type SimpleMarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; children: SimpleMarkdownInline[] }
  | { type: "paragraph"; children: SimpleMarkdownInline[] }
  | { type: "list"; items: SimpleMarkdownInline[][] };

const HEADING_REGEX = /^(#{1,3})\s+(.+)$/u;
const TRAILING_HASHES_REGEX = /\s+#+\s*$/u;
const LIST_ITEM_REGEX = /^[-*]\s+(.+)$/u;
const WHITESPACE_CHAR_REGEX = /\s/u;
const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function isSafeHref(rawHref: string): boolean {
  const href = rawHref.trim();
  if (href.length === 0) {
    return false;
  }

  if (href.startsWith("/")) {
    return !(href.startsWith("//") || href.startsWith("/\\"));
  }

  try {
    const parsed = new URL(href);
    return SAFE_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

function appendText(nodes: SimpleMarkdownInline[], text: string): void {
  if (text.length === 0) {
    return;
  }
  const previous = nodes.at(-1);
  if (previous?.type === "text") {
    previous.value += text;
    return;
  }
  nodes.push({ type: "text", value: text });
}

function appendNodes(
  target: SimpleMarkdownInline[],
  incoming: SimpleMarkdownInline[]
): void {
  for (const node of incoming) {
    if (node.type === "text") {
      appendText(target, node.value);
    } else {
      target.push(node);
    }
  }
}

function findClosingBold(input: string, from: number): number {
  if (from >= input.length || WHITESPACE_CHAR_REGEX.test(input[from])) {
    return -1;
  }

  let pos = from;
  while (pos < input.length - 1) {
    if (input[pos] === "`") {
      const codeEnd = input.indexOf("`", pos + 1);
      if (codeEnd > pos + 1) {
        pos = codeEnd + 1;
        continue;
      }
    }

    if (input[pos] === "*" && input[pos + 1] === "*") {
      // Shift to the last two stars in a longer run so `***text***` and
      // `**bold *italic***` pair their inner `*` with the nested emphasis.
      while (input[pos + 2] === "*") {
        pos += 1;
      }
      if (pos > from && !WHITESPACE_CHAR_REGEX.test(input[pos - 1])) {
        return pos;
      }
    }

    pos += 1;
  }

  return -1;
}

function findClosingItalic(input: string, from: number): number {
  if (from >= input.length || WHITESPACE_CHAR_REGEX.test(input[from])) {
    return -1;
  }

  let pos = from;
  while (pos < input.length) {
    if (input[pos] === "`") {
      const codeEnd = input.indexOf("`", pos + 1);
      if (codeEnd > pos + 1) {
        pos = codeEnd + 1;
        continue;
      }
    }

    if (input[pos] === "*" && input[pos + 1] === "*") {
      pos += 2;
      continue;
    }

    if (
      input[pos] === "*" &&
      pos > from &&
      !WHITESPACE_CHAR_REGEX.test(input[pos - 1])
    ) {
      return pos;
    }

    pos += 1;
  }

  return -1;
}

interface ParsedLinkMatch {
  href: string;
  label: string;
  nextIndex: number;
}

function matchLink(input: string, openBracket: number): ParsedLinkMatch | null {
  let bracketDepth = 1;
  let closeBracket = -1;
  let pos = openBracket + 1;

  while (pos < input.length) {
    if (input[pos] === "`") {
      const codeEnd = input.indexOf("`", pos + 1);
      if (codeEnd > pos + 1) {
        pos = codeEnd + 1;
        continue;
      }
    }

    if (input[pos] === "[") {
      bracketDepth += 1;
    } else if (input[pos] === "]") {
      bracketDepth -= 1;
      if (bracketDepth === 0) {
        closeBracket = pos;
        break;
      }
    }
    pos += 1;
  }

  if (closeBracket === -1 || input[closeBracket + 1] !== "(") {
    return null;
  }

  let parenDepth = 1;
  let closeParen = -1;
  pos = closeBracket + 2;

  while (pos < input.length) {
    if (input[pos] === "(") {
      parenDepth += 1;
    } else if (input[pos] === ")") {
      parenDepth -= 1;
      if (parenDepth === 0) {
        closeParen = pos;
        break;
      }
    }
    pos += 1;
  }

  if (closeParen === -1) {
    return null;
  }

  const label = input.slice(openBracket + 1, closeBracket);
  const href = input.slice(closeBracket + 2, closeParen).trim();
  if (label.length === 0 || href.length === 0) {
    return null;
  }

  return { href, label, nextIndex: closeParen + 1 };
}

export function parseSimpleMarkdownInline(
  input: string
): SimpleMarkdownInline[] {
  const nodes: SimpleMarkdownInline[] = [];
  let index = 0;

  while (index < input.length) {
    const char = input[index];

    if (char === "`") {
      const close = input.indexOf("`", index + 1);
      if (close > index + 1) {
        nodes.push({ type: "code", value: input.slice(index + 1, close) });
        index = close + 1;
        continue;
      }
    }

    if (char === "*" && input[index + 1] === "*") {
      const close = findClosingBold(input, index + 2);
      if (close !== -1) {
        nodes.push({
          children: parseSimpleMarkdownInline(input.slice(index + 2, close)),
          type: "strong",
        });
        index = close + 2;
        continue;
      }
    }

    if (char === "*") {
      const close = findClosingItalic(input, index + 1);
      if (close !== -1) {
        nodes.push({
          children: parseSimpleMarkdownInline(input.slice(index + 1, close)),
          type: "em",
        });
        index = close + 1;
        continue;
      }
    }

    if (char === "[") {
      const link = matchLink(input, index);
      if (link) {
        const labelNodes = parseSimpleMarkdownInline(link.label);
        if (isSafeHref(link.href)) {
          nodes.push({
            children: labelNodes,
            href: link.href,
            type: "link",
          });
        } else {
          appendNodes(nodes, labelNodes);
        }
        index = link.nextIndex;
        continue;
      }
    }

    appendText(nodes, char);
    index += 1;
  }

  return nodes;
}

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
