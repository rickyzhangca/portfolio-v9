import { motion, type TargetAndTransition } from "framer-motion";
import { useAtomValue } from "jotai";
import {
  lazy,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { RenderCard } from "@/cards/render-card";
import { SwagBagContext } from "@/cards/swag-cover/swag-bag-context";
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
import {
  BAG_BACK_STRIP,
  BAG_PEEK_OPEN,
  BAG_SLIT_DEPTH,
  BAG_WIDTH,
  BAG_ZIP_SPLIT,
  getBagMouthPose,
  getBagPeekers,
  getBagPeekTiming,
} from "@/lib/swag-bag";
import { getSwagFlight } from "@/lib/swag-flight";
import type {
  SwagHoverRippleOptions,
  SwagPhysicsOffset,
  SwagPoint,
} from "@/lib/swag-physics";
import type { SwagPhysicsWorkerResponse } from "@/lib/swag-physics.worker";
import { tw } from "@/lib/utils";
import type { CanvasSwagStackItem, Position, SwagItem } from "@/types/canvas";
import { SwagImageButton } from "./swag-image";

/**
 * Packed stickers lie in the bag, drawn by its own renderer. The DOM stickers
 * wait inside it, at the pile's size, between the bag's two panels: the
 * front panel (the bag's own canvas, cut along the zip's front track) stacks
 * over them, and the back canvas (the strip above the zip) under them.
 * Opening lifts each one up out of the parted zip, clear of the bag, where
 * it steps in front of the bag and flies to its place; closing reverses that
 * path.
 */
const BAG_INSIDE_SCALE = 0.5;
/** A loose sticker swells a little as it is lifted out of the bag. */
const BAG_LIFT_SCALE = 1.1;
/** Inside the bag, a loose sticker's top sits this far below the open lip. */
const BAG_INSIDE_TOP = BAG_ZIP_SPLIT + BAG_SLIT_DEPTH + 6;
/** The front lip's middle while the zip is parted for a peek. */
const BAG_PEEK_LIP = BAG_ZIP_SPLIT + BAG_SLIT_DEPTH * BAG_PEEK_OPEN;
/**
 * While a pointer hovers the closed bag, the top few stickers of the pile
 * slide up the window and out of the zip, the topmost first: the bag's
 * simulation moves them inside, and their DOM twins rise out of the slit
 * as they get there (`getBagPeekTiming`), showing this much above the lip.
 */
const PEEK_RISE = [0.55, 0.44, 0.36] as const;
/** Peeks wait this long after a toggle: the pointer is still on the bag. */
const PEEK_COOLDOWN_MS = 700;
/** Peeking stickers stay mounted while they slide back in. */
const PEEK_RETAIN_MS = 450;
const SWAG_PEEK_MOVE = {
  type: "spring",
  stiffness: 220,
  damping: 24,
  mass: 0.8,
} as const;

interface PeekPose {
  angle: number;
  delay: number;
  height: number;
  rise: number;
  x: number;
}

/**
 * Which stickers peek, by index, and how: the pile's topmost pictures (the
 * pile holds the text-free stickers, in order, bottom first).
 */
const getPeekPoses = (swags: readonly SwagItem[]) => {
  const pile = swags.flatMap((swag, index) => (swag.isTextFree ? [index] : []));
  const poses = new Map<number, PeekPose>();
  getBagPeekers(pile.length).forEach((image, slot) => {
    const index = pile[image];
    const timing = getBagPeekTiming(pile.length, slot);
    if (index !== undefined && timing) {
      poses.set(index, { ...timing, rise: PEEK_RISE[slot] ?? 0.4 });
    }
  });
  return poses;
};
/**
 * Out: up through the zip, over the top in one arc and down onto its place,
 * never across the bag's face (`swag-flight.ts`). In: the same backwards.
 */
const SWAG_OUT_S = 0.95;
const SWAG_IN_S = 0.8;
/** Strict row-by-row and item-by-item stagger shared across every visible row. */
const SWAG_BASE_DELAY_S = 0.02;
const SWAG_OPEN_COL_STEP_S = 0.018;
const SWAG_OPEN_ROW_STEP_S = 0.055;
/** Reverse bottom-right to top-left stagger for visible rows on close. */
const SWAG_CLOSE_COL_STEP_S = 0.01;
const SWAG_CLOSE_ROW_STEP_S = 0.032;
const SWAG_MAX_VISIBLE_ROW = 6;
export const SWAG_RETURN_MS = 1100;
/** Time for every visible row's open stagger to land before switching to hover springs. */
const SWAG_OPEN_SETTLE_MS = 1450;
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

// Tooltip positioning only matters once someone hovers or taps a swag item, so
// it stays out of the initial canvas bundle and is fetched once the first view
// has loaded, or when the collection opens before that.
const loadSwagLabel = () =>
  import("./swag-label").then((module) => ({ default: module.SwagLabel }));
const SwagLabel = lazy(loadSwagLabel);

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

  // A mouse over the closed bag parts its zip and a few stickers peek out.
  // Not right after a toggle: the pointer that clicked is still there.
  const [isPeeking, setIsPeeking] = useState(false);
  if (isExpanded && isPeeking) {
    setIsPeeking(false);
  }
  const lastToggleRef = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: stamps each toggle.
  useEffect(() => {
    lastToggleRef.current = performance.now();
  }, [isExpanded]);
  const handleBagPointerMove = useCallback(
    (event: ReactPointerEvent) => {
      if (
        event.pointerType !== "mouse" ||
        isExpanded ||
        performance.now() - lastToggleRef.current < PEEK_COOLDOWN_MS
      ) {
        return;
      }
      setIsPeeking(true);
    },
    [isExpanded]
  );
  const handleBagPointerLeave = useCallback(() => {
    setIsPeeking(false);
  }, []);
  const [retainPeek, setRetainPeek] = useState(false);
  useEffect(() => {
    if (isPeeking) {
      setRetainPeek(true);
      return;
    }
    const timer = setTimeout(() => setRetainPeek(false), PEEK_RETAIN_MS);
    return () => clearTimeout(timer);
  }, [isPeeking]);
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
  const [backCanvas, setBackCanvas] = useState<HTMLCanvasElement | null>(null);
  const bagState = useMemo(
    () => ({ backCanvas, isExpanded, isPeeking, swags: item.swags }),
    [backCanvas, isExpanded, isPeeking, item.swags]
  );
  const peekPoses = useMemo(() => getPeekPoses(item.swags), [item.swags]);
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

      // Packed: inside the bag under its mouth, at the pile's size. A
      // peeking sticker waits right where its twin in the pile leaves.
      const peekPose = peekPoses.get(index);
      const mouth = getBagMouthPose(index);
      const width = swagLayout.itemSize * BAG_INSIDE_SCALE;
      const inside = {
        rotate: peekPose ? peekPose.angle : mouth.angle * 0.4,
        scale: BAG_INSIDE_SCALE,
        x: (peekPose ? peekPose.x : mouth.x) - width / 2,
        y: BAG_INSIDE_TOP,
      };
      const placed = {
        rotate: expanded.rotate,
        scale: swagLayout.expandedScale,
        x: expanded.x,
        y: expanded.y,
      };
      const flightOptions = {
        imageHeight: swagLayout.imageHeight,
        liftScale: BAG_INSIDE_SCALE * BAG_LIFT_SCALE,
      };

      let peek: {
        delay: number;
        rotate: number;
        scale: number;
        x: number;
        y: number;
      } | null = null;
      if (peekPose) {
        // As big as its twin in the pile, out of the slit above it.
        const peekScale = peekPose.height / swagLayout.imageHeight;
        peek = {
          delay: peekPose.delay,
          rotate: peekPose.angle * 0.6,
          scale: peekScale,
          x: peekPose.x - (swagLayout.itemSize * peekScale) / 2,
          y: BAG_PEEK_LIP - peekPose.height * peekPose.rise,
        };
      }

      return {
        back: getSwagFlight(inside, placed, "in", flightOptions),
        expandedX: expanded.x,
        expandedY: expanded.y,
        fanRotate: expanded.rotate,
        inside,
        out: getSwagFlight(inside, placed, "out", flightOptions),
        peek,
      };
    },
    [coverWidth, expandedPositions, fanConfig, peekPoses, swagLayout]
  );

  /**
   * When each sticker sets off, and when it clears the bag's top edge: it
   * stacks under the bag's front panel while inside, over the bag once out.
   * Rows well below the fold stay below the viewport instead of pouring
   * through the visible rows out of the bag.
   */
  const getStickerTiming = useCallback(
    (index: number) => {
      const col = index % swagLayout.columns;
      const row = Math.floor(index / swagLayout.columns);
      const isFarBelowFold = row > SWAG_MAX_VISIBLE_ROW;
      const openDelay =
        SWAG_BASE_DELAY_S +
        Math.min(row, SWAG_MAX_VISIBLE_ROW) * SWAG_OPEN_ROW_STEP_S +
        col * SWAG_OPEN_COL_STEP_S;
      const lastRow = Math.floor(
        Math.max(swagCount - 1, 0) / swagLayout.columns
      );
      const maxCloseRow = Math.min(SWAG_MAX_VISIBLE_ROW, lastRow);
      const reverseRow = Math.max(0, maxCloseRow - row);
      const reverseCol = Math.max(0, swagLayout.columns - 1 - col);
      const closeDelay = isFarBelowFold
        ? 0
        : reverseRow * SWAG_CLOSE_ROW_STEP_S +
          reverseCol * SWAG_CLOSE_COL_STEP_S;
      const { back, out } = isFarBelowFold
        ? { back: null, out: null }
        : getSwagOffset(index);
      return {
        closeDelay,
        // Over the mouth, about to drop back in.
        closeSwap: back
          ? closeDelay + back.clearUntil * SWAG_IN_S
          : Number.POSITIVE_INFINITY,
        isFarBelowFold,
        openDelay,
        // Clear above the bag, on its way to its place.
        openSwap: out ? openDelay + out.clearFrom * SWAG_OUT_S : 0,
      };
    },
    [getSwagOffset, swagCount, swagLayout.columns]
  );

  // A sticker's stacking order changes partway along its path. Motion jumps
  // z-index straight to its last keyframe, so it is set here instead, on the
  // elements, at the moment each sticker clears the bag.
  const stickerZRef = useRef({
    isExpanded,
    toggledAt: Number.NEGATIVE_INFINITY,
  });
  const getStickerZ = useCallback(
    (index: number) => {
      const { isExpanded: expanded, toggledAt } = stickerZRef.current;
      const timing = getStickerTiming(index);
      const elapsed = (performance.now() - toggledAt) / 1000;
      const isOut = expanded
        ? elapsed >= timing.openSwap
        : elapsed < timing.closeSwap;
      // Inside the bag a sticker stacks under it; out, over it.
      return isOut ? swagCount * 2 + 1 - index : swagCount - index;
    },
    [getStickerTiming, swagCount]
  );
  const getStickerZLatest = useRef(getStickerZ);
  getStickerZLatest.current = getStickerZ;
  const applyStickerZ = useCallback((element: HTMLElement | null) => {
    if (element?.dataset.swagIndex) {
      element.style.zIndex = String(
        getStickerZLatest.current(Number(element.dataset.swagIndex))
      );
    }
  }, []);
  useLayoutEffect(() => {
    if (stickerZRef.current.isExpanded === isExpanded) {
      return;
    }
    stickerZRef.current = { isExpanded, toggledAt: performance.now() };
    const applyAll = () => {
      for (const element of itemsContainerRef.current?.querySelectorAll<HTMLElement>(
        "[data-swag-index]"
      ) ?? []) {
        applyStickerZ(element);
      }
    };
    applyAll();
    const swaps = new Set<number>();
    for (let index = 0; index < swagCount; index += 1) {
      const timing = getStickerTiming(index);
      const swap = isExpanded ? timing.openSwap : timing.closeSwap;
      if (Number.isFinite(swap) && swap > 0) {
        swaps.add(swap);
      }
    }
    const timers = [...swaps].map((swap) =>
      setTimeout(applyAll, swap * 1000 + 1)
    );
    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [applyStickerZ, getStickerTiming, isExpanded, swagCount]);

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
        {/* The bag's back above the zip, under the loose stickers */}
        <canvas
          aria-hidden
          className="pointer-events-none absolute top-0 left-0"
          ref={setBackCanvas}
          style={{
            height: (BAG_BACK_STRIP * coverWidth) / BAG_WIDTH,
            width: coverWidth,
            zIndex: 0,
          }}
        />
        {/* The bag */}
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
          onPointerLeave={handleBagPointerLeave}
          onPointerMove={handleBagPointerMove}
          style={{
            pointerEvents: "auto",
            zIndex: item.swags.length + 1,
          }}
          tabIndex={0}
        >
          <SwagBagContext.Provider value={bagState}>
            <RenderCard
              card={cardWithSize}
              isExpanded={isExpanded}
              onMeasure={handleCardMeasure}
            />
          </SwagBagContext.Provider>
        </motion.div>

        {/* Swag items in grid: every visible row shares one unified tuck/fan motion from behind the cover */}
        {item.swags.map((swag, index) => {
          const offset = getSwagOffset(index);
          const isPeekSticker = offset.peek !== null;
          if (
            !(
              isExpanded ||
              retainExpandedSwags ||
              (isPeekSticker && (isPeeking || retainPeek))
            )
          ) {
            return null;
          }

          const { closeDelay, isFarBelowFold, openDelay } =
            getStickerTiming(index);
          const insideScale = BAG_INSIDE_SCALE;
          const insidePose = {
            opacity: 0,
            rotate: offset.inside.rotate,
            scale: insideScale,
            x: offset.inside.x,
            y: offset.inside.y,
          };

          const initial =
            isExpanded && isFarBelowFold
              ? {
                  opacity: 0,
                  rotate: offset.fanRotate,
                  scale: swagLayout.expandedScale * 0.92,
                  x: offset.expandedX,
                  y: offset.expandedY,
                }
              : insidePose;

          const ripple = hoverRipples?.get(index);
          const expandedX = offset.expandedX + (ripple?.dx ?? 0);
          const expandedY = offset.expandedY + (ripple?.dy ?? 0);
          const expandedRotate = offset.fanRotate + (ripple?.dRotate ?? 0);
          const enableHoverRipple = isExpanded && isOpenSettled && isDesktop;

          let animate: TargetAndTransition;
          if (isExpanded && (isOpenSettled || isFarBelowFold)) {
            animate = {
              opacity: 1,
              rotate: expandedRotate,
              scale: swagLayout.expandedScale,
              x: expandedX,
              y: expandedY,
              transition: isOpenSettled
                ? {
                    opacity: TRANSITIONS.opacity,
                    scale: SWAG_RIPPLE_MOVE,
                    x: SWAG_RIPPLE_MOVE,
                    y: SWAG_RIPPLE_MOVE,
                    rotate: SWAG_RIPPLE_MOVE,
                  }
                : {
                    ...SWAG_OPEN_MOVE,
                    delay: openDelay,
                    opacity: {
                      duration: 0.2,
                      ease: "easeOut",
                      delay:
                        SWAG_BASE_DELAY_S +
                        SWAG_MAX_VISIBLE_ROW * SWAG_OPEN_ROW_STEP_S,
                    },
                  },
            };
          } else if (isExpanded) {
            // Up through the zip and over the top in one arc to its place.
            const { out } = offset;
            animate = {
              opacity: 1,
              rotate: [null, ...out.rotate.slice(1)],
              scale: [null, ...out.scale.slice(1)],
              x: [null, ...out.x.slice(1)],
              y: [null, ...out.y.slice(1)],
              transition: {
                delay: openDelay,
                duration: SWAG_OUT_S,
                ease: "linear",
                times: out.times,
                opacity: { delay: openDelay, duration: 0.01 },
              },
            };
          } else if (isPeekSticker && isPeeking && offset.peek) {
            animate = {
              opacity: 1,
              rotate: offset.peek.rotate,
              scale: offset.peek.scale,
              x: offset.peek.x,
              y: offset.peek.y,
              transition: {
                ...SWAG_PEEK_MOVE,
                delay: offset.peek.delay,
                opacity: { delay: offset.peek.delay, duration: 0.01 },
              },
            };
          } else if (retainExpandedSwags && isFarBelowFold) {
            animate = {
              opacity: 0,
              rotate: offset.fanRotate,
              scale: swagLayout.expandedScale * 0.9,
              x: offset.expandedX,
              y: offset.expandedY,
              transition: { duration: 0.14, ease: "easeOut" },
            };
          } else if (retainExpandedSwags) {
            // Back along its arc and down through the zip out of sight.
            const { back } = offset;
            animate = {
              opacity: [1, 1, 0],
              rotate: [null, ...back.rotate.slice(1)],
              scale: [null, ...back.scale.slice(1)],
              x: [null, ...back.x.slice(1)],
              y: [null, ...back.y.slice(1)],
              transition: {
                delay: closeDelay,
                duration: SWAG_IN_S,
                ease: "linear",
                times: back.times,
                opacity: {
                  delay: closeDelay,
                  duration: SWAG_IN_S,
                  times: [0, 0.97, 1],
                },
              },
            };
          } else {
            // A peek slides back into the bag.
            animate = {
              ...insidePose,
              transition: {
                ...SWAG_PEEK_MOVE,
                opacity: { delay: 0.3, duration: 0.01 },
              },
            };
          }

          const shouldMountSprite =
            !isFarBelowFold ||
            typeof IntersectionObserver === "undefined" ||
            visibleBelowFold.has(index);

          return (
            <motion.div
              animate={animate}
              className="absolute top-0 left-0 origin-top-left will-change-transform"
              data-lamp-custom-shadow=""
              data-lamp-shadow={LAMP_LIFT.swag}
              data-swag-below-fold={isFarBelowFold ? "" : undefined}
              data-swag-index={index}
              initial={initial}
              key={swag.src}
              ref={applyStickerZ}
              onPointerEnter={
                enableHoverRipple ? handleSwagPointerEnter : undefined
              }
              onPointerLeave={
                enableHoverRipple ? handleSwagPointerLeave : undefined
              }
              style={{
                width: swagLayout.itemSize,
                pointerEvents: isExpanded ? "auto" : "none",
              }}
              transformTemplate={KEEP_TRANSFORM_ON_MAIN_THREAD}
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
