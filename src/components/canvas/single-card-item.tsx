"use no memo";

import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import { ABOUT_CARD_PREVIEW_TOP } from "@/cards/about/about-data";
import {
  ARTICLE_CARD_PREVIEW_INSET,
  ARTICLE_CARD_PREVIEW_TOP,
} from "@/cards/article/article-card";
import { RenderCard } from "@/cards/render-card";
import { RESUME_CARD_PREVIEW_INSET } from "@/cards/resume/resume-data";
import { PaperCardProjection } from "@/components/documents/paper-card-projection";
import { deskLampAtom } from "@/context/atoms";
import { useDraggable } from "@/hooks/use-draggable";
import {
  REPULSION_TRANSITION,
  SPRING_PRESETS,
  TRANSITIONS,
} from "@/lib/animation";
import { getDocumentLayoutId } from "@/lib/document-motion";
import { tw } from "@/lib/utils";
import {
  useSingleCardHandlers,
  useSingleCardMeasure,
} from "./single-card-item-hooks";
import {
  getSingleCardLayout,
  type SingleCardItemProps,
} from "./single-card-item-layout";

export const SingleCardItem = ({
  documentOpen = false,
  item,
  scale,
  isFocused,
  dragDisabled,
  obscured = false,
  repulsionOffset,
  onBringToFront,
  onPositionUpdate,
  onDragStart,
  onDragEnd,
  onCardHeightMeasured,
  onActivate,
  setRootRef,
}: SingleCardItemProps) => {
  const { cardWithSize, handleCardMeasure } = useSingleCardMeasure(
    item,
    onCardHeightMeasured
  );

  const {
    isDragging,
    isDragged,
    didDragRef,
    handleMouseDown,
    currentPosition,
  } = useDraggable({
    disabled: dragDisabled,
    onDragEnd: (finalPosition) => {
      onPositionUpdate(finalPosition);
      onDragEnd?.();
    },
    onDragStart: () => {
      onBringToFront();
      onDragStart?.();
    },
    position: item.position,
    scale,
  });

  const isLampOn = useAtomValue(deskLampAtom);
  const {
    baseHeight,
    baseWidth,
    castShadowLift,
    drawsOwnShadow,
    focusOffsetX,
    focusOffsetY,
    focusRenderScale,
    focusScale,
    hiResCard,
    isActivatable,
    isLampLit,
    projectsPaper,
    shouldRenderFocusHiRes,
  } = getSingleCardLayout(item, cardWithSize, isFocused, isDragged, isLampOn);

  const { handleActivate, handleClickCapture, handleKeyDown } =
    useSingleCardHandlers(isActivatable, onActivate, didDragRef);
  const cardView = (
    <RenderCard
      card={hiResCard}
      className="shadow-none hover:shadow-none"
      isFocused={isFocused}
      obscured={obscured}
      onMeasure={shouldRenderFocusHiRes ? undefined : handleCardMeasure}
    />
  );

  return (
    <motion.div
      animate={{
        x: repulsionOffset.x,
        y: repulsionOffset.y,
      }}
      className={tw(
        "no-pan absolute top-0 left-0 will-change-transform",
        "select-none",
        !dragDisabled && "cursor-grab",
        isDragging && "cursor-grabbing"
      )}
      data-card-item-id={item.id}
      data-lamp-dragging={isDragged ? "" : undefined}
      onMouseDown={handleMouseDown}
      onTouchStart={handleMouseDown}
      ref={setRootRef}
      style={{ zIndex: item.zIndex }}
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
        <motion.div
          animate={{
            opacity: 1,
            scale: (() => {
              if (shouldRenderFocusHiRes) {
                return focusRenderScale;
              }
              return isFocused ? focusScale : 1;
            })(),
            x: focusOffsetX,
            y: focusOffsetY,
          }}
          aria-label={isActivatable ? `Open ${item.card.kind}` : undefined}
          data-lamp-shadow={castShadowLift}
          className={tw(
            "absolute top-0 left-0 will-change-transform",
            projectsPaper && "group",
            // Under the desk lamp the lit laptop casts its own shadow.
            !(projectsPaper || isLampLit || drawsOwnShadow) &&
              "drop-shadow-[0_16px_16px_rgba(0,0,0,0.12)] transition-[filter] hover:drop-shadow-[0_12px_24px_rgba(0,0,0,0.24)]"
          )}
          // The scene's entrance moves the whole item; see canvas-item.
          initial={false}
          key={cardWithSize.id}
          onClick={handleActivate}
          onClickCapture={handleClickCapture}
          onKeyDown={handleKeyDown}
          role={isActivatable ? "button" : undefined}
          style={{
            pointerEvents: "auto",
            zIndex: 1,
          }}
          tabIndex={isActivatable ? 0 : undefined}
          transition={SPRING_PRESETS.smooth}
        >
          {projectsPaper ? (
            <PaperCardProjection
              inset={
                item.card.kind === "resume"
                  ? RESUME_CARD_PREVIEW_INSET
                  : ARTICLE_CARD_PREVIEW_INSET
              }
              layoutId={getDocumentLayoutId(item.id, item.card.id)}
              open={documentOpen}
              previewTop={
                item.card.kind === "about"
                  ? ABOUT_CARD_PREVIEW_TOP
                  : ARTICLE_CARD_PREVIEW_TOP
              }
              size={{ height: baseHeight, width: baseWidth }}
              stock="smooth"
            >
              {cardView}
            </PaperCardProjection>
          ) : (
            cardView
          )}
        </motion.div>
      </motion.div>
    </motion.div>
  );
};
