import { CanvasItemRenderer } from "./canvas-item";
import type { useCanvasScene } from "./canvas-scene";

export type CanvasSceneState = ReturnType<typeof useCanvasScene>;

const ZERO_OFFSET = { x: 0, y: 0 } as const;

/** The scene's items, each bound to the scene's state and interactions. */
export const renderCanvasItems = ({
  actions,
  activeDocument,
  documentItemId,
  entrance,
  entranceDelays,
  interaction,
  isCoarsePointer,
  isTimecarObscured,
  onDragEnd,
  onDragStart,
  readerOpen,
  repulsion,
  state,
  viewport,
}: CanvasSceneState) =>
  Array.from(state.items.values()).map((item, itemIndex) => (
    <CanvasItemRenderer
      cardRepulsionOffsets={
        item.id === repulsion.stackId ? repulsion.cards : undefined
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
      repulsionOffset={repulsion.items.get(item.id) ?? ZERO_OFFSET}
      scale={viewport.scale}
      setRootRef={interaction.registerElement}
    />
  ));
