import type { MacbookSticker } from "@/cards/registry";

export interface LitMacbookProps {
  hoveredSticker: string | null;
  isFocused?: boolean;
  lidSrc: string;
  onFail: () => void;
  onReady?: () => void;
  stickers: MacbookSticker[];
}

/** Room around the card for shadows, in local px (covers max offset + mip blur tail). */
export const CANVAS_MARGIN = 180;
export const LID_PAD = 172;
export const STICKER_PAD = 12;
export const LID_LIFT = 24;
/** Shadows expand only on real drag or focus, not on hover/click. */
export const LID_HOVER_LIFT = LID_LIFT;
/** Slightly higher lift when focused, kept well inside LID_PAD so shadow never clips. */
export const LID_FOCUS_LIFT = 36;
/** Vinyl stickers adhere flush to the lid and lift only subtly on hover. */
export const STICKER_LIFT = 0.35;
export const STICKER_HOVER_LIFT = 1.8;
/** How quickly the lid and stickers follow a hover, per second. */
export const LIFT_RATE = 14;

export const ease = (value: number, target: number, elapsed: number) =>
  value + (target - value) * (1 - Math.exp(-elapsed * LIFT_RATE));
