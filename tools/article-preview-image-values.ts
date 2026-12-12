import type { RootContent } from "mdast";
import type { ArticlePreviewBlock } from "../src/types/article.ts";

export type ImageElement = Extract<RootContent, { type: "mdxJsxFlowElement" }>;
export type ImageAttribute = Extract<
  ImageElement["attributes"][number],
  { type: "mdxJsxAttribute" }
>;
export type PreviewImage = Omit<
  Extract<ArticlePreviewBlock, { kind: "image" }>,
  "key" | "kind" | "text"
>;

export const DIMENSION_PATTERN = /^\d+(?:\.\d+)?$/u;
export const IMAGE_ATTRIBUTES = new Set([
  "alt",
  "className",
  "height",
  "src",
  "title",
  "width",
]);

export function attributeExpression(attribute: ImageAttribute | undefined) {
  const value = attribute?.value;
  if (!value || typeof value === "string") {
    return;
  }
  const statements = value.data?.estree?.body;
  if (statements?.length !== 1) {
    return;
  }
  const [statement] = statements;
  return statement.type === "ExpressionStatement"
    ? statement.expression
    : undefined;
}

export function staticValue(
  attribute: ImageAttribute | undefined
): string | number | undefined {
  if (typeof attribute?.value === "string") {
    return attribute.value;
  }
  const expression = attributeExpression(attribute);
  if (
    expression?.type === "Literal" &&
    (typeof expression.value === "string" ||
      typeof expression.value === "number")
  ) {
    return expression.value;
  }
  if (
    expression?.type === "UnaryExpression" &&
    expression.operator === "-" &&
    expression.argument.type === "Literal" &&
    typeof expression.argument.value === "number"
  ) {
    return -expression.argument.value;
  }
  return undefined;
}
