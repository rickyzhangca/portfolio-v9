import {
  BAG_WIDTH,
  BAG_POCKET,
  LEAVE_SPREAD_S,
  LEAVE_SPEED,
  ENTER_SPREAD_S,
  ENTER_DELAY_S,
  REST_SPEED,
  PILE_LIFT_LAG,
} from "./swag-bag-constants";
import { degrees, clamp } from "./swag-bag-math";
import type { BagSticker } from "./swag-bag-types";
import { getPileLift, getBagPileSlots } from "./swag-bag-pile";
import { confineSticker } from "./swag-bag-confine";

export const createBagStickers = (
  aspects: readonly number[],
  open: boolean
): BagSticker[] => {
  const slots = getBagPileSlots(aspects.length);
  return slots.map((slot, image) => {
    const aspect = aspects[image] ?? 1;
    const halfHeight = slot.height / 2;
    const halfWidth = (slot.height * clamp(aspect, 0.6, 1.6)) / 2;
    const sticker: BagSticker = {
      angle: degrees(slot.angle),
      delay: 0,
      halfHeight,
      halfWidth,
      home: { angle: degrees(slot.angle), x: slot.x, y: slot.y },
      image,
      phase: open ? "out" : "in",
      va: 0,
      vx: 0,
      vy: 0,
      x: slot.x,
      y: slot.y,
    };
    for (let pass = 0; pass < 24; pass += 1) {
      if (!confineSticker(sticker)) {
        break;
      }
    }
    sticker.home = { angle: sticker.angle, x: sticker.x, y: sticker.y };
    return sticker;
  });
};

/** Where a packed sticker rests now: home, drawn up while hovered. */
export const getStickerRestY = (
  sticker: BagSticker,
  pileLift: number,
  lastImage: number
) => {
  if (pileLift <= 0) {
    return sticker.home.y;
  }
  const layer = sticker.image / lastImage;
  const share = clamp(
    (pileLift - (1 - layer) * PILE_LIFT_LAG) / (1 - PILE_LIFT_LAG),
    0,
    1
  );
  const lift = getPileLift(
    sticker.home.y - sticker.halfHeight,
    sticker.halfHeight * 2,
    layer
  );
  return sticker.home.y - lift * share * share * (3 - 2 * share);
};

export const isBagStickerMoving = (
  sticker: BagSticker,
  restYOf: (sticker: BagSticker) => number
) =>
  sticker.phase === "leaving" ||
  sticker.phase === "entering" ||
  Math.hypot(sticker.vx, sticker.vy) >= REST_SPEED ||
  Math.abs(sticker.va) >= 0.01 ||
  (sticker.phase === "in" &&
    Math.hypot(sticker.home.x - sticker.x, restYOf(sticker) - sticker.y) >
      0.05);

/** Sends the pile out of the zip (`next`) or back in through it. */
export const setStickersOpen = (
  stickers: readonly BagSticker[],
  next: boolean,
  immediate: boolean
) => {
  const total = Math.max(stickers.length - 1, 1);
  stickers.forEach((sticker, index) => {
    // The top of the pile leaves first, the bottom comes back first.
    const order = index / total;
    if (next && sticker.phase !== "out") {
      sticker.phase = immediate ? "out" : "leaving";
      sticker.delay = immediate ? 0 : (1 - order) * LEAVE_SPREAD_S;
      sticker.vy = Math.min(sticker.vy, -LEAVE_SPEED);
    } else if (!next && sticker.phase !== "in") {
      if (immediate) {
        sticker.phase = "in";
        sticker.x = sticker.home.x;
        sticker.y = sticker.home.y;
        sticker.angle = sticker.home.angle;
        sticker.vx = 0;
        sticker.vy = 0;
        sticker.va = 0;
        sticker.delay = 0;
        return;
      }
      // Back in through the zip, sliding down under the foil into view.
      sticker.phase = "entering";
      sticker.delay = ENTER_DELAY_S + order * ENTER_SPREAD_S;
      sticker.x = sticker.home.x + (BAG_WIDTH / 2 - sticker.home.x) * 0.35;
      sticker.y = BAG_POCKET.top - sticker.halfHeight * 0.4;
      sticker.angle = sticker.home.angle * 0.4;
      sticker.vx = 0;
      sticker.vy = 260;
      sticker.va = 0;
    }
  });
};
