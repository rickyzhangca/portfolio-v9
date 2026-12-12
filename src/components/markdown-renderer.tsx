import { type ComponentProps, memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { tw } from "@/lib/utils";
import { LANGUAGE_REGEX, MEDIA_COMPONENTS } from "./markdown-media";

const ExternalLink = ({ href, children, className }: ComponentProps<"a">) => (
  <a
    className={className}
    href={href}
    rel="noopener noreferrer"
    target="_blank"
  >
    {children}
  </a>
);

/** Compact styling for project details inside canvas cards. */
const CARD_COMPONENTS: Components = {
  ...MEDIA_COMPONENTS,
  a: ({ href, children }) => (
    <ExternalLink className="text-accent" href={href}>
      {children}
    </ExternalLink>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mt-3 flex w-full items-center gap-1.5 not-last:mb-6">
      <div className="bg-accent h-full w-1.5 rounded-full" />
      <div className="bg-accent/8 flex-1 rounded-xl px-4 py-3">{children}</div>
    </blockquote>
  ),
  code: ({ className, children, ...props }) => {
    const isInline = !LANGUAGE_REGEX.test(className || "");

    if (isInline) {
      return (
        <code
          className={tw(
            "bg-background3 text-accent rounded-md px-1.5 py-0.5 font-mono text-xs"
          )}
          {...props}
        >
          {children}
        </code>
      );
    }

    return <code {...props}>{children}</code>;
  },
  h1: ({ children }) => (
    <h1 className="text-4xl font-medium not-last:mb-8 sm:text-5xl">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-5 text-2xl font-medium not-last:mb-4">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-4 text-lg font-medium not-last:mb-3">{children}</h3>
  ),
  li: ({ children }) => <li>{children}</li>,
  p: ({ children }) => (
    <p className="text-foreground1/80 not-last:mb-3">{children}</p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold">{children}</strong>
  ),
  ul: ({ children }) => (
    <ul className="my-4 list-inside list-disc space-y-2">{children}</ul>
  ),
};

/** Reading-document styling: `.article-prose` styles the elements. */
const PROSE_COMPONENTS: Components = {
  ...MEDIA_COMPONENTS,
  a: ({ href, children }) => (
    <ExternalLink href={href}>{children}</ExternalLink>
  ),
  h1: ({ children }) => (
    <h1 className="reader-title mb-8 sm:mb-9 lg:mb-11">{children}</h1>
  ),
};

interface MarkdownRendererProps {
  content: string;
  /** Render as a reading document with the shared article typography. */
  prose?: boolean;
}

const MarkdownRendererComponent = ({
  content,
  prose = false,
}: MarkdownRendererProps) => {
  if (prose) {
    return (
      <div className="article-prose">
        <ReactMarkdown components={PROSE_COMPONENTS}>{content}</ReactMarkdown>
      </div>
    );
  }
  return <ReactMarkdown components={CARD_COMPONENTS}>{content}</ReactMarkdown>;
};

export const MarkdownRenderer = memo(MarkdownRendererComponent);
