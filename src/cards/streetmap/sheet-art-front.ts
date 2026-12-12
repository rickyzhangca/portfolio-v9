import {
  type PrintLayout,
  FONT,
  INK,
  YELLOW,
  applyMatrix,
} from "./sheet-art-layout";
import { drawCreases } from "./sheet-art-creases";

/** Map metres per world px when the index does not say (the first map's). */
const DEFAULT_METRES_PER_PX = 300 / 1024;
const SCALE_STEPS = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10_000];

/**
 * Everything printed on the front except the map itself and its scale:
 * grid, frame, title block and north arrow, in layout px over a
 * transparent print. The fold wear goes on in sheet px.
 */
export const drawFrontPrint = (
  context: CanvasRenderingContext2D,
  layout: PrintLayout
) => {
  const { height, width, x, y } = layout.frame;
  context.save();
  context.strokeStyle = "rgba(20,20,20,0.16)";
  context.lineWidth = 0.5;
  const columnWidth = width / layout.columns;
  const rowHeight = height / layout.rows;
  for (let i = 1; i < layout.columns; i += 1) {
    context.beginPath();
    context.moveTo(x + columnWidth * i, y);
    context.lineTo(x + columnWidth * i, y + height);
    context.stroke();
  }
  for (let i = 1; i < layout.rows; i += 1) {
    context.beginPath();
    context.moveTo(x, y + rowHeight * i);
    context.lineTo(x + width, y + rowHeight * i);
    context.stroke();
  }
  context.fillStyle = INK;
  context.font = `600 7px ${FONT}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [i, letter] of [
    ..."ABCDEFGH".slice(0, layout.columns),
  ].entries()) {
    context.fillText(letter, x + columnWidth * (i + 0.5), y / 2 + 1);
  }
  for (let i = 0; i < layout.rows; i += 1) {
    context.fillText(String(i + 1), x / 2, y + rowHeight * (i + 0.5));
  }
  context.strokeStyle = INK;
  context.lineWidth = 0.8;
  context.strokeRect(x, y, width, height);

  // Title block, over the lake.
  const block = layout.titleBlock;
  context.fillStyle = "rgba(255,253,246,0.94)";
  context.fillRect(block.x, block.y, block.width, block.height);
  context.fillStyle = YELLOW;
  context.fillRect(block.x, block.y, block.width, 5);
  // Stroked last, so the black rule frames the yellow band too.
  context.strokeRect(block.x, block.y, block.width, block.height);
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillStyle = INK;
  context.font = `700 8.5px ${FONT}`;
  context.fillText("toronto.rickyzhang.me", block.x + 9, block.y + 23);

  // North arrow.
  context.save();
  context.translate(x + width - 22, y + 24);
  context.beginPath();
  context.moveTo(0, -12);
  context.lineTo(5, 6);
  context.lineTo(0, 3);
  context.lineTo(-5, 6);
  context.closePath();
  context.fillStyle = INK;
  context.fill();
  context.font = `700 7px ${FONT}`;
  context.textAlign = "center";
  context.fillText("N", 0, -18);
  context.restore();
  context.restore();
  // The creases run across the sheet, however the print sits on it.
  context.save();
  applyMatrix(context, layout.fromSheet);
  drawCreases(context, 7, 1);
  context.restore();
};

/** The scale bar in the title block, for `scale` layout px per world px. */
export const drawScaleBar = (
  context: CanvasRenderingContext2D,
  scale: number,
  layout: PrintLayout,
  metresPerPx = DEFAULT_METRES_PER_PX
) => {
  const block = layout.titleBlock;
  const maxWidth = block.width - 40;
  const metresPerSheetPx = metresPerPx / scale;
  let [metres] = SCALE_STEPS;
  for (const step of SCALE_STEPS) {
    if (step / metresPerSheetPx <= maxWidth) {
      metres = step;
    }
  }
  const width = metres / metresPerSheetPx;
  const x = block.x + 9;
  const y = block.y + 34;
  context.save();
  // Filled, not stroked: hairline strokes this thin dropped out unevenly.
  const rule = 0.7;
  context.fillStyle = INK;
  context.fillRect(x, y, width / 2, 3);
  context.fillRect(x, y, width, rule);
  context.fillRect(x, y + 3 - rule, width, rule);
  context.fillRect(x + width - rule, y, rule, 3);
  context.font = `600 5.6px ${FONT}`;
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillText(
    metres >= 1000 ? `${metres / 1000} km` : `${metres} m`,
    x + width + 4,
    y + 1.6
  );
  context.restore();
};
