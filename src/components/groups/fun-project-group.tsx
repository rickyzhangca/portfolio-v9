import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { RenderCard } from "@/cards/render-card";
import { warmMossWorld } from "@/components/moss-world/load-moss-world";
import { deskLampAtom } from "@/context/atoms";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useCanvasSession } from "@/context/canvas-session";
import { useDraggable } from "@/hooks/use-draggable";
import { useTogglePress } from "@/hooks/use-toggle-press";
import {
  REPULSION_TRANSITION,
  SPRING_PRESETS,
  TRANSITIONS,
} from "@/lib/animation";
import { FUN_STACK_LAYOUT } from "@/lib/card-layout";
import { tw } from "@/lib/utils";
import { FunContentCard } from "./fun-project-group-content-card";
import { usePlaneLaunch } from "./fun-project-group-launch";
import { useFunContentLayout } from "./fun-project-group-layout";
import { usePrewarmMarkdown } from "./fun-project-group-markdown";
import { useFunCardPress } from "./fun-project-group-press";
import type { FunProjectGroupProps } from "./fun-project-group-types";

const CONTENT_GAP = FUN_STACK_LAYOUT.contentGap;

export const FunProjectGroup = ({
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
  onContentLayoutMeasured,
  setRootRef,
}: FunProjectGroupProps) => {
  const { layout } = useCanvasEnvironment();
  const { openMossWorld } = useCanvasSession();
  const isLampOn = useAtomValue(deskLampAtom);
  const contentWidth = layout.funContentWidth;
  const cardButtonRef = useRef<HTMLDivElement>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number | undefined>(
    item.card.size.height
  );
  const { openFirstStation, planeLaunchTick } = usePlaneLaunch(
    item,
    cardButtonRef
  );

  const cardWithSize = useMemo(
    () => ({
      ...item.card,
      size: {
        ...item.card.size,
        height: measuredHeight ?? item.card.size.height,
      },
    }),
    [item.card, measuredHeight]
  );

  const { handleCardPointerDown, handleSelectProject, togglePress } =
    useFunCardPress({
      cardButtonRef,
      onToggleExpanded,
      openFirstStation,
    });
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

  const handleCardMeasure = useCallback(
    (height: number) => {
      if (measuredHeight !== height) {
        setMeasuredHeight(height);
        onCardHeightMeasured?.(item.card.id, height);
      }
    },
    [measuredHeight, onCardHeightMeasured, item.card.id]
  );

  const prewarmMarkdownRenderer = usePrewarmMarkdown();

  const {
    allContentCardsMeasured,
    contentCardOffsets,
    getContentCardRefCallback,
    handleDescriptionReady,
    isContentLayoutReady,
  } = useFunContentLayout(item, isExpanded, onContentLayoutMeasured);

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
      data-fun-stack-id={item.id}
      data-lamp-dragging={isDragged ? "" : undefined}
      data-layout-ready={isContentLayoutReady && allContentCardsMeasured}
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
        {/* Main card with icons */}
        <motion.div
          aria-expanded={openMossWorld ? undefined : isExpanded}
          aria-label="Toggle fun projects"
          className="absolute top-0 left-0"
          onKeyDown={togglePress.onKeyDown}
          onPointerCancel={togglePress.onPointerCancel}
          onPointerDown={handleCardPointerDown}
          onPointerEnter={
            openMossWorld ? warmMossWorld : prewarmMarkdownRenderer
          }
          onPointerUp={togglePress.onPointerUp}
          ref={cardButtonRef}
          role="button"
          style={{
            pointerEvents: "auto",
            zIndex: item.card.content.items.length,
          }}
          tabIndex={0}
        >
          <RenderCard
            canvasScale={scale}
            card={cardWithSize}
            isExpanded={isExpanded}
            isFocused={isExpanded}
            launchTick={planeLaunchTick}
            onMeasure={handleCardMeasure}
            onSelectProject={openMossWorld ? handleSelectProject : undefined}
            onWarmProjects={openMossWorld ? warmMossWorld : undefined}
          />
        </motion.div>

        {/* Content cards that fly out to the right */}
        {isExpanded
          ? item.card.content.items.map((funItem, index) => {
              const cardWidth = cardWithSize.size.width ?? 240;
              const shouldAnimateContent = isExpanded && isContentLayoutReady;

              return (
                <FunContentCard
                  contentWidth={contentWidth}
                  funItem={funItem}
                  getRefCallback={getContentCardRefCallback}
                  index={index}
                  isLampOn={isLampOn}
                  itemCount={item.card.content.items.length}
                  key={funItem.title}
                  offsetX={cardWidth + CONTENT_GAP}
                  offsetY={contentCardOffsets[index] ?? 0}
                  onDescriptionReady={handleDescriptionReady}
                  shouldAnimateContent={shouldAnimateContent}
                />
              );
            })
          : null}
      </motion.div>
    </motion.div>
  );
};
