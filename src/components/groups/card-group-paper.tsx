"use no memo";

import { motion } from "framer-motion";
import {
  ARTICLE_CARD_PREVIEW_INSET,
  ARTICLE_CARD_PREVIEW_TOP,
  ARTICLE_CARD_SIZE,
} from "@/cards/article/article-card";
import { RenderCard } from "@/cards/render-card";
import { PaperCardProjection } from "@/components/documents/paper-card-projection";
import {
  getStackCaptionDelay,
  getStackFlightTransition,
  KEEP_TRANSFORM_ON_MAIN_THREAD,
  type StackFlight,
} from "@/lib/animation";
import { COLLAPSED_VISIBLE_COUNT } from "@/lib/card-layout";
import { getDocumentLayoutId } from "@/lib/document-motion";
import { tw } from "@/lib/utils";
import type { ArticleSource } from "@/types/article";
import type { CanvasStackItem, Position } from "@/types/canvas";
import {
  FOLDER_PEEK_SPRING,
  PAPER_SLIDE_DELAY_S,
  PAPER_SLIDE_STAGGER_S,
} from "./card-group-constants";
import type { StackCoverWithSize } from "./card-group-cover";
import {
  getPaperPose,
  type StackPaperCard,
  type StackPlacement,
} from "./card-group-paper-pose";
import { CardRepulsionFrame } from "./card-group-repulsion-frame";
import { StackArticleLink } from "./stack-article-link";

interface StackPaperProps {
  articleOpen: boolean;
  articleSource: ArticleSource | null;
  card: StackPaperCard;
  cardCount: number;
  coverWithSize: StackCoverWithSize | undefined;
  flight: StackFlight | null;
  index: number;
  isExpanded: boolean;
  isPeeking: boolean;
  isWritingFolder: boolean;
  onActivateCard?: (cardId: string, trigger: HTMLElement) => void;
  onMeasure: (id: string, height: number) => void;
  placement: StackPlacement;
  repulsionOffset?: Position;
  stack: CanvasStackItem;
}

export function StackPaper({
  articleOpen,
  articleSource,
  card,
  cardCount,
  coverWithSize,
  flight,
  index,
  isExpanded,
  isPeeking,
  isWritingFolder,
  onActivateCard,
  onMeasure,
  placement,
  repulsionOffset,
  stack,
}: StackPaperProps) {
  const {
    cardScale,
    collapsedStackPose,
    coverWidth,
    isTuckedPeeking,
    opacity,
    openPath,
    rotate,
    x,
    y,
  } = getPaperPose({
    card,
    coverWithSize,
    index,
    isExpanded,
    isPeeking,
    isWritingFolder,
    placement,
  });
  const captionDelay =
    card.kind === "project"
      ? getStackCaptionDelay(index, cardCount, openPath)
      : undefined;

  const content = (
    <RenderCard
      captionDelay={captionDelay}
      card={card}
      isExpanded={isExpanded}
      isFlying={flight !== null}
      onMeasure={
        card.kind === "article" ? undefined : (h) => onMeasure(card.id, h)
      }
      priority={false}
    />
  );

  const cardBoxWidth = card.size.width ?? 350;
  const cardBoxHeight =
    card.kind === "project" ? cardBoxWidth : (card.size.height ?? 360);

  return (
    <CardRepulsionFrame
      cardId={card.id}
      offset={repulsionOffset}
      zIndex={cardCount - index}
    >
      <motion.div
        animate={{
          opacity,
          rotate,
          scale: cardScale,
          x,
          y,
        }}
        aria-hidden={!isExpanded}
        className={tw("absolute top-0 left-0 will-change-transform")}
        data-folder-card={index}
        data-folder-card-size={`${cardBoxWidth},${cardBoxHeight}`}
        data-lamp-stack-card=""
        data-lamp-tucked={isExpanded || flight !== null ? undefined : ""}
        inert={!isExpanded}
        initial={index < COLLAPSED_VISIBLE_COUNT ? false : collapsedStackPose}
        style={{
          pointerEvents: isExpanded || !stack.cover ? "auto" : "none",
          transformOrigin: "top left",
          zIndex: cardCount - index,
        }}
        transformTemplate={KEEP_TRANSFORM_ON_MAIN_THREAD}
        transition={
          flight
            ? getStackFlightTransition(index, cardCount, flight, {
                coverWidth,
                from: flight === "out" ? openPath.from : placement,
                to: flight === "out" ? placement : openPath.from,
              })
            : {
                ...FOLDER_PEEK_SPRING,
                delay: isTuckedPeeking
                  ? PAPER_SLIDE_DELAY_S + index * PAPER_SLIDE_STAGGER_S
                  : 0,
              }
        }
      >
        {card.kind === "article" ? (
          <StackArticleLink
            card={card}
            isExpanded={isExpanded}
            onActivate={onActivateCard}
          >
            <PaperCardProjection
              covered={!(isExpanded || flight !== null)}
              inset={ARTICLE_CARD_PREVIEW_INSET}
              layoutId={
                isExpanded &&
                (flight === null ||
                  (articleOpen &&
                    articleSource?.itemId === stack.id &&
                    articleSource?.cardId === card.id))
                  ? getDocumentLayoutId(stack.id, card.id)
                  : undefined
              }
              previewTop={ARTICLE_CARD_PREVIEW_TOP}
              shadow={isExpanded ? "lifted" : "soft"}
              size={ARTICLE_CARD_SIZE}
            >
              {content}
            </PaperCardProjection>
          </StackArticleLink>
        ) : (
          content
        )}
      </motion.div>
    </CardRepulsionFrame>
  );
}
