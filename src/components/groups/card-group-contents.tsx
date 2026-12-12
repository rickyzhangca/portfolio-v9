import type { MotionValue, Transition } from "framer-motion";
import type { ComponentProps } from "react";
import type { FolderCardPreview } from "@/components/lighting/folder-renderer";
import type { StackFlight } from "@/lib/animation";
import type { getExpandedStackLayout } from "@/lib/card-layout";
import type { ArticleSource } from "@/types/article";
import type { CanvasStackItem, Position } from "@/types/canvas";
import type { useStackCover } from "./card-group-cover";
import { StackCoverBack, StackEdgeShadow } from "./card-group-cover-back";
import { StackCoverFace } from "./card-group-cover-face";
import { StackPaper } from "./card-group-paper";
import type { StackPaperCard } from "./card-group-paper-pose";
import { CardRepulsionFrame } from "./card-group-repulsion-frame";

type CoverState = ReturnType<typeof useStackCover>;
type FaceProps = ComponentProps<typeof StackCoverFace>;

interface StackContentsProps {
  articleOpen: boolean;
  articleSource: ArticleSource | null;
  cardCount: number;
  cardPreviews: FolderCardPreview[];
  cardRepulsionOffsets?: ReadonlyMap<string, Position>;
  coverAngle: MotionValue<number>;
  coverCaustic: string | undefined;
  coverEdgeShift: MotionValue<number>;
  coverHandlers: FaceProps["coverHandlers"];
  coverLogoRect: CoverState["coverLogoRect"];
  coverMaterial: CoverState["coverMaterial"];
  coverOpenDeg: number;
  coverOpenTransition: Transition;
  coverOptics: CoverState["coverOptics"];
  coverPressOrigin: string;
  coverRepulsionOffset: Position;
  coverWithSize: CoverState["coverWithSize"];
  expandedLayout: ReturnType<typeof getExpandedStackLayout>;
  flight: StackFlight | null;
  hasOptics: boolean;
  isDragged: boolean;
  isExpanded: boolean;
  isPanelPressed: boolean;
  isPeeking: boolean;
  isTransmissiveLitReady: boolean;
  isWritingFolder: boolean;
  onActivateCard?: (cardId: string, trigger: HTMLElement) => void;
  onMeasure: (id: string, height: number) => void;
  onReadyChange: FaceProps["onReadyChange"];
  renderedCards: StackPaperCard[];
  stack: CanvasStackItem;
}

export function StackContents({
  articleOpen,
  articleSource,
  cardCount,
  cardPreviews,
  cardRepulsionOffsets,
  coverAngle,
  coverCaustic,
  coverEdgeShift,
  coverHandlers,
  coverLogoRect,
  coverMaterial,
  coverOpenDeg,
  coverOpenTransition,
  coverOptics,
  coverPressOrigin,
  coverRepulsionOffset,
  coverWithSize,
  expandedLayout,
  flight,
  hasOptics,
  isDragged,
  isExpanded,
  isPanelPressed,
  isPeeking,
  isTransmissiveLitReady,
  isWritingFolder,
  onActivateCard,
  onMeasure,
  onReadyChange,
  renderedCards,
  stack,
}: StackContentsProps) {
  return (
    <>
      {coverWithSize ? (
        // Rear assembly (back cover sheet, pastel divider tab) at
        // zIndex = 0 behind the live cards.
        <StackCoverBack
          coverOptics={coverOptics}
          coverPressOrigin={coverPressOrigin}
          coverRepulsionOffset={coverRepulsionOffset}
          coverWithSize={coverWithSize}
          hasOptics={hasOptics}
          isPanelPressed={isPanelPressed}
        />
      ) : null}
      {coverWithSize ? (
        // The lifted free edge overhangs the papers it lets out, and they
        // lie in its shadow: between the cover and the papers. The shadow
        // follows that edge as the cover turns; pinned to the flat edge,
        // a fling left a lit strip of paper between the two. It stays
        // mounted and fades as the folder opens: unmounting dropped the
        // band in one frame as the papers set off.
        <StackEdgeShadow
          coverEdgeShift={coverEdgeShift}
          coverRepulsionOffset={coverRepulsionOffset}
          coverWithSize={coverWithSize}
          isExpanded={isExpanded}
          isPeeking={isPeeking}
          zIndex={cardCount + 1}
        />
      ) : null}
      {coverWithSize ? (
        <CardRepulsionFrame
          cardId={coverWithSize.id}
          offset={cardRepulsionOffsets?.get(coverWithSize.id)}
          zIndex={cardCount + 2}
        >
          <StackCoverFace
            cardCount={cardCount}
            cardPreviews={cardPreviews}
            coverAngle={coverAngle}
            coverCaustic={coverCaustic}
            coverHandlers={coverHandlers}
            coverLogoRect={coverLogoRect}
            coverMaterial={coverMaterial}
            coverOpenDeg={coverOpenDeg}
            coverOpenTransition={coverOpenTransition}
            coverOptics={coverOptics}
            coverWithSize={coverWithSize}
            hasOptics={hasOptics}
            isDragged={isDragged}
            isExpanded={isExpanded}
            isPanelPressed={isPanelPressed}
            isPeeking={isPeeking}
            isTransmissiveLitReady={isTransmissiveLitReady}
            onMeasure={onMeasure}
            onReadyChange={onReadyChange}
            stack={stack}
          />
        </CardRepulsionFrame>
      ) : null}
      {renderedCards.map((card, index) => (
        <StackPaper
          articleOpen={articleOpen}
          articleSource={articleSource}
          card={card}
          cardCount={cardCount}
          coverWithSize={coverWithSize}
          flight={flight}
          index={index}
          isExpanded={isExpanded}
          isPeeking={isPeeking}
          isWritingFolder={isWritingFolder}
          key={card.id}
          onActivateCard={onActivateCard}
          onMeasure={onMeasure}
          placement={expandedLayout.placements[index]}
          repulsionOffset={cardRepulsionOffsets?.get(card.id)}
          stack={stack}
        />
      ))}
    </>
  );
}
