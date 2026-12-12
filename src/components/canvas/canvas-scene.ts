import { useAtomValue } from "jotai";
import { useCallback, useRef, useState } from "react";
import {
  deskLampAtom,
  fanConfigAtom,
  lightingModeAtom,
  repulsionConfigAtom,
} from "@/context/atoms";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useCanvasSession } from "@/context/canvas-session";
import {
  type ActiveDocument,
  useCanvasInteractions,
} from "@/hooks/use-canvas-interactions";
import { useCanvasState } from "@/hooks/use-canvas-state";
import { useCanvasViewport } from "@/hooks/use-canvas-viewport";
import { useOpenItemLink } from "@/hooks/use-open-item-link";
import { useIgnoreSyntheticMouseEvents } from "@/hooks/use-touch-input";
import type { PanBounds } from "@/lib/pan-bounds";
import type { CanvasItem } from "@/types/canvas";
import { useCloseButton } from "./canvas-close-button";
import { useDofBackdrops } from "./canvas-dof";
import { useCanvasLampEntrance } from "./canvas-lamp-entrance";
import { useDocumentModals } from "./canvas-lazy";
import { getScenePanBounds } from "./canvas-pan-bounds";
import { useCanvasRepulsion } from "./canvas-repulsion";
import { useCanvasWindowEffects } from "./canvas-window-effects";

/** Every hook the desk scene runs, in one place, with what its view reads. */
export const useCanvasScene = (initialItems: CanvasItem[]) => {
  const { isCoarsePointer, layout } = useCanvasEnvironment();
  const [baselineItems] = useState(initialItems);
  const { state, actions } = useCanvasState(baselineItems);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const isDragging = draggingItemId !== null;
  const [activeDocument, setActiveDocument] = useState<ActiveDocument>(null);
  const session = useCanvasSession();

  const DocumentModals = useDocumentModals(activeDocument, session.articleOpen);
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
  const { entrance, entranceDelays, handleLampShadowsCast, shadowHostRef } =
    useCanvasLampEntrance({
      baselineItems,
      containerRef: viewport.containerRef,
      isLampOn,
      layout,
      lightingMode,
      onCanvasEntrance: session.onCanvasEntrance,
    });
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
    getScenePanBounds(state, fanConfig, interaction, layout, viewport);
  const { documentItemId, repulsion } = useCanvasRepulsion({
    activeDocument,
    dimensions: viewport.dimensions,
    fanConfig,
    layout,
    repulsionConfig,
    session,
    stackPages: interaction.stackPages,
    state,
  });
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
  const controlsHidden = isContentOpen || session.mossWorldOpen;
  let toolbarHideReason: typeof toolbarHiddenBy = null;
  if (isMapUnfolded) {
    toolbarHideReason = "map";
  } else if (session.timeMachineOpen || session.mossWorldOpen) {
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
  const handleCloseClick = useCloseButton(
    showCloseButton,
    interaction.closeActive
  );
  const { canvasVisible } = session;
  const { containerRef } = viewport;
  const { handleTransform, registerDofBackdrop } = useDofBackdrops(
    viewport,
    state
  );
  const readerOpen = activeDocument !== null || session.articleOpen;
  useCanvasWindowEffects({
    canvasVisible,
    containerRef,
    isCoarsePointer,
    isLampOn,
    readerOpen,
  });
  return {
    actions,
    activeDocument,
    activeItem,
    controlsHidden,
    documentItemId,
    DocumentModals,
    entrance,
    entranceDelays,
    handleCloseClick,
    handleLampShadowsCast,
    handleTransform,
    interaction,
    isContentOpen,
    isCoarsePointer,
    isDragging,
    isLampOn,
    isTimecarObscured,
    layout,
    lightingMode,
    lockAxisX,
    onDragEnd,
    onDragStart,
    overlays,
    readerOpen,
    registerDofBackdrop,
    repulsion,
    session,
    shadowHostRef,
    showCloseButton,
    state,
    toolbarHiddenBy,
    viewport,
  };
};
