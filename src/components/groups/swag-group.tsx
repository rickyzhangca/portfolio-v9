import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import {
  type FocusEvent as ReactFocusEvent,
  lazy,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { RenderCard } from "@/cards/render-card";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LampSprite } from "@/components/lighting/lamp-sprite";
import { fanConfigAtom } from "@/context/atoms";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { whenPageIdle } from "@/hooks/page-idle";
import { useDraggable } from "@/hooks/use-draggable";
import { useTogglePress } from "@/hooks/use-toggle-press";
import {
  KEEP_TRANSFORM_ON_MAIN_THREAD,
  REPULSION_TRANSITION,
  SPRING_PRESETS,
  TRANSITIONS,
} from "@/lib/animation";
import { getSwagPosition } from "@/lib/card-layout";
import type {
  SwagHoverRippleOptions,
  SwagPhysicsOffset,
  SwagPoint,
} from "@/lib/swag-physics";
import type { SwagPhysicsWorkerResponse } from "@/lib/swag-physics.worker";
import { tw } from "@/lib/utils";
import type { CanvasSwagStackItem, Position, SwagItem } from "@/types/canvas";
import { SwagImageButton } from "./swag-image";

const COLLAPSED_VISIBLE_COUNT = 6;
/**
 * Hidden stickers sit centered inside the 180x180 blue sticky note (90x90 at
 * scale 0.6 -> [45..135]), completely occluded by the opaque cover instead of
 * poking out of COLLAPSED_POSITIONS[5] (120, 100).
 */
const HIDDEN_STACK_ORIGIN = { rotate: 0, x: 45, y: 45 } as const;
/** Strict row-by-row and item-by-item stagger shared across every visible row. */
const SWAG_BASE_DELAY_S = 0.02;
const SWAG_OPEN_COL_STEP_S = 0.018;
const SWAG_OPEN_ROW_STEP_S = 0.055;
/** Delay fade-in past the exit bottleneck so lower rows clear upper rows before becoming opaque. */
const SWAG_OPEN_FADE_BASE_S = 0.05;
const SWAG_OPEN_FADE_ROW_STEP_S = 0.018;
/** Reverse bottom-right to top-left stagger for visible rows on close. */
const SWAG_CLOSE_COL_STEP_S = 0.01;
const SWAG_CLOSE_ROW_STEP_S = 0.032;
const SWAG_MAX_VISIBLE_ROW = 6;
/** Fade hidden stickers only once they are tucked behind the opaque cover. */
const SWAG_HIDDEN_FADE_DELAY_S = 0.26;
export const SWAG_RETURN_MS = 620;
/** Time for every visible row's open stagger to land before switching to hover springs. */
const SWAG_OPEN_SETTLE_MS = 1080;
/** Maximum finger travel (px) for a touch gesture on a sticker to count as a tap. */
const TOUCH_TAP_SLOP_PX = 10;
/** Pre-mount below-fold shadow canvases slightly before they enter the viewport. */
const BELOW_FOLD_ROOT_MARGIN = "250px";

interface ActiveSwagLabel {
  anchor: HTMLButtonElement;
  pointer: Position | null;
  swag: SwagItem;
}

const SWAG_OPEN_MOVE = {
  type: "spring",
  stiffness: 320,
  damping: 34,
  mass: 1,
} as const;
const SWAG_CLOSE_MOVE = {
  type: "spring",
  stiffness: 380,
  damping: 38,
  mass: 1,
} as const;
const SWAG_RIPPLE_MOVE = {
  type: "spring",
  stiffness: 320,
  damping: 28,
  mass: 0.85,
} as const;

type ComputeHoverRipple = (
  positions: readonly SwagPoint[],
  hoveredIndex: number | null,
  options?: SwagHoverRippleOptions
) => Map<number, SwagPhysicsOffset>;

const loadSwagPhysics = () =>
  import("@/lib/swag-physics").then((module) => module.computeHoverRipple);

// Collapsed positions for swag items (stacked under cover)
const COLLAPSED_POSITIONS = [
  { x: 30, y: -40, rotate: 10 },
  { x: 60, y: -40, rotate: 0 },
  { x: 120, y: -20, rotate: -5 },
  { x: 140, y: 20, rotate: 5 },
  { x: 130, y: 60, rotate: -3 },
  { x: 120, y: 100, rotate: 3 },
];

// Tooltip positioning only matters once someone hovers or taps a swag item, so
// it stays out of the initial canvas bundle and is fetched once the first view
// has loaded, or when the collection opens before that.
const loadSwagLabel = () =>
  import("./swag-label").then((module) => ({ default: module.SwagLabel }));
const SwagLabel = lazy(loadSwagLabel);

interface SwagGroupProps {
  item: CanvasSwagStackItem;
  scale: number;
  isExpanded: boolean;
  dragDisabled: boolean;
  repulsionOffset: Position;
  onBringToFront: () => void;
  onToggleExpanded: () => void;
  onPositionUpdate: (position: Position) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onCardHeightMeasured?: (cardId: string, height: number) => void;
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
  const [measuredHeight, setMeasuredHeight] = useState<number | undefined>(
    item.cover.size.height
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
  // Preload the shared tooltip chunk on idle (or immediately on expand) so
  // stickers stay plain buttons without suspending when first interacted with.
  const [labelsReady, setLabelsReady] = useState(false);

  useEffect(() => {
    if (!isExpanded || labelsReady) {
      return;
    }
    let active = true;
    loadSwagLabel().then(() => {
      if (active) {
        setLabelsReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [isExpanded, labelsReady]);

  useEffect(() => {
    if (labelsReady) {
      return;
    }
    let active = true;
    whenPageIdle()
      .then(loadSwagLabel)
      .then(() => {
        if (active) {
          setLabelsReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [labelsReady]);

  const [activeLabel, setActiveLabel] = useState<ActiveSwagLabel | null>(null);
  if (!isExpanded && activeLabel !== null) {
    setActiveLabel(null);
  }
  const isTouchPressRef = useRef(false);
  const touchOriginRef = useRef<Position | null>(null);
  const ignoreNextClickButtonRef = useRef<HTMLButtonElement | null>(null);

  const itemsContainerRef = useRef<HTMLDivElement | null>(null);
  const [visibleBelowFold, setVisibleBelowFold] = useState<ReadonlySet<number>>(
    () => new Set()
  );
  if (!isExpanded && visibleBelowFold.size > 0) {
    setVisibleBelowFold(new Set());
  }

  const fanConfig = useAtomValue(fanConfigAtom);
  const { layout } = useCanvasEnvironment();
  const swagLayout = layout.swag;
  const isDesktop = !layout.compact;

  const cardWithSize = useMemo(
    () => ({
      ...item.cover,
      size: {
        ...item.cover.size,
        height: measuredHeight ?? item.cover.size.height,
      },
    }),
    [item.cover, measuredHeight]
  );

  const coverWidth = cardWithSize.size.width ?? 240;
  const swagCount = item.swags.length;

  // Desktop-only PBD relaxation + hover ripple load after page idle (or on
  // first expand if opened earlier) to keep initial JS and first paint clean.
  const [physicsReady, setPhysicsReady] = useState(isExpanded && isDesktop);
  if (isExpanded && isDesktop && !physicsReady) {
    setPhysicsReady(true);
  }

  useEffect(() => {
    if (!isDesktop || physicsReady) {
      return;
    }
    let active = true;
    whenPageIdle().then(() => {
      if (active) {
        setPhysicsReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [isDesktop, physicsReady]);

  const [computeRipple, setComputeRipple] = useState<ComputeHoverRipple | null>(
    null
  );
  useEffect(() => {
    if (!(physicsReady && isDesktop) || computeRipple !== null) {
      return;
    }
    let active = true;
    loadSwagPhysics().then((fn) => {
      if (active) {
        setComputeRipple(() => fn);
      }
    });
    return () => {
      active = false;
    };
  }, [computeRipple, isDesktop, physicsReady]);

  const physicsKey = [
    swagCount,
    coverWidth,
    fanConfig.arcStepPx,
    fanConfig.expandGapPx,
    fanConfig.expandRowGapPx,
    fanConfig.rotateStepDeg,
    swagLayout.columns,
    swagLayout.expandedScale,
    swagLayout.imageHeight,
    swagLayout.itemSize,
  ].join(":");

  const [relaxedState, setRelaxedState] = useState<{
    key: string;
    offsets: readonly SwagPhysicsOffset[];
  } | null>(null);

  useEffect(() => {
    if (
      !(physicsReady && isDesktop) ||
      swagCount <= 1 ||
      typeof Worker === "undefined"
    ) {
      return;
    }
    let active = true;
    let worker: Worker | null = null;
    try {
      worker = new Worker(
        new URL("../../lib/swag-physics.worker.ts", import.meta.url),
        { type: "module" }
      );
    } catch {
      return;
    }

    const terminateWorker = () => {
      worker?.terminate();
      worker = null;
    };

    worker.onmessage = (event: MessageEvent<SwagPhysicsWorkerResponse>) => {
      if (active && Array.isArray(event.data?.offsets)) {
        setRelaxedState({
          key: physicsKey,
          offsets: event.data.offsets,
        });
      }
      terminateWorker();
    };

    worker.onerror = () => {
      terminateWorker();
    };

    worker.postMessage({
      count: swagCount,
      coverWidth,
      fanConfig,
      swagLayout,
    });

    return () => {
      active = false;
      terminateWorker();
    };
  }, [
    coverWidth,
    fanConfig,
    isDesktop,
    physicsKey,
    physicsReady,
    swagCount,
    swagLayout,
  ]);

  // Freeze the relaxed offset set when a collection opens so a late-arriving
  // worker result never shifts already-expanded stickers or restarts openDelay.
  const [openRelaxedSnapshot, setOpenRelaxedSnapshot] = useState<{
    key: string;
    offsets: readonly SwagPhysicsOffset[] | null;
  } | null>(() =>
    isExpanded && isDesktop ? { key: physicsKey, offsets: null } : null
  );
  const [snapshotForExpanded, setSnapshotForExpanded] = useState(isExpanded);
  if (snapshotForExpanded !== isExpanded) {
    setSnapshotForExpanded(isExpanded);
    if (isExpanded && isDesktop) {
      setOpenRelaxedSnapshot({
        key: physicsKey,
        offsets: relaxedState?.key === physicsKey ? relaxedState.offsets : null,
      });
    } else {
      setOpenRelaxedSnapshot(null);
    }
  }

  const activeRelaxedOffsets = (() => {
    if (!isDesktop) {
      return null;
    }
    if (isExpanded && openRelaxedSnapshot?.key === physicsKey) {
      return openRelaxedSnapshot.offsets;
    }
    return relaxedState?.key === physicsKey ? relaxedState.offsets : null;
  })();

  const expandedPositions = useMemo(() => {
    const positions: Array<{ rotate: number; x: number; y: number }> = [];
    for (let index = 0; index < swagCount; index += 1) {
      const base = getSwagPosition(index, coverWidth, fanConfig, swagLayout);
      const relaxed = activeRelaxedOffsets?.[index];
      positions.push(
        relaxed
          ? {
              rotate: base.rotate + relaxed.dRotate,
              x: base.x + relaxed.dx,
              y: base.y + relaxed.dy,
            }
          : base
      );
    }
    return positions;
  }, [activeRelaxedOffsets, coverWidth, fanConfig, swagCount, swagLayout]);

  const [isOpenSettled, setIsOpenSettled] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  if (!isExpanded && hoveredIndex !== null) {
    setHoveredIndex(null);
  }
  if (!isExpanded && isOpenSettled) {
    setIsOpenSettled(false);
  }

  useEffect(() => {
    if (!(isExpanded && isDesktop)) {
      return;
    }
    const timer = setTimeout(() => setIsOpenSettled(true), SWAG_OPEN_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [isDesktop, isExpanded]);

  const hoverRipples = useMemo(() => {
    if (
      !(isExpanded && isOpenSettled && isDesktop) ||
      hoveredIndex === null ||
      computeRipple === null
    ) {
      return null;
    }
    return computeRipple(expandedPositions, hoveredIndex);
  }, [
    computeRipple,
    expandedPositions,
    hoveredIndex,
    isDesktop,
    isExpanded,
    isOpenSettled,
  ]);

  const handleSwagPointerEnter = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const rawIndex = event.currentTarget.dataset.swagIndex;
      if (rawIndex === undefined) {
        return;
      }
      const parsed = Number(rawIndex);
      if (Number.isInteger(parsed)) {
        setHoveredIndex(parsed);
      }
    },
    []
  );

  const handleSwagPointerLeave = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const rawIndex = event.currentTarget.dataset.swagIndex;
      if (rawIndex === undefined) {
        return;
      }
      const parsed = Number(rawIndex);
      setHoveredIndex((current) => (current === parsed ? null : current));
    },
    []
  );

  const getSwagFromButton = useCallback(
    (button: HTMLButtonElement): SwagItem | null => {
      const rawIndex =
        button.closest<HTMLElement>("[data-swag-index]")?.dataset.swagIndex;
      if (rawIndex === undefined) {
        return null;
      }
      const parsed = Number(rawIndex);
      if (!Number.isInteger(parsed)) {
        return null;
      }
      return item.swags[parsed] ?? null;
    },
    [item.swags]
  );

  const handleCloseLabel = useCallback(() => {
    setActiveLabel(null);
  }, []);

  const handleLabelPointerEnter = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!isExpanded || event.pointerType !== "mouse") {
        return;
      }
      const button = event.currentTarget;
      const swag = getSwagFromButton(button);
      if (swag) {
        setActiveLabel({
          anchor: button,
          pointer: { x: event.clientX, y: event.clientY },
          swag,
        });
      }
    },
    [getSwagFromButton, isExpanded]
  );

  const handleLabelPointerLeave = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const button = event.currentTarget;
      setActiveLabel((current) =>
        current?.anchor === button ? null : current
      );
    },
    []
  );

  const handleLabelFocus = useCallback(
    (event: ReactFocusEvent<HTMLButtonElement>) => {
      const button = event.currentTarget;
      if (
        !isExpanded ||
        isTouchPressRef.current ||
        ignoreNextClickButtonRef.current === button
      ) {
        return;
      }
      const swag = getSwagFromButton(button);
      if (swag) {
        setActiveLabel({ anchor: button, pointer: null, swag });
      }
    },
    [getSwagFromButton, isExpanded]
  );

  const handleLabelBlur = useCallback(
    (event: ReactFocusEvent<HTMLButtonElement>) => {
      const button = event.currentTarget;
      setActiveLabel((current) =>
        current?.anchor === button ? null : current
      );
    },
    []
  );

  const handleLabelPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      ignoreNextClickButtonRef.current = null;
      if (event.pointerType === "mouse") {
        isTouchPressRef.current = false;
        touchOriginRef.current = null;
      } else {
        isTouchPressRef.current = true;
        touchOriginRef.current = { x: event.clientX, y: event.clientY };
      }
    },
    []
  );

  const handleLabelPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === "mouse") {
        return;
      }
      const origin = touchOriginRef.current;
      isTouchPressRef.current = false;
      touchOriginRef.current = null;
      if (
        origin &&
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) >
          TOUCH_TAP_SLOP_PX
      ) {
        return;
      }
      if (!isExpanded) {
        return;
      }
      const button = event.currentTarget;
      const swag = getSwagFromButton(button);
      if (!swag) {
        return;
      }
      ignoreNextClickButtonRef.current = button;
      setActiveLabel((current) =>
        current?.anchor === button
          ? null
          : { anchor: button, pointer: null, swag }
      );
    },
    [getSwagFromButton, isExpanded]
  );

  const handleLabelPointerCancel = useCallback(() => {
    isTouchPressRef.current = false;
    touchOriginRef.current = null;
  }, []);

  const handleLabelClick = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (ignoreNextClickButtonRef.current === event.currentTarget) {
        ignoreNextClickButtonRef.current = null;
        return;
      }
      ignoreNextClickButtonRef.current = null;
      setActiveLabel(null);
    },
    []
  );

  const handleLabelKeyDown = useCallback(() => {
    ignoreNextClickButtonRef.current = null;
  }, []);

  useEffect(() => {
    const aboveFoldCount = (SWAG_MAX_VISIBLE_ROW + 1) * swagLayout.columns;
    if (
      !isExpanded ||
      swagCount <= aboveFoldCount ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const container = itemsContainerRef.current;
    if (!container) {
      return;
    }
    const nodes = container.querySelectorAll<HTMLElement>(
      "[data-swag-below-fold]"
    );
    if (nodes.length === 0) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const newlyVisible: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }
          const rawIndex = (entry.target as HTMLElement).dataset.swagIndex;
          if (rawIndex === undefined) {
            continue;
          }
          const parsed = Number(rawIndex);
          if (Number.isInteger(parsed)) {
            newlyVisible.push(parsed);
            observer.unobserve(entry.target);
          }
        }
        if (newlyVisible.length === 0) {
          return;
        }
        setVisibleBelowFold((current) => {
          let changed = false;
          for (const idx of newlyVisible) {
            if (!current.has(idx)) {
              changed = true;
              break;
            }
          }
          if (!changed) {
            return current;
          }
          const next = new Set(current);
          for (const idx of newlyVisible) {
            next.add(idx);
          }
          return next;
        });
      },
      { rootMargin: BELOW_FOLD_ROOT_MARGIN }
    );
    for (const node of nodes) {
      observer.observe(node);
    }
    return () => {
      observer.disconnect();
    };
  }, [isExpanded, swagCount, swagLayout.columns]);

  const getSwagOffset = useCallback(
    (index: number) => {
      const expanded =
        expandedPositions[index] ??
        getSwagPosition(index, coverWidth, fanConfig, swagLayout);

      // Collapsed position: first 6 peek out around the cover; the rest stack
      // centered completely behind the opaque cover.
      const collapsedPos =
        index < COLLAPSED_VISIBLE_COUNT
          ? COLLAPSED_POSITIONS[index]
          : HIDDEN_STACK_ORIGIN;

      return {
        expandedX: expanded.x,
        expandedY: expanded.y,
        collapsedX: collapsedPos.x,
        collapsedY: collapsedPos.y,
        collapsedRotate: collapsedPos.rotate,
        fanRotate: expanded.rotate,
      };
    },
    [coverWidth, expandedPositions, fanConfig, swagLayout]
  );

  const togglePress = useTogglePress(onToggleExpanded);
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
        onCardHeightMeasured?.(item.cover.id, height);
      }
    },
    [measuredHeight, onCardHeightMeasured, item.cover.id]
  );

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
        {/* Cover card */}
        <motion.div
          animate={{
            opacity: 1,
            scale: 1,
            rotate: 0,
          }}
          aria-expanded={isExpanded}
          aria-label="Toggle swag collection"
          className="absolute top-0 left-0"
          // The scene's entrance moves the whole item; see canvas-item.
          initial={false}
          {...togglePress}
          role="button"
          style={{
            pointerEvents: "auto",
            zIndex: item.swags.length,
          }}
          tabIndex={0}
        >
          <RenderCard
            card={cardWithSize}
            isExpanded={isExpanded}
            onMeasure={handleCardMeasure}
          />
        </motion.div>

        {/* Swag items in grid: every visible row shares one unified tuck/fan motion from behind the cover */}
        {item.swags.map((swag, index) => {
          const isHiddenWhenCollapsed = index >= COLLAPSED_VISIBLE_COUNT;
          if (!(isExpanded || retainExpandedSwags) && isHiddenWhenCollapsed) {
            return null;
          }

          const offset = getSwagOffset(index);
          const col = index % swagLayout.columns;
          const row = Math.floor(index / swagLayout.columns);
          // Rows well below the fold stay below the viewport instead of
          // pouring through the visible rows under the sticky note.
          const isFarBelowFold = row > SWAG_MAX_VISIBLE_ROW;
          const openDelay =
            SWAG_BASE_DELAY_S +
            Math.min(row, SWAG_MAX_VISIBLE_ROW) * SWAG_OPEN_ROW_STEP_S +
            col * SWAG_OPEN_COL_STEP_S;
          const openOpacityDelay = isFarBelowFold
            ? SWAG_BASE_DELAY_S + SWAG_MAX_VISIBLE_ROW * SWAG_OPEN_ROW_STEP_S
            : openDelay +
              SWAG_OPEN_FADE_BASE_S +
              row * SWAG_OPEN_FADE_ROW_STEP_S;
          const lastRow = Math.floor(
            Math.max(item.swags.length - 1, 0) / swagLayout.columns
          );
          const maxCloseRow = Math.min(SWAG_MAX_VISIBLE_ROW, lastRow);
          const reverseRow = Math.max(0, maxCloseRow - row);
          const reverseCol = Math.max(0, swagLayout.columns - 1 - col);
          const closeDelay = isFarBelowFold
            ? 0
            : reverseRow * SWAG_CLOSE_ROW_STEP_S +
              reverseCol * SWAG_CLOSE_COL_STEP_S;

          const openInitial = (() => {
            if (!(isExpanded && isHiddenWhenCollapsed)) {
              return false as const;
            }
            if (isFarBelowFold) {
              return {
                opacity: 0,
                rotate: offset.fanRotate,
                scale: swagLayout.expandedScale * 0.92,
                x: offset.expandedX,
                y: offset.expandedY,
              };
            }
            return {
              opacity: 0,
              rotate: offset.collapsedRotate,
              scale: 0.6,
              x: offset.collapsedX,
              y: offset.collapsedY,
            };
          })();

          const closePose = isFarBelowFold
            ? {
                rotate: offset.fanRotate,
                scale: swagLayout.expandedScale * 0.9,
                x: offset.expandedX,
                y: offset.expandedY,
              }
            : {
                rotate: offset.collapsedRotate,
                scale: 0.6,
                x: offset.collapsedX,
                y: offset.collapsedY,
              };

          const closeTransition = isFarBelowFold
            ? {
                opacity: { duration: 0.14, ease: "easeOut" as const },
                scale: { duration: 0.14, ease: "easeOut" as const },
                x: { duration: 0.14, ease: "easeOut" as const },
                y: { duration: 0.14, ease: "easeOut" as const },
                rotate: { duration: 0.14, ease: "easeOut" as const },
              }
            : {
                opacity: {
                  duration: 0.08,
                  ease: "easeOut" as const,
                  delay: closeDelay + SWAG_HIDDEN_FADE_DELAY_S,
                },
                scale: { ...SWAG_CLOSE_MOVE, delay: closeDelay },
                x: { ...SWAG_CLOSE_MOVE, delay: closeDelay },
                y: { ...SWAG_CLOSE_MOVE, delay: closeDelay },
                rotate: { ...SWAG_CLOSE_MOVE, delay: closeDelay },
              };

          const ripple = hoverRipples?.get(index);
          const expandedX = offset.expandedX + (ripple?.dx ?? 0);
          const expandedY = offset.expandedY + (ripple?.dy ?? 0);
          const expandedRotate = offset.fanRotate + (ripple?.dRotate ?? 0);
          const enableHoverRipple = isExpanded && isOpenSettled && isDesktop;

          const openTransition = isOpenSettled
            ? {
                opacity: TRANSITIONS.opacity,
                scale: SWAG_RIPPLE_MOVE,
                x: SWAG_RIPPLE_MOVE,
                y: SWAG_RIPPLE_MOVE,
                rotate: SWAG_RIPPLE_MOVE,
              }
            : {
                opacity: isHiddenWhenCollapsed
                  ? {
                      duration: 0.2,
                      ease: "easeOut" as const,
                      delay: openOpacityDelay,
                    }
                  : TRANSITIONS.opacity,
                scale: { ...SWAG_OPEN_MOVE, delay: openDelay },
                x: { ...SWAG_OPEN_MOVE, delay: openDelay },
                y: { ...SWAG_OPEN_MOVE, delay: openDelay },
                rotate: { ...SWAG_OPEN_MOVE, delay: openDelay },
              };

          const shouldMountSprite =
            !isFarBelowFold ||
            typeof IntersectionObserver === "undefined" ||
            visibleBelowFold.has(index);

          return (
            <motion.div
              animate={{
                opacity: isExpanded || !isHiddenWhenCollapsed ? 1 : 0,
                scale: isExpanded ? swagLayout.expandedScale : closePose.scale,
                x: isExpanded ? expandedX : closePose.x,
                y: isExpanded ? expandedY : closePose.y,
                rotate: isExpanded ? expandedRotate : closePose.rotate,
              }}
              className="absolute top-0 left-0 origin-top-left will-change-transform"
              data-lamp-custom-shadow=""
              data-lamp-shadow={LAMP_LIFT.swag}
              data-swag-below-fold={isFarBelowFold ? "" : undefined}
              data-swag-index={index}
              initial={openInitial}
              key={swag.src}
              onPointerEnter={
                enableHoverRipple ? handleSwagPointerEnter : undefined
              }
              onPointerLeave={
                enableHoverRipple ? handleSwagPointerLeave : undefined
              }
              style={{
                width: swagLayout.itemSize,
                zIndex: item.swags.length - index - 1,
                pointerEvents: isExpanded ? "auto" : "none",
              }}
              transformTemplate={KEEP_TRANSFORM_ON_MAIN_THREAD}
              transition={isExpanded ? openTransition : closeTransition}
            >
              {shouldMountSprite ? <LampSprite outline="image" /> : null}
              <SwagImageButton
                labelReady={labelsReady}
                onBlur={handleLabelBlur}
                onClick={handleLabelClick}
                onFocus={handleLabelFocus}
                onKeyDown={handleLabelKeyDown}
                onPointerCancel={handleLabelPointerCancel}
                onPointerDown={handleLabelPointerDown}
                onPointerEnter={handleLabelPointerEnter}
                onPointerLeave={handleLabelPointerLeave}
                onPointerUp={handleLabelPointerUp}
                swag={swag}
              />
            </motion.div>
          );
        })}
        {activeLabel ? (
          <Suspense fallback={null}>
            <SwagLabel
              anchor={activeLabel.anchor}
              onClose={handleCloseLabel}
              pointer={activeLabel.pointer}
              swag={activeLabel.swag}
            />
          </Suspense>
        ) : null}
      </motion.div>
    </motion.div>
  );
};
