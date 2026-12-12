"use no memo";

import { useEffect, useMemo, useState } from "react";
import { getCoverLogoRect } from "@/cards/cover/cover-layout";
import { getResponsiveImageSources } from "@/cards/responsive-image";
import type { FolderCardPreview } from "@/components/lighting/folder-renderer";
import {
  getArticle,
  getArticleDate,
  getArticleLocale,
} from "@/lib/articles/catalogue";
import type { getStackPage } from "@/lib/card-layout";
import type { CanvasStackItem } from "@/types/canvas";

export function useStackCover(
  stack: CanvasStackItem,
  stackPage: ReturnType<typeof getStackPage>,
  measuredSizes: Record<string, number>,
  isLampOn: boolean
) {
  const coverWithSize = useMemo(() => {
    if (!stack.cover) {
      return;
    }
    return {
      ...stack.cover,
      size: {
        ...stack.cover.size,
        height: measuredSizes[stack.cover.id] ?? stack.cover.size.height,
      },
    };
  }, [stack.cover, measuredSizes]);

  // The lamp's relief of the logo follows the DOM logo's balanced box.
  const coverLogoFit =
    coverWithSize?.kind === "cover"
      ? coverWithSize.content.board.logoFit
      : undefined;
  const coverLogoRect = useMemo(
    () => getCoverLogoRect(coverLogoFit),
    [coverLogoFit]
  );
  const coverMaterial =
    coverWithSize?.kind === "folder-cover"
      ? (coverWithSize.content.material ?? "cardstock")
      : coverWithSize?.content.board.material;
  const coverOptics =
    coverWithSize?.kind === "folder-cover"
      ? coverWithSize.content.optics
      : coverWithSize?.content.board.optics;
  const hasOptics = Boolean(coverOptics);
  const [isFolderLitReady, setFolderLitReady] = useState(false);
  useEffect(() => {
    if (!(isLampOn && hasOptics)) {
      setFolderLitReady(false);
    }
  }, [hasOptics, isLampOn]);
  const isTransmissiveLitReady = isLampOn && hasOptics && isFolderLitReady;
  const coverCaustic =
    coverWithSize?.kind === "folder-cover"
      ? (coverWithSize.content.caustic ?? coverWithSize.content.optics?.caustic)
      : (coverWithSize?.content.board.caustic ??
        coverWithSize?.content.board.optics?.caustic);
  const cardPreviews = useMemo<FolderCardPreview[]>(() => {
    if (!(coverWithSize && coverOptics)) {
      return [];
    }
    const items: FolderCardPreview[] = [];
    for (const card of stackPage.cards) {
      if (items.length >= 3) {
        break;
      }
      if (card.kind === "article") {
        const article = getArticle(card.content.slug);
        const locale = getArticleLocale(article);
        const translation = article?.translations[locale];
        items.push({
          date: article ? getArticleDate(article.published, locale) : undefined,
          kind: "article",
          readingMinutes: translation?.readingMinutes,
          subtitle: translation?.description,
          title:
            translation?.title ??
            (coverWithSize.kind === "folder-cover"
              ? coverWithSize.content.label
              : "Article"),
        });
      } else if (card.kind === "project") {
        items.push({
          imageSrc: card.content.image
            ? getResponsiveImageSources(card.content.image).src
            : "",
          kind: "project",
          title: card.content.title,
        });
      }
    }
    return items;
  }, [coverOptics, coverWithSize, stackPage.cards]);
  const coverPressOrigin = `${(coverWithSize?.size.width ?? 240) / 2}px ${
    (coverWithSize?.size.height ?? 340) / 2
  }px`;
  return {
    cardPreviews,
    coverCaustic,
    coverLogoRect,
    coverMaterial,
    coverOptics,
    coverPressOrigin,
    coverWithSize,
    hasOptics,
    isTransmissiveLitReady,
    setFolderLitReady,
  };
}

export type StackCoverWithSize = NonNullable<
  ReturnType<typeof useStackCover>["coverWithSize"]
>;
