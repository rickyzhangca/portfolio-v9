import { lazy, useCallback, useEffect, useRef } from "react";

export const loadMarkdownRenderer = () => import("../markdown-renderer");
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

export function usePrewarmMarkdown() {
  "use no memo";

  const hasPrewarmedMarkdownRef = useRef(false);
  const prewarmMarkdownRenderer = useCallback(() => {
    // biome-ignore lint/suspicious/noUnnecessaryConditions: Biome narrows the ref's initial false, but loading flips it
    if (hasPrewarmedMarkdownRef.current) {
      return;
    }
    hasPrewarmedMarkdownRef.current = true;
    loadMarkdownRenderer();
  }, []);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let idleId: number | null = null;

    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(() => {
        prewarmMarkdownRenderer();
      });
    } else {
      timeoutId = setTimeout(() => {
        prewarmMarkdownRenderer();
      }, 200);
    }

    return () => {
      if (idleId !== null && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [prewarmMarkdownRenderer]);
  return prewarmMarkdownRenderer;
}
