import type { ReactNode } from "react";
import aboutContent from "@/content/about.md?raw";
import {
  parseSimpleMarkdown,
  type SimpleMarkdownBlock,
  type SimpleMarkdownInline,
} from "@/lib/simple-markdown";
import { tw } from "@/lib/utils";

const ABOUT_BLOCKS = parseSimpleMarkdown(aboutContent);

function renderInlineNodes(
  nodes: SimpleMarkdownInline[],
  keyPrefix: string
): ReactNode[] {
  const rendered: ReactNode[] = [];
  let offset = 0;

  for (const node of nodes) {
    const key = `${keyPrefix}-i${offset}`;
    offset += 1;

    switch (node.type) {
      case "text":
        rendered.push(node.value);
        break;
      case "strong":
        rendered.push(
          <strong key={key}>{renderInlineNodes(node.children, key)}</strong>
        );
        break;
      case "em":
        rendered.push(
          <em key={key}>{renderInlineNodes(node.children, key)}</em>
        );
        break;
      case "code":
        rendered.push(<code key={key}>{node.value}</code>);
        break;
      case "link":
        rendered.push(
          <a
            href={node.href}
            key={key}
            rel="noopener noreferrer"
            target="_blank"
          >
            {renderInlineNodes(node.children, key)}
          </a>
        );
        break;
      default:
        break;
    }
  }

  return rendered;
}

function renderBlocks(blocks: SimpleMarkdownBlock[]): ReactNode[] {
  const rendered: ReactNode[] = [];
  let blockOffset = 0;

  for (const block of blocks) {
    const key = `b${blockOffset}`;
    blockOffset += 1;

    switch (block.type) {
      case "heading": {
        const content = renderInlineNodes(block.children, key);
        if (block.level === 1) {
          rendered.push(
            <h1 className="reader-title mb-8 sm:mb-9 lg:mb-11" key={key}>
              {content}
            </h1>
          );
        } else if (block.level === 2) {
          rendered.push(<h2 key={key}>{content}</h2>);
        } else {
          rendered.push(<h3 key={key}>{content}</h3>);
        }
        break;
      }
      case "paragraph":
        rendered.push(
          <p key={key}>{renderInlineNodes(block.children, key)}</p>
        );
        break;
      case "list": {
        const items: ReactNode[] = [];
        let itemOffset = 0;
        for (const item of block.items) {
          const itemKey = `${key}-li${itemOffset}`;
          itemOffset += 1;
          items.push(<li key={itemKey}>{renderInlineNodes(item, itemKey)}</li>);
        }
        rendered.push(<ul key={key}>{items}</ul>);
        break;
      }
      default:
        break;
    }
  }

  return rendered;
}

const ABOUT_CONTENT_NODES = renderBlocks(ABOUT_BLOCKS);

interface AboutSheetProps {
  className?: string;
  interactive?: boolean;
}

export const AboutSheet = ({
  className,
  interactive = true,
}: AboutSheetProps) => (
  <article
    className={tw(
      "reader-paper h-full w-full bg-white dark:bg-transparent",
      !interactive && "pointer-events-none select-none",
      className
    )}
  >
    <div className="reader-column">
      <div className="article-prose">{ABOUT_CONTENT_NODES}</div>
    </div>
  </article>
);
