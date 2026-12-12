import { lazy, type ReactElement, Suspense } from "react";
import type { Components } from "react-markdown";
import { MarkdownVideo } from "./markdown-video";

export const LANGUAGE_REGEX = /language-(\w+)/u;
const VIDEO_EXTENSIONS_REGEX = /\.(mov|mp4|webm)(?:[?#].*)?$/iu;
const LazyCodeHighlighter = lazy(() =>
  import("./code-highlighter").then((module) => ({
    default: module.CodeHighlighter,
  }))
);

export const MEDIA_COMPONENTS: Components = {
  img: ({ src, alt }) => {
    const isVideo = src?.match(VIDEO_EXTENSIONS_REGEX);

    if (isVideo) {
      return (
        <MarkdownVideo
          alt={typeof alt === "string" ? alt : undefined}
          src={src as string}
        />
      );
    }

    return (
      // biome-ignore lint/correctness/useImageSize: auto sizing
      <img
        alt={alt as string}
        className="outline-border mt-4 w-full rounded-lg outline not-last:mb-4"
        decoding="async"
        loading="lazy"
        src={src as string}
      />
    );
  },
  pre: ({ children }) => {
    const codeElement = children as ReactElement;
    const codeProps = codeElement?.props as
      | { children?: string; className?: string }
      | undefined;
    const codeString = codeProps?.children;
    const className = codeProps?.className || "";
    const languageMatch = LANGUAGE_REGEX.exec(className);
    const language = languageMatch?.[1] || "text";

    if (typeof codeString !== "string") {
      return <pre>{children}</pre>;
    }

    return (
      <Suspense fallback={<pre>{children}</pre>}>
        <LazyCodeHighlighter code={codeString} language={language} />
      </Suspense>
    );
  },
};
