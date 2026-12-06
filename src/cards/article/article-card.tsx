import type { ArticleCardContent } from "@/cards/registry";
import { ArticlePaper } from "@/components/articles/article-paper";
import { ArticlePreview } from "@/components/articles/article-preview";
import { PaperPreviewFrame } from "@/components/documents/paper-preview-frame";
import { useReaderPaperWidth } from "@/components/documents/reader-paper-layout";
import { articlePreviews } from "@/content/generated/previews";
import { useCanvasSession } from "@/context/canvas-session";
import { getArticle, getArticleLocale } from "@/lib/articles/catalogue";
import { useLayoutEffect, useRef, useState } from "react";

export const ARTICLE_CARD_SIZE = { height: 360, width: 240 } as const;
/**
 * Closed papers (writing, resume, About) draw the reader's page a little
 * wider than the card: the page's blank side margins run past its edges, so
 * the text column fills more of it.
 */
export const ARTICLE_CARD_PREVIEW_INSET = -12;
/**
 * The page's top edge on a closed article card. Its own top margin is the
 * gap above the text, as in the reader.
 */
export const ARTICLE_CARD_PREVIEW_TOP = 0;
const CLOSED_PREVIEW_FADE = 40;

interface ArticlePreviewSize {
  fadeEnd: number;
  scale: number;
}

export function ArticleCard({ content }: { content: ArticleCardContent }) {
  const article = getArticle(content.slug);
  const paperWidth = useReaderPaperWidth();
  const { articleLocales } = useCanvasSession();
  const clipRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const [previewSize, setPreviewSize] = useState<ArticlePreviewSize>({
    fadeEnd: ARTICLE_CARD_SIZE.height,
    scale: ARTICLE_CARD_SIZE.width / 840,
  });
  useLayoutEffect(() => {
    const paper = paperRef.current;
    const clip = clipRef.current;
    if (!(paper && clip && article)) {
      return;
    }
    const updateSize = (width: number, height: number) => {
      if (width > 0) {
        const scale = ARTICLE_CARD_SIZE.width / width;
        // The fade ends where the card shows the preview to.
        const fadeEnd = Math.min(clip.clientHeight, height * scale);
        setPreviewSize((current) =>
          current.scale === scale && current.fadeEnd === fadeEnd
            ? current
            : { fadeEnd, scale }
        );
      }
    };
    // Observe the untransformed paper width, independent of canvas zoom.
    updateSize(paper.offsetWidth, paper.offsetHeight);
    const observer = new ResizeObserver((entries) => {
      const [entry] = entries;
      if (entry) {
        updateSize(
          entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width,
          entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height
        );
      }
    });
    observer.observe(paper);
    const clipObserver = new ResizeObserver(() => {
      updateSize(paper.offsetWidth, paper.offsetHeight);
    });
    clipObserver.observe(clip);
    return () => {
      observer.disconnect();
      clipObserver.disconnect();
    };
  }, [article]);
  const locale = getArticleLocale(article, articleLocales?.get(content.slug));
  const preview = article?.translations[locale]
    ? articlePreviews[article.slug]?.[locale]
    : undefined;
  if (!(article && preview)) {
    return (
      <PaperPreviewFrame>
        <p className="p-6">Article unavailable</p>
      </PaperPreviewFrame>
    );
  }
  return (
    <PaperPreviewFrame>
      <div
        className="h-full overflow-hidden"
        ref={clipRef}
        style={{
          maskImage: `linear-gradient(to bottom, black ${Math.max(0, previewSize.fadeEnd - CLOSED_PREVIEW_FADE)}px, transparent ${previewSize.fadeEnd}px)`,
        }}
      >
        <div
          className="origin-top-left"
          ref={paperRef}
          style={{
            transform: `scale(${previewSize.scale})`,
            width: paperWidth,
          }}
        >
          <ArticlePaper article={article} heading="h2" locale={locale}>
            <ArticlePreview blocks={preview} />
          </ArticlePaper>
        </div>
      </div>
    </PaperPreviewFrame>
  );
}
