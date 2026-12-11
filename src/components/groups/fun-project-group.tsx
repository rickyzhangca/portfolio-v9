import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import {
  lazy,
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
import { PLANE_LAUNCH_HANDOFF_MS } from "@/lib/plane-flight";
import { tw } from "@/lib/utils";
import type { CanvasFunStackItem, Position } from "@/types/canvas";

const CONTENT_GAP = FUN_STACK_LAYOUT.contentGap;
const STAGGER_DELAY = 0.1;
const VERTICAL_GAP = FUN_STACK_LAYOUT.verticalGap;
const CONTENT_CARD_HEIGHT = FUN_STACK_LAYOUT.estimatedCardHeight;
const MEASUREMENT_SETTLE_MS = 120;
const COLD_MEASUREMENT_SETTLE_MS = 280;
const MEASUREMENT_MAX_WAIT_MS = 1500;
const loadMarkdownRenderer = () => import("../markdown-renderer");
const MarkdownRenderer = lazy(() =>
  loadMarkdownRenderer().then((module) => ({
    default: module.MarkdownRenderer,
  }))
);

const ProjectDescription = ({
  content,
  index,
  onReady,
}: {
  content: string;
  index: number;
  onReady: (index: number) => void;
}) => {
  useEffect(() => onReady(index), [index, onReady]);
  return <MarkdownRenderer content={content} />;
};

interface FunProjectGroupProps {
  dragDisabled: boolean;
  isExpanded: boolean;
  item: CanvasFunStackItem;
  onBringToFront: () => void;
  onCardHeightMeasured?: (cardId: string, height: number) => void;
  onContentLayoutMeasured?: (height: number) => void;
  onDragEnd?: () => void;
  onDragStart?: () => void;
  onPositionUpdate: (position: Position) => void;
  onToggleExpanded: () => void;
  repulsionOffset: Position;
  scale: number;
  setRootRef?: (el: HTMLDivElement | null) => void;
}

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
  const [contentCardHeights, setContentCardHeights] = useState<
    Record<number, number>
  >({});
  const [isContentLayoutReady, setIsContentLayoutReady] = useState(false);
  const [hasCompletedFirstExpand, setHasCompletedFirstExpand] = useState(false);
  const [readyDescriptions, setReadyDescriptions] = useState<Set<number>>(
    () => new Set()
  );
  const contentCardElementsRef = useRef(new Map<number, HTMLDivElement>());
  const contentCardRefCallbacksRef = useRef(
    new Map<number, (el: HTMLDivElement | null) => void>()
  );
  const measurementSettleTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const measurementMaxWaitTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);

  const hasPrewarmedMarkdownRef = useRef(false);
  const [planeLaunchTick, setPlaneLaunchTick] = useState(0);
  const launchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPlaneEntry = item.card.content.entry === "plane";

  const clearLaunchTimeout = useCallback(() => {
    if (launchTimeoutRef.current !== null) {
      clearTimeout(launchTimeoutRef.current);
      launchTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => clearLaunchTimeout, [clearLaunchTimeout]);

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

  const openFirstStation = useCallback(() => {
    const trigger = cardButtonRef.current;
    if (!(openMossWorld && trigger)) {
      return;
    }
    const openNow = () => {
      const rect = trigger.getBoundingClientRect();
      openMossWorld(
        0,
        {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        },
        null,
        trigger
      );
    };
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!isPlaneEntry || reduced) {
      openNow();
      return;
    }
    if (launchTimeoutRef.current !== null) {
      return;
    }
    warmMossWorld();
    setPlaneLaunchTick((count) => count + 1);
    launchTimeoutRef.current = setTimeout(() => {
      launchTimeoutRef.current = null;
      openNow();
    }, PLANE_LAUNCH_HANDOFF_MS);
  }, [isPlaneEntry, openMossWorld]);

  const handleSelectProject = useCallback(
    (
      index: number,
      origin: { x: number; y: number },
      keycapRect: DOMRect,
      trigger: HTMLElement
    ) => {
      openMossWorld?.(
        index,
        origin,
        keycapRect,
        cardButtonRef.current ?? trigger
      );
    },
    [openMossWorld]
  );

  const togglePress = useTogglePress(
    openMossWorld ? openFirstStation : onToggleExpanded
  );
  const handleCardPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (
        openMossWorld &&
        event.target instanceof Element &&
        event.target.closest("[data-keycap-index]")
      ) {
        return;
      }
      togglePress.onPointerDown(event);
    },
    [openMossWorld, togglePress]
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

  const handleCardMeasure = useCallback(
    (height: number) => {
      if (measuredHeight !== height) {
        setMeasuredHeight(height);
        onCardHeightMeasured?.(item.card.id, height);
      }
    },
    [measuredHeight, onCardHeightMeasured, item.card.id]
  );

  const handleContentCardMeasure = useCallback(
    (index: number, height: number) => {
      if (height <= 0) {
        return;
      }

      setContentCardHeights((prev) => {
        if (prev[index] === height) {
          return prev; // Prevent unnecessary re-renders
        }
        return { ...prev, [index]: height };
      });
    },
    []
  );

  const getContentCardRefCallback = useCallback(
    (index: number) => {
      let callback = contentCardRefCallbacksRef.current.get(index);
      if (!callback) {
        callback = (el: HTMLDivElement | null) => {
          if (el) {
            contentCardElementsRef.current.set(index, el);
            // Layout pixels, unaffected by the entrance scale or canvas transform.
            const initialHeight = el.offsetHeight;
            handleContentCardMeasure(index, initialHeight);
          } else {
            contentCardElementsRef.current.delete(index);
          }
        };
        contentCardRefCallbacksRef.current.set(index, callback);
      }
      return callback;
    },
    [handleContentCardMeasure]
  );

  const handleDescriptionReady = useCallback((index: number) => {
    setReadyDescriptions((previous) =>
      previous.has(index) ? previous : new Set([...previous, index])
    );
  }, []);

  const clearMeasurementTimeouts = useCallback(() => {
    if (measurementSettleTimeoutRef.current) {
      clearTimeout(measurementSettleTimeoutRef.current);
      measurementSettleTimeoutRef.current = null;
    }

    if (measurementMaxWaitTimeoutRef.current) {
      clearTimeout(measurementMaxWaitTimeoutRef.current);
      measurementMaxWaitTimeoutRef.current = null;
    }
  }, []);

  const prewarmMarkdownRenderer = useCallback(() => {
    // biome-ignore lint/suspicious/noUnnecessaryConditions: Biome narrows the ref's initial false, but loading flips it
    if (hasPrewarmedMarkdownRef.current) {
      return;
    }
    hasPrewarmedMarkdownRef.current = true;
    loadMarkdownRenderer();
  }, []);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let idleId: number | null = null;

    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(() => {
        prewarmMarkdownRenderer();
      });
    } else {
      timeoutId = setTimeout(() => {
        prewarmMarkdownRenderer();
      }, 200);
    }

    return () => {
      if (idleId !== null && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [prewarmMarkdownRenderer]);

  useEffect(() => {
    if (!isExpanded) {
      clearMeasurementTimeouts();
      setIsContentLayoutReady(false);
      return;
    }

    const observers = new Map<number, ResizeObserver>();
    for (const [index, element] of contentCardElementsRef.current.entries()) {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const height =
            entry.borderBoxSize && entry.borderBoxSize.length > 0
              ? entry.borderBoxSize[0].blockSize
              : element.offsetHeight;
          handleContentCardMeasure(index, height);
        }
      });
      observer.observe(element);
      observers.set(index, observer);
    }

    return () => {
      for (const observer of observers.values()) {
        observer.disconnect();
      }
    };
  }, [clearMeasurementTimeouts, isExpanded, handleContentCardMeasure]);

  useEffect(() => {
    if (!isExpanded) {
      return;
    }

    setIsContentLayoutReady(false);
    clearMeasurementTimeouts();
    measurementMaxWaitTimeoutRef.current = setTimeout(() => {
      setIsContentLayoutReady(true);
    }, MEASUREMENT_MAX_WAIT_MS);

    return clearMeasurementTimeouts;
  }, [clearMeasurementTimeouts, isExpanded]);

  const contentCardOffsets = useMemo(() => {
    let offsetY = 0;
    return item.card.content.items.map((_, index) => {
      const currentOffset = offsetY;
      const cardHeight = contentCardHeights[index] ?? CONTENT_CARD_HEIGHT;
      offsetY += cardHeight + VERTICAL_GAP;
      return currentOffset;
    });
  }, [item.card.content.items, contentCardHeights]);

  const allContentCardsMeasured = useMemo(
    () =>
      item.card.content.items.every(
        (_, index) =>
          (contentCardHeights[index] ?? 0) > 0 && readyDescriptions.has(index)
      ),
    [item.card.content.items, contentCardHeights, readyDescriptions]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: Restart the settling window on every height change, even after all cards have a measurement.
  useEffect(() => {
    if (!isExpanded || isContentLayoutReady || !allContentCardsMeasured) {
      return;
    }

    const settleDelay = hasCompletedFirstExpand
      ? MEASUREMENT_SETTLE_MS
      : COLD_MEASUREMENT_SETTLE_MS;

    if (measurementSettleTimeoutRef.current) {
      clearTimeout(measurementSettleTimeoutRef.current);
    }
    measurementSettleTimeoutRef.current = setTimeout(() => {
      setIsContentLayoutReady(true);
      if (!hasCompletedFirstExpand) {
        setHasCompletedFirstExpand(true);
      }
    }, settleDelay);
    return () => {
      if (measurementSettleTimeoutRef.current !== null) {
        clearTimeout(measurementSettleTimeoutRef.current);
        measurementSettleTimeoutRef.current = null;
      }
    };
  }, [
    allContentCardsMeasured,
    contentCardHeights,
    hasCompletedFirstExpand,
    isContentLayoutReady,
    isExpanded,
  ]);

  useEffect(() => {
    if (!(isExpanded && isContentLayoutReady && allContentCardsMeasured)) {
      return;
    }
    const lastIndex = item.card.content.items.length - 1;
    const height =
      lastIndex < 0
        ? 0
        : contentCardOffsets[lastIndex] + contentCardHeights[lastIndex];
    const timeout = setTimeout(
      () => onContentLayoutMeasured?.(height),
      MEASUREMENT_SETTLE_MS
    );
    return () => clearTimeout(timeout);
  }, [
    allContentCardsMeasured,
    contentCardHeights,
    contentCardOffsets,
    isContentLayoutReady,
    isExpanded,
    item.card.content.items.length,
    onContentLayoutMeasured,
  ]);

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
              const offsetY = contentCardOffsets[index] ?? 0;
              const offsetX = cardWidth + CONTENT_GAP;
              const shouldAnimateContent = isExpanded && isContentLayoutReady;

              return (
                <motion.div
                  animate={{
                    opacity: shouldAnimateContent ? 1 : 0,
                    scale: shouldAnimateContent ? 1 : 0.8,
                    x: offsetX,
                    y: offsetY,
                  }}
                  className="absolute top-0 left-0 origin-top-left will-change-transform"
                  data-fun-content-card-index={index}
                  // Under the lamp the details lie on the desk like cards.
                  data-lamp-shadow={isLampOn ? LAMP_LIFT.card : undefined}
                  initial={false}
                  key={funItem.title}
                  style={{
                    zIndex: item.card.content.items.length - index - 1,
                    pointerEvents: shouldAnimateContent ? "auto" : "none",
                    visibility: shouldAnimateContent ? "visible" : "hidden",
                  }}
                  transition={
                    shouldAnimateContent
                      ? {
                          ...SPRING_PRESETS.snappy,
                          delay: index * STAGGER_DELAY,
                          opacity: {
                            ...SPRING_PRESETS.snappy,
                            delay: index * STAGGER_DELAY * 1.2,
                          },
                        }
                      : TRANSITIONS.none
                  }
                >
                  <LampSprite outline="box" />
                  <div
                    className="bg-background2 outline-border flex flex-col gap-5 rounded-3xl p-6 outline"
                    ref={getContentCardRefCallback(index)}
                    style={{ width: contentWidth }}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2">
                        <img
                          alt={funItem.title}
                          height={36}
                          src={funItem.icon}
                          width={40}
                        />
                        <span className="text-xl font-semibold">
                          {funItem.title}
                        </span>
                      </div>
                      <span
                        className={tw(
                          "inline-block rounded-full px-2.5 py-1 text-xs font-medium outline",
                          funItem.status === "Active" &&
                            "bg-green-500/10 text-[color-mix(in_oklab,var(--color-green-700),var(--color-emerald-300)_var(--night-ink-amount))] outline-[color-mix(in_oklab,color-mix(in_oklab,var(--color-green-700)_30%,transparent),color-mix(in_oklab,var(--color-emerald-400)_30%,transparent)_var(--night-amount))]",
                          funItem.status === "Maintaining" &&
                            "bg-blue-500/10 text-[color-mix(in_oklab,var(--color-blue-700),var(--color-sky-300)_var(--night-ink-amount))] outline-[color-mix(in_oklab,color-mix(in_oklab,var(--color-blue-700)_30%,transparent),color-mix(in_oklab,var(--color-sky-400)_30%,transparent)_var(--night-amount))]",
                          funItem.status === "Archived" &&
                            "bg-gray-500/10 text-[color-mix(in_oklab,var(--color-gray-700),var(--color-slate-300)_var(--night-ink-amount))] outline-[color-mix(in_oklab,color-mix(in_oklab,var(--color-gray-700)_30%,transparent),color-mix(in_oklab,var(--color-slate-400)_30%,transparent)_var(--night-amount))]"
                        )}
                      >
                        {funItem.status}
                      </span>
                    </div>

                    {funItem.image ? (
                      <img
                        alt={funItem.title}
                        className="outline-border w-full rounded-md outline"
                        height={200}
                        src={funItem.image}
                        width={380}
                      />
                    ) : null}

                    <div className="prose prose-sm text-foreground1/80 max-w-none">
                      <Suspense fallback={null}>
                        <ProjectDescription
                          content={funItem.description}
                          index={index}
                          onReady={handleDescriptionReady}
                        />
                      </Suspense>
                    </div>

                    {funItem.link ? (
                      <a
                        className="from-background3 to-background4 text-foreground1 outline-border hover:from-background4 relative flex w-full items-center justify-center gap-3 rounded-full bg-linear-to-b px-6 py-3 text-center shadow outline transition hover:shadow-md"
                        href={funItem.link.url}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        View
                        {funItem.link.type
                          ? ` on ${funItem.link.type === "Figma" ? "Figma" : "GitHub"}`
                          : ""}
                        {funItem.link.count ? (
                          <span className="text-foreground2 flex items-center gap-0.5">
                            <ArrowUpRightIcon />
                            {funItem.link.count}
                          </span>
                        ) : null}
                      </a>
                    ) : null}
                  </div>
                </motion.div>
              );
            })
          : null}
      </motion.div>
    </motion.div>
  );
};
