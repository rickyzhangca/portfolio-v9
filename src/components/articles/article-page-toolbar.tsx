import { ArrowLeftIcon } from "@phosphor-icons/react";
import { lazy, Suspense, useCallback, useState } from "react";
import { Link } from "react-router";
import {
  READER_BACK_BUTTON_CLASS,
  READER_BUTTON_GROUP_CLASS,
  READER_BUTTON_GROUP_ITEM_CLASS,
  READER_GLASS_MATERIAL,
  READER_TOOLBAR_CLASS,
} from "@/components/documents/reader-toolbar";
import { ErrorBoundary } from "@/components/error-boundary";
import { tw } from "@/lib/utils";
import {
  type ArticleLanguageLinksProps,
  useArticleLanguageLinks,
} from "./article-language-links";

const GlassLayer = lazy(() =>
  import("@/components/liquid-glass/glass-layer").then((module) => ({
    default: module.GlassLayer,
  }))
);

function ArticleToolbarGlass() {
  return (
    <ErrorBoundary fallback={<span hidden />}>
      <Suspense fallback={null}>
        <GlassLayer material={READER_GLASS_MATERIAL} />
      </Suspense>
    </ErrorBoundary>
  );
}

const CONTROL_FACE =
  "relative isolate shrink-0 rounded-full shadow-md ring-1 ring-black/5";
const LINK_FACE =
  "inline-flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF]";

export function ArticlePageToolbar(props: ArticleLanguageLinksProps) {
  const { locale } = props;
  const links = useArticleLanguageLinks(props);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const enhanced = hovered || focused;
  const glassIntent = {
    onBlur: useCallback(() => setFocused(false), []),
    onFocus: useCallback(() => setFocused(true), []),
    onPointerEnter: useCallback(() => setHovered(true), []),
    onPointerLeave: useCallback(() => setHovered(false), []),
  };

  // Leave the links in place when the optional, decorative canvas arrives.
  return (
    <div
      className={tw(READER_TOOLBAR_CLASS, "z-10 -translate-x-1/2")}
      data-reader-toolbar=""
    >
      <Link
        {...glassIntent}
        aria-label={locale === "cn" ? "返回主页" : "Back to portfolio"}
        className={tw(CONTROL_FACE, LINK_FACE, READER_BACK_BUTTON_CLASS)}
        data-glass-host=""
        to="/"
      >
        {enhanced ? <ArticleToolbarGlass /> : null}
        <ArrowLeftIcon aria-hidden="true" weight="bold" />
      </Link>
      <nav
        aria-label="Article language"
        className={tw(
          CONTROL_FACE,
          READER_BUTTON_GROUP_CLASS,
          "inline-flex items-center p-1"
        )}
        data-glass-host=""
      >
        {enhanced ? <ArticleToolbarGlass /> : null}
        {links.map(({ children, language, props: linkProps }) => (
          <Link
            {...glassIntent}
            {...linkProps}
            className={tw(
              LINK_FACE,
              READER_BUTTON_GROUP_ITEM_CLASS,
              "min-w-10 text-[15px] transition-colors",
              locale === language
                ? "bg-current/10"
                : "text-neutral-600 hover:bg-current/5 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
            )}
            key={language}
          >
            {children}
          </Link>
        ))}
      </nav>
    </div>
  );
}
