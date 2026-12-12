import { useCallback, useContext } from "react";
import { SingleCardItem } from "@/components/canvas/single-card-item";
import { CardStack } from "@/components/groups/card-group";
import { DesktopCanvasContentContext } from "@/context/desktop-canvas-content";
import type { CanvasItem, Position } from "@/types/canvas";

export interface CanvasItemRendererProps {
  cardRepulsionOffsets?: ReadonlyMap<string, Position>;
  /** Fades background items subtly while another card opens into a reader. */
  dimmed?: boolean;
  documentOpen?: boolean;
  dragDisabled: boolean;
  /** Milliseconds after the scene's entrance starts that this item rises. */
  entranceDelay?: number;
  /** False while the scene holds its entrance for the first view. */
  entranceStarted?: boolean;
  isExpanded: boolean;
  isFocused: boolean;
  item: CanvasItem;
  itemIndex: number;
  obscured?: boolean;
  onActivate?: (id: string, cardId?: string, trigger?: HTMLElement) => void;
  onBringToFront: (id: string) => void;
  onCardHeightMeasured?: (id: string, cardId: string, height: number) => void;
  onContentLayoutMeasured?: (id: string, height: number) => void;
  onDragEnd?: () => void;
  onDragStart?: (id: string) => void;
  onPageChange?: (id: string, page: number) => void;
  onPositionUpdate: (id: string, position: Position) => void;
  onToggleExpanded: (id: string) => void;
  page?: number;
  repulsionOffset: Position;
  scale: number;
  setRootRef?: (id: string, el: HTMLDivElement | null) => void;
}

export const CanvasItemContent = ({
  cardRepulsionOffsets,
  documentOpen = false,
  item,
  scale,
  isExpanded,
  isFocused,
  dragDisabled,
  obscured = false,
  repulsionOffset,
  onBringToFront: bringToFront,
  onToggleExpanded: toggleExpanded,
  onPositionUpdate: updatePosition,
  onDragStart: startDrag,
  onDragEnd,
  onCardHeightMeasured: measureCard,
  onContentLayoutMeasured: measureContent,
  onActivate: activate,
  onPageChange: changePage,
  page,
  setRootRef: registerElement,
}: CanvasItemRendererProps) => {
  const desktop = useContext(DesktopCanvasContentContext);
  const onBringToFront = useCallback(
    () => bringToFront(item.id),
    [bringToFront, item.id]
  );
  const onToggleExpanded = useCallback(
    () => toggleExpanded(item.id),
    [toggleExpanded, item.id]
  );
  const onPositionUpdate = useCallback(
    (position: Position) => updatePosition(item.id, position),
    [updatePosition, item.id]
  );
  const onCardHeightMeasured = useCallback(
    (cardId: string, height: number) => measureCard?.(item.id, cardId, height),
    [measureCard, item.id]
  );
  const onActivate = useCallback(
    (trigger?: HTMLElement) => activate?.(item.id, undefined, trigger),
    [activate, item.id]
  );
  const onActivateCard = useCallback(
    (cardId: string, trigger: HTMLElement) =>
      activate?.(item.id, cardId, trigger),
    [activate, item.id]
  );
  const onPageChange = useCallback(
    (nextPage: number) => changePage?.(item.id, nextPage),
    [changePage, item.id]
  );
  const onContentLayoutMeasured = useCallback(
    (height: number) => measureContent?.(item.id, height),
    [measureContent, item.id]
  );
  const onDragStart = useCallback(
    () => startDrag?.(item.id),
    [startDrag, item.id]
  );
  const setRootRef = useCallback(
    (element: HTMLDivElement | null) => registerElement?.(item.id, element),
    [registerElement, item.id]
  );
  if (item.kind === "single") {
    return (
      <SingleCardItem
        documentOpen={documentOpen}
        dragDisabled={dragDisabled}
        isFocused={isFocused}
        item={item}
        obscured={obscured}
        onActivate={onActivate}
        onBringToFront={onBringToFront}
        onCardHeightMeasured={onCardHeightMeasured}
        onDragEnd={onDragEnd}
        onDragStart={onDragStart}
        onPositionUpdate={onPositionUpdate}
        repulsionOffset={repulsionOffset}
        scale={scale}
        setRootRef={setRootRef}
      />
    );
  }

  if (item.kind === "funstack") {
    if (!desktop) {
      throw new Error(`Missing desktop renderer for ${item.kind}`);
    }
    const { FunProjectGroup } = desktop;
    return (
      <FunProjectGroup
        dragDisabled={dragDisabled}
        isExpanded={isExpanded}
        item={item}
        onBringToFront={onBringToFront}
        onCardHeightMeasured={onCardHeightMeasured}
        onContentLayoutMeasured={onContentLayoutMeasured}
        onDragEnd={onDragEnd}
        onDragStart={onDragStart}
        onPositionUpdate={onPositionUpdate}
        onToggleExpanded={onToggleExpanded}
        repulsionOffset={repulsionOffset}
        scale={scale}
        setRootRef={setRootRef}
      />
    );
  }

  if (item.kind === "swagstack") {
    if (!desktop) {
      throw new Error(`Missing desktop renderer for ${item.kind}`);
    }
    const { SwagGroup } = desktop;
    return (
      <SwagGroup
        dragDisabled={dragDisabled}
        isExpanded={isExpanded}
        item={item}
        onBringToFront={onBringToFront}
        onCardHeightMeasured={onCardHeightMeasured}
        onDragEnd={onDragEnd}
        onDragStart={onDragStart}
        onPositionUpdate={onPositionUpdate}
        onToggleExpanded={onToggleExpanded}
        repulsionOffset={repulsionOffset}
        scale={scale}
        setRootRef={setRootRef}
      />
    );
  }

  // item.kind === "stack"
  return (
    <CardStack
      cardRepulsionOffsets={cardRepulsionOffsets}
      dragDisabled={dragDisabled}
      isExpanded={isExpanded}
      onActivateCard={onActivateCard}
      onBringToFront={onBringToFront}
      onCardHeightMeasured={onCardHeightMeasured}
      onDragEnd={onDragEnd}
      onDragStart={onDragStart}
      onPageChange={onPageChange}
      onPositionUpdate={onPositionUpdate}
      onToggleExpanded={onToggleExpanded}
      page={page}
      repulsionOffset={repulsionOffset}
      scale={scale}
      setRootRef={setRootRef}
      stack={item}
    />
  );
};
