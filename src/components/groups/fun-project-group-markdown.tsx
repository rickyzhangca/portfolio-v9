import { lazy, useEffect } from "react";

const loadMarkdownRenderer = () => import("../markdown-renderer");
const MarkdownRenderer = lazy(() =>
  loadMarkdownRenderer().then((module) => ({
    default: module.MarkdownRenderer,
  }))
);

export const ProjectDescription = ({
  content,
  index,
  onReady,
}: {
  content: string;
  index: number;
  onReady: (index: number) => void;
}) => {
  useEffect(() => onReady(index), [index, onReady]);
  return <MarkdownRenderer content={content} />;
};

export function prewarmMarkdownRenderer() {
  loadMarkdownRenderer().catch((error: unknown) => {
    console.error("Could not prewarm the project descriptions", error);
  });
}
