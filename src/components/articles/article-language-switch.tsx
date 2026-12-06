import { type MouseEvent, useCallback, useEffect, useState } from "react";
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
import {
  LANGUAGE_MORPH_EVENT,
  type LanguageMorphEventDetail,
  setLanguageMorphOrigin,
} from "./language-morph";
import type { TranslationPhase } from "./translation-animator";

const STEPS: readonly TranslationPhase[] = [
  "read",
  "literal",
  "reorder",
  "polish",
];
const STEP_LABELS: Record<ArticleLocale, Record<TranslationPhase, string>> = {
  cn: { literal: "直译", polish: "润色", read: "读", reorder: "重排" },
  en: {
    literal: "Literal",
    polish: "Polishing",
    read: "Reading",
    reorder: "Reordering",
  },
};

/**
 * Names the translator's steps above the switch while a drafted switch
 * plays, lighting the one under way, so visitors read the motion as
 * translation rather than noise.
 */
function TranslationSteps() {
  const [state, setState] = useState<LanguageMorphEventDetail | null>(null);
  const [shown, setShown] = useState<LanguageMorphEventDetail | null>(null);
  useEffect(() => {
    const listen = (event: Event) => {
      const { detail } = event as CustomEvent<LanguageMorphEventDetail>;
      setState(detail);
      if (detail.phase) {
        setShown(detail);
      }
    };
    window.addEventListener(LANGUAGE_MORPH_EVENT, listen);
    return () => window.removeEventListener(LANGUAGE_MORPH_EVENT, listen);
  }, []);
  const active = state?.phase ?? null;
  const labels = STEP_LABELS[shown?.locale ?? "en"];
  return (
    <ol
      aria-hidden
      className={tw(
        "text-foreground1 pointer-events-none absolute right-0 bottom-full mb-3 flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5 text-[13px] font-medium whitespace-nowrap shadow-sm backdrop-blur-md transition-opacity duration-300 dark:bg-black/60",
        active ? "opacity-100" : "opacity-0"
      )}
      lang={shown?.locale === "cn" ? "zh-CN" : "en"}
    >
      {STEPS.map((step, index) => (
        <li className="flex items-center gap-1.5" key={step}>
          {index > 0 && <span className="opacity-25">→</span>}
          <span
            className={tw(
              "transition-opacity duration-200",
              (shown?.phase ?? active) === step ? "opacity-100" : "opacity-35"
            )}
          >
            {labels[step]}
          </span>
        </li>
      ))}
      {shown?.slow ? <li className="opacity-35">×¼</li> : null}
    </ol>
  );
}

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
    <div className="relative">
      <TranslationSteps />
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
    </div>
  );
}
