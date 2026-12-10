import {
  motion,
  type Transition,
  useMotionValue,
  useTransform,
} from "framer-motion";
import { useAtomValue } from "jotai";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ARTICLE_CARD_PREVIEW_INSET,
  ARTICLE_CARD_PREVIEW_TOP,
  ARTICLE_CARD_SIZE,
} from "@/cards/article/article-card";
import { getCoverLogoRect } from "@/cards/cover/cover-layout";
import { RenderCard } from "@/cards/render-card";
import { getResponsiveImageSources } from "@/cards/responsive-image";
import { PaperCardProjection } from "@/components/documents/paper-card-projection";
import { FolderBack } from "@/components/lighting/folder-back";
import type { FolderCardPreview } from "@/components/lighting/folder-renderer";
import { LAMP_DEPTH, LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LampSprite } from "@/components/lighting/lamp-sprite";
import {
  FolderLighting,
  FolderSurfaceReadyContext,
} from "@/components/lighting/lit-folder";
import { deskLampAtom, fanConfigAtom } from "@/context/atoms";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useCanvasSession } from "@/context/canvas-session";
import { useDraggable } from "@/hooks/use-draggable";
import { AnalyticsEvents, track } from "@/lib/analytics";
import {
  getStackCaptionDelay,
  getStackFlightTransition,
  KEEP_TRANSFORM_ON_MAIN_THREAD,
  REPULSION_TRANSITION,
  SPRING_PRESETS,
  STACK_FLIGHT_MS,
  STACK_RETURN_MS,
  type StackFlight,
  TRANSITIONS,
} from "@/lib/animation";
import {
  getArticle,
  getArticleDate,
  getArticleLocale,
} from "@/lib/articles/catalogue";
import {
  COLLAPSED_POSITIONS,
  COLLAPSED_VISIBLE_COUNT,
  getExpandedStackLayout,
  getStackPage,
  getWritingCollapsedPose,
  WRITING_COLLAPSED_GAP_PX,
} from "@/lib/card-layout";
import { getDocumentLayoutId } from "@/lib/document-motion";
import {
  FOLDER_CORNER_RADIUS,
  FOLDER_MASK_IMAGE,
  getCoverFreeEdgeX,
} from "@/lib/folder-shape";
import { tw } from "@/lib/utils";
import type { CanvasStackItem, Position } from "@/types/canvas";
import { StackArticleLink } from "./stack-article-link";

/** Matches the crisp physical stationery folder silhouette for shadow casting. */
const FOLDER_OUTLINE = { radius: FOLDER_CORNER_RADIUS } as const;
const ZERO_REPULSION_OFFSET = { x: 0, y: 0 } as const;
/** How far a folder gives under a press, and how quickly. */
const COVER_PRESS_SCALE = 0.975;
const COVER_PRESS = { damping: 50, stiffness: 700, type: "spring" } as const;
/** FolderCoverCard's warm sunlit amber colour, for its fallback back panel. */
const FOLDER_COVER_COLOR = "#cc8638";
/** The camera move after a toggle, plus time for the cards to settle. */
const PEEK_LOCK_AFTER_TOGGLE_MS = 700;
/**
 * Hovering a closed folder opens it a little: the cover turns on its left
 * spine in perspective, its free edge rising toward the viewer, and what is
 * inside slides out to the right, the front card furthest. A flat scaleX read
 * as a cheap squash; the perspective's taller free edge is what reads as a lift.
 * The folder shader reads the live angle (`readCoverOpenAngle`) and bends the
 * spine, lights the lifted sheet at its real height, and lets the frost grow
 * with distance from the papers.
 */
const COVER_PEEK_TILT_DEG = -10;
/**
 * Opening a folder flings the cover wide for a moment, as a hand does pulling
 * the papers out, then lets it fall back to rest just ajar while the papers
 * lie out. Hovering the open folder lifts it a little further.
 */
const COVER_OPEN_BURST_DEG = -24;
const COVER_OPEN_REST_DEG = -5;
const COVER_OPEN_HOVER_DEG = -12;
/**
 * How long the cover stays wide once the folder has opened: from a key, the
 * whole fling; from a press, the cover is already wide in the hand, so only
 * a beat before it lets go.
 */
const COVER_OPEN_BURST_MS = 240;
const COVER_OPEN_RELEASE_HOLD_MS = 120;
const COVER_PEEK_PERSPECTIVE_PX = 2400;
const COLLAPSED_HOVER_SLIDE_X = [30, 22] as const;
/**
 * Paper dragged out by one edge turns a little against the friction of the
 * paper under it.
 */
const COLLAPSED_HOVER_DRAG_ROTATE = [0.7, -0.45] as const;
/**
 * Polypropylene is springy: the cover overshoots its lift slightly and
 * settles, unlike the damped papers.
 */
const COVER_PEEK_SPRING = {
  damping: 15,
  mass: 0.9,
  restDelta: 0.005,
  restSpeed: 0.02,
  stiffness: 240,
  type: "spring",
} as const;
/**
 * Cause before effect: opening, the cover lifts before the papers can slide;
 * closing, the papers slide home before the cover drops onto them.
 */
const COVER_CLOSE_DELAY_S = 0.07;
/**
 * Falling back from the fling to rest ajar: damped harder than the hover, so
 * it does not swing nearly shut on the way.
 */
const COVER_SETTLE_SPRING = {
  damping: 22,
  mass: 0.9,
  restDelta: 0.005,
  restSpeed: 0.02,
  stiffness: 260,
  type: "spring",
} as const;
/**
 * The fling follows the press: wide within ~80ms of pointer down, so it
 * answers the hand rather than the click that comes after it.
 */
const COVER_FLING_SPRING = {
  damping: 28,
  mass: 0.9,
  restDelta: 0.005,
  restSpeed: 0.02,
  stiffness: 560,
  type: "spring",
} as const;
/** Occlusion under the lifted free edge, falling off over the papers. */
const COVER_EDGE_SHADOW =
  "linear-gradient(90deg, rgb(12 18 24 / 0.30) 0%, rgb(12 18 24 / 0.16) 28%, rgb(12 18 24 / 0.05) 62%, transparent 100%)";
const COVER_EDGE_SHADOW_MASK =
  "linear-gradient(180deg, transparent 0%, black 9%, black 91%, transparent 100%)";
const COVER_EDGE_SHADOW_INSET = 6;
const COVER_EDGE_SHADOW_WIDTH = 44;
const PAPER_SLIDE_DELAY_S = 0.06;
const PAPER_SLIDE_STAGGER_S = 0.04;
/** Resting poses placing tucked project prints behind the 235px cover with exposed white borders. */
const TUCKED_PROJECT_POSES = [
  { rotate: 1.6, scaleFactor: 0.89, x: 24, y: 16 },
  { rotate: -1.8, scaleFactor: 0.88, x: 22, y: 102 },
] as const;
/** Smooth damped spring for calm physical folder hover peeks (zero twitch/bounce). */
const FOLDER_PEEK_SPRING = {
  damping: 32,
  mass: 1,
  stiffness: 260,
  type: "spring",
} as const;

interface CardRepulsionFrameProps {
  cardId: string;
  children: ReactNode;
  offset?: Position;
  zIndex: number;
}

function CardRepulsionFrame({
  cardId,
  children,
  offset = ZERO_REPULSION_OFFSET,
  zIndex,
}: CardRepulsionFrameProps) {
  return (
    <motion.div
      animate={{ x: offset.x, y: offset.y }}
      className="absolute top-0 left-0 will-change-transform"
      data-repulsion-card-id={cardId}
      initial={false}
      style={{ zIndex }}
      transition={SPRING_PRESETS.smooth}
    >
      {children}
    </motion.div>
  );
}

interface CardStackProps {
  cardRepulsionOffsets?: ReadonlyMap<string, Position>;
  dragDisabled: boolean;
  isExpanded: boolean;
  onActivateCard?: (cardId: string, trigger: HTMLElement) => void;
  onBringToFront: () => void;
  onCardHeightMeasured?: (cardId: string, height: number) => void;
  onDragEnd?: () => void;
  onDragStart?: () => void;
  onPageChange?: (page: number) => void;
  onPositionUpdate: (position: Position) => void;
  onToggleExpanded: () => void;
  page?: number;
  repulsionOffset: Position;
  scale: number;
  setRootRef?: (el: HTMLDivElement | null) => void;
  stack: CanvasStackItem;
}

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
  // Derived while rendering, not in an effect: the render that flips
  // isExpanded must already carry the flight transitions, or Motion starts
  // the cards with the hover spring.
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
  const [measuredSizes, setMeasuredSizes] = useState<Record<string, number>>(
    {}
  );
  const movedItemsRef = useRef<Set<string>>(new Set());
  const dragTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef<boolean>(false);
  // Cleanup timeout on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (dragTimeoutRef.current) {
        clearTimeout(dragTimeoutRef.current);
      }
    };
  }, []);

  const [isCoverPressed, setCoverPressed] = useState(false);
  const isFolderPressed = isCoverPressed && !isExpanded;
  const isPanelPressed = isCoverPressed && isExpanded;
  const coverPointerDownRef = useRef<{
    clientX: number;
    clientY: number;
  } | null>(null);

  const coverWithSize = useMemo(() => {
    if (!stack.cover) {
      return;
    }
    return {
      ...stack.cover,
      size: {
        ...stack.cover.size,
        height: measuredSizes[stack.cover.id] ?? stack.cover.size.height,
      },
    };
  }, [stack.cover, measuredSizes]);

  // The lamp's relief of the logo follows the DOM logo's balanced box.
  const coverLogoFit =
    coverWithSize?.kind === "cover"
      ? coverWithSize.content.board.logoFit
      : undefined;
  const coverLogoRect = useMemo(
    () => getCoverLogoRect(coverLogoFit),
    [coverLogoFit]
  );
  const coverMaterial =
    coverWithSize?.kind === "folder-cover"
      ? (coverWithSize.content.material ?? "cardstock")
      : coverWithSize?.content.board.material;
  const coverOptics =
    coverWithSize?.kind === "folder-cover"
      ? coverWithSize.content.optics
      : coverWithSize?.content.board.optics;
  const hasOptics = Boolean(coverOptics);
  const [isFolderLitReady, setFolderLitReady] = useState(false);
  useEffect(() => {
    if (!(isLampOn && hasOptics)) {
      setFolderLitReady(false);
    }
  }, [hasOptics, isLampOn]);
  const isTransmissiveLitReady = isLampOn && hasOptics && isFolderLitReady;
  const coverCaustic =
    coverWithSize?.kind === "folder-cover"
      ? (coverWithSize.content.caustic ?? coverWithSize.content.optics?.caustic)
      : (coverWithSize?.content.board.caustic ??
        coverWithSize?.content.board.optics?.caustic);
  const cardPreviews = useMemo<FolderCardPreview[]>(() => {
    if (!(coverWithSize && coverOptics)) {
      return [];
    }
    const items: FolderCardPreview[] = [];
    for (const card of stackPage.cards) {
      if (items.length >= 3) {
        break;
      }
      if (card.kind === "article") {
        const article = getArticle(card.content.slug);
        const locale = getArticleLocale(article);
        const translation = article?.translations[locale];
        items.push({
          date: article ? getArticleDate(article.published, locale) : undefined,
          kind: "article",
          readingMinutes: translation?.readingMinutes,
          subtitle: translation?.description,
          title:
            translation?.title ??
            (coverWithSize.kind === "folder-cover"
              ? coverWithSize.content.label
              : "Article"),
        });
      } else if (card.kind === "project") {
        items.push({
          imageSrc: card.content.image
            ? getResponsiveImageSources(card.content.image).src
            : "",
          kind: "project",
          title: card.content.title,
        });
      }
    }
    return items;
  }, [coverOptics, coverWithSize, stackPage.cards]);
  const coverPressOrigin = `${(coverWithSize?.size.width ?? 240) / 2}px ${
    (coverWithSize?.size.height ?? 340) / 2
  }px`;
  const projectsWithSizes = useMemo(
    () =>
      stackPage.cards.map((card) => {
        const isFixedSize =
          card.kind === "stickynote" || card.kind === "article";
        return {
          ...card,
          size: {
            ...card.size,
            height: isFixedSize
              ? card.size.height
              : (measuredSizes[card.id] ?? card.size.height),
          },
        };
      }),
    [stackPage.cards, measuredSizes]
  );

  const expandedLayout = useMemo(
    () =>
      getExpandedStackLayout(
        coverWithSize,
        projectsWithSizes,
        fanConfig,
        layout.stackColumns
      ),
    [coverWithSize, projectsWithSizes, fanConfig, layout.stackColumns]
  );
  const renderedCards =
    isExpanded || retainExpandedCards
      ? projectsWithSizes
      : projectsWithSizes.slice(0, COLLAPSED_VISIBLE_COUNT);
  const coverRepulsionOffset =
    cardRepulsionOffsets?.get(stack.cover.id) ?? ZERO_REPULSION_OFFSET;

  const [isPeeking, setIsPeeking] = useState(false);

  const isWritingFolder = stack.cover.kind === "folder-cover";
  const peekLockedUntilRef = useRef(0);
  const [isCoverFlung, setIsCoverFlung] = useState(false);
  const hasToggledRef = useRef(false);
  /** The opening came from a press that already flung the cover wide. */
  const wasOpenedByPressRef = useRef<boolean>(false);
  /** Lets go of a release's fling if the opening it asked for never comes. */
  const releaseFlingTimerRef = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(releaseFlingTimerRef.current);
    },
    []
  );
  useEffect(() => {
    // Opening or closing moves the camera. A cover that slides under or away
    // from a still pointer is not a hover, and reading it as one makes the
    // tucked cards shift again once the camera settles.
    peekLockedUntilRef.current = performance.now() + PEEK_LOCK_AFTER_TOGGLE_MS;
    setIsPeeking(false);
    // A folder that mounts open (a restored scene) was not just opened.
    const isFirstRun = !hasToggledRef.current;
    hasToggledRef.current = true;
    if (!isExpanded || isFirstRun) {
      setIsCoverFlung(false);
      return;
    }
    window.clearTimeout(releaseFlingTimerRef.current);
    const hold = wasOpenedByPressRef.current
      ? COVER_OPEN_RELEASE_HOLD_MS
      : COVER_OPEN_BURST_MS;
    wasOpenedByPressRef.current = false;
    setIsCoverFlung(true);
    const timer = setTimeout(() => setIsCoverFlung(false), hold);
    return () => clearTimeout(timer);
  }, [isExpanded]);
  // A folder being carried around is closed: the peek is a hover on a resting
  // folder, and held open it swung its papers about under the pointer.
  const isDraggedRef = useRef<boolean>(false);
  const triggerPeek = useCallback(() => {
    if (
      isDraggedRef.current ||
      performance.now() < peekLockedUntilRef.current
    ) {
      return;
    }
    setIsPeeking(true);
  }, []);
  const handleCoverPointerEnter = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "touch") {
        return;
      }
      triggerPeek();
    },
    [triggerPeek]
  );
  // Leaving the cover mid-press releases both hover peek and press cleanly.
  const handleCoverHoverEnd = useCallback(() => {
    setIsPeeking(false);
    setCoverPressed(false);
  }, []);

  const { isDragging, isDragged, handleMouseDown, currentPosition } =
    useDraggable({
      disabled: dragDisabled,
      onDragEnd: (finalPosition) => {
        onPositionUpdate(finalPosition);
        onDragEnd?.();
        if (!isMountedRef.current) {
          return;
        }

        // Track this item as moved
        movedItemsRef.current.add(stack.id);

        // Clear existing timeout
        if (dragTimeoutRef.current) {
          clearTimeout(dragTimeoutRef.current);
        }

        // Set new timeout to track rearrangement after user stops dragging
        dragTimeoutRef.current = setTimeout(() => {
          const count = movedItemsRef.current.size;
          if (count > 0) {
            track(AnalyticsEvents.CANVAS_REARRANGEMENT, { items_moved: count });
            movedItemsRef.current.clear();
          }
        }, 500);
      },
      onDragStart: () => {
        onBringToFront();
        onDragStart?.();
      },
      position: stack.position,
      scale,
    });

  useEffect(() => {
    isDraggedRef.current = isDragged;
    if (isDragged) {
      setIsPeeking(false);
    }
  }, [isDragged]);

  let coverOpenDeg = isPeeking ? COVER_PEEK_TILT_DEG : 0;
  if (isExpanded) {
    coverOpenDeg = isPeeking ? COVER_OPEN_HOVER_DEG : COVER_OPEN_REST_DEG;
  }
  // Pressing a closed folder flings it open in the hand; a press that turns
  // into a drag carries the folder closed.
  const isFlingHeld = isFolderPressed && !isDragged;
  if (isCoverFlung || isFlingHeld) {
    coverOpenDeg = COVER_OPEN_BURST_DEG;
  }
  let coverOpenTransition: Transition = {
    ...COVER_PEEK_SPRING,
    delay: COVER_CLOSE_DELAY_S,
  };
  if (isCoverFlung || isFlingHeld) {
    coverOpenTransition = COVER_FLING_SPRING;
  } else if (isPeeking) {
    coverOpenTransition = COVER_PEEK_SPRING;
  } else if (isExpanded) {
    coverOpenTransition = COVER_SETTLE_SPRING;
  }
  // The cover's live turn, which Motion animates through `animate`. The
  // edge shadow reads it to stay under the free edge as it lifts.
  const coverAngle = useMotionValue(coverOpenDeg);
  const flatCoverWidth = coverWithSize?.size.width ?? 240;
  const coverEdgeShift = useTransform(
    coverAngle,
    (angle) =>
      getCoverFreeEdgeX(flatCoverWidth, angle, COVER_PEEK_PERSPECTIVE_PX) -
      flatCoverWidth
  );

  const handlePreviousPage = useCallback(
    () => onPageChange?.(stackPage.page - 1),
    [onPageChange, stackPage.page]
  );
  const handleNextPage = useCallback(
    () => onPageChange?.(stackPage.page + 1),
    [onPageChange, stackPage.page]
  );

  const handleCardMeasure = useCallback(
    (id: string, height: number) => {
      setMeasuredSizes((prev) => {
        if (prev[id] === height) {
          return prev;
        }
        return { ...prev, [id]: height };
      });
      // Propagate measured height to canvas state
      onCardHeightMeasured?.(id, height);
    },
    [onCardHeightMeasured]
  );

  const handleCoverPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest(".no-drag")) {
        coverPointerDownRef.current = null;
        return;
      }

      if (e.button !== 0) {
        coverPointerDownRef.current = null;
        return;
      }

      coverPointerDownRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
      };
      setCoverPressed(true);
    },
    []
  );

  const handleCoverPointerUp = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const start = coverPointerDownRef.current;
      coverPointerDownRef.current = null;
      setCoverPressed(false);

      if (!start) {
        return;
      }

      const moved = Math.hypot(
        e.clientX - start.clientX,
        e.clientY - start.clientY
      );

      // Treat as a click only when the pointer didn't move (pan/drag should not toggle).
      if (moved < 6) {
        if (!isExpanded) {
          // The press lets go before the folder reports open: stay wide
          // across that gap instead of dipping toward the hover pose.
          wasOpenedByPressRef.current = true;
          setIsCoverFlung(true);
          window.clearTimeout(releaseFlingTimerRef.current);
          releaseFlingTimerRef.current = window.setTimeout(
            () => setIsCoverFlung(false),
            COVER_OPEN_BURST_MS
          );
          track(AnalyticsEvents.STACK_EXPAND, {
            item_count: stack.stack.length,
            stack_type: stack.id,
          });
        }
        onToggleExpanded();
      }
    },
    [isExpanded, onToggleExpanded, stack.id, stack.stack.length]
  );

  const handleCoverKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (
        event.target === event.currentTarget &&
        (event.key === "Enter" || event.key === " ")
      ) {
        event.preventDefault();
        onToggleExpanded();
      }
    },
    [onToggleExpanded]
  );
  const handleCoverPointerCancel = useCallback(() => {
    setIsPeeking(false);
    setCoverPressed(false);
    coverPointerDownRef.current = null;
  }, []);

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
                left:
                  (coverWithSize.size.width ?? 240) - COVER_EDGE_SHADOW_INSET,
                top: 0,
                width: COVER_EDGE_SHADOW_WIDTH,
                zIndex: projectsWithSizes.length + 1,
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
          {coverWithSize && (
            <CardRepulsionFrame
              cardId={coverWithSize.id}
              offset={cardRepulsionOffsets?.get(coverWithSize.id)}
              zIndex={projectsWithSizes.length + 2}
            >
              <motion.div
                animate={{
                  opacity: 1,
                  rotate: 0,
                  scale: 1,
                  x: 0,
                  y: 0,
                }}
                aria-expanded={isExpanded}
                aria-label={
                  stack.cover.kind === "folder-cover"
                    ? `Toggle ${stack.cover.content.label} folder`
                    : `Toggle ${stack.cover.content.company}`
                }
                className="absolute top-0 left-0 drop-shadow-[0_8px_16px_rgba(0,0,0,0.16)] transition-[filter] will-change-transform hover:drop-shadow-[0_12px_20px_rgba(0,0,0,0.32)]"
                data-lamp-caustic={coverCaustic}
                data-lamp-depth={LAMP_DEPTH.folder}
                data-lamp-glass={
                  coverWithSize.kind === "cover" &&
                  coverWithSize.content.board.material === "glass"
                    ? ""
                    : undefined
                }
                data-lamp-shadow={
                  isDragged ? LAMP_LIFT.dragged : LAMP_LIFT.card
                }
                data-lamp-shape="folder"
                // The scene's entrance moves the whole item; see canvas-item.
                initial={false}
                key={coverWithSize.id}
                onKeyDown={handleCoverKeyDown}
                onPointerCancel={handleCoverPointerCancel}
                onPointerDown={handleCoverPointerDown}
                onPointerEnter={handleCoverPointerEnter}
                onPointerLeave={handleCoverHoverEnd}
                onPointerUp={handleCoverPointerUp}
                role="button"
                style={{
                  pointerEvents: "auto",
                  zIndex: (stack.cover ? 2 : 0) + projectsWithSizes.length,
                }}
                tabIndex={0}
              >
                <LampSprite outline={FOLDER_OUTLINE} />
                {/* Pressed while open, only the cover and back panel give; the
                  papers already lie on the desk. An inner layer, because
                  Motion's whileTap would take over Enter, which toggles the
                  folder. */}
                <motion.div
                  animate={{ scale: isPanelPressed ? COVER_PRESS_SCALE : 1 }}
                  className="relative"
                  initial={false}
                  transition={COVER_PRESS}
                >
                  <motion.div
                    animate={{ rotateY: coverOpenDeg }}
                    className="relative"
                    data-folder-open=""
                    initial={false}
                    // The folder shader reads this inline angle every frame;
                    // a WAAPI transform would leave it flat until the end and
                    // the frost, lift and light would jump as it settled.
                    transformTemplate={KEEP_TRANSFORM_ON_MAIN_THREAD}
                    style={{
                      rotateY: coverAngle,
                      transformOrigin: "0 50%",
                      transformPerspective: COVER_PEEK_PERSPECTIVE_PX,
                    }}
                    transition={coverOpenTransition}
                  >
                    <FolderLighting
                      boardBase={
                        coverWithSize.kind === "cover"
                          ? coverWithSize.content.board.base
                          : FOLDER_COVER_COLOR
                      }
                      cardPreviews={cardPreviews}
                      glows={
                        coverWithSize.kind === "cover"
                          ? coverWithSize.content.board.glows
                          : undefined
                      }
                      isExpanded={isExpanded}
                      isPeeking={isPeeking}
                      logo={
                        coverWithSize.kind === "cover"
                          ? {
                              finish: coverWithSize.content.board.logoFinish,
                              rect: coverLogoRect,
                              src:
                                coverWithSize.content.litLogo ??
                                coverWithSize.content.logo,
                            }
                          : undefined
                      }
                      material={coverMaterial ?? "cardstock"}
                      onReadyChange={setFolderLitReady}
                      optics={coverOptics}
                      papers={isExpanded ? 0 : stack.stack.length}
                      pattern={
                        coverWithSize.kind === "cover"
                          ? coverWithSize.content.board.pattern
                          : undefined
                      }
                      tint={
                        coverWithSize.kind === "cover"
                          ? coverWithSize.content.board.accent
                          : coverWithSize.content.optics?.tint
                      }
                    />
                    <div
                      className={tw("relative", hasOptics && "z-20")}
                      style={{
                        maskImage: FOLDER_MASK_IMAGE,
                        maskPosition: "center",
                        maskRepeat: "no-repeat",
                        maskSize: `${coverWithSize.size.width}px ${coverWithSize.size.height ?? 0}px`,
                        WebkitMaskImage: FOLDER_MASK_IMAGE,
                        WebkitMaskPosition: "center",
                        WebkitMaskRepeat: "no-repeat",
                        WebkitMaskSize: `${coverWithSize.size.width}px ${coverWithSize.size.height ?? 0}px`,
                      }}
                    >
                      <FolderSurfaceReadyContext.Provider
                        value={isTransmissiveLitReady}
                      >
                        <RenderCard
                          card={coverWithSize}
                          className="shadow-none hover:shadow-none"
                          onMeasure={
                            coverWithSize.kind === "folder-cover"
                              ? undefined
                              : (h) => handleCardMeasure(coverWithSize.id, h)
                          }
                        />
                      </FolderSurfaceReadyContext.Provider>
                    </div>
                  </motion.div>
                </motion.div>
              </motion.div>
            </CardRepulsionFrame>
          )}
          {renderedCards.map((card, index) => {
            const placement = expandedLayout.placements[index];

            // Calculate scale factor to fit project card within cover width when collapsed
            const coverWidth =
              coverWithSize?.size.width ?? card.size.width ?? 240;
            const collapsedScale = Math.min(
              1,
              coverWidth / (card.size.width ?? 350)
            );

            // When collapsed: only first 2 cards visible, others stack behind 2nd card
            const isHiddenWhenCollapsed =
              !isExpanded && index >= COLLAPSED_VISIBLE_COUNT;

            const collapsedSlot = Math.min(index, COLLAPSED_VISIBLE_COUNT - 1);
            const collapsedPos = COLLAPSED_POSITIONS[collapsedSlot];
            const tuckedProjectPose = TUCKED_PROJECT_POSES[collapsedSlot];
            const isTuckedPeeking = isPeeking && !isExpanded;
            const writingPose = isWritingFolder
              ? getWritingCollapsedPose(
                  collapsedSlot,
                  {
                    height: coverWithSize?.size.height ?? 340,
                    width: coverWidth,
                  },
                  {
                    height: card.size.height ?? 360,
                    width: card.size.width ?? 240,
                  },
                  WRITING_COLLAPSED_GAP_PX
                )
              : null;

            // While the cover is hovered, the contents slide out to the right.
            const jigX = isTuckedPeeking
              ? (COLLAPSED_HOVER_SLIDE_X[index] ?? 0)
              : 0;

            // Calculate collapsed opacity - hidden cards get 0, visible cards get gradual reduction
            const collapsedOpacity = isHiddenWhenCollapsed ? 0 : 1;

            // Compute animation values to avoid nested ternaries
            const opacity = isExpanded ? 1 : collapsedOpacity;

            const cardScale = (() => {
              if (isExpanded) {
                return 1;
              }
              if (writingPose) {
                return writingPose.scale;
              }
              return collapsedScale * tuckedProjectPose.scaleFactor;
            })();

            const rotate = isExpanded
              ? placement.rotate
              : (writingPose?.rotate ?? tuckedProjectPose.rotate) +
                (isTuckedPeeking
                  ? (COLLAPSED_HOVER_DRAG_ROTATE[index] ?? 0)
                  : 0);

            const x = (() => {
              if (isExpanded) {
                return placement.x;
              }
              return (writingPose?.x ?? tuckedProjectPose.x) + jigX;
            })();

            const y = isExpanded
              ? placement.y
              : (writingPose?.y ?? tuckedProjectPose.y);
            // Cards past the visible pair are unmounted while collapsed.
            // Without a collapsed start, the first expand paints them at the fan position.
            const collapsedStackPose = writingPose
              ? {
                  opacity: 1,
                  rotate: writingPose.rotate,
                  scale: writingPose.scale,
                  x: writingPose.x,
                  y: writingPose.y,
                }
              : {
                  opacity: 1,
                  rotate: collapsedPos.rotate,
                  scale: collapsedScale * Math.max(0.94, 1 - 2 * 0.02),
                  x: collapsedPos.x,
                  y: collapsedPos.y,
                };

            const openPath = {
              coverWidth,
              from:
                !writingPose && index < COLLAPSED_VISIBLE_COUNT
                  ? { x: tuckedProjectPose.x, y: tuckedProjectPose.y }
                  : collapsedStackPose,
              to: placement,
            };
            const captionDelay =
              card.kind === "project"
                ? getStackCaptionDelay(
                    index,
                    projectsWithSizes.length,
                    openPath
                  )
                : undefined;

            const content = (
              <RenderCard
                captionDelay={captionDelay}
                card={card}
                isExpanded={isExpanded}
                isFlying={flight !== null}
                onMeasure={
                  card.kind === "article"
                    ? undefined
                    : (h) => handleCardMeasure(card.id, h)
                }
                priority={false}
              />
            );

            const cardBoxWidth = card.size.width ?? 350;
            const cardBoxHeight =
              card.kind === "project"
                ? cardBoxWidth
                : (card.size.height ?? 360);

            return (
              <CardRepulsionFrame
                cardId={card.id}
                key={card.id}
                offset={cardRepulsionOffsets?.get(card.id)}
                zIndex={projectsWithSizes.length - index}
              >
                <motion.div
                  animate={{
                    opacity,
                    rotate,
                    scale: cardScale,
                    x,
                    y,
                  }}
                  aria-hidden={!isExpanded}
                  className={tw("absolute top-0 left-0 will-change-transform")}
                  data-folder-card={index}
                  data-folder-card-size={`${cardBoxWidth},${cardBoxHeight}`}
                  data-lamp-stack-card=""
                  data-lamp-tucked={
                    isExpanded || flight !== null ? undefined : ""
                  }
                  inert={!isExpanded}
                  initial={
                    index < COLLAPSED_VISIBLE_COUNT ? false : collapsedStackPose
                  }
                  style={{
                    pointerEvents: isExpanded || !stack.cover ? "auto" : "none",
                    transformOrigin: "top left",
                    zIndex: projectsWithSizes.length - index,
                  }}
                  transformTemplate={KEEP_TRANSFORM_ON_MAIN_THREAD}
                  transition={
                    flight
                      ? getStackFlightTransition(
                          index,
                          projectsWithSizes.length,
                          flight,
                          {
                            coverWidth,
                            from: flight === "out" ? openPath.from : placement,
                            to: flight === "out" ? placement : openPath.from,
                          }
                        )
                      : {
                          ...FOLDER_PEEK_SPRING,
                          delay: isTuckedPeeking
                            ? PAPER_SLIDE_DELAY_S +
                              index * PAPER_SLIDE_STAGGER_S
                            : 0,
                        }
                  }
                >
                  {card.kind === "article" ? (
                    <StackArticleLink
                      card={card}
                      isExpanded={isExpanded}
                      onActivate={onActivateCard}
                    >
                      <PaperCardProjection
                        covered={!(isExpanded || flight !== null)}
                        inset={ARTICLE_CARD_PREVIEW_INSET}
                        layoutId={
                          isExpanded &&
                          (flight === null ||
                            (articleOpen &&
                              articleSource?.itemId === stack.id &&
                              articleSource?.cardId === card.id))
                            ? getDocumentLayoutId(stack.id, card.id)
                            : undefined
                        }
                        previewTop={ARTICLE_CARD_PREVIEW_TOP}
                        shadow={isExpanded ? "lifted" : "soft"}
                        size={ARTICLE_CARD_SIZE}
                      >
                        {content}
                      </PaperCardProjection>
                    </StackArticleLink>
                  ) : (
                    content
                  )}
                </motion.div>
              </CardRepulsionFrame>
            );
          })}
        </motion.div>
        {isExpanded && stackPage.pageCount > 1 && (
          <motion.nav
            animate={{ x: coverRepulsionOffset.x, y: coverRepulsionOffset.y }}
            aria-label="Folder pages"
            className="no-drag no-pan absolute flex items-center gap-3 rounded-full bg-[color-mix(in_oklab,#fff,#161b26_var(--night-amount))] px-4 py-2 text-sm shadow-lg"
            initial={false}
            // The compact layout hides the cover, so the pager sits under the cards.
            style={
              layout.compact
                ? {
                    left: expandedLayout.contentBounds.minX,
                    top: expandedLayout.contentBounds.maxY + 24,
                  }
                : { left: 0, top: (coverWithSize?.size.height ?? 340) + 24 }
            }
            transition={SPRING_PRESETS.smooth}
          >
            <button
              aria-label="Previous articles"
              className="cursor-pointer disabled:opacity-30"
              disabled={stackPage.page === 0}
              onClick={handlePreviousPage}
              type="button"
            >
              ←
            </button>
            <span>
              {stackPage.page + 1} / {stackPage.pageCount}
            </span>
            <button
              aria-label="Next articles"
              className="cursor-pointer disabled:opacity-30"
              disabled={stackPage.page >= stackPage.pageCount - 1}
              onClick={handleNextPage}
              type="button"
            >
              →
            </button>
          </motion.nav>
        )}
      </motion.div>
    </motion.div>
  );
};
