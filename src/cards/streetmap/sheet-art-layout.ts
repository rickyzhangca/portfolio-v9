import { SHEET_HEIGHT, SHEET_WIDTH } from "@/lib/map-fold";

/**
 * The street map's printed artwork, in sheet px: the paper, the frame and
 * furniture around the live map on the front, and the index, legend and
 * covers on the back.
 */

export const PAPER = "#f4f1e8";
export const INK = "#1d1c1a";
export const YELLOW = "#ffd21f";
/** Where nothing is drawn yet: the legend's "Not drawn yet". */
export const UNDRAWN = "#dfe6eb";
export const FONT = "Helvetica Neue, Arial, sans-serif";

export interface PrintRect {
  height: number;
  width: number;
  x: number;
  y: number;
}

/**
 * How the front is printed. A portrait sheet (phones held upright) is the
 * same paper turned a quarter: its print is laid out tall, then turned into
 * the sheet, so it reads upright once the open sheet is turned on screen.
 */
export interface PrintLayout {
  columns: number;
  /** The map's frame, in layout px. */
  frame: PrintRect;
  /** Sheet px to layout px, as a 2D matrix [a, b, c, d, e, f]. */
  fromSheet: readonly number[];
  height: number;
  rows: number;
  /** The title block over the lake, bottom left of the frame. */
  titleBlock: PrintRect;
  /** Layout px to sheet px, as a 2D matrix [a, b, c, d, e, f]. */
  toSheet: readonly number[];
  /** Whether the layout is the sheet turned a quarter clockwise. */
  turned: boolean;
  width: number;
}

const createLayout = (
  width: number,
  height: number,
  columns: number,
  rows: number,
  turned: boolean
): PrintLayout => {
  const frame = { height: height - 18 - 12, width: width - 24, x: 12, y: 18 };
  return {
    columns,
    frame,
    fromSheet: turned ? [0, 1, -1, 0, SHEET_HEIGHT, 0] : [1, 0, 0, 1, 0, 0],
    height,
    rows,
    titleBlock: {
      height: 48,
      width: 132,
      x: frame.x + 6,
      y: frame.y + frame.height - 54,
    },
    toSheet: turned ? [0, -1, 1, 0, 0, SHEET_HEIGHT] : [1, 0, 0, 1, 0, 0],
    turned,
    width,
  };
};

export const LANDSCAPE_PRINT = createLayout(
  SHEET_WIDTH,
  SHEET_HEIGHT,
  8,
  4,
  false
);
export const PORTRAIT_PRINT = createLayout(
  SHEET_HEIGHT,
  SHEET_WIDTH,
  4,
  8,
  true
);

export const applyMatrix = (
  context: CanvasRenderingContext2D,
  [a, b, c, d, e, f]: readonly number[]
) => {
  context.transform(a, b, c, d, e, f);
};
