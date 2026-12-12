import { createProcessor } from "@mdx-js/mdx";
import type { RootContent } from "mdast";
import remarkGfm from "remark-gfm";

export const processor = createProcessor({ remarkPlugins: [remarkGfm] });

export function text(node: RootContent): string {
  if (
    "value" in node &&
    typeof node.value === "string" &&
    node.type !== "mdxjsEsm"
  ) {
    return node.value;
  }
  if ("children" in node) {
    return node.children.map((child) => text(child as RootContent)).join("");
  }
  return "";
}
