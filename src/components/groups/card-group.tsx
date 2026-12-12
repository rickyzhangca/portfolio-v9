// Preserve the original stack's React Compiler bailout across its split modules.
"use no memo";

import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { deskLampAtom, fanConfigAtom } from "@/context/atoms";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useCanvasSession } from "@/context/canvas-session";
import {
  REPULSION_TRANSITION,
  SPRING_PRESETS,
  STACK_FLIGHT_MS,
  STACK_RETURN_MS,
  type StackFlight,
  TRANSITIONS,
} from "@/lib/animation";
import { getStackPage } from "@/lib/card-layout";
import { tw } from "@/lib/utils";
import {
  COVER_PRESS,
  COVER_PRESS_SCALE,
  ZERO_REPULSION_OFFSET,
} from "./card-group-constants";
import { StackContents } from "./card-group-contents";
import { useStackCover } from "./card-group-cover";
import { useStackDrag } from "./card-group-drag";
import { useCoverInteraction } from "./card-group-interaction";
import { StackPager } from "./card-group-pager";
import { useMeasuredSizes, useStackPapers } from "./card-group-papers";
import type { CardStackProps } from "./card-group-types";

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
  const [retainExpandedCards, setRetainExpandedCards] = useState(isExpanded);
  useEffect(() => {
    if (isExpanded) {
      setRetainExpandedCards(true);
      return;
    }
    const timer = setTimeout(
      () => setRetainExpandedCards(false),
      STACK_RETURN_MS
    );
    return () => clearTimeout(timer);
  }, [isExpanded]);
  // The render that flips isExpanded must already carry flight transitions.
  const [flight, setFlight] = useState<StackFlight | null>(null);
  const [flightFor, setFlightFor] = useState(isExpanded);
  if (flightFor !== isExpanded) {
    setFlightFor(isExpanded);
    setFlight(isExpanded ? "out" : "in");
  }
  useEffect(() => {
    if (!flight) {
      return;
    }
    const timer = setTimeout(() => setFlight(null), STACK_FLIGHT_MS);
    return () => clearTimeout(timer);
  }, [flight]);
  const { handleCardMeasure, measuredSizes } =
    useMeasuredSizes(onCardHeightMeasured);

  const cover = useStackCover(stack, stackPage, measuredSizes, isLampOn);
  const { coverPressOrigin, coverWithSize } = cover;
  const papers = useStackPapers({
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
  const interaction = useCoverInteraction({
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
          animate={{
            scale: interaction.isFolderPressed ? COVER_PRESS_SCALE : 1,
          }}
          className="absolute top-0 left-0"
          initial={false}
          style={{ transformOrigin: coverPressOrigin }}
          transition={COVER_PRESS}
        >
          <StackContents
            articleOpen={articleOpen}
            articleSource={articleSource}
            cardRepulsionOffsets={cardRepulsionOffsets}
            cover={cover}
            coverRepulsionOffset={coverRepulsionOffset}
            flight={flight}
            interaction={interaction}
            isDragged={isDragged}
            isExpanded={isExpanded}
            onActivateCard={onActivateCard}
            onMeasure={handleCardMeasure}
            papers={papers}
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
                    left: papers.expandedLayout.contentBounds.minX,
                    top: papers.expandedLayout.contentBounds.maxY + 24,
                  }
                : { left: 0, top: (coverWithSize?.size.height ?? 340) + 24 }
            }
          />
        )}
      </motion.div>
    </motion.div>
  );
};
