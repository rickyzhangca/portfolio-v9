import { Suspense } from "react";
import type { ArticleLocale, ArticleMetadata } from "@/types/article";
import { ArticleContent } from "./article-content";
import { ArticlePaper } from "./article-paper";
import { LanguageMorph } from "./language-morph";

interface ArticleSheetProps {
  article: ArticleMetadata;
  locale: ArticleLocale;
}

export function ArticleSheet({ article, locale }: ArticleSheetProps) {
  const translation = article.translations[locale];
  if (!translation) {
    return null;
  }
  return (
    <LanguageMorph locale={locale} slug={article.slug}>
      <ArticlePaper article={article} locale={locale}>
        <Suspense
          fallback={
            <p aria-live="polite" className="text-foreground2 py-12">
              {locale === "cn" ? "正在加载文章…" : "Loading article…"}
            </p>
          }
        >
          <ArticleContent
            key={`${article.slug}/${locale}`}
            locale={locale}
            slug={article.slug}
          />
        </Suspense>
      </ArticlePaper>
    </LanguageMorph>
  );
}
