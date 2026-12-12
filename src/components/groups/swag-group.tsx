// Preserve the original group's React Compiler bailout across its split hooks.
"use no memo";

import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import { Suspense, useEffect, useRef, useState } from "react";
import { fanConfigAtom } from "@/context/atoms";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useDraggable } from "@/hooks/use-draggable";
import {
  REPULSION_TRANSITION,
  SPRING_PRESETS,
  TRANSITIONS,
} from "@/lib/animation";
import { tw } from "@/lib/utils";
import type { CanvasSwagStackItem, Position } from "@/types/canvas";
import { useSwagCover } from "./swag-group-cover";
import { useSwagFlight } from "./swag-group-flight";
import { SwagLabel, useSwagLabelReady } from "./swag-group-label";
import { useSwagLabelInteractions } from "./swag-group-label-interactions";
import { useSwagRelaxation } from "./swag-group-relaxation";
import { useSwagRipple } from "./swag-group-ripple";
import { useSwagStacking } from "./swag-group-stacking";
import { SwagSticker } from "./swag-group-sticker";
import { useSwagVisibility } from "./swag-group-visibility";

export const SWAG_RETURN_MS = 1100;

interface SwagGroupProps {
  dragDisabled: boolean;
  isExpanded: boolean;
  item: CanvasSwagStackItem;
  onBringToFront: () => void;
  onCardHeightMeasured?: (cardId: string, height: number) => void;
  onDragEnd?: () => void;
  onDragStart?: () => void;
  onPositionUpdate: (position: Position) => void;
  onToggleExpanded: () => void;
  repulsionOffset: Position;
  scale: number;
  setRootRef?: (el: HTMLDivElement | null) => void;
}

export const SwagGroup = ({
  item,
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
  setRootRef,
}: SwagGroupProps) => {
  const cover = useSwagCover(
    item,
    isExpanded,
    onToggleExpanded,
    onCardHeightMeasured
  );
  // Keep expanded stickers mounted while they glide back under the cover.
  const [retainExpandedSwags, setRetainExpandedSwags] = useState(isExpanded);
  useEffect(() => {
    if (isExpanded) {
      setRetainExpandedSwags(true);
      return;
    }
    const timer = setTimeout(
      () => setRetainExpandedSwags(false),
      SWAG_RETURN_MS
    );
    return () => clearTimeout(timer);
  }, [isExpanded]);

  const labelsReady = useSwagLabelReady(isExpanded);
  const labels = useSwagLabelInteractions(isExpanded, item.swags);

  const itemsContainerRef = useRef<HTMLDivElement | null>(null);
  const fanConfig = useAtomValue(fanConfigAtom);
  const { layout } = useCanvasEnvironment();
  const swagLayout = layout.swag;
  const isDesktop = !layout.compact;

  const swagCount = item.swags.length;

  const { expandedPositions, physicsReady } = useSwagRelaxation({
    coverWidth: cover.coverWidth,
    fanConfig,
    isDesktop,
    isExpanded,
    swagCount,
    swagLayout,
  });
  const ripple = useSwagRipple(
    isExpanded,
    isDesktop,
    physicsReady,
    expandedPositions
  );

  const visibleBelowFold = useSwagVisibility(
    isExpanded,
    swagCount,
    swagLayout.columns,
    itemsContainerRef
  );
  const flight = useSwagFlight({
    coverWidth: cover.coverWidth,
    expandedPositions,
    fanConfig,
    swagCount,
    swagLayout,
  });
  const applyStickerZ = useSwagStacking(
    isExpanded,
    swagCount,
    flight.getStickerTiming,
    itemsContainerRef
  );

  const { isDragging, isDragged, handleMouseDown, currentPosition } =
    useDraggable({
      position: item.position,
      scale,
      disabled: dragDisabled,
      onDragStart: () => {
        onBringToFront();
        onDragStart?.();
      },
      onDragEnd: (finalPosition) => {
        onPositionUpdate(finalPosition);
        onDragEnd?.();
      },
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
      data-expanded={isExpanded}
      data-lamp-dragging={isDragged ? "" : undefined}
      data-swag-stack-id={item.id}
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
        ref={itemsContainerRef}
        transition={isDragging ? TRANSITIONS.none : SPRING_PRESETS.quick}
      >
        {cover.element}

        {/* Swag items in grid: every visible row shares one unified tuck/fan motion from behind the cover */}
        {isExpanded || retainExpandedSwags
          ? item.swags.map((swag, index) => (
              <SwagSticker
                applyStickerZ={applyStickerZ}
                flight={flight}
                index={index}
                isDesktop={isDesktop}
                isExpanded={isExpanded}
                key={swag.src}
                labels={labels}
                labelsReady={labelsReady}
                layout={swagLayout}
                retainExpandedSwags={retainExpandedSwags}
                ripple={ripple}
                swag={swag}
                visibleBelowFold={visibleBelowFold}
              />
            ))
          : null}
        {labels.activeLabel ? (
          <Suspense fallback={null}>
            <SwagLabel
              anchor={labels.activeLabel.anchor}
              caption={labels.activeLabel.swag.caption}
              label={labels.activeLabel.swag.label}
              onClose={labels.handleCloseLabel}
              pointer={labels.activeLabel.pointer}
            />
          </Suspense>
        ) : null}
      </motion.div>
    </motion.div>
  );
};
