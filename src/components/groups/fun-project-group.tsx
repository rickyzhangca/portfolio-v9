import { motion } from "framer-motion";
import {
  lazy,
  type PointerEvent,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FunProjectCard } from "@/cards/fun-project/fun-project-card";
import { FunProjectList } from "@/cards/fun-project/fun-project-list";
import type { DeskFrame } from "@/cards/sv1/sv1-director";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useDraggable } from "@/hooks/use-draggable";
import { useTogglePress } from "@/hooks/use-toggle-press";
import {
  REPULSION_TRANSITION,
  SPRING_PRESETS,
  TRANSITIONS,
} from "@/lib/animation";
import { getDeskFrame } from "@/lib/slide-layout";
import { SV1_SIZE } from "@/lib/sv1";
import { tw } from "@/lib/utils";
import type { CanvasFunStackItem, Position } from "@/types/canvas";

const loadViewer = () => import("@/cards/sv1/sv1-viewer");
const Sv1Viewer = lazy(() =>
  loadViewer().then((module) => ({ default: module.Sv1Viewer }))
);

interface FunProjectGroupProps {
  item: CanvasFunStackItem;
  scale: number;
  isExpanded: boolean;
  dragDisabled: boolean;
  repulsionOffset: Position;
  onBringToFront: () => void;
  onToggleExpanded: () => void;
  onPositionUpdate: (position: Position) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  setRootRef?: (el: HTMLDivElement | null) => void;
}

/**
 * SV-1 and its slides on the desk. Pressing an envelope (or SV-1) expands
 * the item: the lazy viewer lifts a copy of SV-1 and the heap off the desk
 * into the viewport, and lays them back down when the item collapses.
 */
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
  setRootRef,
}: FunProjectGroupProps) => {
  const { layout } = useCanvasEnvironment();
  const deskRef = useRef<HTMLDivElement | null>(null);
  const pressedIndexRef = useRef<number | null>(null);
  const [openIndex, setOpenIndex] = useState(0);
  const [isViewerMounted, setViewerMounted] = useState(false);
  const [isLifted, setLifted] = useState(false);

  useEffect(() => {
    if (isExpanded) {
      setViewerMounted(true);
    }
  }, [isExpanded]);

  const openAt = useCallback(
    (index: number) => {
      setOpenIndex(index);
      if (!isExpanded) {
        onToggleExpanded();
      }
    },
    [isExpanded, onToggleExpanded]
  );

  const handleToggle = useCallback(() => {
    if (isExpanded) {
      onToggleExpanded();
      return;
    }
    openAt(pressedIndexRef.current ?? 0);
  }, [isExpanded, onToggleExpanded, openAt]);

  const togglePress = useTogglePress(handleToggle);
  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const envelope = (event.target as Element).closest<HTMLElement>(
        "[data-sv1-envelope]"
      );
      pressedIndexRef.current = envelope
        ? Number(envelope.dataset.sv1Envelope)
        : null;
      // Preload the viewer as soon as a press might open it.
      loadViewer();
      togglePress.onPointerDown(event);
    },
    [togglePress]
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

  const itemCount = item.card.content.items.length;
  const frame = useMemo(() => getDeskFrame(itemCount), [itemCount]);
  const getDesk = useCallback((): DeskFrame | null => {
    const desk = deskRef.current;
    if (!desk) {
      return null;
    }
    const rect = desk.getBoundingClientRect();
    if (rect.width <= 0) {
      return null;
    }
    // The frame holds the heap too; the viewer starts from SV-1's top left.
    const deskScale = rect.width / frame.width;
    return {
      origin: {
        x: rect.left + frame.device.x * deskScale,
        y: rect.top + frame.device.y * deskScale,
      },
      scale: deskScale,
    };
  }, [frame]);

  const handleShown = useCallback(() => setLifted(true), []);
  const handleClosed = useCallback(() => {
    setLifted(false);
    setViewerMounted(false);
  }, []);
  const preload = useCallback(() => {
    loadViewer();
  }, []);

  return (
    <motion.div
      animate={{
        x: repulsionOffset.x,
        y: repulsionOffset.y,
      }}
      className={tw(
        "absolute top-0 left-0 will-change-transform",
        "select-none",
        !dragDisabled && "cursor-grab",
        isDragging && "cursor-grabbing"
      )}
      data-expanded={isExpanded}
      data-fun-stack-id={item.id}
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
        {layout.compact ? (
          <FunProjectList
            content={item.card.content}
            width={item.card.size.width ?? SV1_SIZE.width}
          />
        ) : (
          // Not a button itself: each envelope is one, for the keyboard.
          <div
            className="absolute top-0 left-0"
            data-expanded={isExpanded}
            onPointerCancel={togglePress.onPointerCancel}
            onPointerDown={handlePointerDown}
            onPointerEnter={preload}
            onPointerUp={togglePress.onPointerUp}
            ref={deskRef}
            style={{
              height: frame.height,
              pointerEvents: "auto",
              width: frame.width,
            }}
          >
            <FunProjectCard
              content={item.card.content}
              lifted={isLifted}
              onOpen={openAt}
            />
          </div>
        )}
      </motion.div>
      {isViewerMounted ? (
        <Suspense fallback={null}>
          <Sv1Viewer
            getDesk={getDesk}
            initialIndex={openIndex}
            items={item.card.content.items}
            onClosed={handleClosed}
            onRequestClose={onToggleExpanded}
            onShown={handleShown}
            open={isExpanded}
          />
        </Suspense>
      ) : null}
    </motion.div>
  );
};
