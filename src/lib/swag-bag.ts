/**
 * The silver zip pouch that holds the swag collection: its die-cut outline,
 * the stickers lying loose inside and the front film puffed over them.
 *
 * The bag is sealed with air in it, not vacuum packed: the front is a stiff
 * membrane welded to the back along the seals and the zip, puffed into a
 * pillow that floats over the pile. A hundred stickers spread over the back
 * make a layer about a millimetre thick, a px or two at this size, so the
 * pile barely lifts the film and never prints through it. It is solved as
 * an obstacle problem, projected successive over-relaxation of
 * `-Δh = pressure` with `pile <= h <= fingertip`. Stickers are 2D rigid
 * cards that slide on the back panel: thrown about when the bag is flung,
 * and poured out of (and back into) the zip.
 *
 * All lengths are the bag's local CSS px. Pure and DOM-free: the WebGL
 * renderer and `SwagGroup` both read it.
 */

import { isStickerVisible } from "./swag-bag-confine";
import type { BagSticker } from "./swag-bag-types";

export {
  BAG_BACK_OVERHANG,
  BAG_BACK_STRIP,
  BAG_BOTTOM_SEAL,
  BAG_HEIGHT,
  BAG_PEEK_OPEN,
  BAG_POCKET,
  BAG_RADIUS,
  BAG_SIDE_SEAL,
  BAG_SLIT_DEPTH,
  BAG_STICKER_THICKNESS,
  BAG_TITLE_BASELINE,
  BAG_TITLE_SIZE,
  BAG_TOP_SEAL,
  BAG_WIDTH,
  BAG_WINDOW,
  BAG_ZIP_BAND,
  BAG_ZIP_GAP,
  BAG_ZIP_SPLIT,
  BAG_ZIP_Y,
  FILM_CELL,
  FILM_COLS,
  FILM_ROWS,
} from "./swag-bag-constants";
export { confineSticker } from "./swag-bag-confine";
export { getBagMouthPose, getBagPileSlots, getPileLift } from "./swag-bag-pile";
export { createBagSimulation } from "./swag-bag-simulation";
export type {
  BagFinger,
  BagPileSlot,
  BagSimulation,
  BagSticker,
  BagStickerPhase,
} from "./swag-bag-types";

/** Stickers that show in the bag right now, bottom of the pile first. */
export const getVisibleBagStickers = (stickers: readonly BagSticker[]) =>
  stickers.filter(isStickerVisible);
