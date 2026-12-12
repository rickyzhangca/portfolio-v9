import {
  BAG_WIDTH,
  BAG_WINDOW,
  TOP_LAYER_COLUMNS,
  TOP_LAYER_ROWS,
  LOWER_MARGIN,
  PILE_LIFT_BOTTOM,
  PILE_REACH_FROM,
  PILE_PEEK_FROM,
  PILE_PEEK_OUT,
  PEEK_MOUTH,
} from "./swag-bag-constants";
import { smoothstep, clamp, createRandom } from "./swag-bag-math";
import type { BagPileSlot } from "./swag-bag-types";

/**
 * How far a pile sticker (its top `top` px down the bag, `height` tall, at
 * `layer` 0 bottom .. 1 top) rises while the bag is hovered.
 */
export const getPileLift = (top: number, height: number, layer: number) => {
  const toMouth = Math.max(0, top - PEEK_MOUTH);
  const reach = smoothstep(PILE_REACH_FROM, PILE_PEEK_FROM, layer);
  const out =
    clamp((layer - PILE_PEEK_FROM) / (1 - PILE_PEEK_FROM), 0, 1) *
    PILE_PEEK_OUT *
    height;
  return Math.max(PILE_LIFT_BOTTOM, toMouth * reach) + out;
};

/**
 * Where the pile's stickers lie, bottom first: one of each picture, never a
 * repeat. The top layer covers the window in a loose grid; the rest lie
 * scattered under it, some reaching under the foil.
 */
export const createPileSlots = (count: number) => {
  const random = createRandom(20_251_206);
  const topCount = Math.min(count, TOP_LAYER_COLUMNS * TOP_LAYER_ROWS);
  const lowerCount = count - topCount;
  const lower: BagPileSlot[] = [];
  const left = BAG_WINDOW.x - LOWER_MARGIN;
  const top = BAG_WINDOW.y - LOWER_MARGIN;
  for (let index = 0; index < lowerCount; index += 1) {
    lower.push({
      angle: (random() * 2 - 1) * 34,
      height: 48 + random() * 12,
      x: left + random() * (BAG_WINDOW.width + LOWER_MARGIN * 2),
      y: top + random() * (BAG_WINDOW.height + LOWER_MARGIN * 2),
    });
  }
  const upper: BagPileSlot[] = [];
  const cellWidth = BAG_WINDOW.width / TOP_LAYER_COLUMNS;
  const cellHeight = BAG_WINDOW.height / TOP_LAYER_ROWS;
  for (let cell = 0; cell < TOP_LAYER_COLUMNS * TOP_LAYER_ROWS; cell += 1) {
    const col = cell % TOP_LAYER_COLUMNS;
    const row = Math.floor(cell / TOP_LAYER_COLUMNS);
    upper.push({
      angle: (random() * 2 - 1) * 24,
      height: 50 + random() * 10,
      x: BAG_WINDOW.x + (col + 0.5 + (random() - 0.5) * 0.45) * cellWidth,
      y: BAG_WINDOW.y + (row + 0.5 + (random() - 0.5) * 0.4) * cellHeight,
    });
  }
  // Shuffle the top layer, so overlaps run every which way.
  for (let index = upper.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    const swap = upper[index];
    const with_ = upper[other];
    if (swap && with_) {
      upper[index] = with_;
      upper[other] = swap;
    }
  }
  return [...lower, ...upper.slice(0, topCount)];
};

export const pileSlots = new Map<number, BagPileSlot[]>();

/** Where each of `count` pile stickers lies when packed, bottom first. */
export const getBagPileSlots = (count: number): readonly BagPileSlot[] => {
  let slots = pileSlots.get(count);
  if (!slots) {
    slots = createPileSlots(count);
    pileSlots.set(count, slots);
  }
  return slots;
};

/**
 * Where a loose sticker crosses the mouth on its way out of the bag (or back
 * in): its centre along the zip, kept clear of the seals, and a slight turn.
 */
export const getBagMouthPose = (index: number) => {
  const random = createRandom(7919 * (index + 1));
  random();
  return {
    angle: (random() * 2 - 1) * 9,
    x: BAG_WIDTH / 2 + (random() * 2 - 1) * 28,
  };
};
