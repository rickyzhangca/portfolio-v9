import type { RefObject } from "react";
import type { ViewportState } from "@/types/canvas";

export type ActiveDocument = {
  cardId: string;
  kind: "resume" | "about";
  itemId: string;
} | null;

export interface PendingLayout {
  id: string;
  viewport: ViewportState;
}

/** Return positions and the pending layout correction shared by the sub-hooks. */
export interface InteractionRefs {
  pendingLayoutRef: RefObject<PendingLayout | null>;
  preFocusViewportRef: RefObject<ViewportState | null>;
  preStackViewportRef: RefObject<ViewportState | null>;
}
