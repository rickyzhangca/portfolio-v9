import { matchLink } from "./simple-markdown-link";
import {
  findClosingBold,
  findClosingItalic,
  isSafeHref,
} from "./simple-markdown-scan";
import type { SimpleMarkdownInline } from "./simple-markdown-types";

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
