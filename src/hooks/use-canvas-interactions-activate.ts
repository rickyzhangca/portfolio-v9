import { useCallback } from "react";
import { getInteractionPolicy } from "@/cards/registry";
import type { useCanvasSession } from "@/context/canvas-session";
import { AnalyticsEvents, track } from "@/lib/analytics";
import { getCanvasCard } from "@/lib/canvas-card";
import type { CanvasState, ViewportState } from "@/types/canvas";
import type {
  ActiveDocument,
  InteractionRefs,
} from "./use-canvas-interactions-types";

interface ActivateOptions
  extends Pick<InteractionRefs, "preFocusViewportRef" | "pendingLayoutRef"> {
  bringItemToFront: (id: string) => void;
  cancelFocusReturn: () => void;
  closeFocus: () => void;
  getFocusViewport: (id: string) => ViewportState | null;
  getViewport: () => ViewportState;
  isLocked: boolean;
  panTo: (target: ViewportState) => void;
  session: ReturnType<typeof useCanvasSession>;
  setActiveDocument: (document: ActiveDocument) => void;
  setFocusedItem: (id: string | null) => void;
  state: CanvasState;
  trackFocus: (id: string, opening: boolean) => void;
}

export const useCanvasActivate = ({
  bringItemToFront,
  cancelFocusReturn,
  closeFocus,
  getFocusViewport,
  getViewport,
  isLocked,
  panTo,
  pendingLayoutRef,
  preFocusViewportRef,
  session,
  setActiveDocument,
  setFocusedItem,
  state,
  trackFocus,
}: ActivateOptions) =>
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are stable and read at call time
  useCallback(
    (id: string, cardId?: string, trigger?: HTMLElement) => {
      const item = state.items.get(id);
      if (isLocked || !item) {
        return;
      }
      const card = getCanvasCard(item, cardId);
      if (!card) {
        return;
      }
      const policy = getInteractionPolicy(card.kind);
      pendingLayoutRef.current = null;
      cancelFocusReturn();
      if (policy.activate === "open-modal") {
        const { kind } = card;
        if (kind === "resume" || kind === "about") {
          bringItemToFront(id);
          setActiveDocument({ cardId: card.id, itemId: id, kind });
          track(
            kind === "resume"
              ? AnalyticsEvents.RESUME_VIEW
              : AnalyticsEvents.ABOUT_VIEW
          );
        } else if (card.kind === "article" && trigger) {
          bringItemToFront(id);
          session.openArticle?.(
            card.content.slug,
            { cardId: card.id, itemId: id },
            trigger
          );
        }
        return;
      }
      if (policy.activate !== "toggle-focus" || item.kind !== "single") {
        return;
      }
      if (state.focusedItemId === id) {
        closeFocus();
        trackFocus(id, false);
        return;
      }
      const viewport = getViewport();
      preFocusViewportRef.current ??= { ...viewport };
      setFocusedItem(id);
      bringItemToFront(id);
      trackFocus(id, true);
      const target = getFocusViewport(id);
      if (target) {
        panTo(target);
      }
    },
    [
      bringItemToFront,
      cancelFocusReturn,
      closeFocus,
      getFocusViewport,
      getViewport,
      isLocked,
      panTo,
      setActiveDocument,
      setFocusedItem,
      state.focusedItemId,
      state.items,
      session.openArticle,
      trackFocus,
    ]
  );
