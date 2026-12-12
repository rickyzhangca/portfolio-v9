import { type MouseEvent, useCallback } from "react";
import { useLocation, useNavigate } from "react-router";
import { getArticlePath } from "@/lib/articles/catalogue";
import type { ArticleLocale, ArticleMetadata } from "@/types/article";
import { setLanguageMorphOrigin } from "./language-morph";

export interface ArticleLanguageLinksProps {
  article: ArticleMetadata;
  locale: ArticleLocale;
}

export function useArticleLanguageLinks({
  article,
  locale,
}: ArticleLanguageLinksProps) {
  const { state } = useLocation();
  const navigate = useNavigate();
  const onClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      // Shift slows the ripple, rather than opening the link in a new window.
      const { language } = event.currentTarget.dataset;
      const rect = event.currentTarget.getBoundingClientRect();
      setLanguageMorphOrigin({
        slow: event.shiftKey,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
      if (
        event.shiftKey &&
        (language === "en" || language === "cn") &&
        locale !== language
      ) {
        event.preventDefault();
        navigate(getArticlePath(article.slug, language), {
          preventScrollReset: true,
          replace: true,
          state,
        });
      }
    },
    [article.slug, locale, navigate, state]
  );
  return (["en", "cn"] as const)
    .filter((language) => article.translations[language])
    .map((language) => ({
      children: language === "en" ? "EN" : "中文",
      language,
      props: {
        "aria-current": locale === language ? ("page" as const) : undefined,
        "data-language": language,
        lang: language === "cn" ? "zh-CN" : "en",
        onClick,
        preventScrollReset: true,
        replace: true,
        state,
        to: getArticlePath(article.slug, language),
      },
    }));
}
