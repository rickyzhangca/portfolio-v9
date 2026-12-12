"use no memo";

import { motion } from "framer-motion";
import { FolderBack } from "@/components/lighting/folder-back";
import type { StackFlight } from "@/lib/animation";
import { SPRING_PRESETS } from "@/lib/animation";
import type { ArticleSource } from "@/types/article";
import type { CanvasStackItem, Position } from "@/types/canvas";
import {
  COVER_EDGE_SHADOW,
  COVER_EDGE_SHADOW_INSET,
  COVER_EDGE_SHADOW_MASK,
  COVER_EDGE_SHADOW_WIDTH,
  COVER_PRESS,
  COVER_PRESS_SCALE,
  FOLDER_COVER_COLOR,
  PAPER_SLIDE_DELAY_S,
} from "./card-group-constants";
import type { useStackCover } from "./card-group-cover";
import { StackCoverFace } from "./card-group-cover-face";
import type { useCoverInteraction } from "./card-group-interaction";
import { StackPaper } from "./card-group-paper";
import type { useStackPapers } from "./card-group-papers";
import { CardRepulsionFrame } from "./card-group-repulsion-frame";

interface StackContentsProps {
  articleOpen: boolean;
  articleSource: ArticleSource | null;
  cardRepulsionOffsets?: ReadonlyMap<string, Position>;
  cover: ReturnType<typeof useStackCover>;
  coverRepulsionOffset: Position;
  flight: StackFlight | null;
  interaction: ReturnType<typeof useCoverInteraction>;
  isDragged: boolean;
  isExpanded: boolean;
  onActivateCard?: (cardId: string, trigger: HTMLElement) => void;
  onMeasure: (id: string, height: number) => void;
  papers: ReturnType<typeof useStackPapers>;
  stack: CanvasStackItem;
}

export function StackContents({
  articleOpen,
  articleSource,
  cardRepulsionOffsets,
  cover,
  coverRepulsionOffset,
  flight,
  interaction,
  isDragged,
  isExpanded,
  onActivateCard,
  onMeasure,
  papers,
  stack,
}: StackContentsProps) {
  const { coverOptics, coverPressOrigin, coverWithSize, hasOptics } = cover;
  const { coverEdgeShift, isPanelPressed, isPeeking } = interaction;
  const { expandedLayout, projectsWithSizes, renderedCards } = papers;
  const cardCount = projectsWithSizes.length;
  const isWritingFolder = stack.cover.kind === "folder-cover";
  return (
    <>
      {coverWithSize ? (
        // Rear assembly (back cover sheet, pastel divider tab) at
        // zIndex = 0 behind the live cards.
        <motion.div
          animate={{
            x: coverRepulsionOffset.x,
            y: coverRepulsionOffset.y,
          }}
          className="absolute top-0 left-0 will-change-transform"
          initial={false}
          style={{ zIndex: 0 }}
          transition={SPRING_PRESETS.smooth}
        >
          <motion.div
            animate={{ scale: isPanelPressed ? COVER_PRESS_SCALE : 1 }}
            initial={false}
            style={{ transformOrigin: coverPressOrigin }}
            transition={COVER_PRESS}
          >
            <FolderBack
              color={
                coverWithSize.kind === "folder-cover"
                  ? FOLDER_COVER_COLOR
                  : coverWithSize.content.board.base
              }
              hasOptics={hasOptics}
              image={
                coverWithSize.kind === "folder-cover"
                  ? coverWithSize.content.image
                  : undefined
              }
              size={{
                height: coverWithSize.size.height ?? 340,
                width: coverWithSize.size.width ?? 240,
              }}
              tabY={coverOptics?.tabY}
              tint={coverOptics?.tint}
            />
          </motion.div>
        </motion.div>
      ) : null}
      {coverWithSize ? (
        // The lifted free edge overhangs the papers it lets out, and they
        // lie in its shadow: between the cover and the papers. The shadow
        // follows that edge as the cover turns; pinned to the flat edge,
        // a fling left a lit strip of paper between the two. It stays
        // mounted and fades as the folder opens: unmounting dropped the
        // band in one frame as the papers set off.
        <motion.div
          animate={{
            opacity: isPeeking && !isExpanded ? 1 : 0,
            x: coverRepulsionOffset.x,
            y: coverRepulsionOffset.y,
          }}
          aria-hidden="true"
          className="pointer-events-none absolute"
          data-folder-edge-shadow=""
          initial={false}
          style={{
            height: coverWithSize.size.height ?? 340,
            left: (coverWithSize.size.width ?? 240) - COVER_EDGE_SHADOW_INSET,
            top: 0,
            width: COVER_EDGE_SHADOW_WIDTH,
            zIndex: cardCount + 1,
          }}
          transition={{
            opacity:
              isPeeking && !isExpanded
                ? { delay: PAPER_SLIDE_DELAY_S, duration: 0.32 }
                : { duration: 0.2 },
            x: SPRING_PRESETS.smooth,
            y: SPRING_PRESETS.smooth,
          }}
        >
          <motion.div
            className="absolute inset-0"
            style={{
              background: COVER_EDGE_SHADOW,
              maskImage: COVER_EDGE_SHADOW_MASK,
              WebkitMaskImage: COVER_EDGE_SHADOW_MASK,
              x: coverEdgeShift,
            }}
          />
        </motion.div>
      ) : null}
      {coverWithSize ? (
        <CardRepulsionFrame
          cardId={coverWithSize.id}
          offset={cardRepulsionOffsets?.get(coverWithSize.id)}
          zIndex={cardCount + 2}
        >
          <StackCoverFace
            cardCount={cardCount}
            cover={cover}
            coverWithSize={coverWithSize}
            interaction={interaction}
            isDragged={isDragged}
            isExpanded={isExpanded}
            onMeasure={onMeasure}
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
