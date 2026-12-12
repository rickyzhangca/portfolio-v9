import type { RefObject } from "react";
import type { ViewportState } from "@/types/canvas";

export type ActiveDocument = {
  cardId: string;
  kind: "resume" | "about";
  itemId: string;
} | null;

export interface InteractionRefs {
  preFocusViewportRef: RefObject<ViewportState | null>;
  preStackViewportRef: RefObject<ViewportState | null>;
}
