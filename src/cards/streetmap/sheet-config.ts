import { FOLD_COLUMNS, FOLD_ROWS } from "@/lib/map-fold";
import { LANDSCAPE_PRINT, PORTRAIT_PRINT, type PrintLayout } from "./sheet-art";

export const PANELS = Array.from(
  { length: FOLD_ROWS * FOLD_COLUMNS },
  (_, i) => ({
    column: i % FOLD_COLUMNS,
    row: Math.floor(i / FOLD_COLUMNS),
  })
);

/** Repeated edges hide antialiasing gaps; the cover needs a wider bleed. */
export const BLEED = 1;
export const COVER_BLEED = 2;
export const CLOSE_HANDOFF_LEAD_S = 0.06;
export const SHADOW_PAD = 220;
export const FIT_MARGIN = { x: 28, y: 28 };
export const COMPACT_FIT_MARGIN = { x: 10, y: 10 };
export const MAX_SCREEN_SCALE = 1.5;
export const FLING_DECAY = 5;
export const FLING_STOP = 12;
export const ZOOM_RATE = 14;

/** A portrait phone turns the open sheet and its print upright together. */
export const getPrintLayout = (compact: boolean): PrintLayout =>
  compact && window.innerHeight > window.innerWidth
    ? PORTRAIT_PRINT
    : LANDSCAPE_PRINT;
export const getFrameSize = ({ frame }: PrintLayout) => ({
  height: frame.height,
  width: frame.width,
});

const getNightVeil = (amount: number) =>
  `rgb(6 8 12 / calc(var(--night, 0) * ${amount}))`;
const getShadeStyle = (bleed: number, veil: string) =>
  ({ backgroundColor: veil, inset: -bleed }) as const;
const NIGHT_VEIL_FRONT = getNightVeil(0.3);
const NIGHT_VEIL_BACK = getNightVeil(0.49);
export const FRONT_SHADE_STYLE = getShadeStyle(BLEED, NIGHT_VEIL_FRONT);
export const BACK_SHADE_STYLE = getShadeStyle(BLEED, NIGHT_VEIL_BACK);
export const COVER_BACK_SHADE_STYLE = getShadeStyle(
  COVER_BLEED,
  NIGHT_VEIL_BACK
);
