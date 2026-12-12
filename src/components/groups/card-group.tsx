import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { deskLampAtom, fanConfigAtom } from "@/context/atoms";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useCanvasSession } from "@/context/canvas-session";
import {
  REPULSION_TRANSITION,
  SPRING_PRESETS,
  TRANSITIONS,
} from "@/lib/animation";
import { getStackPage } from "@/lib/card-layout";
import { tw } from "@/lib/utils";
import {
  COVER_PRESS,
  COVER_PRESS_SCALE,
  ZERO_REPULSION_OFFSET,
} from "./card-group-constants";
import { useStackCover } from "./card-group-cover";
import { useStackDrag } from "./card-group-drag";
import { useStackFlight } from "./card-group-flight";
import { useMeasuredSizes, useStackPapers } from "./card-group-papers";
import { useCoverInteraction } from "./card-group-interaction";
import type { CardStackProps } from "./card-group-types";
import { StackContents } from "./card-group-contents";
import { StackPager } from "./card-group-pager";

export const CardStack = ({
  cardRepulsionOffsets,
  stack,
  scale,
  isExpanded,
  dragDisabled,
  repulsionOffset,
  onBringToFront,
  onToggleExpanded,
  onPositionUpdate,
  onDragStart,
  onDragEnd,
  onCardHeightMeasured,
  onActivateCard,
  page = 0,
  onPageChange,
  setRootRef,
}: CardStackProps) => {
  const fanConfig = useAtomValue(fanConfigAtom);
  const isLampOn = useAtomValue(deskLampAtom);
  const { layout } = useCanvasEnvironment();
  const { articleOpen, articleSource } = useCanvasSession();
  const stackPage = useMemo(() => getStackPage(stack, page), [stack, page]);
  const { flight, retainExpandedCards } = useStackFlight(isExpanded);
  const { handleCardMeasure, measuredSizes } =
    useMeasuredSizes(onCardHeightMeasured);

  const {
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
  } = useStackCover(stack, stackPage, measuredSizes, isLampOn);
  const { expandedLayout, projectsWithSizes, renderedCards } = useStackPapers({
    columns: layout.stackColumns,
    coverWithSize,
    fanConfig,
    isExpanded,
    measuredSizes,
    retainExpandedCards,
    stackPage,
  });
  const coverRepulsionOffset =
    cardRepulsionOffsets?.get(stack.cover.id) ?? ZERO_REPULSION_OFFSET;

  const isWritingFolder = stack.cover.kind === "folder-cover";
  const { isDragging, isDragged, handleMouseDown, currentPosition } =
    useStackDrag({
      dragDisabled,
      onBringToFront,
      onDragEnd,
      onDragStart,
      onPositionUpdate,
      scale,
      stack,
    });
  const {
    coverAngle,
    coverEdgeShift,
    coverHandlers,
    coverOpenDeg,
    coverOpenTransition,
    isFolderPressed,
    isPanelPressed,
    isPeeking,
  } = useCoverInteraction({
    coverWidth: coverWithSize?.size.width ?? 240,
    isDragged,
    isExpanded,
    onToggleExpanded,
    stack,
  });

  return (
    <motion.div
      animate={{
        x: repulsionOffset.x,
        y: repulsionOffset.y,
      }}
      className={tw(
        "absolute top-0 left-0 will-change-transform",
        !isExpanded && "select-none",
        !dragDisabled && "cursor-grab",
        isDragging && "cursor-grabbing"
      )}
      data-card-stack-id={stack.id}
      data-expanded={isExpanded}
      data-lamp-dragging={isDragged ? "" : undefined}
      onMouseDown={handleMouseDown}
      onTouchStart={handleMouseDown}
      ref={setRootRef}
      style={{ zIndex: stack.zIndex }}
      transition={{
        opacity: TRANSITIONS.opacity,
        x: REPULSION_TRANSITION,
        y: REPULSION_TRANSITION,
      }}
    >
      <motion.div
        animate={{
          x: currentPosition.x,
          y: currentPosition.y,
        }}
        className="absolute top-0 left-0 will-change-transform"
        initial={false}
        transition={isDragging ? TRANSITIONS.none : SPRING_PRESETS.quick}
      >
        {/* A press gives the whole closed folder a little, around the
            cover's center: back panel, tucked papers and cover together. */}
        <motion.div
          animate={{ scale: isFolderPressed ? COVER_PRESS_SCALE : 1 }}
          className="absolute top-0 left-0"
          initial={false}
          style={{ transformOrigin: coverPressOrigin }}
          transition={COVER_PRESS}
        >
          <StackContents
            articleOpen={articleOpen}
            articleSource={articleSource}
            cardCount={projectsWithSizes.length}
            cardPreviews={cardPreviews}
            cardRepulsionOffsets={cardRepulsionOffsets}
            coverAngle={coverAngle}
            coverCaustic={coverCaustic}
            coverEdgeShift={coverEdgeShift}
            coverHandlers={coverHandlers}
            coverLogoRect={coverLogoRect}
            coverMaterial={coverMaterial}
            coverOpenDeg={coverOpenDeg}
            coverOpenTransition={coverOpenTransition}
            coverOptics={coverOptics}
            coverPressOrigin={coverPressOrigin}
            coverRepulsionOffset={coverRepulsionOffset}
            coverWithSize={coverWithSize}
            expandedLayout={expandedLayout}
            flight={flight}
            hasOptics={hasOptics}
            isDragged={isDragged}
            isExpanded={isExpanded}
            isPanelPressed={isPanelPressed}
            isPeeking={isPeeking}
            isTransmissiveLitReady={isTransmissiveLitReady}
            isWritingFolder={isWritingFolder}
            onActivateCard={onActivateCard}
            onMeasure={handleCardMeasure}
            onReadyChange={setFolderLitReady}
            renderedCards={renderedCards}
            stack={stack}
          />
        </motion.div>
        {isExpanded && stackPage.pageCount > 1 && (
          <StackPager
            coverRepulsionOffset={coverRepulsionOffset}
            onPageChange={onPageChange}
            page={stackPage.page}
            pageCount={stackPage.pageCount}
            position={
              layout.compact
                ? {
                    left: expandedLayout.contentBounds.minX,
                    top: expandedLayout.contentBounds.maxY + 24,
                  }
                : { left: 0, top: (coverWithSize?.size.height ?? 340) + 24 }
            }
          />
        )}
      </motion.div>
    </motion.div>
  );
};
