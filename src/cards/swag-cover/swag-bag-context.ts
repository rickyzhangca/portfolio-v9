import { createContext } from "react";
import type { SwagItem } from "@/types/canvas";

export interface SwagBagState {
  /**
   * The canvas under the loose stickers, where the bag draws the strip above
   * its zip: stickers rise from the slit over the zip's back half.
   */
  backCanvas: HTMLCanvasElement | null;
  isExpanded: boolean;
  /** A pointer hovers the closed bag: the zip parts and a few peek out. */
  isPeeking: boolean;
  swags: readonly SwagItem[];
}

/**
 * What the swag cover needs from its group: whether the stickers are out of
 * the bag or peeking from it, which ones it holds and where to draw its back.
 * The card registry passes cards only their content.
 */
export const SwagBagContext = createContext<SwagBagState>({
  backCanvas: null,
  isExpanded: false,
  isPeeking: false,
  swags: [],
});
