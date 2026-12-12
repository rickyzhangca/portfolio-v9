"use no memo";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Location, NavigateFunction } from "react-router";
import { getArticleSource } from "@/context/canvas-session";
import {
  getArticle,
  getArticlePath,
  isArticleLocale,
} from "@/lib/articles/catalogue";
import type { ArticleLocale, ArticleSource } from "@/types/article";

const ARTICLE_PATH = /^\/writing\/(en|cn)\/[^/]+\/?$/u;

export function useRootArticles(
  location: Location,
  navigate: NavigateFunction,
  hasCanvas: boolean
) {
  const [articleLocales, setArticleLocales] = useState<
    ReadonlyMap<string, ArticleLocale>
  >(() => new Map());
  const triggerRef = useRef<HTMLElement | null>(null);
  const escapeFocusTriggerRef = useRef<HTMLElement | null>(null);
  const source = useMemo(
    () => getArticleSource(location.state),
    [location.state]
  );
  const isArticlePath = ARTICLE_PATH.test(location.pathname);
  const articleOpen = hasCanvas && isArticlePath && source !== null;

  useLayoutEffect(() => {
    if (!articleOpen) {
      return;
    }
    const [, locale, slug] = location.pathname.split("/").slice(1);
    if (
      !(
        slug &&
        isArticleLocale(locale) &&
        getArticle(slug)?.translations[locale]
      )
    ) {
      return;
    }
    setArticleLocales((current) => {
      if (current.get(slug) === locale) {
        return current;
      }
      const next = new Map(current);
      next.set(slug, locale);
      return next;
    });
  }, [articleOpen, location.pathname]);

  const suppressArticleFocusRing = useCallback(() => {
    const trigger = triggerRef.current;
    escapeFocusTriggerRef.current = trigger;
    if (trigger) {
      trigger.dataset.suppressFocusRing = "";
    }
  }, []);

  const restoreArticleFocus = useCallback(() => {
    const trigger = triggerRef.current;
    const suppressRing = escapeFocusTriggerRef.current === trigger;
    escapeFocusTriggerRef.current = null;
    if (!trigger?.isConnected) {
      return;
    }
    if (suppressRing) {
      trigger.dataset.suppressFocusRing = "";
      trigger.focus({ focusVisible: false, preventScroll: true });
      return;
    }
    trigger.focus({ preventScroll: true });
  }, []);

  const openArticle = useCallback(
    (slug: string, articleSource: ArticleSource, trigger: HTMLElement) => {
      triggerRef.current = trigger;
      escapeFocusTriggerRef.current = null;
      navigate(getArticlePath(slug, articleLocales.get(slug)), {
        state: { articleSource },
      });
    },
    [navigate, articleLocales]
  );

  const handleItemOpened = useCallback(() => {
    navigate("/", { replace: true, state: null });
  }, [navigate]);

  return {
    articleLocales,
    articleOpen,
    handleItemOpened,
    openArticle,
    restoreArticleFocus,
    source,
    suppressArticleFocusRing,
  };
}
