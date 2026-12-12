import type { PhrasingContent, RootContent } from "mdast";
import type {
  ArticlePreviewBlock,
  ArticlePreviewInline,
} from "../src/types/article.ts";
import {
  getPreviewImage,
  type PreviewImageScope,
} from "./article-preview-images.ts";

const PREVIEW_CHARACTER_LIMIT = 4000;
const PREVIEW_BLOCK_LIMIT = 16;
const PREVIEW_NODE_LIMIT = 256;

interface PreviewBudget {
  blocks: number;
  characters: number;
  nodes: number;
  stopped: boolean;
}

function takePreviewText(value: string, budget: PreviewBudget) {
  const characters = Array.from(value);
  const result = characters.slice(0, budget.characters).join("");
  budget.characters -= Math.min(characters.length, budget.characters);
  return result;
}

function previewInlineText(nodes: ArticlePreviewInline[]): string {
  return nodes
    .map((node) => {
      if ("text" in node) {
        return node.text;
      }
      return "children" in node ? previewInlineText(node.children) : "\n";
    })
    .join("");
}

function previewInlines(
  nodes: PhrasingContent[],
  budget: PreviewBudget,
  depth = 0
): ArticlePreviewInline[] {
  const result: ArticlePreviewInline[] = [];
  for (const node of nodes) {
    if (budget.stopped || budget.characters === 0 || budget.nodes === 0) {
      break;
    }
    budget.nodes -= 1;
    const key = node.position?.start.offset ?? result.length;
    if (node.type === "text" || node.type === "inlineCode") {
      result.push({
        key,
        kind: node.type === "text" ? "text" : "code",
        text: takePreviewText(node.value, budget),
      });
    } else if (node.type === "break") {
      budget.characters -= 1;
      result.push({ key, kind: "break" });
    } else if (
      depth < 12 &&
      (node.type === "strong" ||
        node.type === "emphasis" ||
        node.type === "delete" ||
        node.type === "link" ||
        node.type === "linkReference")
    ) {
      result.push({
        children: previewInlines(node.children, budget, depth + 1),
        key,
        kind: node.type === "linkReference" ? "link" : node.type,
      });
    } else {
      // Keep a faithful static prefix; never evaluate MDX or skip visible media.
      budget.stopped = true;
    }
  }
  return result;
}

export function previewBlocks(
  nodes: RootContent[],
  images: PreviewImageScope,
  budget: PreviewBudget = {
    blocks: PREVIEW_BLOCK_LIMIT,
    characters: PREVIEW_CHARACTER_LIMIT,
    nodes: PREVIEW_NODE_LIMIT,
    stopped: false,
  },
  depth = 0
): ArticlePreviewBlock[] {
  const blocks: ArticlePreviewBlock[] = [];
  for (const node of nodes) {
    if (
      budget.stopped ||
      budget.blocks === 0 ||
      budget.characters === 0 ||
      budget.nodes === 0 ||
      depth === 12
    ) {
      break;
    }
    if (node.type === "mdxjsEsm") {
      continue;
    }
    budget.blocks -= 1;
    budget.nodes -= 1;
    const base = {
      key: node.position?.start.offset ?? blocks.length,
    };
    if (node.type === "paragraph" || node.type === "heading") {
      const content = previewInlines(node.children, budget);
      const value = previewInlineText(content);
      if (value) {
        const block = { ...base, content, text: value };
        if (node.type === "heading" && node.depth !== 1) {
          blocks.push({ ...block, depth: node.depth, kind: "heading" });
        } else if (node.type === "paragraph") {
          blocks.push({ ...block, kind: "paragraph" });
        }
      }
    } else if (node.type === "thematicBreak") {
      blocks.push({ ...base, kind: "divider", text: "" });
    } else if (node.type === "code") {
      blocks.push({
        ...base,
        kind: "code",
        text: takePreviewText(node.value, budget),
      });
    } else if (node.type === "mdxJsxFlowElement") {
      const image = getPreviewImage(node, images);
      if (image) {
        const alt = takePreviewText(image.alt, budget);
        blocks.push({
          ...base,
          ...image,
          alt,
          kind: "image",
          text: alt,
          title:
            image.title === undefined
              ? undefined
              : takePreviewText(image.title, budget),
        });
      } else {
        budget.stopped = true;
      }
    } else if (node.type === "blockquote") {
      const children = previewBlocks(node.children, images, budget, depth + 1);
      blocks.push({
        ...base,
        children,
        kind: "quote",
        text: children.map((child) => child.text).join(""),
      });
    } else if (node.type === "list") {
      const items: Extract<ArticlePreviewBlock, { kind: "list" }>["items"] = [];
      for (const item of node.children) {
        if (budget.stopped || budget.nodes === 0 || budget.blocks === 0) {
          break;
        }
        if (item.checked !== null && item.checked !== undefined) {
          budget.stopped = true;
          break;
        }
        budget.nodes -= 1;
        items.push({
          children: previewBlocks(item.children, images, budget, depth + 1),
          key: item.position?.start.offset ?? items.length,
          loose: !!(node.spread || item.spread),
        });
      }
      blocks.push({
        ...base,
        items,
        kind: "list",
        ordered: node.ordered ?? false,
        start: node.start ?? 1,
        text: items
          .flatMap((item) => item.children.map((child) => child.text))
          .join(""),
      });
    } else {
      budget.stopped = true;
    }
  }
  return blocks;
}
