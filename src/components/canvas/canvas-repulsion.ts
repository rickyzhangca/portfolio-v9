import { useMemo, useRef } from "react";
import type { useCanvasSession } from "@/context/canvas-session";
import type { ActiveDocument } from "@/hooks/use-canvas-interactions";
import { useViewportConfig } from "@/hooks/use-viewport-config";
import type { CanvasLayout } from "@/lib/canvas-layout";
import type { FanConfig } from "@/lib/fan";
import {
  computeRepulsionOffsets,
  computeStackCardRepulsion,
  type RepulsionConfig,
} from "@/lib/repulsion";
import type { CanvasState, Position } from "@/types/canvas";

interface CanvasRepulsionOptions {
  activeDocument: ActiveDocument;
  dimensions: { height: number; width: number };
  fanConfig: FanConfig;
  layout: CanvasLayout;
  repulsionConfig: RepulsionConfig;
  session: ReturnType<typeof useCanvasSession>;
  stackPages: Record<string, number>;
  state: CanvasState;
}

/** Each item's repulsion offsets, stable across unrelated state updates. */
export const useCanvasRepulsion = ({
  activeDocument,
  dimensions,
  fanConfig,
  layout,
  repulsionConfig,
  session,
  stackPages,
  state,
}: CanvasRepulsionOptions) => {
  const { effectiveRepulsionConfig } = useViewportConfig({
    baseRepulsionConfig: repulsionConfig,
    viewportDimensions: dimensions,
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
            page: stackPages[sourceItem.id] ?? 0,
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
    stackPages,
    effectiveRepulsionConfig,
    repulsionConfig,
  ]);
  return { documentItemId, repulsion };
};
