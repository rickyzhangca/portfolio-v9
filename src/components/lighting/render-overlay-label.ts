const LABEL_FONT =
  "500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
export const LABEL_HEIGHT = 14;

/** A filled label: its colour, then white text, its top-left at (x, y). */
export const drawLabel = (
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string
) => {
  context.font = LABEL_FONT;
  const width = context.measureText(text).width + 8;
  context.fillStyle = fill;
  context.fillRect(x, y, width, LABEL_HEIGHT);
  context.fillStyle = "white";
  context.fillText(text, x + 4, y + 10);
};
