import { type MouseEvent, useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  READER_BUTTON_GROUP_CLASS,
  READER_BUTTON_GROUP_ITEM_CLASS,
  READER_GLASS_MATERIAL,
} from "@/components/documents/reader-toolbar";
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
} from "@/components/liquid-glass/glass-button-group";
import { getArticlePath } from "@/lib/articles/catalogue";
import { tw } from "@/lib/utils";
import type { ArticleLocale, ArticleMetadata } from "@/types/article";
import { setLanguageMorphOrigin } from "./language-morph";
interface ArticleLanguageSwitchProps {
  article: ArticleMetadata;
  locale: ArticleLocale;
}

/**
 * Language links for the reader toolbar: one glass button group, the page's
 * own language marked current and drawn at full strength.
 */
export function ArticleLanguageSwitch({
  article,
  locale,
}: ArticleLanguageSwitchProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const handleClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      // The translation ripples out from the button that asked for it.
      // Shift plays it slowly; a link would open a new window on Shift-click.
      const language = event.currentTarget.dataset.language as ArticleLocale;
      const rect = event.currentTarget.getBoundingClientRect();
      setLanguageMorphOrigin({
        slow: event.shiftKey,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
      if (event.shiftKey && locale !== language) {
        event.preventDefault();
        navigate(getArticlePath(article.slug, language), {
          preventScrollReset: true,
          replace: true,
          state: location.state,
        });
      }
    },
    [article.slug, locale, location.state, navigate]
  );
  return (
    <GlassButtonGroup
      aria-label="Article language"
      className={READER_BUTTON_GROUP_CLASS}
      material={READER_GLASS_MATERIAL}
      size="lg"
    >
      {(["en", "cn"] as const)
        .filter((language) => article.translations[language])
        .map((language) => (
          <GlassButtonGroupItem
            asChild
            className={tw(
              READER_BUTTON_GROUP_ITEM_CLASS,
              "transition-[opacity,background-color]",
              locale === language
                ? "bg-current/10"
                : "opacity-55 hover:opacity-100"
            )}
            key={language}
          >
            <Link
              aria-current={locale === language ? "page" : undefined}
              lang={language === "cn" ? "zh-CN" : "en"}
              data-language={language}
              onClick={handleClick}
              // The text scrambles in place, so the reader stays where it was.
              preventScrollReset
              replace
              state={location.state}
              to={getArticlePath(article.slug, language)}
            >
              {language === "en" ? "EN" : "中文"}
            </Link>
          </GlassButtonGroupItem>
        ))}
    </GlassButtonGroup>
  );
}
