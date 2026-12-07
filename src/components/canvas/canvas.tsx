import { XIcon } from "@phosphor-icons/react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useAtomValue } from "jotai";
import {
  type ComponentType,
  type HTMLAttributes,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type ReactZoomPanPinchRef,
  TransformComponent,
  TransformWrapper,
} from "react-zoom-pan-pinch";
import { getInteractionPolicy } from "@/cards/registry";
import type { DocumentModalsProps } from "@/components/documents/document-modals";
import {
  hideLampScene,
  holdLampShadows,
  pauseLamp,
  syncLampTransform,
  wakeLamp,
} from "@/components/lighting/desk-lamp";
import { watchLampScene } from "@/components/lighting/lamp-scene";
import {
  deskLampAtom,
  fanConfigAtom,
  lightingModeAtom,
  repulsionConfigAtom,
} from "@/context/atoms";
import {
  CanvasEnvironmentContext,
  useCanvasEnvironment,
} from "@/context/canvas-layout";
import { useCanvasSession } from "@/context/canvas-session";
import { usePendingLitFolders } from "@/components/lighting/folder-readiness";
import { whenPageIdle } from "@/hooks/page-idle";
import { useCanvasEntrance } from "@/hooks/use-canvas-entrance";
import {
  type ActiveDocument,
  useCanvasInteractions,
} from "@/hooks/use-canvas-interactions";
import { useCanvasState } from "@/hooks/use-canvas-state";
import { useCanvasViewport } from "@/hooks/use-canvas-viewport";
import { useSystemColorScheme } from "@/hooks/use-color-scheme";
import {
  useDefaultDeskLamp,
  useDeskLampProbe,
} from "@/hooks/use-default-desk-lamp";
import { useOpenItemLink } from "@/hooks/use-open-item-link";
import {
  useCoarsePointer,
  useIgnoreSyntheticMouseEvents,
} from "@/hooks/use-touch-input";
import { useViewportConfig } from "@/hooks/use-viewport-config";
import { ENTRANCE_DURATION_MS, getEntranceDelays } from "@/lib/canvas-entrance";
import { type CanvasLayout, DESKTOP_CANVAS_LAYOUT } from "@/lib/canvas-layout";
import { getCompactPanBounds, type PanBounds } from "@/lib/pan-bounds";
import {
  computeRepulsionOffsets,
  computeStackCardRepulsion,
} from "@/lib/repulsion";
import { tw } from "@/lib/utils";
import type { CanvasItem, Position, ViewportState } from "@/types/canvas";
import { CanvasItemRenderer } from "./canvas-item";

interface CanvasProps {
  initialItems: CanvasItem[];
  layout?: CanvasLayout;
}

const ZERO_OFFSET = { x: 0, y: 0 } as const;
/**
 * The scene is one screen in size and moves away as the camera pans, while
 * its items lie anywhere: Liquid Glass's picture of the page walks into it
 * even when its box is off the glass (the local change in `dom-snapshot.ts`).
 */
const GLASS_OVERFLOW_PROPS = {
  "data-glass-overflow": "",
} as HTMLAttributes<HTMLDivElement>;
/** Subtle dark peripheral lens vignetting only (zero milky frosted-glass tint). */
const DOF_VIGNETTE_LIT =
  "radial-gradient(ellipse 70% 70% at 50% 50%, rgba(0, 0, 0, 0) 40%, rgba(10, 14, 24, 0.2) 100%)";
const DOF_VIGNETTE_NOCTURNE =
  "radial-gradient(ellipse 70% 70% at 50% 50%, rgba(4, 6, 10, 0.18) 38%, rgba(2, 4, 8, 0.62) 100%)";
const DOF_VIGNETTE_DAYLIGHT =
  "radial-gradient(ellipse 70% 70% at 50% 50%, rgba(0, 0, 0, 0) 44%, rgba(16, 20, 28, 0.1) 100%)";
const DOF_VIGNETTE_STACK_LIT =
  "radial-gradient(ellipse 75% 75% at 50% 50%, rgba(0, 0, 0, 0) 48%, rgba(10, 14, 24, 0.1) 100%)";
const DOF_VIGNETTE_STACK_NOCTURNE =
  "radial-gradient(ellipse 75% 75% at 50% 50%, rgba(4, 6, 10, 0.12) 45%, rgba(2, 4, 8, 0.45) 100%)";
const DOF_VIGNETTE_STACK_DAYLIGHT =
  "radial-gradient(ellipse 75% 75% at 50% 50%, rgba(0, 0, 0, 0) 50%, rgba(16, 20, 28, 0.06) 100%)";
const DOF_ENTER_EASE = [0.33, 1, 0.68, 1] as const;
/**
 * The Close pill ignores clicks this soon after it appears: the tap that
 * opened a folder low on the screen is replayed as a click where the pill
 * now sits, and closed the folder 13ms after it opened.
 */
const CLOSE_GHOST_CLICK_MS = 350;

// The dimmed room and its shadow loop exist only under the lamp.
const DeskLampRoom = lazy(() =>
  import("@/components/lighting/desk-lamp-room").then((module) => ({
    default: module.DeskLampRoom,
  }))
);

/**
 * The glass controls (WebGL glass and its UI kit) are not part of the first
 * view: they fade in after the entrance, so they load once the page is idle.
 */
const CanvasControls = lazy(() =>
  import("./canvas-controls").then((module) => ({
    default: module.CanvasControls,
  }))
);
let isControlsIdle = false;

type DocumentModalsComponent = ComponentType<DocumentModalsProps>;
let documentModalsPromise: Promise<DocumentModalsComponent> | undefined;
let cachedDocumentModals: DocumentModalsComponent | null = null;
const loadDocumentModals = () => {
  documentModalsPromise ??= import(
    "@/components/documents/document-modals"
  ).then((module) => {
    cachedDocumentModals = module.DocumentModals;
    return module.DocumentModals;
  });
  return documentModalsPromise;
};

/** A long press would open the browser's image and text menu over the canvas. */
const suppressTouchContextMenu = (event: Event) => {
  if (!(event.target instanceof Element && event.target.closest("a[href]"))) {
    event.preventDefault();
  }
};

export const Canvas = ({
  initialItems,
  layout = DESKTOP_CANVAS_LAYOUT,
}: CanvasProps) => {
  const isCoarsePointer = useCoarsePointer();
  const environment = useMemo(
    () => ({ isCoarsePointer, layout }),
    [isCoarsePointer, layout]
  );
  return (
    <CanvasEnvironmentContext.Provider value={environment}>
      <CanvasScene initialItems={initialItems} />
    </CanvasEnvironmentContext.Provider>
  );
};

const CanvasScene = ({ initialItems }: Pick<CanvasProps, "initialItems">) => {
  const { isCoarsePointer, layout } = useCanvasEnvironment();
  const [baselineItems] = useState(initialItems);
  const { state, actions } = useCanvasState(baselineItems);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const isDragging = draggingItemId !== null;
  const [activeDocument, setActiveDocument] = useState<ActiveDocument>(null);
  const [DocumentModals, setDocumentModals] =
    useState<DocumentModalsComponent | null>(() => cachedDocumentModals);
  const session = useCanvasSession();
  const [showControls, setShowControls] = useState(isControlsIdle);

  useEffect(() => {
    if (showControls || layout.compact) {
      return;
    }
    let cancelled = false;
    whenPageIdle()
      .then(() => {
        isControlsIdle = true;
        if (!cancelled) {
          setShowControls(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [layout.compact, showControls]);

  // Prewarm document modals once the first view settles (or immediately if a
  // modal opens before idle), keeping `@base-ui/react/dialog` out of initial JS.
  useEffect(() => {
    if (DocumentModals) {
      return;
    }
    let cancelled = false;
    const warm = () => {
      loadDocumentModals()
        .then((component) => {
          if (!cancelled) {
            setDocumentModals(() => component);
          }
        })
        .catch(() => {
          // Retried if a modal opens later.
        });
    };
    if (activeDocument !== null || session.articleOpen) {
      warm();
    } else {
      whenPageIdle()
        .then(() => {
          if (!cancelled) {
            warm();
          }
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [DocumentModals, activeDocument, session.articleOpen]);
  useIgnoreSyntheticMouseEvents();
  const fanConfig = useAtomValue(fanConfigAtom);
  const repulsionConfig = useAtomValue(repulsionConfigAtom);
  const isLampOn = useAtomValue(deskLampAtom);
  const lightingMode = useAtomValue(lightingModeAtom);
  // Phones show one column and reveal content at its own width, so sideways
  // drags only reach empty canvas. The focused laptop is wider than the screen.
  const lockAxisX = layout.compact && state.focusedItemId === null;
  // The bounds depend on interaction state that is created after the viewport.
  const panBoundsRef = useRef<() => PanBounds | null>(() => null);
  const getPanBounds = useCallback(() => panBoundsRef.current(), []);
  const viewport = useCanvasViewport(
    state.viewportState,
    actions.updateViewport,
    activeDocument !== null || session.articleOpen || !session.canvasVisible,
    lockAxisX,
    getPanBounds
  );
  const [entranceDelays] = useState(() => getEntranceDelays(baselineItems));
  // Phones have no controls to switch the lamp off, so it starts off there.
  const lampProbe = useDeskLampProbe(!layout.compact);
  // Only read while the scene waits; a lamp switched on later casts its
  // shadows as the room dims.
  const [haveLampShadowsCast, setLampShadowsCast] = useState(false);
  const handleLampShadowsCast = useCallback(() => setLampShadowsCast(true), []);
  const shadowHostRef = useRef<HTMLDivElement | null>(null);
  // A lamp coming on holds the first view until it has cast its shadows, so
  // they rise with the cards instead of appearing once they have settled.
  // Lit folders hold it too: turning from their CSS look to frosted glass
  // after the wave read as a flash of the folders alone.
  const pendingLitFolders = usePendingLitFolders();
  const isLampComing =
    lampProbe === "pending" ||
    ((lampProbe === "found" || isLampOn) && !haveLampShadowsCast) ||
    (isLampOn && pendingLitFolders > 0);
  const entrance = useCanvasEntrance(
    viewport.containerRef,
    ENTRANCE_DURATION_MS,
    isLampComing
  );
  useDefaultDeskLamp(lampProbe, entrance);
  useSystemColorScheme();
  useLayoutEffect(() => {
    hideLampScene(entrance === "waiting");
    holdLampShadows(entrance === "playing");
    return () => {
      hideLampScene(false);
      holdLampShadows(false);
    };
  }, [entrance]);
  const { onCanvasEntrance } = session;
  useEffect(() => {
    if (entrance !== "waiting") {
      onCanvasEntrance?.();
    }
  }, [entrance, onCanvasEntrance]);
  const getViewport = useCallback(
    () => viewport.viewportRef.current,
    [viewport.viewportRef]
  );
  const interaction = useCanvasInteractions({
    activeDocument,
    bringItemToFront: actions.bringItemToFront,
    cancelPendingPan: viewport.cancelPendingPan,
    fanConfig,
    getViewport,
    layout,
    panTo: viewport.panTo,
    setActiveDocument,
    setExpandedStack: actions.setExpandedStack,
    setFocusedItem: actions.setFocusedItem,
    state,
  });
  useOpenItemLink({
    activate: interaction.activate,
    enabled: entrance === "done",
    getFocusViewport: interaction.getFocusViewport,
    itemId: session.openItemId,
    onOpened: session.onItemOpened,
    panTo: viewport.panTo,
  });
  panBoundsRef.current = () =>
    getCompactPanBounds({
      expandedStackId: state.expandedStackId,
      fanConfig,
      focusedItemId: state.focusedItemId,
      funContentHeights: interaction.getContentHeights(),
      getFocusScale: (item) =>
        getInteractionPolicy(item.card.kind).focusScale ?? 1,
      items: state.items,
      layout,
      stackPages: interaction.stackPages,
      viewport: {
        height: window.innerHeight,
        scale: viewport.viewportRef.current.scale,
        width: window.innerWidth,
      },
    });
  const { effectiveRepulsionConfig } = useViewportConfig({
    baseRepulsionConfig: repulsionConfig,
    viewportDimensions: viewport.dimensions,
  });
  const documentSource =
    activeDocument ?? (session.articleOpen ? session.articleSource : null);
  const documentItemId = documentSource?.itemId ?? null;
  const sourceId =
    documentItemId ?? state.expandedStackId ?? state.focusedItemId;
  // Preserve unchanged {x, y} offset references across unrelated state.items
  // updates (e.g. newly mounted folder cards measuring their height) so
  // React.memo(CanvasItemRenderer) does not re-render every sibling mid-flight.
  const stableRepulsionRef = useRef(new Map<string, Position>());
  const repulsion = useMemo(() => {
    const sourceItem = documentItemId
      ? state.items.get(documentItemId)
      : undefined;
    const config = documentSource ? effectiveRepulsionConfig : repulsionConfig;
    const stackRepulsion =
      documentSource && sourceItem?.kind === "stack"
        ? computeStackCardRepulsion({
            cardId: documentSource.cardId,
            columns: layout.stackColumns,
            config,
            fanConfig,
            page: interaction.stackPages[sourceItem.id] ?? 0,
            stack: sourceItem,
          })
        : null;
    const rawItems = computeRepulsionOffsets(
      state.items,
      stackRepulsion?.source ?? sourceId,
      config
    );
    const previous = stableRepulsionRef.current;
    const items = new Map<string, Position>();
    for (const [id, next] of rawItems) {
      const prior = previous.get(id);
      items.set(
        id,
        prior && prior.x === next.x && prior.y === next.y ? prior : next
      );
    }
    stableRepulsionRef.current = items;
    return {
      cards: stackRepulsion?.offsets,
      items,
      stackId: stackRepulsion?.source.itemId,
    };
  }, [
    state.items,
    sourceId,
    documentItemId,
    documentSource,
    fanConfig,
    layout.stackColumns,
    interaction.stackPages,
    effectiveRepulsionConfig,
    repulsionConfig,
  ]);
  const onDragStart = useCallback((id: string) => setDraggingItemId(id), []);
  const onDragEnd = useCallback(() => setDraggingItemId(null), []);
  const activeItem = documentItemId
    ? state.items.get(documentItemId)
    : undefined;
  // The open street map takes the window, toolbar corner included.
  const focusedItem =
    state.focusedItemId === null
      ? undefined
      : state.items.get(state.focusedItemId);
  const isMapUnfolded =
    focusedItem?.kind === "single" && focusedItem.card.kind === "streetmap";
  // What last hid the toolbar: it waits for the map to fold out of its
  // corner, but comes straight back after the time machine.
  const [toolbarHiddenBy, setToolbarHiddenBy] = useState<
    "map" | "time-machine" | "content" | null
  >(null);
  const overlays = [state.expandedStackId, state.focusedItemId].filter(
    (id): id is string => id !== null
  );
  // The toolbar belongs to the bare desk: anything opened (a folder, the
  // writing or swag stack, a focused card, a reader) fades it out.
  const isContentOpen =
    overlays.length > 0 || activeDocument !== null || session.articleOpen;
  let toolbarHideReason: typeof toolbarHiddenBy = null;
  if (isMapUnfolded) {
    toolbarHideReason = "map";
  } else if (session.timeMachineOpen) {
    toolbarHideReason = "time-machine";
  } else if (isContentOpen) {
    toolbarHideReason = "content";
  }
  if (toolbarHideReason !== null && toolbarHideReason !== toolbarHiddenBy) {
    setToolbarHiddenBy(toolbarHideReason);
  }
  const isTimecarObscured =
    isContentOpen ||
    (draggingItemId !== null && draggingItemId !== "timecar-item");
  const showCloseButton =
    isCoarsePointer &&
    !interaction.isLocked &&
    (state.expandedStackId !== null || state.focusedItemId !== null);
  const closeShownAtRef = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    if (showCloseButton) {
      closeShownAtRef.current = performance.now();
    }
  }, [showCloseButton]);
  const { closeActive } = interaction;
  const handleCloseClick = useCallback(() => {
    if (performance.now() - closeShownAtRef.current < CLOSE_GHOST_CLICK_MS) {
      return;
    }
    closeActive();
  }, [closeActive]);
  const { canvasVisible } = session;
  const { containerRef } = viewport;
  const dofBackdropsRef = useRef(new Set<HTMLDivElement>());
  const positionDofBackdrops = useCallback((vp: ViewportState) => {
    const currentScale = vp.scale || 1;
    const translate = `${-vp.positionX / currentScale - 2}px ${-vp.positionY / currentScale - 2}px`;
    for (const element of dofBackdropsRef.current) {
      element.style.translate = translate;
    }
  }, []);
  const registerDofBackdrop = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) {
        return;
      }
      dofBackdropsRef.current.add(element);
      const vp = viewport.viewportRef.current;
      const currentScale = vp.scale || 1;
      element.style.translate = `${-vp.positionX / currentScale - 2}px ${-vp.positionY / currentScale - 2}px`;
      return () => {
        dofBackdropsRef.current.delete(element);
      };
    },
    [viewport.viewportRef]
  );
  const handleTransform = useCallback(
    (ref: ReactZoomPanPinchRef) => {
      viewport.onTransformed(ref);
      positionDofBackdrops(ref.state);
      syncLampTransform();
    },
    [positionDofBackdrops, viewport]
  );

  useLayoutEffect(() => {
    if (state.focusedItemId || state.expandedStackId) {
      positionDofBackdrops(viewport.viewportRef.current);
    }
  }, [
    positionDofBackdrops,
    state.expandedStackId,
    state.focusedItemId,
    viewport.viewportRef,
  ]);

  useEffect(() => {
    const root = containerRef.current;
    if (root && isLampOn) {
      return watchLampScene(root);
    }
  }, [containerRef, isLampOn]);

  const readerOpen = activeDocument !== null || session.articleOpen;
  useLayoutEffect(() => {
    if (!canvasVisible) {
      pauseLamp(true, "canvas");
      return () => pauseLamp(false, "canvas");
    }
    if (!readerOpen) {
      pauseLamp(false, "canvas");
      wakeLamp();
      return () => pauseLamp(false, "canvas");
    }
    // Keep the lamp running while cards repel outward and the reader backdrop
    // fades in, then pause once the opaque white sheet covers the desk.
    wakeLamp();
    const timer = window.setTimeout(() => {
      pauseLamp(true, "canvas");
    }, 450);
    return () => {
      window.clearTimeout(timer);
      pauseLamp(false, "canvas");
    };
  }, [canvasVisible, readerOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!(container && isCoarsePointer)) {
      return;
    }
    container.addEventListener("contextmenu", suppressTouchContextMenu);
    return () =>
      container.removeEventListener("contextmenu", suppressTouchContextMenu);
  }, [containerRef, isCoarsePointer]);

  useEffect(() => {
    if (!canvasVisible) {
      return;
    }
    // Pulling the page down must not refresh or bounce while the canvas pans.
    const root = document.documentElement;
    const previous = root.style.overscrollBehavior;
    root.style.overscrollBehavior = "none";
    return () => {
      root.style.overscrollBehavior = previous;
    };
  }, [canvasVisible]);

  return (
    <LayoutGroup>
      <div
        className="relative h-full w-full overflow-clip"
        data-entrance={entrance === "done" ? undefined : entrance}
        onPointerDownCapture={interaction.cancelLayoutCorrection}
        onWheelCapture={interaction.cancelLayoutCorrection}
        ref={viewport.containerRef}
      >
        {/* Unified z = 0 bare-desk shadow plane sits behind all cards. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
          ref={shadowHostRef}
        />
        <TransformWrapper
          centerOnInit={false}
          doubleClick={{ disabled: true, mode: "zoomIn" }}
          initialScale={1}
          limitToBounds={false}
          maxScale={3}
          minScale={0.3}
          onPanningStop={viewport.onStopped}
          onTransform={handleTransform}
          onZoomStop={viewport.onStopped}
          panning={{
            disabled: isDragging || interaction.isLocked,
            // A finger has no empty gutter to grab: swipes must pan from cards too.
            excluded: isCoarsePointer ? [] : ["no-pan"],
            lockAxisX,
            velocityDisabled: false,
          }}
          pinch={{ disabled: true }}
          ref={viewport.transformRef}
          wheel={{ disabled: true }}
        >
          {() => (
            <>
              <TransformComponent
                contentClass="relative !w-full !h-full"
                contentProps={GLASS_OVERFLOW_PROPS}
                wrapperClass="relative z-10 !w-full !h-full !overflow-clip touch-none [&_img]:[-webkit-touch-callout:none]"
              >
                {Array.from(state.items.values()).map((item, itemIndex) => (
                  <CanvasItemRenderer
                    cardRepulsionOffsets={
                      item.id === repulsion.stackId
                        ? repulsion.cards
                        : undefined
                    }
                    dimmed={readerOpen && item.id !== documentItemId}
                    documentOpen={
                      activeDocument?.itemId === item.id &&
                      item.kind === "single" &&
                      activeDocument.cardId === item.card.id
                    }
                    dragDisabled={
                      // On touch a swipe must pan, never lift the card under it.
                      isCoarsePointer ||
                      state.expandedStackId !== null ||
                      interaction.isLocked ||
                      state.focusedItemId !== null
                    }
                    entranceDelay={entranceDelays.get(item.id)}
                    entranceStarted={entrance !== "waiting"}
                    isExpanded={state.expandedStackId === item.id}
                    isFocused={state.focusedItemId === item.id}
                    item={item}
                    itemIndex={itemIndex}
                    key={item.id}
                    obscured={
                      item.kind === "single" &&
                      item.card.kind === "timecar" &&
                      isTimecarObscured
                    }
                    onActivate={interaction.activate}
                    onBringToFront={actions.bringItemToFront}
                    onCardHeightMeasured={actions.updateCardHeight}
                    onContentLayoutMeasured={interaction.measureContentLayout}
                    onDragEnd={onDragEnd}
                    onDragStart={onDragStart}
                    onPageChange={interaction.changePage}
                    onPositionUpdate={actions.updateItemPosition}
                    onToggleExpanded={interaction.toggleExpanded}
                    page={interaction.stackPages[item.id] ?? 0}
                    repulsionOffset={
                      repulsion.items.get(item.id) ?? ZERO_OFFSET
                    }
                    scale={viewport.scale}
                    setRootRef={interaction.registerElement}
                  />
                ))}
                <AnimatePresence>
                  {overlays.map((id) => {
                    const item = state.items.get(id);
                    if (!item) {
                      return null;
                    }
                    const isFocusOverlay = id === state.focusedItemId;
                    const blurPx = isFocusOverlay ? 8 : 4.5;
                    let vignette = DOF_VIGNETTE_STACK_DAYLIGHT;
                    if (isFocusOverlay) {
                      if (lightingMode === "nocturne") {
                        vignette = DOF_VIGNETTE_NOCTURNE;
                      } else if (isLampOn) {
                        vignette = DOF_VIGNETTE_LIT;
                      } else {
                        vignette = DOF_VIGNETTE_DAYLIGHT;
                      }
                    } else if (lightingMode === "nocturne") {
                      vignette = DOF_VIGNETTE_STACK_NOCTURNE;
                    } else if (isLampOn) {
                      vignette = DOF_VIGNETTE_STACK_LIT;
                    }
                    // Single viewport-sized optical DOF layer (no mask pass or
                    // stacked second blur) for both focused items and expanded
                    // folders, keeping rack-focus smooth on 60/120Hz screens.
                    return (
                      <motion.div
                        animate={{ opacity: 1 }}
                        className="pointer-events-auto absolute top-0 left-0 cursor-pointer will-change-[backdrop-filter,opacity]"
                        data-dof-backdrop
                        exit={{
                          opacity: 0,
                          transition: { duration: 0.28, ease: "easeInOut" },
                        }}
                        initial={{ opacity: 0 }}
                        key={`dof-${id}`}
                        ref={registerDofBackdrop}
                        style={{
                          backdropFilter: `blur(${blurPx}px) contrast(1.02) saturate(1.03)`,
                          background: vignette,
                          height:
                            viewport.dimensions.height / (viewport.scale || 1) +
                            4,
                          translate: `${-viewport.viewportRef.current.positionX / (viewport.viewportRef.current.scale || 1) - 2}px ${-viewport.viewportRef.current.positionY / (viewport.viewportRef.current.scale || 1) - 2}px`,
                          width:
                            viewport.dimensions.width / (viewport.scale || 1) +
                            4,
                          zIndex: item.zIndex - 1,
                        }}
                        transition={{
                          delay: 0.016,
                          duration: 0.36,
                          ease: DOF_ENTER_EASE,
                        }}
                      />
                    );
                  })}
                </AnimatePresence>
              </TransformComponent>
              {isLampOn ? (
                <Suspense fallback={null}>
                  <DeskLampRoom
                    onShadowsCast={handleLampShadowsCast}
                    shadowHostRef={shadowHostRef}
                  />
                </Suspense>
              ) : null}
              {/* Phones keep one bounded column: nothing to tune or reset. */}
              {layout.compact ? null : (
                <div
                  className={tw(
                    // Its own layer above the canvas: while it fades, opacity
                    // makes it a stacking context, and without a z-index the
                    // fixed controls inside would sink under the scene until
                    // the fade ended.
                    "canvas-entrance-chrome relative z-50 transition-opacity duration-300 ease-out",
                    // Back only once the map has folded out of its corner.
                    // The unfolded map is focused content too.
                    isContentOpen && "pointer-events-none opacity-0",
                    !isContentOpen &&
                      toolbarHiddenBy === "map" &&
                      "delay-[650ms]",
                    // Gone at once while the time machine scales the canvas:
                    // the controls belong to the desk, and their glass
                    // would refract a stale snapshot of the shrinking
                    // canvas. They fade back afterwards.
                    session.timeMachineOpen &&
                      "invisible opacity-0 transition-none"
                  )}
                  inert={isContentOpen || session.timeMachineOpen}
                >
                  {showControls ? (
                    <Suspense fallback={null}>
                      <CanvasControls />
                    </Suspense>
                  ) : null}
                </div>
              )}
              <AnimatePresence>
                {showCloseButton ? (
                  <motion.div
                    animate={{ opacity: 1, y: 0 }}
                    className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center"
                    exit={{ opacity: 0, y: 16 }}
                    initial={{ opacity: 0, y: 16 }}
                    key="close"
                  >
                    <button
                      className="active:bg-foreground1 pointer-events-auto flex items-center gap-2 rounded-full bg-[color-mix(in_oklab,rgb(38_37_31/0.8),rgb(26_32_44/0.9)_var(--night-amount))] px-5 py-3.5 font-medium text-[color-mix(in_oklab,#fff,#eaeef5_var(--night-amount))] shadow-lg ring-1 ring-[rgb(255_255_255/calc(0.15*var(--night)))] backdrop-blur"
                      data-no-collapse
                      onClick={handleCloseClick}
                      type="button"
                    >
                      <XIcon size={16} weight="bold" />
                      Close
                    </button>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </>
          )}
        </TransformWrapper>
        {DocumentModals ? (
          <DocumentModals
            activeDocument={interaction.activeDocument}
            activeItem={activeItem}
            onClose={interaction.closeDocument}
          />
        ) : null}
      </div>
    </LayoutGroup>
  );
};
