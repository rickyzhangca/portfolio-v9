import { Suspense } from "react";
import { tw } from "@/lib/utils";
import { CanvasItemRenderer } from "./canvas-item";
import { CanvasControls, DeskLampRoom } from "./canvas-lazy";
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

/** The lamp's room and the toolbar, over the camera's scene. */
export const renderCanvasChrome = ({
  controlsHidden,
  entrance,
  handleLampShadowsCast,
  isContentOpen,
  isLampOn,
  layout,
  session,
  shadowHostRef,
  toolbarHiddenBy,
}: CanvasSceneState) => (
  <>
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
          "canvas-entrance-chrome relative z-50",
          controlsHidden && "pointer-events-none",
          session.timeMachineOpen && "invisible"
        )}
        data-controls-hidden={controlsHidden ? "" : undefined}
        data-controls-map-return={
          !controlsHidden && toolbarHiddenBy === "map" ? "" : undefined
        }
        inert={
          entrance === "waiting" ||
          isContentOpen ||
          session.timeMachineOpen ||
          session.mossWorldOpen
        }
      >
        <Suspense fallback={null}>
          <CanvasControls />
        </Suspense>
      </div>
    )}
  </>
);
